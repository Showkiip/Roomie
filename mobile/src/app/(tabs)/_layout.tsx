import { Redirect, Tabs } from 'expo-router';
import { Icon } from '../../components/icon';
import { LoadingScreen } from '../../components/ui';
import { useSession } from '../../context/session';

export default function TabLayout() {
  const { session, loading, restoreError } = useSession();
  if (loading) return <LoadingScreen />;
  if (!session || restoreError) return <Redirect href="/" />;
  return <Tabs initialRouteName="dashboard" screenOptions={{
    headerShown: false,
    tabBarActiveTintColor: '#225648',
    tabBarInactiveTintColor: '#79847C',
    tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
    tabBarStyle: { minHeight: 76, paddingTop: 9, paddingBottom: 9, backgroundColor: '#FFFFFF', borderTopColor: '#E4E7DE' },
    tabBarHideOnKeyboard: true,
  }}>
    {([
      ['dashboard', 'Home', 'home'],
      ['shopping', 'Shopping', 'shopping'],
      ['chores', 'Chores', 'chores'],
      ['money', 'Money', 'money'],
      ['apartment', 'Apartment', 'apartment'],
    ] as const).map(([name, title, icon]) => <Tabs.Screen key={name} name={name} options={{
      title,
      tabBarIcon: ({ color }) => <Icon name={icon} color={color} size={23} />,
    }} />)}
  </Tabs>;
}
