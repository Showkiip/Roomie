import Svg, { Path } from 'react-native-svg';

const paths = {
  home: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z',
  chores: 'M8 3h8a5 5 0 0 1 5 5v8a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5V8a5 5 0 0 1 5-5zM8 12l3 3 5-6',
  shopping: 'M5 8h14l-1.2 12H6.2zM9 8a3 3 0 0 1 6 0',
  money: 'M6 6h12a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V9a3 3 0 0 1 3-3zM3 10h18M16 14.5h2',
  receipt: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6',
  coin: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0zM12 7v10M7 12h10',
  scan: 'M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M8 9h8M8 12h8M8 15h5',
  pencil: 'M4 20h4L19 9l-4-4L4 16z',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  close: 'M6 6l12 12M18 6 6 18',
  check: 'm5 12 5 5 9-10',
  chevron: 'm9 6 6 6-6 6',
  down: 'm6 9 6 6 6-6',
  shuffle: 'M20 11a8 8 0 0 0-14.6-4.5L3 9M3 4v5h5M4 13a8 8 0 0 0 14.6 4.5L21 15M21 20v-5h-5',
} as const;

export function Glyph({ name, size = 22, color, width = 2 }: { name: keyof typeof paths; size?: number; color: string; width?: number }) {
  return <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden={true}>
    <Path d={paths[name]} stroke={color} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>;
}
