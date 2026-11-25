import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useSession } from '../../context/session';
import { useHousehold } from '../../context/household';
import { useFormAction } from '../../hooks/use-resource';
import type { Member } from '../../lib/api';
import type { Receipt } from '../../lib/household';
import { claimedShare, money, receiptTotal } from '../../lib/roomie';
import { Button, ErrorText, List, MemberAvatar, T } from './kit';
import { C, memberColors } from './theme';

// A shared receipt: every roommate taps their own circle on their own phone.
export function ReceiptBody({ receipt, members, currency, onDone }: { receipt: Receipt | undefined; members: Member[]; currency: string; onDone: () => void }) {
  const { session } = useSession();
  const { refresh } = useHousehold();
  const me = session!.member.id;
  const claim = useFormAction(refresh);
  const finalize = useFormAction(async () => { await refresh(); onDone(); }, true);
  const remove = useFormAction(async () => { await refresh(); onDone(); });
  const [removing, setRemoving] = useState(false);
  if (!receipt) return <><T color={C.muted}>This receipt has been split or removed.</T><Button title="OK" kind="teal" onPress={onDone} /></>;
  const total = receiptTotal(receipt.items);
  const unclaimed = receipt.items.filter(i => !i.memberIds.length).length;
  const locked = claim.busy || finalize.locked || remove.busy;
  const save = (mode: 'items' | 'equal') => { void finalize.submit(`/receipts/${receipt.id}/finalize`, { mode, ...(mode === 'equal' ? { memberIds: members.map(m => m.id) } : {}) }); };
  return <>
    <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}><T color={C.muted}>Total</T><T size={26} weight={800}>{money(total, currency)}</T></View>
    <T color={C.muted}>Tap your circle on what you had. Everyone does the same on their phone.</T>
    <List>{receipt.items.map(item => <View key={item.id} style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10, padding: 12 }}>
      <View style={{ flexGrow: 1, flexBasis: 90 }}><T weight={600}>{item.name}</T><T size={13} color={C.muted}>{money(item.amountMinor, currency)}</T></View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 6, flexShrink: 1 }}>{members.map((member, index) => {
        const on = item.memberIds.includes(member.id), mine = member.id === me;
        const [background, color] = memberColors[index % memberColors.length];
        return <Pressable key={member.id} accessibilityRole="checkbox" accessibilityLabel={`${mine ? 'You' : member.displayName} had ${item.name}`} accessibilityState={{ checked: on, disabled: !mine || locked }} aria-checked={on} disabled={!mine || locked}
          onPress={() => { void claim.submit(`/receipts/${receipt.id}/items/${item.id}`, { claimed: !on }, 'PATCH'); }}
          style={{ width: 40, height: 40, borderRadius: 20, borderWidth: 2, borderStyle: on ? 'solid' : 'dashed', borderColor: on ? color : mine ? C.teal : '#C7CED8', backgroundColor: on ? background : C.white, alignItems: 'center', justifyContent: 'center' }}>
          <T size={13} weight={700} color={on ? color : '#8A93A0'}>{member.displayName.slice(0, 1).toUpperCase()}</T>
        </Pressable>;
      })}</View>
    </View>)}</List>
    <List>{members.map(member => <View key={member.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 48, paddingHorizontal: 16 }}>
      <MemberAvatar members={members} id={member.id} /><T weight={600} style={{ flex: 1 }}>{member.id === me ? 'You' : member.displayName}</T><T weight={800}>{money(claimedShare(receipt.items, member.id), currency)}</T>
    </View>)}</List>
    {claim.error || finalize.error || remove.error ? <ErrorText>{claim.error || finalize.error || remove.error}</ErrorText> : null}
    {receipt.createdBy === me ? <>
      <Button title={finalize.uncertain ? 'Retry the same split' : unclaimed ? `Waiting · ${unclaimed} item${unclaimed > 1 ? 's' : ''} not picked` : 'Split'} kind="teal" loading={finalize.busy} disabled={claim.busy || remove.busy || (!finalize.uncertain && !!unclaimed)} onPress={() => save('items')} />
      <Button title="Split equally instead" kind="ghost" disabled={locked} onPress={() => save('equal')} />
      <Button title={removing ? 'Confirm remove receipt' : 'Remove receipt'} kind="danger" disabled={locked} onPress={() => {
        if (!removing) return setRemoving(true);
        void remove.submit(`/receipts/${receipt.id}`, undefined, 'DELETE');
      }} />
    </> : <T color={C.muted} style={{ textAlign: 'center' }}>{members.find(m => m.id === receipt.createdBy)?.displayName ?? 'The roommate who added it'} splits it when every item is picked.</T>}
  </>;
}
