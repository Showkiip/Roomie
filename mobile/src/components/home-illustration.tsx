import Svg, { Circle, Ellipse, Path, Rect } from 'react-native-svg';

export function HomeIllustration() {
  return <Svg width="100%" height={200} viewBox="0 0 340 210" accessibilityLabel="A sunny home with plants" accessibilityRole="image">
    <Rect x="22" y="9" width="296" height="190" rx="80" fill="#E0ECBB" />
    <Circle cx="265" cy="47" r="23" fill="#F4C69C" />
    <Ellipse cx="170" cy="191" rx="114" ry="9" fill="#CAD9A2" />
    <Path d="M89 90 169 31l82 59v98H89Z" fill="#FFFCF2" />
    <Path d="m80 94 89-67 92 67" fill="none" stroke="#225648" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
    <Rect x="116" y="99" width="38" height="39" rx="7" fill="#FFE0C2" />
    <Path d="M135 99v39m-19-19h38" stroke="#225648" strokeWidth="3" />
    <Rect x="184" y="99" width="38" height="39" rx="7" fill="#EAE4F5" />
    <Path d="M203 99v39m-19-19h38" stroke="#225648" strokeWidth="3" />
    <Path d="M156 188v-26a14 14 0 0 1 28 0v26" fill="#225648" />
    <Circle cx="176" cy="170" r="2" fill="#E0ECBB" />
    <Path d="M66 181v-31m0 15q-26-15-14-29 17 3 14 29m0-6q25-20 16-31-18 3-16 31" fill="#71965F" stroke="#225648" strokeWidth="2" />
    <Path d="M51 176h30l-5 16H56Z" fill="#ECA980" />
    <Path d="M276 179v-34m0 11q-25-15-16-28 20 4 16 28m0 10q26-17 19-31-20 3-19 31" fill="#71965F" stroke="#225648" strokeWidth="2" />
    <Path d="M260 176h32l-5 16h-22Z" fill="#ECA980" />
    <Path d="m49 68 5-7m-16-5 8 2m254 65 7-3" stroke="#225648" strokeWidth="3" strokeLinecap="round" />
  </Svg>;
}
