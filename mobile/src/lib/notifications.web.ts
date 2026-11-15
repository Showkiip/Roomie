import type { PlannedReminder,ReminderRecord } from './reminder-plan';
export const notificationsSupported=false;
export const allowNotifications=async()=>false;
export const syncNotifications=async(_memberId:string,_plans:PlannedReminder[],previous:ReminderRecord[])=>({scheduled:previous,permitted:false});
export const cancelRoomieNotifications=async()=>{};
export const notificationNavigation=(_onRoute:(route:string,memberId:string,date?:string)=>void)=>()=>{};
