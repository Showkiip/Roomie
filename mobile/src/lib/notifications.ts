import {
  AndroidImportance, IosAuthorizationStatus, SchedulableTriggerInputTypes,
  addNotificationResponseReceivedListener, cancelScheduledNotificationAsync,
  clearLastNotificationResponseAsync, getAllScheduledNotificationsAsync,
  getLastNotificationResponse, getPermissionsAsync, requestPermissionsAsync,
  scheduleNotificationAsync, setNotificationChannelAsync, setNotificationHandler,
  type NotificationResponse,
} from 'expo-notifications';
import { Platform } from 'react-native';
import { eligibleReminders,type PlannedReminder,type ReminderRecord } from './reminder-plan';
export const notificationsSupported=true;
export const notificationPlatform='phone';
setNotificationHandler({handleNotification:async()=>({shouldShowBanner:true,shouldShowList:true,shouldPlaySound:false,shouldSetBadge:false})});
let queue: Promise<unknown>=Promise.resolve();
function serial<T>(work:()=>Promise<T>):Promise<T>{const operation=queue.catch(()=>undefined).then(work);queue=operation;return operation;}
export async function allowNotifications(){
  if(Platform.OS==='android')await setNotificationChannelAsync('roomie-reminders',{name:'Roomie reminders',importance:AndroidImportance.DEFAULT,sound:null});
  const existing=await getPermissionsAsync();
  if(existing.granted || existing.ios?.status===IosAuthorizationStatus.PROVISIONAL)return true;
  const result=await requestPermissionsAsync({ios:{allowAlert:true,allowBadge:false,allowSound:false}});
  return result.granted || result.ios?.status===IosAuthorizationStatus.PROVISIONAL;
}
export async function sendTestNotification(memberId:string){
  if(!(await allowNotifications()))throw new Error('Allow notifications in your phone settings, then try again.');
  await scheduleNotificationAsync({
    identifier:`roomie:${memberId}:test`,
    content:{title:'Roomie notifications are ready',body:'Your chore and receipt alerts will appear here.',data:{roomie:true,memberId,key:'test',route:'/notifications'}},
    trigger:{type:SchedulableTriggerInputTypes.TIME_INTERVAL,seconds:5,channelId:'roomie-reminders'},
  });
}
export async function syncNotifications(memberId:string,plans:PlannedReminder[],previous:ReminderRecord[]){
  return serial(async()=>{
    const permission=await getPermissionsAsync();
    if(!permission.granted && permission.ios?.status!==IosAuthorizationStatus.PROVISIONAL){await cancelOwned();return {scheduled:previous,permitted:false};}
    const scheduled=(await getAllScheduledNotificationsAsync()).filter(n=>n.content.data?.roomie===true);
    const keys=new Set(scheduled.filter(n=>n.content.data?.memberId===memberId).map(n=>String(n.content.data?.key)));
    const desired=eligibleReminders(plans,previous,keys);
    const records=new Map(previous.map(record=>[record.key,record]));
    const desiredKeys=new Set(desired.map(p=>p.key));
    for(const old of scheduled)if(old.content.data?.memberId!==memberId || (old.content.data?.key!=='test' && !desiredKeys.has(String(old.content.data?.key))))await cancelScheduledNotificationAsync(old.identifier);
    for(const plan of desired){
      const signature=JSON.stringify({at:plan.at,title:plan.title,body:plan.body,route:plan.route,date:plan.date});
      const old=scheduled.find(n=>n.content.data?.memberId===memberId && n.content.data?.key===plan.key);
      if(old?.content.data?.signature===signature){records.set(plan.key,{key:plan.key,at:plan.at});continue;}
      if(old)await cancelScheduledNotificationAsync(old.identifier);
      await scheduleNotificationAsync({identifier:`roomie:${memberId}:${plan.key}`,content:{title:plan.title,body:plan.body,data:{roomie:true,memberId,key:plan.key,signature,route:plan.route,...(plan.date?{date:plan.date}:{})}},trigger:{type:SchedulableTriggerInputTypes.DATE,date:new Date(plan.at),channelId:'roomie-reminders'}});
      records.set(plan.key,{key:plan.key,at:plan.at});
    }
    return {scheduled:[...records.values()].slice(-500),permitted:true};
  });
}
async function cancelOwned(){for(const notification of await getAllScheduledNotificationsAsync())if(notification.content.data?.roomie===true)await cancelScheduledNotificationAsync(notification.identifier);}
export const cancelRoomieNotifications=()=>serial(cancelOwned);
export function notificationNavigation(onRoute:(route:string,memberId:string,date?:string)=>void){
  const route=(response:NotificationResponse)=>{
    const data=response.notification.request.content.data ?? {};
    if(data.roomie===true && typeof data.route==='string' && typeof data.memberId==='string')onRoute(data.route,data.memberId,typeof data.date==='string'?data.date:undefined);
  };
  const sub=addNotificationResponseReceivedListener(route);
  const last=getLastNotificationResponse();
  if(last){route(last);void clearLastNotificationResponseAsync();}
  return ()=>sub.remove();
}
