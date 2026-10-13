import { useState } from 'react';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Platform, Pressable, Text, View } from 'react-native';
import { Button, styles } from './ui';
import { localDate } from '../lib/household';

export type DateFieldProps = { label: string; value: string; onChange: (value: string) => void; disabled?: boolean; required?: boolean };
const dateString = (date: Date) => `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
export function DateField({ label,value,onChange,disabled=false,required=false }: DateFieldProps) {
  const [open,setOpen] = useState(false);
  const date = new Date(`${value || localDate()}T12:00:00`);
  return <View style={{ gap: 9 }}><Text style={styles.label}>{label}</Text>
    <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} style={styles.input} onPress={() => {
      if (Platform.OS === 'android') DateTimePickerAndroid.open({ value:date,mode:'date',onValueChange:(_event,selected) => onChange(dateString(selected)) });
      else setOpen(true);
    }}><Text style={styles.body}>{value ? date.toLocaleDateString('en-GB',{ day:'numeric',month:'long',year:'numeric' }) : 'Choose a date'}</Text></Pressable>
    {open ? <><DateTimePicker value={date} mode="date" display="inline" onValueChange={(_event,selected) => onChange(dateString(selected))} /><Button title="Done choosing date" secondary onPress={() => setOpen(false)} /></> : null}
    {!required && value ? <Button title="No due date" secondary disabled={disabled} onPress={() => onChange('')} /> : null}
  </View>;
}
