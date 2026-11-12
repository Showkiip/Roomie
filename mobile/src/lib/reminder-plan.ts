import type { ReminderFeed } from './household';
export type ReminderPreferences = { chores: boolean; receipts: boolean; hour: number };
export type PlannedReminder = { key: string; kind: 'chore' | 'receipt' | 'nudge'; title: string; body: string; at: number; route: '/(tabs)/chores' | '/(tabs)/receipts' };
export type ReminderRecord = {key:string;at:number};
export const defaultPreferences: ReminderPreferences = {chores:false,receipts:false,hour:18};
export function eligibleReminders(plans:PlannedReminder[],previous:ReminderRecord[],scheduledKeys:Set<string>,now=Date.now()){
  const delivered=new Set(previous.filter(record=>record.at<=now && !scheduledKeys.has(record.key)).map(record=>record.key));
  return plans.filter(plan=>!delivered.has(plan.key));
}

export function planReminders(feed: ReminderFeed,preferences: ReminderPreferences,now = new Date()): PlannedReminder[] {
  const planned: PlannedReminder[]=[];
  if(preferences.chores)for(const chore of feed.chores){
    const date=new Date(`${chore.dueDate}T12:00:00`);
    date.setDate(date.getDate()-1);date.setHours(preferences.hour,0,0,0);
    let tomorrow=true;
    if(date.getTime()<=now.getTime()){date.setDate(date.getDate()+1);tomorrow=false;}
    if(date.getTime()>now.getTime())planned.push({key:`chore:${chore.key}`,kind:'chore',title:tomorrow ? 'Your turn tomorrow' : 'Your turn today',body:chore.title,at:date.getTime(),route:'/(tabs)/chores'});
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
      planned.push({key:`followup:${chore.key}:${day}`,kind:'chore',title:'Still on your chore list',body:chore.title,at:followup.getTime(),route:'/(tabs)/chores'});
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
