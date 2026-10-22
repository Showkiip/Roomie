import { useState } from 'react';
import { Text } from 'react-native';
import { Button, Field, Sheet, styles } from './ui';
import { useFormAction } from '../hooks/use-resource';

export type CorrectionTarget = { path: string; title: string; amount: string; kind: 'expense' | 'payment' | 'contribution' };
export function CorrectionForm({ target,onClose,onSaved }: { target: CorrectionTarget; onClose: () => void; onSaved: () => Promise<void> }) {
  const [reason,setReason] = useState('');
  const action = useFormAction(async () => { await onSaved(); onClose(); },true);
  return <Sheet title={`Undo ${target.kind}`} onClose={onClose} busy={action.busy}>
    <Text style={styles.section}>{target.title} · {target.amount}</Text>
    <Text style={styles.body}>{target.kind === 'contribution' ? 'This contribution will stop counting toward the fund.' : 'This entry will no longer affect balances.'}</Text>
    <Text style={styles.muted}>The original stays in history.</Text>
    <Field label="Reason for correction" placeholder="e.g. Entered the amount twice" value={reason} onChangeText={setReason} maxLength={160} editable={!action.locked} />
    {action.error ? <Text style={styles.error} accessibilityRole="alert">{action.error}</Text> : null}
    <Button title={action.uncertain ? 'Retry save' : `Confirm undo ${target.kind}`} loading={action.busy} disabled={!reason.trim()} onPress={() => { void action.submit(target.path,{reason}); }} />
  </Sheet>;
}
