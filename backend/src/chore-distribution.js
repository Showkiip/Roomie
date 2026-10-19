import { createHash } from 'node:crypto';

// Each standing chore counts once, regardless of generated turns or temporary cover.
// This balances responsibility counts; effort/duration weighting is a separate policy.
export async function distributeChores(client, apartmentId, titles, memberIds, { assignmentMode='fixed', balanceAssignments=true, points=titles.map(()=>1) }={}) {
  const { rows } = await client.query(`
    SELECT rotation_member_ids AS members,points FROM chore_series WHERE apartment_id=$1 AND active
    UNION ALL
    SELECT regular_member_ids,points FROM chores WHERE apartment_id=$1 AND series_id IS NULL AND NOT completed AND deleted_at IS NULL
  `, [apartmentId]);
  const loads = new Map(memberIds.map(id => [id, 0]));
  const effort = new Map(memberIds.map(id => [id, 0]));
  for (const row of rows) for (const id of row.members) if (loads.has(id)) { loads.set(id, loads.get(id) + 1); effort.set(id,effort.get(id)+row.points/Math.max(1,row.members.length)); }
  const before = [...loads].map(([memberId, count]) => ({ memberId, count }));
  const beforeEffort=[...effort];
  const assignments = titles.map((title,index) => {
    const owner = balanceAssignments ? memberIds.reduce((best, id) => effort.get(id)<effort.get(best) || (effort.get(id)===effort.get(best) && loads.get(id)<loads.get(best)) ? id : best, memberIds[0]) : memberIds[index%memberIds.length];
    loads.set(owner, loads.get(owner) + 1);
    effort.set(owner,effort.get(owner)+points[index]);
    const start=memberIds.indexOf(owner);
    const order=[...memberIds.slice(start),...memberIds.slice(0,start)];
    return { title, memberId: owner, points:points[index], nextMemberId:assignmentMode==='rotate' ? order[1%order.length] : owner, memberOrder:order };
  });
  const version = createHash('sha256').update(JSON.stringify({ apartmentId, titles, before, beforeEffort, assignmentMode, balanceAssignments, points })).digest('hex');
  return { assignments, loads: [...loads].map(([memberId, count]) => ({ memberId, count, added: count - before.find(m => m.memberId === memberId).count, points:effort.get(memberId) })), version };
}
