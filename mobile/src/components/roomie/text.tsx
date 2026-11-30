import { Text, type TextProps } from 'react-native';
import { C, font, type Weight } from './theme';

export function T({ size = 16, weight = 500, color = C.ink, style, ...props }: TextProps & { size?: number; weight?: Weight; color?: string }) {
  return <Text {...props} style={[{ ...font(weight), fontSize: size, lineHeight: Math.round(size * 1.35), color }, style]} />;
}
