import { Text, View } from 'react-native';
import { colors, styles } from './ui';
import type { DateFieldProps } from './date-field';

export function DateField({label,value,onChange,disabled=false,required=false}: DateFieldProps) {
  return <View style={{gap:7}}><Text style={styles.label}>{label}</Text><input aria-label={label} type="date" value={value} required={required} disabled={disabled} onChange={event => onChange(event.target.value)} style={{width:'100%',boxSizing:'border-box',minHeight:52,padding:14,fontSize:16,borderRadius:12,border:'1px solid #D2D2CE',background:'#FFFFFF',color:colors.ink,fontFamily:'inherit',outlineColor:colors.accent,accentColor:colors.accent}} /></View>;
}
