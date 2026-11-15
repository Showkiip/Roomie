import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View, type StyleProp, type ViewStyle, type TextInputProps, type TextInputInstance } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon } from './icon';
import type { Member } from '../lib/api';
import { memberLabel } from '../lib/member-label';
import { subscribeNotificationOpen } from '../lib/notification-events';

export const colors = { primary: '#1A73E8', accent: '#4A90D9', navy: '#1A73E8', ink: '#202124', green: '#1A73E8', muted: '#5F6368', cream: '#F8F9FA', line: '#DDE5EE', lime: '#EAF2FC', peach: '#F1F5FB', lilac: '#F1F5FB', white: '#FFFFFF' };

export const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.cream },
  fill: { flex: 1 },
  content: { padding: 20, paddingTop: 22, gap: 18, paddingBottom: 32, width: '100%', maxWidth: 600, alignSelf: 'center' },
  brand: { fontSize: 28, fontWeight: '800', color: colors.ink, letterSpacing: -1 },
  title: { fontSize: 23, fontWeight: '700', color: colors.ink, letterSpacing: -0.5 },
  subtitle: { fontSize: 16, color: '#666666', lineHeight: 24 },
  body: { fontSize: 16, lineHeight: 25, color: '#343434' },
  label: { fontSize: 14, fontWeight: '600', color: '#343434' },
  muted: { color: '#6B6B6B', fontSize: 13, lineHeight: 20 },
  card: { backgroundColor: 'white', borderRadius: 14, padding: 16, gap: 14, borderWidth: 1, borderColor: colors.line },
  input: { borderWidth: 1, borderColor: colors.line, borderRadius: 14, minHeight: 54, paddingHorizontal: 15, paddingVertical: 14, fontSize: 16, color: colors.ink, backgroundColor: '#FFFFFF' },
  button: { backgroundColor: colors.primary, paddingHorizontal: 18, paddingVertical: 15, borderRadius: 10, alignItems: 'center', minHeight: 52, justifyContent: 'center', flexDirection: 'row', gap: 10 },
  secondary: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.accent },
  disabled: { opacity: 0.45 },
  buttonText: { color: colors.white, fontWeight: '700', fontSize: 15 },
  secondaryText: { color: colors.primary },
  error: { backgroundColor: '#FFF0ED', borderRadius: 10, padding: 12, color: '#9E3329', lineHeight: 22 },
  notice: { backgroundColor: colors.lime, borderRadius: 12, padding: 12, color: colors.ink, lineHeight: 22 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  eyebrow: { fontSize: 11, fontWeight: '700', letterSpacing: 1.1, color: colors.muted, textTransform: 'uppercase' },
  section: { fontSize: 18, fontWeight: '700', color: colors.ink, letterSpacing: -0.3 },
  rule: { height: 1, backgroundColor: colors.line },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 44, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 12, backgroundColor: '#FFFFFF', justifyContent: 'center', borderWidth: 1, borderColor: colors.line },
  selectedChip: { backgroundColor: colors.lime, borderColor: colors.accent },
  chipText: { color: colors.ink, fontSize: 13, fontWeight: '600' },
  number: { fontSize: 36, fontWeight: '800', color: colors.ink, letterSpacing: -1.2 },
});

export function Screen({ children, tabs = false, refreshing = false, onRefresh, contentStyle }: {
  children: React.ReactNode;
  tabs?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  contentStyle?: StyleProp<ViewStyle>;
}) {
  return <SafeAreaView style={styles.safe} edges={tabs ? ['top', 'left', 'right'] : ['top', 'bottom', 'left', 'right']}>
    <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView showsVerticalScrollIndicator={false} keyboardDismissMode="on-drag" contentContainerStyle={[styles.content, contentStyle]} keyboardShouldPersistTaps="handled"
        refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} /> : undefined}>
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  </SafeAreaView>;
}

export function Button({ title, onPress, loading = false, secondary = false, disabled = false }: {
  title: string;
  onPress: () => void;
  loading?: boolean;
  secondary?: boolean;
  disabled?: boolean;
}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={title}
    accessibilityState={{ disabled: loading || disabled, busy: loading }}
    disabled={loading || disabled} style={({ pressed }) => [styles.button, secondary && styles.secondary, (loading || disabled) && styles.disabled, pressed && !loading && !disabled && { opacity: 0.85, transform: [{ scale: 0.99 }] }]}
    onPress={() => { Keyboard.dismiss(); onPress(); }}>
    {loading ? <ActivityIndicator size="small" color={secondary ? colors.primary : colors.white} /> : null}
    <Text style={[styles.buttonText, secondary && styles.secondaryText, { flexShrink: 1, textAlign: 'center' }]}>{title}</Text>
  </Pressable>;
}

export function LoadingScreen() {
  return <Screen><View style={styles.card}><ActivityIndicator color={colors.accent} /><Text style={styles.body}>Loading…</Text></View></Screen>;
}

export function Avatar({ name, id = name, size = 38 }: { name: string; id?: string; size?: number }) {
  const index = [...id].reduce((sum, c) => sum + c.charCodeAt(0), 0) % 3;
  return <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: [colors.lime, colors.peach, colors.lilac][index], alignItems: 'center', justifyContent: 'center' }}>
    <Text style={{ color: colors.ink, fontWeight: '700', fontSize: size * 0.38 }}>{name.trim().slice(0, 1).toUpperCase()}</Text>
  </View>;
}

export function Header({ title, subtitle, apartment, right, onBack, backDisabled = false }: { title: string; subtitle?: string; apartment?: string; right?: React.ReactNode; onBack?: () => void; backDisabled?: boolean }) {
  return <View style={styles.row}>
    {onBack ? <IconButton icon="back" label="Back" disabled={backDisabled} onPress={onBack} /> : null}
    <View style={styles.fill}>
      {apartment ? <Text style={[styles.eyebrow, { marginBottom: 5 }]} numberOfLines={1}>{apartment}</Text> : null}
      <Text accessibilityRole="header" style={styles.brand}>{title}</Text>
      {subtitle ? <Text style={[styles.muted, { marginTop: 4 }]}>{subtitle}</Text> : null}
    </View>{right}
  </View>;
}

export function IconButton({ icon, label, onPress, disabled = false }: { icon: React.ComponentProps<typeof Icon>['name']; label: string; onPress: () => void; disabled?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled} onPress={() => { Keyboard.dismiss(); onPress(); }}
    style={({ pressed }) => ({ width: 46, height: 46, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line, opacity: disabled ? 0.4 : pressed ? 0.7 : 1 })}>
    <Icon name={icon} color={colors.green} />
  </Pressable>;
}

export function Field({ label, error, hint, onFocus, onBlur, style, inputRef, ...props }: TextInputProps & { label: string; error?: string; hint?: string; inputRef?: React.Ref<TextInputInstance> }) {
  const [focused, setFocused] = useState(false);
  return <View style={{ gap: 7 }}><Text style={styles.label}>{label}</Text>
    <TextInput ref={inputRef} placeholderTextColor="#92928E" accessibilityLabel={label} selectionColor={colors.accent}
      returnKeyType={props.multiline ? 'default' : 'done'}
      onFocus={event => { setFocused(true); onFocus?.(event); }}
      onBlur={event => { setFocused(false); onBlur?.(event); }}
      {...props} style={[styles.input, props.multiline && { minHeight: 100, textAlignVertical: 'top' }, props.editable === false && { backgroundColor: '#F0F0ED' }, focused && { borderColor: colors.accent, backgroundColor: colors.white }, error && { borderColor: '#C94F4F' }, style]} />
    {error ? <Text style={{ color: '#A23C3C', fontSize: 12 }} accessibilityRole="alert">{error}</Text> : hint ? <Text style={styles.muted}>{hint}</Text> : null}
  </View>;
}

export function ActionCard({ title, detail, onPress, disabled = false }: { title: string; detail?: string; icon: React.ComponentProps<typeof Icon>['name']; onPress: () => void; disabled?: boolean; tint?: string }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityState={{ disabled }} disabled={disabled} onPress={() => { Keyboard.dismiss(); onPress(); }}
    style={({ pressed }) => [styles.card, styles.row, { gap: 14, padding: 16 }, pressed && { borderColor: colors.primary, backgroundColor: '#FAFAF8' }, disabled && styles.disabled]}>
    <View style={styles.fill}><Text style={styles.label}>{title}</Text>{detail ? <Text style={[styles.muted, { marginTop: 3 }]}>{detail}</Text> : null}</View>
    <Icon name="arrow" size={18} color={colors.muted} />
  </Pressable>;
}

export function MemberPicker({ members, selected, onSelect, disabled = false, multiple = false, unassigned = false }: {
  members: Member[]; selected: string[]; onSelect: (id: string | null) => void; disabled?: boolean; multiple?: boolean; unassigned?: boolean;
}) {
  return <View style={styles.chips}>
    {unassigned ? <Pressable accessibilityRole="button" accessibilityState={{ selected: !selected.length }} disabled={disabled} onPress={() => onSelect(null)} style={[styles.chip, !selected.length && styles.selectedChip]}><Text style={styles.chipText}>Anyone</Text></Pressable> : null}
    {members.map(m => <Pressable key={m.id} accessibilityRole={multiple ? 'checkbox' : 'button'} accessibilityLabel={memberLabel(members, m.id)}
      accessibilityState={{ selected: selected.includes(m.id), checked: selected.includes(m.id), disabled }} aria-checked={multiple ? selected.includes(m.id) : undefined} aria-selected={!multiple ? selected.includes(m.id) : undefined} aria-disabled={disabled} disabled={disabled}
      onPress={() => onSelect(m.id)} style={[styles.chip, selected.includes(m.id) && styles.selectedChip, { flexDirection: 'row', alignItems: 'center', gap: 7 }]}>
      <Text style={styles.chipText}>{multiple && selected.includes(m.id) ? '✓ ' : ''}{memberLabel(members, m.id)}</Text>
    </Pressable>)}
  </View>;
}

export function Sheet({ title, children, onClose, onBack, busy = false }: { title: string; children: React.ReactNode; onClose: () => void; onBack?: () => void; busy?: boolean }) {
  const insets = useSafeAreaInsets();
  const notificationTap = useRef(false);
  useEffect(() => {
    if (notificationTap.current && !busy) { notificationTap.current = false; Keyboard.dismiss(); onClose(); }
    return subscribeNotificationOpen(() => {
      if (busy) { notificationTap.current = true; return; }
      Keyboard.dismiss(); onClose();
    });
  }, [busy, onClose]);
  return <Modal transparent animationType="slide" visible onRequestClose={() => { if (!busy) { Keyboard.dismiss(); (onBack ?? onClose)(); } }}>
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: '#00000055', justifyContent: 'flex-end' }}>
      <View style={{ backgroundColor: colors.cream, borderTopLeftRadius: 16, borderTopRightRadius: 16, maxHeight: '94%', width: '100%', maxWidth: 600, alignSelf: 'center', paddingTop: 12 }}>
        <View style={{ width: 36, height: 4, borderRadius: 2, backgroundColor: '#D2D2CE', alignSelf: 'center', marginBottom: 12 }} />
        <View style={[styles.row, { paddingHorizontal: 20, paddingBottom: 16 }]}>{onBack ? <IconButton icon="back" label="Back" disabled={busy} onPress={onBack} /> : null}<Text accessibilityRole="header" style={[styles.title, styles.fill]}>{title}</Text><IconButton icon="close" label="Close form" disabled={busy} onPress={onClose} /></View>
        <ScrollView showsVerticalScrollIndicator={false} keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, paddingTop: 0, paddingBottom: Math.max(36, insets.bottom + 24), gap: 18 }}>{children}</ScrollView>
      </View>
    </KeyboardAvoidingView>
  </Modal>;
}

export function Empty({ title, body }: { icon: React.ComponentProps<typeof Icon>['name']; title: string; body?: string }) {
  return <View style={{ alignItems: 'center', gap: 10, paddingVertical: 24, paddingHorizontal: 15 }}>
    <Text style={[styles.section, { textAlign: 'center' }]}>{title}</Text>{body ? <Text style={[styles.muted, { textAlign: 'center' }]}>{body}</Text> : null}
  </View>;
}

export function Progress({ value, total, label }: { value: number; total: number; label: string }) {
  return <View accessibilityRole="progressbar" accessibilityLabel={label} accessibilityValue={{ min: 0, max: total, now: Math.min(value, total) }}
    style={{ height: 8, backgroundColor: '#E6E6E2', borderRadius: 4, overflow: 'hidden' }}>
    <View style={{ height: 8, width: `${Math.min(100, total ? value / total * 100 : 0)}%`, backgroundColor: colors.green, borderRadius: 4 }} />
  </View>;
}
