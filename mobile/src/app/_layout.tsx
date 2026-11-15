import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SessionProvider } from '../context/session';
import { ReminderProvider } from '../context/reminders';

export default function RootLayout() {
  return <SessionProvider><ReminderProvider>
    <StatusBar style="dark" />
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: '#F8F9FA' } }} />
  </ReminderProvider></SessionProvider>;
}
