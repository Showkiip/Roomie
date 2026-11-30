import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SessionProvider } from '../context/session';
import { ReminderProvider } from '../context/reminders';
import { C } from '../components/roomie/theme';

// Text uses the phone's own font (see theme.ts), so there is nothing to load first.
export default function RootLayout() {
  return <SessionProvider><ReminderProvider>
    <StatusBar style="dark" />
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: C.page } }} />
  </ReminderProvider></SessionProvider>;
}
