import { Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import type { Member } from '../lib/api';
import { dueLabel, type UpcomingChore } from '../lib/household';
import { memberLabel } from '../lib/member-label';
import { colors, styles } from './ui';

export function UpcomingChores({ turns, members, selfId }: { turns: UpcomingChore[]; members: Member[]; selfId: string }) {
  if (!turns.length) return null;
  return <View style={{ gap: 10 }}><Text accessibilityRole="header" style={styles.section}>Next repeats</Text>
    {turns.map(turn => <Pressable key={`${turn.seriesId}:${turn.dueDate}`} accessibilityRole="button" accessibilityLabel={`View ${turn.title} on ${turn.dueDate}`} onPress={() => router.push({ pathname: '/calendar', params: { date: turn.dueDate } })} style={({ pressed }) => ({ gap: 5, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.line, backgroundColor: pressed ? colors.lime : 'transparent' })}>
      <View style={[styles.row, { alignItems: 'flex-start' }]}><Text style={[styles.label, styles.fill]}>{turn.title}</Text><Text style={styles.muted}>{dueLabel(turn.dueDate)}</Text></View>
      <Text style={styles.muted}>{turn.assignedMemberIds.map(id => memberLabel(members, id, selfId)).join(' + ')}</Text>
    </Pressable>)}
  </View>;
}
