import { Pressable, Text, View } from 'react-native';
import type { Member } from '../lib/api';
import type { Chore } from '../lib/household';
import { dueLabel, localDate } from '../lib/household';
import { choreFrequency, chorePlanRows, choreStatus, hasChoreCover } from '../lib/chores';
import { memberLabel } from '../lib/member-label';
import { colors, styles } from './ui';

export function ChoreTable({ chores, members, memberId, onOpen, onEdit, disabled = false }: { chores: Chore[]; members: Member[]; memberId: string; onOpen: (id: string) => void; onEdit: (id: string) => void; disabled?: boolean }) {
  const rows = chorePlanRows(chores);
  const name = (ids: string[]) => ids.map(id => memberLabel(members, id, memberId)).join(' + ') || 'Anyone';
  return <View style={{ gap: 20 }}>
    <Text accessibilityRole="header" style={styles.section}>Assigned chores</Text>
    {['Daily', 'Weekly', 'Every 2 weeks', 'Monthly', 'One time', 'Stopped'].map(frequency => {
      const group = rows.filter(({ chore }) => choreFrequency(chore) === frequency);
      if (!group.length) return null;
      return <View key={frequency} style={{ gap: 4 }}>
        <View style={styles.row}><Text accessibilityRole="header" style={[styles.label, styles.fill, { color: colors.primary }]}>{frequency}</Text><Text style={styles.muted}>{group.length}</Text></View>
        {group.map(({ chore, openTurns }) => {
          const title = chore.repeat?.active ? chore.repeat.title : chore.title;
          const status = choreStatus(chore, localDate());
          return <View key={chore.repeat?.id ?? chore.id} style={{ paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.line, gap: 4 }}>
            <View style={[styles.row, { alignItems: 'flex-start' }]}>
              <Pressable accessibilityRole="button" accessibilityLabel={`${title}. ${frequency}. Assigned: ${name(chore.assignedMemberIds)}. ${status}. Open chore details.`} onPress={() => onOpen(chore.id)} style={[styles.fill, { minHeight: 44, justifyContent: 'center', gap: 4 }]}>
                <Text style={styles.label}>{title}</Text>
                <Text style={styles.muted}>{name(chore.assignedMemberIds)}</Text>
              </Pressable>
              {chore.createdBy === memberId ? <Pressable accessibilityRole="button" accessibilityLabel={`Change ${title}`} disabled={disabled} accessibilityState={{ disabled }} onPress={() => onEdit(chore.id)} style={[{ minHeight: 44, paddingHorizontal: 8, justifyContent: 'center' }, disabled && styles.disabled]}><Text style={[styles.label, { color: colors.primary }]}>Change</Text></Pressable> : null}
            </View>
            <Text style={[styles.muted, status === 'Overdue' && { color: '#C62828' }]}>{status === 'Today' ? 'Due today' : `${status} · ${dueLabel(chore.dueDate)}`}</Text>
            {chore.repeat?.active && chore.repeat.nextDueDate ? <Text style={styles.muted}>Next scheduled: {dueLabel(chore.repeat.nextDueDate)}</Text> : null}
            {hasChoreCover(chore) ? <Text style={styles.muted}>Cover for {name(chore.regularMemberIds)}</Text> : null}
            {openTurns > 1 ? <Text style={styles.muted}>{openTurns} unfinished turns</Text> : null}
          </View>;
        })}
      </View>;
    })}
  </View>;
}
