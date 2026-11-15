import type { ReminderFeed } from './household';

export function validReminderDate(value: unknown): string | undefined {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000-')) return undefined;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value ? value : undefined;
}

export function reminderDestination(route: unknown, date?: unknown): '/notifications' | '/(tabs)/chores' | '/(tabs)/receipts' | { pathname: '/calendar'; params?: { date: string } } | null {
  if (route === '/calendar') {
    const day = validReminderDate(date);
    return day ? { pathname: '/calendar', params: { date: day } } : { pathname: '/calendar' };
  }
  if (route === '/(tabs)/chores') return '/(tabs)/chores';
  if (route === '/notifications') return '/notifications';
  if (route === '/(tabs)/receipts' || route === '/(tabs)/money') return '/(tabs)/receipts';
  return null;
}

export type ReminderPreferences = { chores: boolean; receipts: boolean; hour: number };
export type PlannedReminder = { key: string; kind: 'chore' | 'receipt' | 'nudge'; title: string; body: string; at: number; route: '/calendar' | '/(tabs)/chores' | '/(tabs)/receipts'; date?: string };
export type ReminderRecord = {key:string;at:number};
export const defaultPreferences: ReminderPreferences = {chores:false,receipts:false,hour:18};
export function eligibleReminders(plans:PlannedReminder[],previous:ReminderRecord[],scheduledKeys:Set<string>,now=Date.now()){
  const delivered=new Set(previous.filter(record=>record.at<=now && !scheduledKeys.has(record.key)).map(record=>record.key));
  return plans.filter(plan=>!delivered.has(plan.key));
}

export function planReminders(feed: ReminderFeed,preferences: ReminderPreferences,now = new Date()): PlannedReminder[] {
  const planned: PlannedReminder[]=[];
  if(preferences.chores)for(const chore of feed.chores){
    if (!validReminderDate(chore.dueDate)) continue;
    const due = new Date(`${chore.dueDate}T12:00:00`);
    due.setHours(preferences.hour, 0, 0, 0);
    const before = new Date(due);
    before.setDate(before.getDate() - 1);
    if (before.getTime() > now.getTime()) planned.push({ key: `chore:${chore.key}`, kind: 'chore', title: 'Your turn tomorrow', body: chore.title, at: before.getTime(), route: '/calendar', date: chore.dueDate });
    if (due.getTime() > now.getTime()) planned.push({ key: `due:${chore.key}`, kind: 'chore', title: 'Your turn today', body: chore.title, at: due.getTime(), route: '/calendar', date: chore.dueDate });
    // Schedule three future follow-ups. Completed/reassigned/deleted chores are
    // removed by reconciliation after the next foreground sync.
    const followup=new Date(`${chore.dueDate}T12:00:00`);
    followup.setDate(followup.getDate()+1);followup.setHours(preferences.hour,0,0,0);
    if(followup.getTime()<=now.getTime()){
      followup.setFullYear(now.getFullYear(),now.getMonth(),now.getDate());
      if(followup.getTime()<=now.getTime())followup.setDate(followup.getDate()+1);
    }
    for(let i=0;i<3;i++){
      const day=`${followup.getFullYear()}-${String(followup.getMonth()+1).padStart(2,'0')}-${String(followup.getDate()).padStart(2,'0')}`;
      planned.push({key:`followup:${chore.key}:${day}`,kind:'chore',title:'Overdue chore',body:chore.title,at:followup.getTime(),route:'/calendar',date:chore.dueDate});
      followup.setDate(followup.getDate()+1);
    }
  }
  if(preferences.chores)for(const nudge of feed.nudges ?? [])planned.push({key:`nudge:${nudge.id}`,kind:'nudge',title:`A reminder from ${nudge.displayName}`,body:`${nudge.choreTitle}: ${nudge.message}`,at:now.getTime()+5000,route:'/(tabs)/chores'});
  if(preferences.receipts)for(const receipt of feed.receipts){
    const date=new Date(receipt.createdAt);date.setDate(date.getDate()+1);date.setHours(preferences.hour,0,0,0);
    planned.push({key:`receipt:${receipt.id}`,kind:'receipt',title:'Pick your receipt items',body:`${receipt.description} is waiting for your selection.`,at:Math.max(date.getTime(),now.getTime()+5000),route:'/(tabs)/receipts'});
  }
  return planned.sort((a,b)=>a.at-b.at).slice(0,40);
}
