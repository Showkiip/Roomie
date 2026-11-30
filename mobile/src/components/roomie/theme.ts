import { Platform } from 'react-native';

export const C = {
  page: '#F7F9FC', white: '#FFFFFF', ink: '#1F2937', muted: '#5B6472', line: '#E3E8EF', hairline: '#EEF1F5', soft: '#F1F4F8',
  blue: '#2563EB', blueSoft: '#EAF1FE', blueDeep: '#1E4FBF', blueEdge: '#BFD4FB', blueInput: '#F4F8FF',
  teal: '#0F766E', tealSoft: '#E6F5F2', tealDeep: '#0F5F58', tealEdge: '#A9DDD3',
  amber: '#F59E0B', amberSoft: '#FEF4E4', amberDeep: '#92400E', amberEdge: '#F6C77B', amberJar: '#FFF8EC',
  red: '#B42318',
};
export const fonts = {
  400: 'PlusJakartaSans_400Regular', 500: 'PlusJakartaSans_500Medium', 600: 'PlusJakartaSans_600SemiBold',
  700: 'PlusJakartaSans_700Bold', 800: 'PlusJakartaSans_800ExtraBold',
} as const;
export type Weight = keyof typeof fonts;
// The phone's own font, like the prototype: San Francisco on iPhone, Roboto on Android.
const systemFont = Platform.select({ web: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif", default: undefined });
// The prototype's heaviest weight is 700.
export const font = (weight: Weight) => ({ fontFamily: systemFont, fontWeight: String(Math.min(weight, 700)) as '400' | '500' | '600' | '700' });
// background, text, stronger accent
export const memberColors = [
  ['#DCE8FD', '#1E4FBF', '#8DB4F7'], ['#D5F0EA', '#0F5F58', '#5EB8A9'], ['#FDEBCF', '#92400E', '#F6C77B'],
  ['#EDE7FB', '#5B3FA8', '#B9A6EE'], ['#FCE4EC', '#9D174D', '#F2A7C3'],
] as const;
