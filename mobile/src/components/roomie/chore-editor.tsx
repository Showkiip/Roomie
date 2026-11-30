import { useState } from 'react';
import { useSession } from '../../context/session';
import { useHousehold } from '../../context/household';
import { useFormAction } from '../../hooks/use-resource';
import type { Member } from '../../lib/api';
import { Chore, localDate } from '../../lib/household';
import { memberLabel } from '../../lib/member-label';
import { dateForDay, Day, DAYS, weekdayOf } from '../../lib/roomie';
import { REPEATS, type Repeat } from '../../lib/chore-view';
import { Button, Chips, ErrorText, Input, Label, T } from './kit';
import { planChore, repeatOf } from './chore-list';
import { C } from './theme';

const repeats = Object.keys(REPEATS) as Repeat[];

// Edit chore: name, who, which day and how often, or delete it for everyone.
export function ChoreEditor({ chore, members, onDone }: { chore: Chore; members: Member[]; onDone: () => void }) {
  const { session, request } = useSession();
  const { data, refresh } = useHousehold();
  const me = session!.member.id;
  const [original] = useState(chore);
  const item = data?.choreList.find(i => i.title.toLowerCase() === original.title.toLowerCase());
  const repeating = !!original.repeat?.active;
  const startDay = original.dueDate ? weekdayOf(original.dueDate) : '';
  const startRepeat = item ? repeatOf(item) : 'weekly';
  const [title, setTitle] = useState(original.title);
  const [who, setWho] = useState(original.assignedMemberIds[0] ?? '');
  const [day, setDay] = useState<Day | ''>(startDay);
  const [repeat, setRepeat] = useState<Repeat>(startRepeat);
  const [removing, setRemoving] = useState(false);
  const action = useFormAction(async () => { await refresh(); onDone(); });
  const [planning, setPlanning] = useState(false);
  const [planError, setPlanError] = useState('');
  const editable = original.createdBy === me;
  const locked = !editable || action.locked || planning;
  const replan = repeating && !!item && (day !== startDay || repeat !== startRepeat);

  function save() {
    if (replan) {
      // A new day or repeat rebuilds the rotation, starting with the chosen roommate.
      setPlanning(true); setPlanError('');
      const weekday = day ? DAYS.indexOf(day) : null;
      void (async () => {
        try {
          await request(`/chore-list/${item!.id}`, { method: 'PATCH', body: { weekday, repeat } });
          await planChore(request, { title: original.title, weekday, repeat }, members.map(m => m.id), who);
          await refresh(); onDone();
        } catch (e) { setPlanError(e instanceof Error ? e.message : 'Could not save. Try again.'); setPlanning(false); }
      })();
      return;
    }
    const dueDate = repeating || (original.dueDate && day === startDay) ? original.dueDate : day ? dateForDay(day, localDate()) : null;
    // Keep a shared turn's full group unless a different roommate was picked.
    const assignedMemberIds = who === original.assignedMemberIds[0] ? original.assignedMemberIds : [who];
    void action.submit(`/chores/${original.id}/details`, { title: title.trim(), description: original.description, dueDate, assignedMemberIds, expectedVersion: original.version }, 'PATCH');
  }

  return <>
    {!editable ? <T size={14} color={C.muted}>Only {memberLabel(members, original.createdBy)} can change this chore. Anyone can delete it.</T> : null}
    <Input label="Chore" placeholder="Chore name" value={title} onChangeText={setTitle} maxLength={120} editable={!locked && !replan} />
    <Label>Who</Label>
    <Chips options={members.map(m => ({ value: m.id, label: m.id === me ? 'You' : memberLabel(members, m.id) }))} value={who} onChange={setWho} disabled={locked} />
    {!repeating || item ? <>
      <Label>Day</Label>
      <Chips options={DAYS.map(d => ({ value: d, label: d }))} value={day} onChange={value => setDay(value as Day)} disabled={locked || repeat === 'daily'} />
    </> : null}
    {repeating && item ? <>
      <Label>How often</Label>
      <Chips options={repeats.map(r => ({ value: r, label: REPEATS[r].label }))} value={repeat} onChange={value => setRepeat(value as Repeat)} disabled={locked} />
    </> : null}
    {action.error || planError ? <ErrorText>{action.error || planError}</ErrorText> : null}
    {editable ? <Button title="Save" loading={(action.busy && !removing) || planning} disabled={!title.trim() || !who || locked} onPress={save} /> : null}
    {removing ? <T size={14} color={C.red}>Delete “{original.title}” for everyone? Open turns are removed; finished ones stay in history.</T> : null}
    <Button title={removing ? 'Confirm delete chore' : 'Delete chore'} kind="danger" loading={action.busy && removing} disabled={action.locked || planning} onPress={() => {
      if (!removing) return setRemoving(true);
      void action.submit('/chores/remove', { title: original.title });
    }} />
    {removing ? <Button title="Keep chore" kind="link" onPress={() => setRemoving(false)} /> : null}
  </>;
}
