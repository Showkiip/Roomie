import { useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import type { Member } from '../lib/api';
import { Chore, ChoreActivity, dueLabel } from '../lib/household';
import { activityLabel, activityTime, canComplete, choreIcon, hasChoreCover, repeatLabel } from '../lib/chores';
import { useSession } from '../context/session';
import { useFormAction, useResource } from '../hooks/use-resource';
import { Avatar, Button, colors, Field, Sheet, styles } from './ui';
import { Icon } from './icon';
import { EditChore, SwitchChoreTurn } from './chore-forms';

export function ChoreDetail({ chore, members, onClose, onSaved }: { chore: Chore; members: Member[]; onClose: () => void; onSaved: () => Promise<void> }) {
  const { session } = useSession();
  const feed = useResource<{ activity: ChoreActivity[] }>(`/chores/${chore.id}/activity`);
  const [editing, setEditing] = useState<Chore | null>(null);
  const [covering, setCovering] = useState(false);
  const [comment, setComment] = useState('');
  const [completionNote, setCompletionNote] = useState('');
  const [reminderNote, setReminderNote] = useState('');
  const [reminding, setReminding] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [message, setMessage] = useState('');
  const action = useFormAction(async () => { await onSaved(); await feed.refresh(); });
  const post = useFormAction(async () => { await onSaved(); await feed.refresh(); setMessage('Shared with your roommates.'); }, true);
  if (!session) return null;
  const mine = chore.createdBy === session.member.id;
  const busy = action.busy || post.locked;
  const name = (id: string | null) => members.find(m => m.id === id)?.displayName ?? 'A roommate';
  if (editing) return <EditChore chore={editing} members={members} onClose={() => setEditing(null)} onSaved={async () => { await onSaved(); await feed.refresh(); }} />;
  if (covering) return <SwitchChoreTurn chore={chore} members={members} onClose={() => setCovering(false)} onSaved={async () => { await onSaved(); await feed.refresh(); }} />;
  return <Sheet title="Chore details" busy={action.busy || post.busy} onClose={onClose}>
    <View style={styles.row}><View style={{ width: 52, height: 52, borderRadius: 18, backgroundColor: colors.lime, alignItems: 'center', justifyContent: 'center' }}><Icon name={choreIcon(chore.title)} size={28} /></View><View style={styles.fill}><Text style={styles.title}>{chore.title}</Text><Text style={styles.muted}>{dueLabel(chore.dueDate)} · {repeatLabel(chore)}</Text></View></View>
    <View style={styles.card}><Text style={styles.eyebrow}>Who is doing it</Text>{chore.assignedMemberIds.length ? chore.assignedMemberIds.map(id => <View key={id} style={styles.row}><Avatar name={name(id)} id={id} size={32} /><Text style={styles.label}>{name(id)}{id === session.member.id ? ' (you)' : ''}</Text></View>) : <Text style={styles.label}>Anyone can help</Text>}{chore.description ? <><View style={styles.rule} /><Text style={styles.label}>What does done look like?</Text><Text style={styles.body}>{chore.description}</Text></> : null}</View>
    {chore.repeat?.active && chore.repeat.assignmentMode==='rotate'?<Text style={styles.notice}>Rotation: {chore.repeat.rotationMemberIds.map(id=>name(id)).join(' → ')}.{chore.repeat.rotationMemberIds.length===1 && members.length>1?' Only one roommate is included. The creator can add everyone in Edit regular plan.':''}</Text>:null}
    {hasChoreCover(chore) ? <Text style={styles.notice}>Temporary cover for {chore.regularMemberIds.map(name).join(' + ') || 'the regular roommates'}: {chore.assignmentReason}. {chore.repeat ? 'The next turn follows the regular plan.' : ''}</Text> : null}
    {mine && !chore.completed && !chore.deletedAt ? <Button title="Cover this turn · sick or away" secondary disabled={busy} onPress={() => setCovering(true)} /> : null}
    {chore.deletedAt ? <><Text style={styles.notice}>This turn was deleted. Restore it with its comments and completion history.</Text><Button title="Restore chore" loading={action.busy} onPress={() => { void action.submit(`/chores/${chore.id}/restore`, { expectedVersion: chore.version }).then(saved => { if (saved) onClose(); }); }} /></> : <>
      {chore.completed ? <View style={styles.notice}><Text style={styles.label}>✓ Completed{name(chore.completedBy) !== 'A roommate' ? ` by ${name(chore.completedBy)}` : ''}</Text>{chore.completedAt ? <Text style={styles.muted}>{activityTime(chore.completedAt)}</Text> : null}</View> : null}
      {canComplete(chore, session.member.id) ? <>
        <Field label={chore.completed ? 'What still needs attention? (optional)' : 'Completion note (optional)'} placeholder={chore.completed ? 'e.g. The kitchen sink still needs cleaning.' : 'e.g. Counters and sink are clean.'} value={completionNote} onChangeText={setCompletionNote} multiline maxLength={500} editable={!busy} />
        <Button title={chore.completed ? 'Reopen chore' : 'Mark as done'} loading={action.busy} disabled={post.locked} onPress={() => { void action.submit(`/chores/${chore.id}`, { completed: !chore.completed, comment: completionNote, expectedVersion: chore.version }, 'PATCH').then(saved => { if (saved) { setCompletionNote(''); setMessage(chore.completed ? 'Chore reopened for another look.' : 'Done! Your roommates can see the update.'); } }); }} />
      </> : <Text style={styles.muted}>The assigned roommates or creator can mark this chore done. You can leave a comment below.</Text>}
      {!chore.completed && chore.assignedMemberIds.some(id => id !== session.member.id) ? <>
        {reminding ? <View style={styles.card}><Text style={styles.section}>Send a gentle reminder</Text><Text style={styles.muted}>Shared in this chore and on the assigned roommates’ home screens. One reminder per chore every 24 hours.</Text><Field label="Reminder message (optional)" value={reminderNote} onChangeText={setReminderNote} placeholder="When you have a moment, could you check the kitchen?" multiline maxLength={500} editable={!busy} /><Button title={post.uncertain ? 'Confirm same reminder' : 'Send reminder'} loading={post.busy} disabled={action.busy} onPress={() => { void post.submit(`/chores/${chore.id}/remind`, { message: reminderNote }).then(saved => { if (saved) { setReminderNote(''); setReminding(false); } }); }} /><Button title="Cancel reminder" secondary disabled={busy} onPress={() => setReminding(false)} /></View> : <Button title="Remind assigned roommates" secondary disabled={busy} onPress={() => setReminding(true)} />}
      </> : null}
    </>}
    {message ? <Text style={styles.notice} accessibilityLiveRegion="polite">{message}</Text> : null}
    {action.error || post.error ? <Text style={styles.error} accessibilityRole="alert">{action.error || post.error}</Text> : null}
    <View style={styles.row}><Text style={[styles.section, styles.fill]}>Comments & activity</Text><Text style={styles.muted}>Shared with everyone</Text></View>
    {feed.loading && !feed.data ? <ActivityIndicator color={colors.green} /> : null}
    {feed.error ? <Text style={styles.error} accessibilityRole="alert">{feed.error}</Text> : null}
    {feed.data?.activity.length ? feed.data.activity.map(item => <View key={item.id} style={[styles.card, { padding: 14, gap: 7 }]}><View style={styles.row}><Avatar name={item.displayName} id={item.memberId} size={28} /><View style={styles.fill}><Text style={styles.label}>{item.displayName}</Text><Text style={styles.muted}>{activityLabel(item)} · {activityTime(item.createdAt)}</Text></View></View>{item.message ? <Text style={styles.body}>{item.message}</Text> : null}</View>) : feed.data ? <Text style={styles.muted}>No updates yet. Leave a note if your roommates need to know something.</Text> : null}
    {!chore.deletedAt ? <><Field label="Leave a comment (optional)" placeholder="e.g. We are out of bin bags, or the sink needs another wipe." multiline maxLength={500} value={comment} onChangeText={setComment} editable={!busy} /><Button title={post.uncertain && !reminding ? 'Confirm same comment' : 'Post comment'} secondary loading={!reminding && post.busy} disabled={action.busy || reminding || (!post.uncertain && !comment.trim())} onPress={() => { void post.submit(`/chores/${chore.id}/comments`, { message: comment }).then(saved => { if (saved) setComment(''); }); }} /></> : null}
    <Text style={styles.muted}>Created by {name(chore.createdBy)}. Only the creator can edit, delete or restore this chore. Recovering their profile keeps those permissions.</Text>
    {mine && !chore.deletedAt ? <>
      <View style={styles.rule} /><Text style={styles.section}>Manage this chore</Text>
      <Button title={chore.repeat?.active ? 'Edit regular plan' : 'Edit chore'} secondary disabled={busy} onPress={() => setEditing(chore)} />
      {deleting ? <View style={[styles.card, { borderColor: '#E8C4B4' }]}><Text style={styles.label}>Delete this {chore.repeat ? 'turn' : 'chore'}?</Text><Text style={styles.muted}>It moves to Recently deleted. You can restore it later.{chore.repeat ? ' Other repeating turns continue.' : ''}</Text><Button title="Confirm delete" loading={action.busy} disabled={post.locked} onPress={() => { void action.submit(`/chores/${chore.id}`, { expectedVersion: chore.version }, 'DELETE').then(saved => { if (saved) onClose(); }); }} /><Button title="Keep chore" secondary disabled={busy} onPress={() => setDeleting(false)} /></View> : <Button title="Delete chore" secondary disabled={busy} onPress={() => setDeleting(true)} />}
      {chore.repeat?.active ? stopping ? <View style={styles.card}><Text style={styles.label}>Stop future repeating turns?</Text><Text style={styles.muted}>Current and completed turns stay. Future unfinished turns move to Recently deleted; restoring a turn does not restart the schedule.</Text><Button title="Confirm stop repeating" loading={action.busy} disabled={post.locked} onPress={() => { void action.submit(`/chore-series/${chore.repeat!.id}/stop`, {}).then(saved => { if (saved) { setStopping(false); setMessage('Future repeating turns stopped.'); } }); }} /><Button title="Keep repeating" secondary disabled={busy} onPress={() => setStopping(false)} /></View> : <Button title="Stop repeating" secondary disabled={busy} onPress={() => setStopping(true)} /> : null}
    </> : null}
  </Sheet>;
}
