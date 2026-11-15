import { router } from 'expo-router';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useSession } from './session';
import { ReminderFeed } from '../lib/household';
import { readLocal,writeLocal } from '../lib/draft-storage';
import { defaultPreferences,planReminders,reminderDestination,ReminderPreferences,ReminderRecord } from '../lib/reminder-plan';
import { allowNotifications,cancelRoomieNotifications,notificationNavigation,notificationPlatform,notificationsSupported,sendTestNotification,syncNotifications } from '../lib/notifications';
import { subscribeHousehold } from '../lib/household-events';
import { notificationOpened } from '../lib/notification-events';

type Value={preferences:ReminderPreferences;ready:boolean;supported:boolean;platform:'phone'|'browser';feed:ReminderFeed|null;error:string;busy:boolean;testing:boolean;test:()=>Promise<boolean>;update:(change:Partial<ReminderPreferences>)=>Promise<void>};
const Context=createContext<Value|null>(null);
export function ReminderProvider({children}:{children:React.ReactNode}){
  const {session,request}=useSession();
  const memberId=session?.member.id;
  const [saved,setSaved]=useState<{memberId:string;preferences:ReminderPreferences}|null>(null);
  const [feedState,setFeed]=useState<{memberId:string;feed:ReminderFeed}|null>(null);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [testing,setTesting]=useState(false);
  const testingRef=useRef(false);
  const activeSync=useRef(false);
  const updating=useRef(false);
  const preferences=saved && saved.memberId===memberId ? saved.preferences : defaultPreferences;
  const feed=feedState?.memberId===memberId ? feedState?.feed ?? null : null;
  const ready=!!memberId && saved?.memberId===memberId;
  useEffect(()=>{
    let alive=true;
    if(memberId)void readLocal<ReminderPreferences>(`roomie.reminders.${memberId}`).then(value=>{
      const valid=value && typeof value.chores==='boolean' && typeof value.receipts==='boolean' && [8,18].includes(value.hour);
      if(alive)setSaved({memberId,preferences:valid ? value : defaultPreferences});
    }).catch(()=>{if(alive){setSaved({memberId,preferences:defaultPreferences});setError('Reminder preferences could not be restored.');}});
    return()=>{alive=false;};
  },[memberId]);
  useEffect(()=>{
    let alive=true;
    if(!memberId || !ready)return;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    async function sync(){
      if(!alive || AppState.currentState!=='active')return;
      if(activeSync.current){clearTimeout(retryTimer);retryTimer=setTimeout(()=>{void sync();},300);return;}
      activeSync.current=true;
      try{
        const result=await request<ReminderFeed>('/reminders');
        if(!alive)return;
        setFeed({memberId:memberId!,feed:result});setError('');
        if(notificationsSupported){
          const known=await readLocal<ReminderRecord[]>(`roomie.reminder-state.${memberId}`);
          if(!alive)return;
          const scheduled=await syncNotifications(memberId!,planReminders(result,preferences),Array.isArray(known)?known.filter(record=>typeof record?.key==='string' && Number.isFinite(record.at)):[]);
          if(alive)await writeLocal(`roomie.reminder-state.${memberId}`,scheduled.scheduled);
          if(alive && !scheduled.permitted && (preferences.chores || preferences.receipts))setError('Notifications are blocked in your settings. In-app reminders still work.');
        }
      }catch(e){if(alive)setError(e instanceof Error ? e.message : 'Could not update reminders.');}
      finally{activeSync.current=false;}
    }
    void sync();
    const interval=setInterval(()=>{void sync();},60000);
    const unsubscribe=subscribeHousehold(()=>{void sync();});
    const appState=AppState.addEventListener('change',state=>{if(state==='active')void sync();});
    const navigation=notificationNavigation((route,owner,date)=>{const target=reminderDestination(route,date);if(alive && owner===memberId && target){notificationOpened();router.navigate(target);}});
    return()=>{alive=false;clearInterval(interval);clearTimeout(retryTimer);unsubscribe();appState.remove();navigation();void cancelRoomieNotifications().catch(()=>undefined);};
  },[memberId,ready,preferences,request]);
  const update=useCallback(async(change:Partial<ReminderPreferences>)=>{
    if(!memberId || !ready || updating.current)return;
    updating.current=true;setBusy(true);setError('');
    try{
      const next={...preferences,...change};
      const enabling=(next.chores && !preferences.chores)||(next.receipts && !preferences.receipts);
      if(notificationsSupported && enabling && !(await allowNotifications())){setError('Allow notifications in your settings, then try again. The notification inbox still works.');return;}
      await writeLocal(`roomie.reminders.${memberId}`,next);
      setSaved({memberId,preferences:next});
    }catch(e){setError(e instanceof Error ? e.message : 'Could not save reminder preferences.');}
    finally{updating.current=false;setBusy(false);}
  },[memberId,ready,preferences]);
  const test=useCallback(async()=>{
    if(!memberId || !ready || testingRef.current)return false;
    testingRef.current=true;setTesting(true);setError('');
    try{await sendTestNotification(memberId);return true;}
    catch(e){setError(e instanceof Error ? e.message : 'Could not send a test alert.');return false;}
    finally{testingRef.current=false;setTesting(false);}
  },[memberId,ready]);
  return <Context.Provider value={{preferences,ready,supported:notificationsSupported,platform:notificationPlatform,feed,error,busy,testing,test,update}}>{children}</Context.Provider>;
}
export function useReminders(){const value=useContext(Context);if(!value)throw new Error('Reminders need ReminderProvider');return value;}
