import { useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { Avatar, Button, colors, Empty, Field, Header, IconButton, Screen, Sheet, styles } from '../../components/ui';
import { useSession } from '../../context/session';
import { useResource, useFormAction } from '../../hooks/use-resource';
import { useDraft } from '../../hooks/use-draft';
import { usePendingActions } from '../../hooks/use-pending-actions';
import { writeLocal } from '../../lib/draft-storage';
import { activityTime } from '../../lib/chores';

type Note={id:string;memberId:string;displayName:string;body:string;pinned:boolean;replyCount:number;version:number;createdAt:string;updatedAt:string};
export default function Noticeboard(){
  const {session}=useSession();
  const resource=useResource<{notes:Note[]}>('/noticeboard');
  const [writing,setWriting]=useState(false);
  const [thread,setThread]=useState<Note|null>(null);
  const [editing,setEditing]=useState<Note|null>(null);
  const [removing,setRemoving]=useState<Note|null>(null);
  const action=useFormAction(async()=>{await resource.refresh();setRemoving(null);});
  const pending=usePendingActions(async entry=>{if(session && entry.path==='/noticeboard')await writeLocal(`roomie.draft.${session.member.id}.apartment-note`,null);await resource.refresh();},'board');
  if(!session)return null;
  return <Screen tabs refreshing={resource.loading} onRefresh={()=>{void resource.refresh();}}>
    <Header apartment={session.apartment.name} title="Noticeboard" subtitle="The little things everyone should know." right={<IconButton icon="plus" label="Write an apartment note" disabled={!!pending.entries.length} onPress={()=>setWriting(true)}/>}/>
    <View style={[styles.card,{backgroundColor:colors.peach,borderWidth:0}]}><Text style={styles.section}>Keep everyone in the loop.</Text><Text style={styles.body}>Bin day changes, visitors, missing supplies, a quick thank you. Give your home a shared place to talk.</Text></View>
    {resource.error || action.error || pending.error?<Text style={styles.error} accessibilityRole="alert">{resource.error || action.error || pending.error}</Text>:null}
    {pending.entries.map(entry=><Button key={entry.id} title="Confirm saved apartment note" loading={pending.busy===entry.id} onPress={()=>{void pending.retry(entry);}}/>)}
    {!resource.data && resource.loading?<ActivityIndicator color={colors.green}/>:null}
    {resource.data?.notes.map(note=><View key={note.id} style={styles.card}><View style={styles.row}><Avatar name={note.displayName} id={note.memberId} size={36}/><View style={styles.fill}><Text style={styles.label}>{note.displayName}{note.memberId===session.member.id?' · You':''}</Text><Text style={styles.muted}>{activityTime(note.createdAt)}{note.version>1?' · Updated':''}</Text></View>{note.memberId===session.member.id?<><IconButton icon="edit" label="Edit your note" onPress={()=>setEditing(note)}/><IconButton icon="trash" label="Delete your note" onPress={()=>setRemoving(note)}/></>:null}</View>{note.pinned?<Text style={{color:colors.primary,fontWeight:'700'}}>Pinned for the household</Text>:null}<Text style={styles.body}>{note.body}</Text><Button title={`Replies · ${note.replyCount}`} secondary onPress={()=>setThread(note)}/>{note.memberId===session.member.id?<Button title={note.pinned?'Unpin note':'Pin important note'} secondary disabled={action.busy} onPress={()=>{void action.submit(`/noticeboard/${note.id}/pin`,{pinned:!note.pinned,expectedVersion:note.version},'PATCH');}}/>:null}</View>)}
    {resource.data && !resource.data.notes.length?<View style={styles.card}><Empty icon="board" title="A space for your home" body="Post the first note. Everyone in your apartment can read it."/></View>:null}
    <Button title="+ Write a note" disabled={!!pending.entries.length} onPress={()=>setWriting(true)}/>
    {thread?<NoteThread note={thread} onClose={()=>setThread(null)} onSaved={()=>resource.refresh()}/>:null}
    {writing || editing?<NoteForm note={editing} onClose={()=>{setWriting(false);setEditing(null);}} onSaved={()=>resource.refresh()}/>:null}
    {removing?<Sheet title="Delete this note?" busy={action.busy} onClose={()=>setRemoving(null)}><Text style={styles.body}>{removing.body}</Text><Text style={styles.muted}>This removes your note from the apartment noticeboard.</Text>{action.error?<Text style={styles.error}>{action.error}</Text>:null}<Button title="Confirm delete" loading={action.busy} onPress={()=>{void action.submit(`/noticeboard/${removing.id}`,{expectedVersion:removing.version},'DELETE');}}/><Button title="Keep note" secondary disabled={action.busy} onPress={()=>setRemoving(null)}/></Sheet>:null}
  </Screen>;
}
function NoteForm({note,onClose,onSaved}:{note:Note|null;onClose:()=>void;onSaved:()=>Promise<void>}){
  const draft=useDraft(note?`note-edit-${note.id}-${note.version}`:'apartment-note',{body:note?.body??''});
  const action=useFormAction(async()=>{await onSaved();await draft.clear();onClose();},!note);
  return <Sheet title={note?'Edit your note':'A note for everyone'} onClose={onClose} busy={action.busy}>
    <Text style={styles.muted}>Only your apartment can see this. You can edit or delete your own note later.</Text>
    <Field label="Your note" multiline value={draft.value.body} placeholder="e.g. The recycling collection moved to Friday this week." maxLength={1000} editable={draft.ready && !action.locked} onChangeText={body=>draft.setValue({body})}/>
    <Text style={styles.muted}>{draft.value.body.length}/1000</Text>
    {draft.error || action.error?<Text style={styles.error} accessibilityRole="alert">{draft.error || action.error}</Text>:null}
    <Button title={action.uncertain?'Confirm this same note':note?'Save changes':'Post to apartment'} loading={action.busy} disabled={!draft.ready || (!action.uncertain && !draft.value.body.trim())} onPress={()=>{void action.submit(note?`/noticeboard/${note.id}`:'/noticeboard',{body:draft.value.body,...(note?{expectedVersion:note.version}:{})},note?'PATCH':'POST');}}/>
    <Button title="Discard note draft" secondary disabled={!draft.ready || action.locked} onPress={()=>{void draft.clear().then(onClose).catch(()=>action.setError('Could not clear this draft.'));}}/>
  </Sheet>;
}

type Reply={id:string;memberId:string;displayName:string;body:string;createdAt:string};
function NoteThread({note,onClose,onSaved}:{note:Note;onClose:()=>void;onSaved:()=>Promise<void>}){
  const {session}=useSession();
  const feed=useResource<{replies:Reply[]}>(`/noticeboard/${note.id}/replies`);
  const draft=useDraft(`note-reply-${note.id}`,{body:''});
  const [removing,setRemoving]=useState<string>();
  const action=useFormAction(async()=>{await feed.refresh();await onSaved();setRemoving(undefined);});
  const post=useFormAction(async()=>{await feed.refresh();await onSaved();await draft.clear();},true);
  const busy=action.busy || post.locked;
  return <Sheet title="Household conversation" busy={busy} onClose={onClose}>
    <View style={styles.notice}><Text style={styles.label}>{note.displayName}</Text><Text style={styles.body}>{note.body}</Text></View>
    {feed.loading && !feed.data?<ActivityIndicator color={colors.primary}/>:null}
    {feed.data?.replies.map(reply=><View key={reply.id} style={styles.card}><View style={styles.row}><View style={styles.fill}><Text style={styles.label}>{reply.displayName}</Text><Text style={styles.muted}>{activityTime(reply.createdAt)}</Text></View>{reply.memberId===session?.member.id?<IconButton icon="trash" label="Remove your reply" disabled={busy} onPress={()=>setRemoving(reply.id)}/>:null}</View><Text style={styles.body}>{reply.body}</Text>{removing===reply.id?<><Button title="Confirm remove reply" secondary loading={action.busy} disabled={post.locked} onPress={()=>{void action.submit(`/noticeboard/${note.id}/replies/${reply.id}`,{},'DELETE');}}/><Button title="Keep reply" secondary disabled={busy} onPress={()=>setRemoving(undefined)}/></>:null}</View>)}
    {feed.data && !feed.data.replies.length?<Text style={styles.muted}>No replies yet. Start the conversation.</Text>:null}
    <Field label="Your reply (optional)" value={draft.value.body} onChangeText={body=>draft.setValue({body})} multiline maxLength={1000} placeholder="A helpful update for your roommates…" editable={draft.ready && !busy}/>
    {feed.error || action.error || post.error || draft.error?<Text style={styles.error}>{feed.error || action.error || post.error || draft.error}</Text>:null}
    <Button title={post.uncertain?'Confirm this same reply':'Post reply'} loading={post.busy} disabled={action.busy || !draft.ready || (!post.uncertain && !draft.value.body.trim())} onPress={()=>{void post.submit(`/noticeboard/${note.id}/replies`,{body:draft.value.body});}}/>
  </Sheet>;
}
