import { useState } from 'react';
import { useSession } from '../../context/session';
import { useHousehold } from '../../context/household';
import { useFormAction } from '../../hooks/use-resource';
import type { Member } from '../../lib/api';
import { Chore, localDate } from '../../lib/household';
import { memberLabel } from '../../lib/member-label';
import { dateForDay, Day, DAYS, weekdayOf } from '../../lib/roomie';
import { Button, Chips, ErrorText, Input, Label, T } from './kit';
import { C } from './theme';

// Change one chore turn, or delete the chore for everyone.
export function ChoreEditor({ chore, members, onDone }: { chore: Chore; members: Member[]; onDone: () => void }) {
  const { session } = useSession();
  const { refresh } = useHousehold();
  const me = session!.member.id;
  const [original] = useState(chore);
  const [title, setTitle] = useState(original.title);
  const [who, setWho] = useState(original.assignedMemberIds[0] ?? '');
  const [day, setDay] = useState<Day | ''>(original.dueDate ? weekdayOf(original.dueDate) : '');
  const [removing, setRemoving] = useState(false);
  const action = useFormAction(async () => { await refresh(); onDone(); });
  const editable = original.createdBy === me;
  const repeating = !!original.repeat?.active;
  const locked = !editable || action.locked;

  function save() {
    const dueDate = repeating || (original.dueDate && day === weekdayOf(original.dueDate)) ? original.dueDate : day ? dateForDay(day, localDate()) : null;
    // Keep a shared turn's full group unless a different roommate was picked.
    const assignedMemberIds = who === original.assignedMemberIds[0] ? original.assignedMemberIds : [who];
    void action.submit(`/chores/${original.id}/details`, { title: title.trim(), description: original.description, dueDate, assignedMemberIds, expectedVersion: original.version }, 'PATCH');
  }

  return <>
    {!editable ? <T size={14} color={C.muted}>Only {memberLabel(members, original.createdBy)} can change this chore. Anyone can delete it.</T> : null}
    <Input label="Chore" placeholder="Chore name" value={title} onChangeText={setTitle} maxLength={120} editable={!locked} />
    <Label>{repeating ? 'Who does this turn' : 'Who'}</Label>
    <Chips options={members.map(m => ({ value: m.id, label: m.id === me ? 'You' : memberLabel(members, m.id) }))} value={who} onChange={setWho} disabled={locked} />
    {repeating ? <T size={14} color={C.muted}>This chore rotates. A change here is for this turn only; Assign chores sets the rotation.</T> : <>
      <Label>Day</Label>
      <Chips options={DAYS.map(d => ({ value: d, label: d }))} value={day} onChange={value => setDay(value as Day)} disabled={locked} />
    </>}
    {action.error ? <ErrorText>{action.error}</ErrorText> : null}
    {editable ? <Button title="Save" loading={action.busy && !removing} disabled={!title.trim() || !who || action.locked} onPress={save} /> : null}
    {removing ? <T size={14} color={C.red}>Delete “{original.title}” for everyone? Open turns are removed; finished ones stay in history.</T> : null}
    <Button title={removing ? 'Confirm delete chore' : 'Delete chore'} kind="danger" loading={action.busy && removing} disabled={action.locked} onPress={() => {
      if (!removing) return setRemoving(true);
      void action.submit('/chores/remove', { title: original.title });
    }} />
    {removing ? <Button title="Keep chore" kind="link" onPress={() => setRemoving(false)} /> : null}
  </>;
}
