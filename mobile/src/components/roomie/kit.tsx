import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, TextInput, View, type StyleProp, type TextInputProps, type TextInputInstance, type ViewStyle } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useHousehold } from '../../context/household';
import { subscribeNotificationOpen } from '../../lib/notification-events';
import type { Member } from '../../lib/api';
import { C, font, memberColors } from './theme';
import { T } from './text';
import { Glyph } from './icons';
import { Overlay } from './effects';

export { T } from './text';

// compact: the tighter spacing the prototype uses on Chores, Shopping and Money.
export function Page({ children, center = false, tabs = true, compact = false }: { children: React.ReactNode; center?: boolean; tabs?: boolean; compact?: boolean }) {
  return <SafeAreaView style={s.page} edges={tabs ? ['top', 'left', 'right'] : ['top', 'bottom', 'left', 'right']}>
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      {tabs ? <Refreshable compact={compact}>{children}</Refreshable> : <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={[s.content, center && { flexGrow: 1, justifyContent: 'center', gap: 20 }]}>{children}</ScrollView>}
    </KeyboardAvoidingView>
  </SafeAreaView>;
}

// Pull to refresh, loading and connection errors for the screens backed by the household data.
function Refreshable({ children, compact }: { children: React.ReactNode; compact: boolean }) {
  const { data, error, refresh } = useHousehold();
  const [pulling, setPulling] = useState(false);
  return <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={[s.content, compact && { gap: 12, paddingTop: 12 }]}
    refreshControl={<RefreshControl refreshing={pulling} tintColor={C.blue} onRefresh={() => { setPulling(true); void refresh().finally(() => setPulling(false)); }} />}>
    {error ? <View style={{ gap: 8 }}><ErrorText>{error}</ErrorText><Button title="Retry" kind="ghost" onPress={() => { void refresh(); }} /></View> : null}
    {data ? children : error ? null : <ActivityIndicator color={C.blue} style={{ marginTop: 60 }} />}
  </ScrollView>;
}

export function Title({ children, size = 24 }: { children: React.ReactNode; size?: number }) {
  return <T size={size} weight={700} accessibilityRole="header" style={{ flexShrink: 1 }}>{children}</T>;
}
export function Label({ children }: { children: React.ReactNode }) {
  return <T size={12} weight={700} color={C.muted} style={{ textTransform: 'uppercase', letterSpacing: 0.8 }}>{children}</T>;
}
export function ErrorText({ children }: { children: React.ReactNode }) {
  return <T size={14} weight={600} color={C.red} accessibilityRole="alert">{children}</T>;
}

const kinds = {
  blue: [C.blue, C.white, C.blue], teal: [C.teal, C.white, C.teal], amber: [C.amber, C.ink, C.amber],
  ghost: [C.white, C.ink, C.line], link: ['transparent', C.blue, 'transparent'], danger: ['transparent', C.red, 'transparent'],
} as const;
export function Button({ title, onPress, kind = 'blue', disabled = false, loading = false, style }: { title: string; onPress: () => void; kind?: keyof typeof kinds; disabled?: boolean; loading?: boolean; style?: StyleProp<ViewStyle> }) {
  const [background, color, border] = kinds[kind];
  return <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityState={{ disabled: disabled || loading, busy: loading }} disabled={disabled || loading}
    onPress={() => { Keyboard.dismiss(); onPress(); }}
    style={({ pressed }) => [s.button, { backgroundColor: background, borderColor: border }, (disabled || loading) && { opacity: 0.5 }, pressed && { opacity: 0.8 }, style]}>
    {loading ? <ActivityIndicator size="small" color={color} /> : null}
    <T weight={700} color={color} style={{ textAlign: 'center', flexShrink: 1 }}>{title}</T>
  </Pressable>;
}

export function Input({ label, style, inputRef, ...props }: TextInputProps & { label: string; inputRef?: React.Ref<TextInputInstance> }) {
  return <TextInput ref={inputRef} accessibilityLabel={label} placeholderTextColor="#8A93A0" returnKeyType="done" selectionColor={C.blue} {...props} style={[s.input, style]} />;
}

export function MemberAvatar({ members, id, size = 32 }: { members: Member[]; id: string; size?: number }) {
  const index = members.findIndex(m => m.id === id);
  const [background, color] = memberColors[Math.max(index, 0) % memberColors.length];
  return <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: background, alignItems: 'center', justifyContent: 'center' }}>
    <T size={Math.round(size / 2.6)} weight={700} color={color}>{(members[index]?.displayName ?? '?').slice(0, 1).toUpperCase()}</T>
  </View>;
}

export function List({ children }: { children: React.ReactNode }) {
  return <View style={s.list}>{React.Children.toArray(children).map((child, index) => <View key={index} style={index ? { borderTopWidth: 1, borderTopColor: C.hairline } : undefined}>{child}</View>)}</View>;
}

// `columns` gives every chip the same width, so a short last row matches the rows above it.
export function Chips({ options, value, onChange, disabled = false, tone = 'blue', columns }: { options: { value: string; label: string }[]; value: string; onChange: (value: string) => void; disabled?: boolean; tone?: 'blue' | 'amber'; columns?: number }) {
  const [edge, soft, deep] = tone === 'amber' ? [C.amber, C.amberSoft, C.amberDeep] : [C.blue, C.blueSoft, C.blueDeep];
  return <View style={[{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, columns ? { gap: 0, rowGap: 8, marginHorizontal: -4 } : null]}>{options.map(option => {
    const on = option.value === value;
    const chip = <Pressable key={option.value} accessibilityRole="button" accessibilityLabel={option.label} accessibilityState={{ selected: on, disabled }} aria-selected={on} disabled={disabled} onPress={() => onChange(option.value)}
      style={[s.chip, on && { borderColor: edge, backgroundColor: soft }, disabled && { opacity: 0.5 }]}>
      <T size={14} weight={700} color={on ? deep : C.ink}>{option.label}</T>
    </Pressable>;
    return columns ? <View key={option.value} style={{ width: `${100 / columns}%`, paddingHorizontal: 4 }}>{chip}</View> : chip;
  })}</View>;
}

export function Popup({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  // A tapped notification opens another screen, so the popup gets out of the way.
  useEffect(() => subscribeNotificationOpen(onClose), [onClose]);
  return <Modal transparent visible animationType="slide" onRequestClose={onClose}>
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(31,41,55,0.35)' }}>
      <Pressable accessibilityLabel="Dismiss" onPress={onClose} style={{ flex: 1, minHeight: 40 }} />
      <View style={s.sheet}>
        <View style={{ width: 40, height: 5, borderRadius: 3, backgroundColor: C.line, alignSelf: 'center' }} />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingVertical: 14 }}>
          <T size={19} weight={700} accessibilityRole="header" style={{ flex: 1 }}>{title}</T>
          <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={() => { Keyboard.dismiss(); onClose(); }} style={s.close}><Glyph name="close" size={20} color={C.ink} width={2.5} /></Pressable>
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: Math.max(32, insets.bottom + 20), gap: 14 }}>{children}</ScrollView>
      </View>
    </KeyboardAvoidingView>
    <Overlay />
  </Modal>;
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: C.page },
  content: { padding: 20, paddingTop: 20, paddingBottom: 32, gap: 16, width: '100%', maxWidth: 520, alignSelf: 'center' },
  button: { minHeight: 52, borderRadius: 16, borderWidth: 1, paddingHorizontal: 18, paddingVertical: 12, flexDirection: 'row', gap: 10, alignItems: 'center', justifyContent: 'center' },
  input: { minHeight: 52, borderRadius: 16, borderWidth: 1, borderColor: C.line, backgroundColor: C.white, paddingHorizontal: 16, ...font(500), fontSize: 16, color: C.ink },
  list: { backgroundColor: C.white, borderWidth: 1, borderColor: C.line, borderRadius: 18, overflow: 'hidden' },
  chip: { flexGrow: 1, minWidth: 40, minHeight: 44, paddingHorizontal: 6, borderRadius: 12, borderWidth: 2, borderColor: C.line, backgroundColor: C.white, alignItems: 'center', justifyContent: 'center' },
  sheet: { maxHeight: '90%', width: '100%', maxWidth: 520, alignSelf: 'center', backgroundColor: C.white, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingTop: 12 },
  close: { width: 44, height: 44, borderRadius: 22, backgroundColor: C.soft, alignItems: 'center', justifyContent: 'center' },
});
