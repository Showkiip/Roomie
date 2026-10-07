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
    tabBarActiveTintColor: '#214C36',
    tabBarInactiveTintColor: '#68766B',
    tabBarActiveBackgroundColor: '#E0EBDF',
    tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
    tabBarStyle: { minHeight: 68, paddingTop: 7, backgroundColor: 'white', borderTopColor: '#E0EBDF' },
    tabBarHideOnKeyboard: true,
  }}>
    {([
      ['dashboard', 'Dashboard', 'home'],
      ['shopping', 'Shopping', 'shopping'],
      ['apartment', 'Apartment', 'apartment'],
    ] as const).map(([name, title, icon]) => <Tabs.Screen key={name} name={name} options={{
      title,
      tabBarIcon: ({ color }) => <Icon name={icon} color={color} size={23} />,
    }} />)}
  </Tabs>;
}
