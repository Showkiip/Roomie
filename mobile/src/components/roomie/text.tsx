import { Text, type TextProps } from 'react-native';
import { C, fonts, type Weight } from './theme';

export function T({ size = 16, weight = 500, color = C.ink, style, ...props }: TextProps & { size?: number; weight?: Weight; color?: string }) {
  return <Text {...props} style={[{ fontFamily: fonts[weight], fontSize: size, lineHeight: Math.round(size * 1.35), color }, style]} />;
}
