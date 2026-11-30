import * as Clipboard from 'expo-clipboard';
import { router, type Href } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { apartmentInviteLink } from '../../lib/invitations';
import { useSession } from '../../context/session';
import { useHousehold } from '../../context/household';
import { memberLabel } from '../../lib/member-label';
import { useFormAction } from '../../hooks/use-resource';
import { Button, ErrorText, Input, Label, List, MemberAvatar, T } from './kit';
import { C } from './theme';

const more: { label: string; href: Href }[] = [
  { label: 'Chore calendar', href: '/calendar' },
  { label: 'Repeating chores & AI planner', href: '/(tabs)/all-chores' },
  { label: 'Shopping lists & priorities', href: '/(tabs)/all-shopping' },
  { label: 'Receipts & item review', href: '/(tabs)/receipts' },
  { label: 'Payment history & corrections', href: '/(tabs)/expenses' },
  { label: 'Notifications', href: '/notifications' },
  { label: 'Reminders, QR invite & recovery key', href: '/(tabs)/apartment' },
];

// The invite QR code: roommates scan it with Roomie to join.
export function InviteQr({ code, size = 170 }: { code: string; size?: number }) {
  return <View accessible accessibilityRole="image" accessibilityLabel="QR code to join the apartment" style={{ padding: 8, borderRadius: 16, backgroundColor: C.white }}>
    <QRCode value={apartmentInviteLink(code)} size={size} quietZone={8} color={C.ink} backgroundColor="#FFFFFF" ecl="M" />
  </View>;
}

export function CopyCode({ code }: { code: string }) {
  const [state, setState] = useState('Copy code');
  return <Button title={state} kind="ghost" style={{ alignSelf: 'stretch' }} onPress={() => {
    void Clipboard.setStringAsync(code).then(ok => setState(ok ? 'Copied' : 'Select the code to copy it'), () => setState('Select the code to copy it'));
  }} />;
}

export function ApartmentBody({ onClose }: { onClose: () => void }) {
  const { session, signOut } = useSession();
  const { data, refresh } = useHousehold();
  const [newName, setNewName] = useState('');
  const [added, setAdded] = useState('');
  const addMember = useFormAction(async () => { await refresh(); setAdded(`${newName.trim()} was added. They can join with the code and the same name.`); setNewName(''); });
  const [showMore, setShowMore] = useState(false);
  // A roommate whose Remove was tapped once; the second tap removes them.
  const [removing, setRemoving] = useState('');
  const remove = useFormAction(async () => { setRemoving(''); await refresh(); });
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!session) return null;
  const members = data?.members ?? [];
  const code = session.apartment.inviteCode;
  return <>
    <View style={{ alignItems: 'center', gap: 10, padding: 16, borderRadius: 22, borderWidth: 1, borderColor: C.line }}>
      <InviteQr code={code} />
      <T size={24} weight={700} selectable accessibilityLabel={`Invite code ${code}`} style={{ letterSpacing: 4 }}>{code}</T>
      <T size={14} color={C.muted} style={{ textAlign: 'center' }}>Scan to join, or type the code.</T>
      <CopyCode code={code} />
    </View>
    <Label>Roommates · {members.length}</Label>
    <List>{members.map(m => <View key={m.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 56, paddingHorizontal: 16 }}>
      <MemberAvatar members={members} id={m.id} /><T weight={600} style={{ flex: 1 }}>{m.id === session.member.id ? 'You' : memberLabel(members, m.id)}</T>
      {m.pending ? <T size={12} weight={700} color={C.amberDeep} style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10, backgroundColor: C.amberSoft }}>Not joined yet</T> : null}
      {m.id === session.member.id ? null : <Pressable accessibilityRole="button" accessibilityLabel={removing === m.id ? `Confirm remove ${m.displayName}` : `Remove ${m.displayName}`} disabled={remove.busy}
        onPress={() => { remove.setError(''); if (removing !== m.id) setRemoving(m.id); else void remove.submit(`/members/${m.id}`, undefined, 'DELETE'); }}
        style={{ height: 34, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: removing === m.id ? C.red : '#F4C7C0', backgroundColor: removing === m.id ? C.red : C.white, justifyContent: 'center', opacity: remove.busy ? 0.5 : 1 }}>
        <T size={13} weight={700} color={removing === m.id ? C.white : C.red}>{remove.busy && removing === m.id ? 'Removing…' : removing === m.id ? 'Tap to remove' : 'Remove'}</T>
      </Pressable>}
    </View>)}</List>
    {removing ? <T size={13} color={C.muted}>{memberLabel(members, removing)} will be signed out. Their open chores come off the chart; past bills stay in the history.</T> : null}
    {remove.error ? <ErrorText>{remove.error}</ErrorText> : null}
    <Label>Add roommate</Label>
    <T size={14} color={C.muted}>Add someone by name so you can give them chores and bills now.</T>
    <View style={{ flexDirection: 'row', gap: 10 }}>
      <Input label="New roommate name" placeholder="Name" value={newName} onChangeText={value => { setNewName(value); setAdded(''); addMember.setError(''); }} maxLength={60} autoCapitalize="words" editable={!addMember.busy} style={{ flex: 1, minWidth: 0 }}
        onSubmitEditing={() => { if (newName.trim()) void addMember.submit('/members', { displayName: newName.trim() }); }} />
      <Button title="Add" loading={addMember.busy} disabled={!newName.trim()} style={{ paddingHorizontal: 22 }} onPress={() => { void addMember.submit('/members', { displayName: newName.trim() }); }} />
    </View>
    {addMember.error ? <ErrorText>{addMember.error}</ErrorText> : added ? <T size={14} color={C.tealDeep}>{added}</T> : null}
    <Button title={showMore ? 'Hide more tools' : 'More tools'} kind="link" onPress={() => setShowMore(!showMore)} />
    {showMore ? <List>{more.map(item => <Pressable key={item.label} accessibilityRole="button" onPress={() => { onClose(); router.push(item.href); }} style={{ minHeight: 52, paddingHorizontal: 16, justifyContent: 'center' }}><T weight={600}>{item.label}</T></Pressable>)}</List> : null}
    {error ? <ErrorText>{error}</ErrorText> : null}
    {confirming ? <T size={14} color={C.muted} style={{ textAlign: 'center' }}>Joining again creates a new profile. To keep this one, save a recovery key under More tools first.</T> : null}
    <Button title={confirming ? 'Confirm log out' : 'Log out'} kind="danger" loading={busy} onPress={() => {
      if (!confirming) return setConfirming(true);
      setBusy(true); setError('');
      void signOut().catch(e => { setError(e instanceof Error ? e.message : 'Could not log out.'); setBusy(false); });
    }} />
  </>;
}
