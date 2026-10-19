import { Pressable, Switch, Text, View } from 'react-native';
import { colors,styles } from './ui';
import { useReminders } from '../context/reminders';
import { dueLabel } from '../lib/household';

export function ReminderSettings({ choresOnly = false }: { choresOnly?: boolean }){
  const {preferences,ready,supported,feed,error,busy,update}=useReminders();
  return <View style={styles.card}><Text style={styles.section}>A little help remembering</Text><Text style={styles.muted}>Get a reminder before your turn, gentle follow-ups for unfinished chores, and reminders from your roommates.</Text>
    {([['chores','Chore reminders'],...(!choresOnly ? [['receipts','Receipt reminders']] : [])] as [keyof Pick<typeof preferences,'chores'|'receipts'>,string][]).map(([key,label])=><View key={key} style={styles.row}><Text style={[styles.label,styles.fill]}>{label}</Text><Switch accessibilityLabel={label} value={preferences[key]} disabled={!ready || busy || !supported} onValueChange={value=>{void update({[key]:value});}} trackColor={{false:'#DDE3EE',true:colors.green}} /></View>)}
    <Text style={styles.label}>Preferred reminder time</Text><View style={styles.chips}>{([[8,'8 am'],[18,'6 pm']] as const).map(([hour,label])=><Pressable key={hour} accessibilityRole="button" accessibilityState={{selected:preferences.hour===hour}} disabled={!ready || busy || !supported} onPress={()=>{void update({hour});}} style={[styles.chip,preferences.hour===hour && styles.selectedChip]}><Text style={styles.chipText}>{label}</Text></Pressable>)}</View>
    <Text style={styles.muted}>{supported ? 'Known reminders are scheduled on this device. Open Roomie to sync changes made by roommates. New receipt alerts are checked while the app is open.' : 'Device notifications are available in the Android/iOS app. Your upcoming tasks are still listed here.'}</Text>
    {feed?.chores.slice(0,4).map(chore=><View key={chore.key} style={styles.row}><Text style={[styles.label,styles.fill]}>{chore.title}</Text><Text style={styles.muted}>{dueLabel(chore.dueDate)}</Text></View>)}
    {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}
  </View>;
}
