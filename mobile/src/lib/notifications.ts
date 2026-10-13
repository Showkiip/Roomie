import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { eligibleReminders,type PlannedReminder,type ReminderRecord } from './reminder-plan';
export const notificationsSupported=true;
Notifications.setNotificationHandler({handleNotification:async()=>({shouldShowBanner:true,shouldShowList:true,shouldPlaySound:false,shouldSetBadge:false})});
let queue: Promise<unknown>=Promise.resolve();
function serial<T>(work:()=>Promise<T>):Promise<T>{const operation=queue.catch(()=>undefined).then(work);queue=operation;return operation;}
export async function allowNotifications(){
  if(Platform.OS==='android')await Notifications.setNotificationChannelAsync('roomie-reminders',{name:'Roomie reminders',importance:Notifications.AndroidImportance.DEFAULT,sound:null});
  const existing=await Notifications.getPermissionsAsync();
  if(existing.granted || existing.ios?.status===Notifications.IosAuthorizationStatus.PROVISIONAL)return true;
  const result=await Notifications.requestPermissionsAsync({ios:{allowAlert:true,allowBadge:false,allowSound:false}});
  return result.granted || result.ios?.status===Notifications.IosAuthorizationStatus.PROVISIONAL;
}
export async function syncNotifications(memberId:string,plans:PlannedReminder[],previous:ReminderRecord[]){
  return serial(async()=>{
    const permission=await Notifications.getPermissionsAsync();
    if(!permission.granted && permission.ios?.status!==Notifications.IosAuthorizationStatus.PROVISIONAL){await cancelOwned();return {scheduled:previous,permitted:false};}
    const scheduled=(await Notifications.getAllScheduledNotificationsAsync()).filter(n=>n.content.data?.roomie===true);
    const keys=new Set(scheduled.filter(n=>n.content.data?.memberId===memberId).map(n=>String(n.content.data?.key)));
    const desired=eligibleReminders(plans,previous,keys);
    const records=new Map(previous.map(record=>[record.key,record]));
    const desiredKeys=new Set(desired.map(p=>p.key));
    for(const old of scheduled)if(old.content.data?.memberId!==memberId || !desiredKeys.has(String(old.content.data?.key)))await Notifications.cancelScheduledNotificationAsync(old.identifier);
    for(const plan of desired){
      const signature=`${plan.at}:${plan.title}:${plan.body}`;
      const old=scheduled.find(n=>n.content.data?.memberId===memberId && n.content.data?.key===plan.key);
      if(old?.content.data?.signature===signature){records.set(plan.key,{key:plan.key,at:plan.at});continue;}
      if(old)await Notifications.cancelScheduledNotificationAsync(old.identifier);
      await Notifications.scheduleNotificationAsync({identifier:`roomie:${memberId}:${plan.key}`,content:{title:plan.title,body:plan.body,data:{roomie:true,memberId,key:plan.key,signature,route:plan.route}},trigger:{type:Notifications.SchedulableTriggerInputTypes.DATE,date:new Date(plan.at),channelId:'roomie-reminders'}});
      records.set(plan.key,{key:plan.key,at:plan.at});
    }
    return {scheduled:[...records.values()].slice(-500),permitted:true};
  });
}
async function cancelOwned(){for(const notification of await Notifications.getAllScheduledNotificationsAsync())if(notification.content.data?.roomie===true)await Notifications.cancelScheduledNotificationAsync(notification.identifier);}
export const cancelRoomieNotifications=()=>serial(cancelOwned);
export function notificationNavigation(onRoute:(route:string,memberId:string)=>void){
  const route=(response:Notifications.NotificationResponse)=>{const data=response.notification.request.content.data ?? {};if(data.roomie===true && (data.route==='/(tabs)/chores' || data.route==='/(tabs)/money') && typeof data.memberId==='string')onRoute(data.route,data.memberId);};
  const sub=Notifications.addNotificationResponseReceivedListener(route);
  const last=Notifications.getLastNotificationResponse();
  if(last){route(last);void Notifications.clearLastNotificationResponseAsync();}
  return ()=>sub.remove();
}
