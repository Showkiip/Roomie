import { Redirect, Tabs } from 'expo-router';
import { Text } from 'react-native';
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
    tabBarLabelStyle: { fontSize: 10, fontWeight: '600' },
    tabBarStyle: { minHeight: 64, paddingTop: 5, backgroundColor: 'white', borderTopColor: '#E0EBDF' },
    tabBarHideOnKeyboard: true,
  }}>
    {[
      ['dashboard', 'Dashboard', '⌂'],
      ['money', 'Money', '¤'],
      ['shopping', 'Shopping', '≡'],
      ['chores', 'Chores', '✓'],
      ['apartment', 'Apartment', '♧'],
    ].map(([name, title, icon]) => <Tabs.Screen key={name} name={name} options={{
      title,
      tabBarIcon: ({ color }) => <Text style={{ color, fontSize: 23 }} accessibilityElementsHidden>{icon}</Text>,
    }} />)}
  </Tabs>;
}
