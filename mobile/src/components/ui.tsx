import React from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F3F6F1' },
  fill: { flex: 1 },
  content: { padding: 22, paddingTop: 30, gap: 20, paddingBottom: 30 },
  brand: { fontSize: 36, fontWeight: '800', color: '#214C36' },
  title: { fontSize: 24, fontWeight: '700', color: '#214C36' },
  subtitle: { fontSize: 16, color: '#4C6054', lineHeight: 24 },
  body: { fontSize: 16, lineHeight: 25, color: '#405347' },
  label: { fontSize: 14, fontWeight: '600', color: '#405347' },
  muted: { color: '#76736A', fontSize: 13, lineHeight: 20 },
  card: { backgroundColor: 'white', borderRadius: 18, padding: 22, gap: 16 },
  input: { borderWidth: 1, borderColor: '#C6D1C4', borderRadius: 12, padding: 14, fontSize: 16, color: '#214C36', backgroundColor: '#FAFCF9' },
  button: { backgroundColor: '#214C36', padding: 16, borderRadius: 12, alignItems: 'center', minHeight: 50, justifyContent: 'center' },
  secondary: { backgroundColor: '#E0EBDF' },
  disabled: { opacity: 0.6 },
  buttonText: { color: 'white', fontWeight: '700', fontSize: 15 },
  secondaryText: { color: '#214C36' },
  error: { backgroundColor: '#FFF0ED', borderRadius: 10, padding: 12, color: '#9E3329', lineHeight: 22 },
  notice: { backgroundColor: '#E0EBDF', borderRadius: 10, padding: 12, color: '#214C36', lineHeight: 22 },
});

export function Screen({ children, tabs = false }: { children: React.ReactNode; tabs?: boolean }) {
  return <SafeAreaView style={styles.safe} edges={tabs ? ['top', 'left', 'right'] : ['top', 'bottom', 'left', 'right']}>
    <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">{children}</ScrollView>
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
    disabled={loading || disabled} style={[styles.button, secondary && styles.secondary, (loading || disabled) && styles.disabled]}
    onPress={onPress}>
    {loading ? <ActivityIndicator color={secondary ? '#214C36' : 'white'} /> :
      <Text style={[styles.buttonText, secondary && styles.secondaryText]}>{title}</Text>}
  </Pressable>;
}

export function LoadingScreen() {
  return <Screen><View style={styles.card}><ActivityIndicator color="#214C36" /><Text style={styles.body}>Opening your apartment…</Text></View></Screen>;
}

export function Placeholder({ title, description }: { title: string; description: string }) {
  return <Screen tabs><Text style={styles.brand}>Roomie</Text><View style={styles.card}>
    <Text style={styles.title}>{title}</Text><Text style={styles.body}>{description}</Text>
    <Text style={styles.muted}>Coming next. Your apartment is ready.</Text>
  </View></Screen>;
}
