import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import type { Chore } from '../lib/household';
import { dueLabel, localDate } from '../lib/household';
import { choreIcon } from '../lib/chores';
import { colors, styles } from './ui';
import { Icon } from './icon';

type IconName = React.ComponentProps<typeof Icon>['name'];

export function HomeStat({ title, value, detail, icon, tone = 'plain', onPress, accessibleValue }: {
  title: string; value: string; detail: string; icon: IconName;
  tone?: 'plain' | 'blue' | 'orange'; onPress: () => void; accessibleValue?: string;
}) {
  const accent = tone === 'orange' ? '#A54E35' : colors.primary;
  return <Pressable accessibilityRole="button" accessibilityLabel={`${title}: ${accessibleValue ?? value}. ${detail}`}
    onPress={onPress} style={({ pressed }) => [card.stat, tone === 'blue' && { backgroundColor: '#EEF1FF', borderColor: '#DBE2FF' }, tone === 'orange' && { backgroundColor: '#FFF4EB', borderColor: '#F5DFCE' }, pressed && { opacity: 0.75 }]}>
    <View style={[styles.row, { gap: 6 }]}><Icon name={icon} size={18} color={accent} /><Text style={[styles.label, styles.fill, { fontSize: 12 }]}>{title}</Text><Icon name="arrow" size={13} color={colors.muted} /></View>
    <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={[card.value, value.length > 5 && { fontSize: value.length > 10 ? 12 : value.length > 7 ? 16 : 23 }, tone === 'orange' && { color: accent }]}>{value}</Text>
    <Text style={[styles.muted, { fontSize: 12 }]}>{detail}</Text>
  </Pressable>;
}

export function HomeTask({ chore, onOpen, onComplete, disabled, busy }: {
  chore: Chore; onOpen: () => void; onComplete: () => void; disabled: boolean; busy: boolean;
}) {
  const overdue = !!chore.dueDate && chore.dueDate < localDate();
  return <View style={[styles.card, { padding: 14, gap: 10 }]}>
    <View style={[styles.row, { gap: 10 }]}>
      <View style={[card.taskIcon, { backgroundColor: overdue ? '#FFF0E4' : colors.lime }]}><Icon name={choreIcon(chore.title)} color={overdue ? '#A54E35' : colors.primary} size={21} /></View>
      <Pressable accessibilityRole="button" accessibilityLabel={`Open ${chore.title}`} onPress={onOpen} style={[styles.fill, { minHeight: 44, justifyContent: 'center', gap: 4 }]}>
        <Text style={styles.label}>{chore.title}</Text>
        <Text style={[styles.muted, { fontSize: 12 }, overdue && { color: '#A54E35' }]}>{overdue ? 'Overdue · ' : ''}{chore.dueDate ? dueLabel(chore.dueDate) : 'No due date'}{chore.assignedMemberIds.length > 1 ? ' · Shared task' : ''}</Text>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={`Mark ${chore.title} done`} accessibilityState={{ disabled, busy }} disabled={disabled} onPress={onComplete}
        style={({ pressed }) => [card.complete, disabled && styles.disabled, pressed && { backgroundColor: '#DCE5FF' }]}>
        {busy ? <ActivityIndicator size="small" color={colors.primary} /> : <Icon name="check" size={21} />}
        <Text style={{ color: colors.primary, fontSize: 11, fontWeight: '700' }}>Done</Text>
      </Pressable>
    </View>
  </View>;
}

export function HomeAction({ title, icon, onPress, disabled = false }: { title: string; icon: IconName; onPress: () => void; disabled?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [card.action, disabled && styles.disabled, pressed && { backgroundColor: colors.lime }]}>
    <Icon name={icon} size={22} /><Text style={{ color: colors.ink, fontSize: 12, fontWeight: '600', textAlign: 'center' }}>{title}</Text>
  </Pressable>;
}

const card = StyleSheet.create({
  stat: { flex: 1, backgroundColor: 'white', borderWidth: 1, borderColor: colors.line, borderRadius: 20, padding: 16, gap: 7 },
  value: { fontSize: 32, fontWeight: '800', letterSpacing: -1, color: colors.ink },
  taskIcon: { width: 40, height: 40, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  complete: { minWidth: 48, minHeight: 52, borderRadius: 14, alignItems: 'center', justifyContent: 'center', gap: 2, backgroundColor: colors.lime },
  action: { flex: 1, minHeight: 88, paddingHorizontal: 4, paddingVertical: 14, gap: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: 'white', borderWidth: 1, borderColor: colors.line, borderRadius: 18 },
});
