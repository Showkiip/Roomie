import { Pressable, Text, View } from 'react-native';
import type { Member } from '../lib/api';
import { Chore, dueLabel, localDate } from '../lib/household';
import { choreIcon, choreStatus, repeatLabel } from '../lib/chores';
import { Avatar, Button, colors, styles } from './ui';
import { Icon } from './icon';

export function ChoreCard({chore,members,memberId,onPress,onComplete,busy=false,disabled=false}:{chore:Chore;members:Member[];memberId:string;onPress:()=>void;onComplete?:()=>void;busy?:boolean;disabled?:boolean}) {
  const status=chore.deletedAt?'Deleted':choreStatus(chore,localDate());
  const people=chore.assignedMemberIds.map(id=>members.find(m=>m.id===id)).filter((m):m is Member=>!!m);
  const urgent=status==='Overdue';
  const accent=urgent?'#A54E35':chore.completed?'#53672A':colors.primary;
  const tint=urgent?'#FFF0E9':chore.completed?'#EDF3D7':'#EEF0FF';
  return <View style={{ gap: 8 }}><Pressable accessibilityRole="button" accessibilityLabel={`${chore.title}. ${status}. Assigned to ${people.map(m=>m.displayName).join(' and ')||'anyone'}. Open details.`} onPress={onPress} style={({pressed})=>[styles.card,{padding:0,overflow:'hidden',gap:0,opacity:pressed?0.75:1}]}>
    <View style={{flexDirection:'row'}}><View style={{width:4,backgroundColor:accent}}/><View style={{flex:1,padding:16,gap:13}}>
      <View style={[styles.row,{alignItems:'flex-start'}]}><View style={{width:42,height:42,borderRadius:12,backgroundColor:tint,alignItems:'center',justifyContent:'center'}}><Icon name={chore.completed?'check':choreIcon(chore.title)} size={21} color={accent}/></View><View style={[styles.fill,{gap:5}]}><Text style={[styles.section,{fontSize:16}]}>{chore.title}</Text><Text style={[styles.muted,{fontSize:11}]}>{repeatLabel(chore)}</Text></View><View style={{backgroundColor:tint,paddingHorizontal:8,paddingVertical:5,borderRadius:7}}><Text style={{fontSize:10,fontWeight:'700',color:accent}}>{status}</Text></View></View>
      {chore.description?<Text style={styles.muted} numberOfLines={2}>{chore.description}</Text>:null}
      {chore.repeat?.active && chore.nextTurn ? <Text style={styles.muted}>Next: {chore.nextTurn.assignedMemberIds.map(id => id === memberId ? 'You' : members.find(member => member.id === id)?.displayName ?? 'Roommate').join(' + ')} · {dueLabel(chore.nextTurn.dueDate)}</Text> : null}
      <View style={styles.rule}/><View style={[styles.row,{gap:7}]}>{people.slice(0,2).map(m=><Avatar key={m.id} name={m.displayName} id={m.id} size={22}/>)}<Text style={[styles.label,styles.fill,{fontSize:12}]} numberOfLines={2}>{people.length?people.map(m=>m.id===memberId?'You':m.displayName).join(' + '):'Anyone can help'}</Text><Icon name="calendar" size={14} color={colors.muted}/><Text style={[styles.muted,{fontSize:11}]}>{dueLabel(chore.dueDate)}</Text><Icon name="arrow" size={15}/></View>
    </View></View>
  </Pressable>{onComplete ? <Button title={`Mark ${chore.title} done`} secondary loading={busy} disabled={disabled} onPress={onComplete} /> : null}</View>;
}
