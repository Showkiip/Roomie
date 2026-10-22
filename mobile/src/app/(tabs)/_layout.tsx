import { View } from 'react-native';
import { Redirect, Tabs } from 'expo-router';
import { Icon } from '../../components/icon';
import { LoadingScreen } from '../../components/ui';
import { useSession } from '../../context/session';

export default function TabLayout() {
  const { session, loading, restoreError } = useSession();
  if (loading) return <LoadingScreen />;
  if (!session || restoreError) return <Redirect href="/" />;
  return <Tabs backBehavior="history" initialRouteName="dashboard" screenOptions={{
    headerShown: false,
    tabBarActiveTintColor: '#405AE6',
    tabBarInactiveTintColor: '#8590A5',
    tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
    tabBarStyle: { minHeight: 76, paddingTop: 9, paddingBottom: 9, backgroundColor: '#FFFFFF', borderTopColor: '#DFE4EE' },
    tabBarHideOnKeyboard: true,
  }}>
    {([
      ['dashboard', 'Home', 'home'],
      ['chores', 'Chores', 'chores'],
      ['shopping', 'Shopping', 'shopping'],
      ['board', 'Board', 'board'],
      ['apartment', 'Apartment', 'apartment'],
    ] as const).map(([name, title, icon]) => <Tabs.Screen key={name} name={name} options={{
      title,
      tabBarIcon: ({ color, focused }) => <View style={{ width: 42, height: 31, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: focused ? '#E4E9FF' : 'transparent' }}><Icon name={icon} color={color} size={22} /></View>,
    }} />)}
    <Tabs.Screen name="personal" options={{ href: null, title: 'Personal expenses' }} />
    <Tabs.Screen name="events" options={{ href: null, title: 'Household plans' }} />
    <Tabs.Screen name="reports" options={{ href: null, title: 'Spending reports' }} />
    <Tabs.Screen name="money" options={{ href: null, title: 'Shared expenses' }} />
  </Tabs>;
}
