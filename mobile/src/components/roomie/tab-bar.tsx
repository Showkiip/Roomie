import { router, usePathname } from 'expo-router';
import { Keyboard, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C } from './theme';
import { T } from './text';
import { Glyph } from './icons';

const tabs = [
  { path: '/dashboard', label: 'Home', icon: 'home', color: C.ink, pill: C.hairline },
  { path: '/chores', label: 'Chores', icon: 'chores', color: C.blueDeep, pill: C.blueSoft },
  { path: '/shopping', label: 'Shopping', icon: 'shopping', color: C.amberDeep, pill: C.amberSoft },
  { path: '/money', label: 'Money', icon: 'money', color: C.tealDeep, pill: C.tealSoft },
] as const;

export function TabBar() {
  const path = usePathname();
  const insets = useSafeAreaInsets();
  return <View accessibilityRole="tablist" style={{ flexDirection: 'row', paddingTop: 8, paddingHorizontal: 8, paddingBottom: Math.max(insets.bottom, 10), backgroundColor: C.white, borderTopWidth: 1, borderTopColor: C.line }}>
    {tabs.map(tab => {
      const on = path === tab.path;
      return <Pressable key={tab.path} accessibilityRole="tab" accessibilityLabel={tab.label} accessibilityState={{ selected: on }} aria-selected={on}
        onPress={() => { Keyboard.dismiss(); router.navigate(`/(tabs)${tab.path}`); }} style={{ flex: 1, alignItems: 'center', gap: 4, paddingVertical: 4 }}>
        <View style={{ width: 56, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? tab.pill : 'transparent' }}><Glyph name={tab.icon} color={on ? tab.color : C.muted} /></View>
        <T size={12} weight={on ? 700 : 600} color={on ? tab.color : C.muted}>{tab.label}</T>
      </Pressable>;
    })}
  </View>;
}
