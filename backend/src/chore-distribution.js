import { createHash } from 'node:crypto';

// Each standing chore counts once, regardless of generated turns or temporary cover.
// Chores being (re)assigned now are left out, since this plan replaces them.
// This balances responsibility counts; effort/duration weighting is a separate policy.
export async function distributeChores(client, apartmentId, titles, memberIds, { assignmentMode='fixed', balanceAssignments=true, points=titles.map(()=>1) }={}) {
  const { rows } = await client.query(`
    SELECT rotation_member_ids AS members,points FROM chore_series WHERE apartment_id=$1 AND active AND NOT lower(title)=ANY($2::text[])
    UNION ALL
    SELECT regular_member_ids,points FROM chores WHERE apartment_id=$1 AND series_id IS NULL AND NOT completed AND deleted_at IS NULL AND NOT lower(title)=ANY($2::text[])
  `, [apartmentId, titles.map(t => t.toLowerCase())]);
  const loads = new Map(memberIds.map(id => [id, 0]));
  const effort = new Map(memberIds.map(id => [id, 0]));
  for (const row of rows) for (const id of row.members) if (loads.has(id)) { loads.set(id, loads.get(id) + 1); effort.set(id,effort.get(id)+row.points/Math.max(1,row.members.length)); }
  // Newest first: who regularly had each chore last, and how many turns everyone has had.
  // Temporary cover does not count, so helping a sick roommate never costs you a turn.
  const { rows: past } = await client.query(`
    SELECT lower(title) AS title,regular_member_ids AS members FROM chores
    WHERE apartment_id=$1 AND deleted_at IS NULL ORDER BY created_at DESC,due_date DESC NULLS LAST,id
  `, [apartmentId]);
  const turns = new Map(memberIds.map(id => [id, 0]));
  const lastOwners = new Map();
  for (const row of past) {
    if (!lastOwners.has(row.title)) lastOwners.set(row.title, row.members);
    for (const id of row.members) if (turns.has(id)) turns.set(id, turns.get(id) + 1);
  }
  const previous = titles.map(title => lastOwners.get(title.toLowerCase()) ?? []);
  const before = [...loads].map(([memberId, count]) => ({ memberId, count }));
  const beforeEffort=[...effort];
  const beforeTurns=[...turns];
  const assignments = titles.map((title,index) => {
    // The same chore goes to someone else than last time, then to whoever has the least to do.
    const others = memberIds.filter(id => !previous[index].includes(id));
    const candidates = others.length ? others : memberIds;
    const rank = id => [effort.get(id), loads.get(id), turns.get(id)];
    const lighter = (a, b) => { const x = rank(a), y = rank(b), i = x.findIndex((value, n) => value !== y[n]); return i >= 0 && x[i] < y[i]; };
    const owner = balanceAssignments ? candidates.reduce((best, id) => lighter(id, best) ? id : best) : memberIds[index%memberIds.length];
    loads.set(owner, loads.get(owner) + 1);
    effort.set(owner,effort.get(owner)+points[index]);
    turns.set(owner, turns.get(owner) + 1);
    const start=memberIds.indexOf(owner);
    const order=[...memberIds.slice(start),...memberIds.slice(0,start)];
    return { title, memberId: owner, points:points[index], nextMemberId:assignmentMode==='rotate' ? order[1%order.length] : owner, memberOrder:order };
  });
  const version = createHash('sha256').update(JSON.stringify({ apartmentId, titles, before, beforeEffort, previous, beforeTurns, assignmentMode, balanceAssignments, points })).digest('hex');
  return { assignments, loads: [...loads].map(([memberId, count]) => ({ memberId, count, added: count - before.find(m => m.memberId === memberId).count, points:effort.get(memberId) })), version };
}
