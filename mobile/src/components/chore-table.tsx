import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import type { Member } from '../lib/api';
import type { Chore } from '../lib/household';
import { dueLabel, localDate } from '../lib/household';
import { chorePlanRows, choreStatus, hasChoreCover, repeatLabel } from '../lib/chores';
import { colors, styles } from './ui';

export function ChoreTable({ chores, members, onOpen }: { chores: Chore[]; members: Member[]; onOpen: (id: string) => void }) {
  const [tableWidth, setTableWidth] = useState(340);
  const choreWidth = Math.floor((tableWidth - 122) * 0.55);
  const roommateWidth = tableWidth - 122 - choreWidth;
  const name = (ids: string[]) => ids.map(id => members.find(m => m.id === id)?.displayName ?? 'Roommate').join(' + ') || 'Anyone';
  const rows = chorePlanRows(chores);
  return <View style={{ gap: 10 }}>
    <Text style={styles.section}>Household chore table</Text>
    <Text style={styles.muted}>One row per chore, including completed work. Tap a row to finish, comment or arrange cover.</Text>
    <View onLayout={event => setTableWidth(Math.max(340, Math.floor(event.nativeEvent.layout.width) - 2))} style={{ borderWidth: 1, borderColor: colors.line, borderRadius: 18, overflow: 'hidden', backgroundColor: 'white' }}>
      <ScrollView horizontal showsHorizontalScrollIndicator contentContainerStyle={{ flexGrow: 1 }}>
        <View style={{ width: tableWidth }}>
          <View style={{ flexDirection: 'row', backgroundColor: colors.navy, padding: 12, gap: 10 }}>
            <Text style={[styles.label, { width: choreWidth, color: 'white' }]}>Chore & schedule</Text>
            <Text style={[styles.label, { width: roommateWidth, color: 'white' }]}>Doing this turn</Text>
            <Text style={[styles.label, { width: 78, color: 'white' }]}>Status & next</Text>
          </View>
          {rows.map(({ chore, openTurns }, index) => {
            const covered = hasChoreCover(chore);
            const regular = chore.regularMemberIds;
            const status = choreStatus(chore, localDate());
            const title = chore.repeat?.active ? chore.repeat.title : chore.title;
            return <Pressable key={chore.repeat?.id ?? chore.id} accessibilityRole="button" accessibilityLabel={`${title}. Doing this turn: ${name(chore.assignedMemberIds)}. ${covered ? `Covered by ${name(chore.assignedMemberIds)}. ` : ''}${status}. Open chore details.`} onPress={() => onOpen(chore.id)} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'flex-start', padding: 12, gap: 10, borderTopWidth: index ? 1 : 0, borderColor: colors.line, backgroundColor: pressed ? '#E9EDFF' : index % 2 ? '#F7F8FC' : 'white' })}>
              <View style={{ width: choreWidth, gap: 6 }}><Text style={styles.label}>{title}</Text><Text style={styles.muted}>{repeatLabel(chore)} · {chore.points}pt</Text>{openTurns > 1 ? <Text style={{ color: '#A2482E', fontSize: 12 }}>{openTurns} unfinished turns</Text> : null}</View>
              <View style={{ width: roommateWidth, gap: 6 }}><Text style={styles.body}>{name(chore.assignedMemberIds)}</Text>{covered ? <><Text style={{ color: colors.primary, fontSize: 12, fontWeight: '700' }}>Cover for {name(regular)}</Text><Text style={styles.muted}>{chore.assignmentReason}</Text></> : chore.repeat?.assignmentMode === 'rotate' ? <Text style={styles.muted}>{chore.repeat.rotationMemberIds.length>1 ? `${chore.repeat.rotationMemberIds.length} roommates rotate` : '1 roommate selected'}</Text> : null}</View>
              <View style={{ width: 78, gap: 6 }}><Text style={{ fontSize: 14, fontWeight: '700', color: chore.completed ? colors.primary : status === 'Overdue' ? '#A2482E' : colors.ink }}>{chore.completed ? '✓ Done' : status}</Text><Text style={styles.muted}>{dueLabel(chore.dueDate)}</Text><Text style={{ color: colors.primary, fontSize: 12 }}>View details ›</Text>{chore.nextTurn ? <Text style={styles.muted}>Next: {name(chore.nextTurn.assignedMemberIds)} · {dueLabel(chore.nextTurn.dueDate)}</Text> : null}</View>
            </Pressable>;
          })}
        </View>
      </ScrollView>
    </View>
  </View>;
}
