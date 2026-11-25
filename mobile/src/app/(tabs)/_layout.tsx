import { Redirect, Tabs } from 'expo-router';
import { LoadingScreen } from '../../components/ui';
import { Overlay } from '../../components/roomie/effects';
import { TabBar } from '../../components/roomie/tab-bar';
import { HouseholdProvider } from '../../context/household';
import { useSession } from '../../context/session';

export default function TabLayout() {
  const { session, loading, restoreError } = useSession();
  if (loading) return <LoadingScreen />;
  if (!session || restoreError) return <Redirect href="/" />;
  return <HouseholdProvider key={session.member.id}>
    <Tabs backBehavior="history" tabBar={() => <TabBar />} screenOptions={{ headerShown: false }}>
      <Tabs.Screen name="dashboard" options={{ title: 'Home' }} />
      <Tabs.Screen name="chores" options={{ title: 'Chores' }} />
      <Tabs.Screen name="shopping" options={{ title: 'Shopping' }} />
      <Tabs.Screen name="money" options={{ title: 'Money' }} />
      {/* Detailed tools, opened from the apartment popup. */}
      <Tabs.Screen name="all-chores" options={{ title: 'Repeating chores' }} />
      <Tabs.Screen name="all-shopping" options={{ title: 'Shopping lists' }} />
      <Tabs.Screen name="receipts" options={{ title: 'Receipts' }} />
      <Tabs.Screen name="expenses" options={{ title: 'Shared expenses' }} />
      <Tabs.Screen name="apartment" options={{ title: 'Apartment' }} />
      <Tabs.Screen name="personal" options={{ title: 'Personal expenses' }} />
      <Tabs.Screen name="events" options={{ title: 'Household plans' }} />
      <Tabs.Screen name="reports" options={{ title: 'Spending reports' }} />
    </Tabs>
    <Overlay />
  </HouseholdProvider>;
}
