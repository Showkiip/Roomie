import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useHousehold } from '../../context/household';
import { C } from './theme';
import { T } from './text';

export const native = Platform.OS !== 'web';

export function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    let alive = true;
    void AccessibilityInfo.isReduceMotionEnabled().then(value => { if (alive) setReduced(value); }).catch(() => undefined);
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => { alive = false; subscription.remove(); };
  }, []);
  return reduced;
}

// Toasts and confetti. Popups render their own copy because modals cover the screen behind them.
export function Overlay() {
  const { toast, burst } = useHousehold();
  const reduced = useReducedMotion();
  return <View pointerEvents="none" style={StyleSheet.absoluteFill}>
    {burst && !reduced ? <Confetti key={burst.id} id={burst.id} count={burst.count} /> : null}
    {toast ? <Toast key={toast.id} id={toast.id} text={toast.text} /> : null}
  </View>;
}

// Each announcement is shown once, even when another popup mounts a new overlay.
const shown = new Map<string, number>();
function useFresh(key: string, lifetime: number) {
  const [state] = useState(() => {
    const started = shown.get(key) ?? Date.now();
    shown.set(key, started);
    return { elapsed: Date.now() - started };
  });
  const [visible, setVisible] = useState(state.elapsed < lifetime);
  useEffect(() => {
    if (!visible) return;
    const timer = setTimeout(() => setVisible(false), lifetime - state.elapsed);
    return () => clearTimeout(timer);
  }, [visible, lifetime, state.elapsed]);
  return visible;
}

function Toast({ id, text }: { id: number; text: string }) {
  const visible = useFresh(`toast-${id}-${text}`, 3200);
  const insets = useSafeAreaInsets();
  const [slide] = useState(() => new Animated.Value(0));
  useEffect(() => { Animated.timing(slide, { toValue: 1, duration: 300, useNativeDriver: native }).start(); }, [slide]);
  if (!visible) return null;
  return <Animated.View accessibilityLiveRegion="polite" accessibilityRole="alert" style={{ position: 'absolute', top: insets.top + 10, alignSelf: 'center', width: '92%', maxWidth: 500, padding: 15, borderRadius: 16, backgroundColor: C.ink, opacity: slide, transform: [{ translateY: slide.interpolate({ inputRange: [0, 1], outputRange: [-60, 0] }) }] }}>
    <T size={14} weight={600} color={C.white}>{text}</T>
  </Animated.View>;
}

const confettiColors = [C.amber, '#8DB4F7', '#5EB8A9', '#F2A7C3', '#B9A6EE', C.amberEdge];
function Confetti({ id, count }: { id: number; count: number }) {
  const visible = useFresh(`confetti-${id}`, 3200);
  const { width, height } = useWindowDimensions();
  const [pieces] = useState(() => Array.from({ length: count }, (_, i) => ({
    left: Math.random(), color: confettiColors[i % confettiColors.length], w: 6 + Math.random() * 6, h: 8 + Math.random() * 8,
    drift: Math.random() * 120 - 60, spin: Math.random() * 720 - 360, duration: 1400 + Math.random() * 1400, delay: Math.random() * 400, value: new Animated.Value(0),
  })));
  useEffect(() => {
    const animation = Animated.parallel(pieces.map(p => Animated.timing(p.value, { toValue: 1, duration: p.duration, delay: p.delay, easing: Easing.linear, useNativeDriver: native })));
    animation.start();
    return () => animation.stop();
  }, [pieces]);
  if (!visible) return null;
  return <>{pieces.map((p, i) => <Animated.View key={i} style={{ position: 'absolute', top: -20, left: p.left * width, width: p.w, height: p.h, borderRadius: 2, backgroundColor: p.color, transform: [
    { translateY: p.value.interpolate({ inputRange: [0, 1], outputRange: [0, height + 60] }) },
    { translateX: p.value.interpolate({ inputRange: [0, 1], outputRange: [0, p.drift] }) },
    { rotate: p.value.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${p.spin}deg`] }) },
  ] }} />)}</>;
}
