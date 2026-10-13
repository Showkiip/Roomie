import type { ReminderFeed } from './household';
export type ReminderPreferences = { chores: boolean; receipts: boolean; hour: number };
export type PlannedReminder = { key: string; kind: 'chore' | 'receipt'; title: string; body: string; at: number; route: '/(tabs)/chores' | '/(tabs)/money' };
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
  }
  if(preferences.receipts)for(const receipt of feed.receipts){
    const date=new Date(receipt.createdAt);date.setDate(date.getDate()+1);date.setHours(preferences.hour,0,0,0);
    planned.push({key:`receipt:${receipt.id}`,kind:'receipt',title:'Pick your receipt items',body:`${receipt.description} is waiting for your selection.`,at:Math.max(date.getTime(),now.getTime()+5000),route:'/(tabs)/money'});
  }
  return planned.sort((a,b)=>a.at-b.at).slice(0,40);
}
