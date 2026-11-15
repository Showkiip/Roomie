import { Pressable, Text, View } from 'react-native';
import type { Member } from '../lib/api';
import { Chore, dueLabel, localDate } from '../lib/household';
import { choreStatus, repeatLabel } from '../lib/chores';
import { memberLabel } from '../lib/member-label';
import { Button, colors, styles } from './ui';

export function ChoreCard({ chore, members, memberId, onPress, onComplete, busy = false, disabled = false }: { chore: Chore; members: Member[]; memberId: string; onPress: () => void; onComplete?: () => void; busy?: boolean; disabled?: boolean }) {
  const status = chore.deletedAt ? 'Deleted' : choreStatus(chore, localDate());
  const name = (ids: string[]) => ids.map(id => memberLabel(members, id, memberId)).join(' + ') || 'Anyone';
  return <View style={{ gap: 8 }}>
    <Pressable accessibilityRole="button" accessibilityLabel={`${chore.title}. ${status}. ${name(chore.assignedMemberIds)}. Open details.`} onPress={onPress} style={({ pressed }) => [styles.card, { gap: 8 }, pressed && { backgroundColor: colors.lime }]}>
      <View style={[styles.row, { alignItems: 'flex-start' }]}><Text style={[styles.section, styles.fill]}>{chore.title}</Text><Text style={[styles.muted, status === 'Overdue' && { color: '#9E3329' }]}>{status}</Text></View>
      <Text style={styles.muted}>{name(chore.assignedMemberIds)} · {dueLabel(chore.dueDate)}</Text>
      <Text style={styles.muted}>{repeatLabel(chore)}</Text>
      {chore.repeat?.active && chore.nextTurn ? <Text style={styles.muted}>Next: {name(chore.nextTurn.assignedMemberIds)} · {dueLabel(chore.nextTurn.dueDate)}</Text> : null}
    </Pressable>
    {onComplete ? <Button title={`Mark ${chore.title} done`} secondary loading={busy} disabled={disabled} onPress={onComplete} /> : null}
  </View>;
}
