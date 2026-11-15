import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import type { Chore } from '../lib/household';
import { dueLabel, localDate } from '../lib/household';
import { repeatLabel } from '../lib/chores';
import { Icon } from './icon';
import { colors, styles } from './ui';

export function HomeSectionCard({ title, icon, value, detail, button, onPress, primary = false, attention = false }: {
  title: string; icon: React.ComponentProps<typeof Icon>['name']; value: string; detail: string; button: string; onPress: () => void; primary?: boolean; attention?: boolean;
}) {
  return <View style={[styles.card, { flexBasis: '47%', flexGrow: 1, padding: 14, gap: 10 }]}>
    <View style={[styles.row, { gap: 8 }]}><View style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: colors.lime, alignItems: 'center', justifyContent: 'center' }}><Icon name={icon} size={20} color={colors.primary} /></View><Text accessibilityRole="header" style={[styles.label, styles.fill]}>{title}</Text></View>
    <Text style={{ color: attention ? '#C62828' : colors.ink, fontSize: 20, fontWeight: '700', letterSpacing: -0.3 }}>{value}</Text>
    <Text style={[styles.muted, { fontSize: 12, lineHeight: 18, flexGrow: 1 }]}>{detail}</Text>
    <Pressable accessibilityRole="button" accessibilityLabel={button} onPress={onPress} style={({ pressed }) => ({ minHeight: 44, borderRadius: 9, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: primary ? colors.primary : colors.lime, opacity: pressed ? 0.75 : 1 })}>
      <Text style={{ fontSize: 13, fontWeight: '700', color: primary ? colors.white : colors.primary, textAlign: 'center' }}>{button}</Text>
    </Pressable>
  </View>;
}

export function HomeStat({ title, value, selected, onPress }: { title: string; value: string; selected: boolean; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={`${title}: ${value}`} accessibilityState={{ selected }} onPress={onPress} style={({ pressed }) => [{ flex: 1, minHeight: 72, alignItems: 'center', justifyContent: 'center', gap: 3, borderBottomWidth: 2, borderBottomColor: selected ? colors.primary : colors.line }, pressed && { backgroundColor: colors.lime }]}>
    <Text style={[styles.number, { fontSize: 25, color: title === 'Overdue' && Number(value) > 0 ? '#C62828' : selected ? colors.primary : colors.ink }]}>{value}</Text><Text style={[styles.muted, selected && { color: colors.primary, fontWeight: '700' }]}>{title}</Text>
  </Pressable>;
}

export function HomeTask({ chore, onOpen, onComplete, disabled, busy }: { chore: Chore; onOpen: () => void; onComplete: () => void; disabled: boolean; busy: boolean }) {
  const overdue = !!chore.dueDate && chore.dueDate < localDate();
  return <View style={[styles.card, styles.row, { padding: 14, gap: 10 }]}>
    <View style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: colors.lime, alignItems: 'center', justifyContent: 'center' }}><Icon name="chores" size={20} color={colors.primary} /></View>
    <Pressable accessibilityRole="button" accessibilityLabel={`Open ${chore.title}`} onPress={onOpen} style={[styles.fill, { minHeight: 44, justifyContent: 'center', gap: 4 }]}>
      <Text style={styles.label}>{chore.title}</Text><Text style={[styles.muted, overdue && { color: '#9E3329' }]}>{overdue ? 'Overdue · ' : ''}{dueLabel(chore.dueDate)}</Text>
      {chore.repeat?.active ? <Text style={[styles.muted, { fontSize: 12 }]}>{repeatLabel(chore)}</Text> : null}
    </Pressable>
    <Pressable accessibilityRole="button" accessibilityLabel={`Mark ${chore.title} done`} accessibilityState={{ disabled, busy }} disabled={disabled} onPress={onComplete} style={[{ minHeight: 44, minWidth: 54, borderRadius: 9, backgroundColor: colors.lime, justifyContent: 'center', alignItems: 'center' }, disabled && styles.disabled]}>
      {busy ? <ActivityIndicator size="small" color={colors.primary} /> : <Text style={[styles.label, { color: colors.primary }]}>Done</Text>}
    </Pressable>
  </View>;
}
