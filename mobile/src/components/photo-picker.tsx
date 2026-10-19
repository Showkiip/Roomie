import { CameraView, useCameraPermissions } from 'expo-camera';
import { useEffect, useRef, useState } from 'react';
import { AppState, Linking, Modal, Text, View } from 'react-native';
import { Button, Screen, styles } from './ui';

export function PhotoPicker({onPick,onClose}:{onPick:(image:string)=>void;onClose:()=>void}){
  const camera=useRef<CameraView>(null),capturing=useRef(false),alive=useRef(true);
  const [permission,requestPermission]=useCameraPermissions();
  const [ready,setReady]=useState(false),[busy,setBusy]=useState(false),[foreground,setForeground]=useState(AppState.currentState==='active');
  const [error,setError]=useState('');
  useEffect(()=>{alive.current=true;const sub=AppState.addEventListener('change',state=>{setForeground(state==='active');if(state!=='active')setReady(false);});return()=>{alive.current=false;sub.remove();};},[]);
  async function capture(){
    if(!ready || capturing.current || !camera.current)return;capturing.current=true;setBusy(true);setError('');
    try{const photo=await camera.current.takePictureAsync({base64:true,quality:0.2});if(!photo?.base64)throw Error('Could not take a photo.');if(photo.base64.length>1024000)throw Error('This photo is too large. Try a smaller camera resolution, or choose a compressed photo in the browser.');if(alive.current)onPick(`data:image/jpeg;base64,${photo.base64}`);}catch(e){if(alive.current)setError(e instanceof Error?e.message:'Could not take a photo.');}finally{capturing.current=false;if(alive.current)setBusy(false);}
  }
  return <Modal visible animationType="slide" onRequestClose={()=>{if(!busy)onClose();}}><Screen><Text style={styles.title}>Add a reference photo</Text><Text style={styles.body}>Take a clear photo of the item or receipt. You can review it before saving.</Text>
    {!permission?.granted?<><Text style={styles.muted}>Camera access is needed to take a photo.</Text><Button title={permission?.canAskAgain===false?'Open camera settings':'Allow camera'} onPress={()=>{void(permission?.canAskAgain===false?Linking.openSettings():requestPermission()).catch(()=>setError('Camera permission could not be opened.'));}}/></>:foreground?<View style={{height:360,borderRadius:18,overflow:'hidden'}}><CameraView ref={camera} style={{flex:1}} facing="back" onCameraReady={()=>setReady(true)} onMountError={()=>{setReady(false);setError('The camera could not start.');}}/></View>:<Text style={styles.muted}>Return to Roomie to use the camera.</Text>}
    {error?<Text style={styles.error}>{error}</Text>:null}<Button title="Take photo" loading={busy} disabled={!ready || !foreground} onPress={()=>{void capture();}}/><Button title="Cancel photo" secondary disabled={busy} onPress={onClose}/>
  </Screen></Modal>;
}
