import { Text, View } from 'react-native';
import { useResource } from '../hooks/use-resource';
import { colors, styles } from './ui';

export function ChoreScoreboard(){
  const feed=useResource<{members:{memberId:string;displayName:string;completedPoints:number;completedTurns:number}[];from:string;to:string}>('/chores/workload');
  return <View style={styles.card}><Text style={styles.section}>Everyone’s contribution</Text><Text style={styles.muted}>Last 30 days · Completed effort points are shared between the turn’s assigned roommates. Reopening removes its credit.</Text>
    {feed.data?.members.map(member=><View key={member.memberId} style={styles.row}><Text style={[styles.label,styles.fill]}>{member.displayName}</Text><Text style={{color:colors.primary,fontWeight:'700'}}>{Number(member.completedPoints.toFixed(1))}pt · {member.completedTurns} turns</Text></View>)}
    {feed.error?<Text style={styles.error}>{feed.error}</Text>:null}
  </View>;
}
