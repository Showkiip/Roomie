import { Share } from 'react-native';

export async function exportCsv(filename:string,csv:string){
  // React Native's built-in share sheet shares text; no new native module is needed.
  await Share.share({title:filename,message:csv});
}
