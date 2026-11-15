import { Redirect, Tabs } from 'expo-router';
import { colors, LoadingScreen } from '../../components/ui';
import { useSession } from '../../context/session';

export default function TabLayout() {
  const { session, loading, restoreError } = useSession();
  if (loading) return <LoadingScreen />;
  if (!session || restoreError) return <Redirect href="/" />;
  return <Tabs backBehavior="history" screenOptions={{
    headerShown: false,
    tabBarIcon: () => null,
    tabBarIconStyle: { display: 'none' },
    tabBarActiveTintColor: colors.accent,
    tabBarInactiveTintColor: '#73736E',
    tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
    tabBarStyle: { minHeight: 58, paddingTop: 12, paddingBottom: 12, backgroundColor: '#FFFFFF', borderTopColor: '#E2E2DE' },
    tabBarHideOnKeyboard: true,
  }}>
    {([
      ['dashboard', 'Home'],
      ['chores', 'Chores'],
      ['shopping', 'Shopping'],
      ['receipts', 'Receipts'],
      ['apartment', 'Apartment'],
    ] as const).map(([name, title]) => <Tabs.Screen key={name} name={name} options={{
      title,
      }} />)}
    <Tabs.Screen name="personal" options={{ href: null, title: 'Personal expenses' }} />
    <Tabs.Screen name="events" options={{ href: null, title: 'Household plans' }} />
    <Tabs.Screen name="reports" options={{ href: null, title: 'Spending reports' }} />
    <Tabs.Screen name="money" options={{ href: null, title: 'Shared expenses' }} />
  </Tabs>;
}
