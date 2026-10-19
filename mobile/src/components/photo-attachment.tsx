import { useState } from 'react';
import { ActivityIndicator, Image, Text } from 'react-native';
import { useResource, useFormAction } from '../hooks/use-resource';
import { Button, colors, Sheet, styles } from './ui';
import { PhotoPicker } from './photo-picker';

export function PhotoAttachment({type,id,title,editable,onClose}:{type:'shopping'|'expense'|'personal';id:string;title:string;editable:boolean;onClose:()=>void}){
  const path=`/attachments/${type}/${id}`;
  const feed=useResource<{image:string|null;version:number}>(path);
  const [picking,setPicking]=useState(false),[candidate,setCandidate]=useState<{image:string;version:number}|null>(null);
  const [removing,setRemoving]=useState(false);
  const [pickVersion,setPickVersion]=useState(0);
  const action=useFormAction(async()=>{setCandidate(null);setRemoving(false);await feed.refresh();});
  if(picking)return <PhotoPicker onClose={()=>setPicking(false)} onPick={image=>{setCandidate({image,version:pickVersion});setPicking(false);}}/>;
  return <Sheet title={`Photo · ${title}`} busy={action.busy} onClose={onClose}>
    <Text style={styles.muted}>{type==='personal'?'Only your profile can access this photo.':'Saved photos are shared with your apartment.'} This attachment is kept by Roomie and is separate from AI receipt reading.</Text>
    {feed.loading && !feed.data?<ActivityIndicator color={colors.primary}/>:null}
    {candidate?.image || feed.data?.image?<Image source={{uri:candidate?.image??feed.data!.image!}} style={{width:'100%',height:350,borderRadius:14}} resizeMode="contain" accessibilityLabel={`Reference photo for ${title}`}/>:feed.data?<Text style={styles.notice}>No reference photo yet.</Text>:null}
    {feed.error || action.error?<Text style={styles.error}>{action.error || feed.error}</Text>:null}
    {editable && feed.data?<><Button title={feed.data.image?'Replace photo':'Add photo'} secondary disabled={action.busy} onPress={()=>{setPickVersion(feed.data!.version);setPicking(true);}}/>{candidate?<><Button title="Save photo" loading={action.busy} onPress={()=>{void action.submit(path,{image:candidate.image,expectedVersion:candidate.version},'PATCH');}}/><Button title="Discard new photo" secondary disabled={action.busy} onPress={()=>setCandidate(null)}/></>:null}
      {feed.data.image && !candidate?removing?<><Text style={styles.notice}>Remove this saved photo?</Text><Button title="Confirm remove photo" secondary loading={action.busy} onPress={()=>{void action.submit(path,{image:null,expectedVersion:feed.data!.version},'PATCH');}}/><Button title="Keep photo" secondary disabled={action.busy} onPress={()=>setRemoving(false)}/></>:<Button title="Remove photo" secondary disabled={action.busy} onPress={()=>setRemoving(true)}/>:null}
    </>:null}
  </Sheet>;
}
