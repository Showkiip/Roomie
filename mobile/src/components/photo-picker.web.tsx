import { useEffect, useRef, useState } from 'react';
import { Text } from 'react-native';
import { Button, Sheet, styles } from './ui';

export function PhotoPicker({onPick,onClose}:{onPick:(image:string)=>void;onClose:()=>void}){
  const [error,setError]=useState(''),[busy,setBusy]=useState(false);
  const generation=useRef(0),alive=useRef(true);
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
  function choose(){
    const input=document.createElement('input');input.type='file';input.accept='image/jpeg,image/png,image/webp';
    input.onchange=()=>{
      if(!alive.current)return;
      const file=input.files?.[0];if(!file)return;
      if(!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size>15*1024*1024){setError('Choose a JPEG, PNG or WebP photo under 15 MB.');return;}
      const current=++generation.current;setBusy(true);setError('');
      const url=URL.createObjectURL(file),image=new Image();
      const finish=()=>{URL.revokeObjectURL(url);if(alive.current && current===generation.current)setBusy(false);};
      image.onload=()=>{try{if(!alive.current || current!==generation.current)return;const scale=Math.min(1,1280/Math.max(image.width,image.height));const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(image.width*scale));canvas.height=Math.max(1,Math.round(image.height*scale));const ctx=canvas.getContext('2d');if(!ctx)throw Error();ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);const data=canvas.toDataURL('image/jpeg',0.75);if(data.length>1025000){setError('This photo is still too large. Choose a smaller image.');return;}onPick(data);}catch{setError('This photo could not be opened.');}finally{finish();}};
      image.onerror=()=>{if(alive.current)setError('This photo could not be opened.');finish();};image.src=url;
    };input.click();
  }
  return <Sheet title="Choose a reference photo" busy={busy} onClose={()=>{generation.current++;onClose();}}><Text style={styles.muted}>Choose an item or receipt photo. It will be resized for sharing with your household.</Text>{error?<Text style={styles.error}>{error}</Text>:null}<Button title="Choose photo" loading={busy} onPress={choose}/><Button title="Cancel photo" secondary disabled={busy} onPress={onClose}/></Sheet>;
}
