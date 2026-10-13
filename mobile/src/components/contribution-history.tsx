import { useState } from 'react';
import { Text, View } from 'react-native';
import { Button, Sheet, styles } from './ui';
import { Fund, formatMoney } from '../lib/household';
import { useSession } from '../context/session';
import type { CorrectionTarget } from './correction-form';

export function ContributionHistory({fund,onUndo,disabled}: {fund:Fund;onUndo:(entry:CorrectionTarget)=>void;disabled:boolean}) {
  const {session} = useSession();
  const [open,setOpen] = useState(false);
  const entries = fund.entries.filter(e => e.memberId===session!.member.id);
  if (!entries.length) return null;
  return <><Button title={`My contributions to ${fund.title}`} secondary onPress={() => setOpen(true)} />
    {open ? <Sheet title="Your contributions" onClose={() => setOpen(false)}>
      <Text style={styles.muted}>{fund.title}. Undo an entry if you recorded it by mistake.</Text>
      {entries.map(entry => <View key={entry.id} style={styles.card}><Text style={styles.section}>{formatMoney(entry.amountMinor,session!.apartment.currency)}</Text>
        {entry.voidedAt ? <Text style={styles.muted}>Undone · {entry.correctionReason}</Text> : <Button title={`Undo contribution ${formatMoney(entry.amountMinor,session!.apartment.currency)}`} secondary disabled={disabled} onPress={() => {setOpen(false);onUndo({path:`/contribution-entries/${entry.id}/void`,title:fund.title,amount:formatMoney(entry.amountMinor,session!.apartment.currency),kind:'contribution'});}} />}
      </View>)}
    </Sheet> : null}
  </>;
}
