import Svg, { Path } from 'react-native-svg';
import type { ColorValue } from 'react-native';

const paths = {
  home: 'M3 10.5 12 3l9 7.5M5 9v11h5v-6h4v6h5V9',
  apartment: 'M5 21V3h14v18M9 7h1m4 0h1M9 11h1m4 0h1M9 15h1m4 0h1M10 21v-3h4v3',
  shopping: 'M5 7h14l1.5 14h-17L5 7ZM8 8V6a4 4 0 0 1 8 0v2',
  plus: 'M12 5v14M5 12h14',
  search: 'M15.5 15.5 21 21M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Z',
  refresh: 'M20 7v5h-5M4 17v-5h5M6.5 6.5A8 8 0 0 1 20 12M4 12a8 8 0 0 0 13.5 5.5',
  trash: 'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7',
  check: 'M5 12l4 4L19 6',
  close: 'M6 6l12 12M18 6 6 18',
  money: 'M3 6h16v4H4a1 1 0 0 1 0-2h16v12H3V6Zm12 7h6v4h-6v-4Z',
  chores: 'M9 5h11M9 12h11M9 19h11M3 5l1 1 2-3M3 12l1 1 2-3M3 19l1 1 2-3',
  arrow: 'M5 12h14m-5-5 5 5-5 5',
  receipt: 'M5 3h14v18l-3-2-4 2-4-2-3 2V3ZM8 7h8M8 11h8M8 15h4',
  party: 'm3 21 5-14 9 9-14 5ZM13 3l1 3M19 8l3 1M17 4l3-2M18 13l3-2M6 12l6 6',
  camera: 'M4 7h4l2-3h4l2 3h4v14H4V7Zm12 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',
  upload: 'M12 16V3m-5 5 5-5 5 5M4 15v6h16v-6',
  back: 'm14 6-6 6 6 6',
  copy: 'M8 8h13v13H8V8ZM16 8V3H3v13h5',
  kitchen: 'M4 3v6a3 3 0 0 0 6 0V3M7 3v18M17 3c-3 3-3 8 0 9h3V3h-3Zm3 9v9',
  bathroom: 'M3 12h18v4a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4v-4Zm2 0V6a3 3 0 0 1 6 0M5 20v1m14-1v1',
  broom: 'm15 3-5 9M7 11l7 4-3 7-9-5 5-6ZM6 16l-2 3m6-1-2 3',
  bell: 'M6 8a6 6 0 0 1 12 0c0 7 3 7 3 9H3c0-2 3-2 3-9Zm4 12a2 2 0 0 0 4 0',
  message: 'M21 11a8 8 0 0 1-8 8H8l-5 3V11a9 9 0 0 1 18 0ZM7 10h10M7 14h6',
  edit: 'm14 5 5 5M4 20l5-1L21 7l-5-5L4 14v6Z',
  restore: 'M3 4v6h6M3 10a9 9 0 1 1 1 8',
  calendar: 'M4 5h16v16H4V5ZM8 3v4m8-4v4M4 10h16M8 14h2m4 0h2M8 17h2',
  people: 'M3 21v-3a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v3M9 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8Zm7 1a4 4 0 0 1 0 7m2 3a4 4 0 0 1 3 4v3',
  sparkles: 'm12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5L12 3ZM21 2v4m-2-2h4M3 19v3m-1-1.5h3',
  board: 'M4 3h16v18H4V3ZM8 7h8M8 11h8M8 15h5',
} as const;

export function Icon({ name, size = 22, color = '#4A90D9' }: {
  name: keyof typeof paths;
  size?: number;
  color?: ColorValue;
}) {
  return <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden={true}>
    <Path d={paths[name]} stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>;
}
