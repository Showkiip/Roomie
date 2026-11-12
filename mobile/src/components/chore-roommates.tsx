import { useState } from 'react';
import { Text, View } from 'react-native';
import type { Member } from '../lib/api';
import type { Chore, ChoreRosterPlan, ChoreRosterUpdate } from '../lib/household';
import { dueLabel } from '../lib/household';
import { useFormAction } from '../hooks/use-resource';
import { Button, Sheet, styles } from './ui';
import { EditChore } from './chore-forms';

export function ChoreRoommates({ update, chores, members, onSaved, onAdd, disabled = false }: {
  update: ChoreRosterUpdate; chores: Chore[]; members: Member[];
  onSaved: () => Promise<void>; onAdd: () => void; disabled?: boolean;
}) {
  const [review, setReview] = useState<{ mode: 'auto' | 'manual'; update: ChoreRosterUpdate }>();
  const [editing, setEditing] = useState<{ chore: Chore; plan: ChoreRosterPlan }>();
  const action = useFormAction(async () => { await onSaved(); setReview(undefined); }, true);
  const name = (id: string) => members.find(m => m.id === id)?.displayName ?? 'Roommate';
  const newIds = [...new Set(update.plans.flatMap(plan => plan.addedMemberIds))];
  const rotating = (review?.update ?? update).plans.filter(plan => plan.assignmentMode === 'rotate');
  if (editing) return <EditChore chore={editing.chore} members={members}
    futurePlan={{ dueDate: editing.plan.effectiveFrom, memberIds: editing.plan.memberIds, expectedVersion: editing.plan.expectedVersion }}
    onSaved={onSaved} onClose={() => { setEditing(undefined); setReview(undefined); }} />;
  if (!update.plans.length && !review) return null;
  return <>
    <View style={styles.card}>
      <Text style={styles.section}>New roommates joined</Text>
      <Text style={styles.body}>{newIds.map(name).join(', ')} can join your existing chore plans.</Text>
      <Text style={styles.muted}>Keep current chores assigned. Choose automatic rotation or assign their future chores yourself.</Text>
      <Button title="Add to automatic rotation" secondary disabled={disabled || !rotating.length}
        onPress={() => setReview({ mode: 'auto', update })} />
      <Button title="Assign manually" secondary disabled={disabled} onPress={() => setReview({ mode: 'manual', update })} />
      {!rotating.length ? <Text style={styles.muted}>Your existing plans use fixed or shared assignments. Edit a plan to rotate, or add a new chore.</Text> : null}
    </View>
    {review ? <Sheet title={review.mode === 'auto' ? 'Review future rotation' : 'Assign future chores'} busy={action.busy}
      onClose={() => { if (!action.locked) { setReview(undefined); action.setError(''); } }}>
      <Text style={styles.notice}>Current, overdue and completed turns keep their assignments. Changes begin at the next scheduled recurrence.</Text>
      {review.mode === 'auto' ? <>
        <Text style={styles.body}>New roommates join the cycle after the existing order. The previously scheduled next roommate keeps their place.</Text>
        {rotating.map(plan => <View key={plan.seriesId} style={styles.card}>
          <Text style={styles.section}>{plan.title}</Text>
          <Text style={styles.muted}>Adding {plan.addedMemberIds.map(name).join(', ')} from {dueLabel(plan.effectiveFrom)}.</Text>
          <Text style={styles.body}>{plan.memberIds.map(name).join(' → ')} → repeat</Text>
          {plan.nextTurns.map(turn => <Text key={turn.dueDate} style={styles.muted}>{dueLabel(turn.dueDate)}: {turn.assignedMemberIds.map(name).join(' + ')}</Text>)}
        </View>)}
        {review.update.plans.some(plan => plan.assignmentMode !== 'rotate') ? <Text style={styles.muted}>Fixed and shared plans keep their existing rules. Use Assign manually to change those plans.</Text> : null}
        <Button title={action.uncertain ? 'Confirm this rotation update' : 'Confirm future rotation'} loading={action.busy} disabled={!rotating.length}
          onPress={() => { void action.submit('/chores/rotation-roster', { version: review.update.version, title: 'Update future chore rotation' }); }} />
      </> : <>
        <Text style={styles.body}>Choose a plan to edit its future participants and order, or create a separate chore for the new roommate.</Text>
        {review.update.plans.map(plan => {
          const chore = chores.find(item => item.repeat?.id === plan.seriesId);
          return <Button key={plan.seriesId} title={`Edit ${plan.title}`} secondary disabled={!chore}
            onPress={() => { if (chore) setEditing({ chore, plan }); }} />;
        })}
        <Button title="Add a new chore" onPress={() => { setReview(undefined); onAdd(); }} />
      </>}
      {action.error ? <Text style={styles.error} accessibilityRole="alert">{action.error}</Text> : null}
    </Sheet> : null}
  </>;
}
