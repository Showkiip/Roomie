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
} as const;

export function Icon({ name, size = 22, color = '#214C36' }: {
  name: keyof typeof paths;
  size?: number;
  color?: ColorValue;
}) {
  return <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden={true}>
    <Path d={paths[name]} stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>;
}
