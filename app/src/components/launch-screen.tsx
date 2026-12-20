// The first thing people see after the system launch screen: an amber plane and a teal plane
// fly across each other over Singapore, drawing their paths as they go (the same picture as the
// crewjio.com hero). It sits on top of the app while it gets ready and fades away; with reduced
// motion it is the finished drawing, shown briefly.
import { useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';

import { AirplaneIcon } from '@/components/icons';
import { Wordmark } from '@/components/brand';
import { useAuth } from '@/state/auth';
import { colors, fonts, space } from '@/theme';

// One arch in a 390 x 330 picture, in two halves that meet at the apex (SIN).
const W = 390;
const H = 330;
const P0 = { x: 0, y: 320 };
const C1 = { x: 97.5, y: 120 };
const APEX = { x: 195, y: 120 };
const C2 = { x: 292.5, y: 120 };
const P3 = { x: 390, y: 320 };
const LEFT = `M${P0.x} ${P0.y} Q${C1.x} ${C1.y} ${APEX.x} ${APEX.y}`;
const RIGHT = `M${APEX.x} ${APEX.y} Q${C2.x} ${C2.y} ${P3.x} ${P3.y}`;
const DOTTED = 'M-30 330 Q195 0 420 330';
const HALF_LENGTH = 300;
/** The planes stay this far (0 to 1) from the ends of the arch so they are fully on screen. */
const INSET = 0.07;
const PLANE = 34;

/** Where a plane is along the whole arch, 0 to 1, and which way it points (degrees). */
function along(s: number): { x: number; y: number; deg: number } {
  'worklet';
  const left = s < 0.5;
  const t = left ? s * 2 : (s - 0.5) * 2;
  const a = left ? P0 : APEX;
  const c = left ? C1 : C2;
  const b = left ? APEX : P3;
  const u = 1 - t;
  const x = u * u * a.x + 2 * u * t * c.x + t * t * b.x;
  const y = u * u * a.y + 2 * u * t * c.y + t * t * b.y;
  const dx = 2 * u * (c.x - a.x) + 2 * t * (b.x - c.x);
  const dy = 2 * u * (c.y - a.y) + 2 * t * (b.y - c.y);
  return { x, y, deg: (Math.atan2(dy, dx) * 180) / Math.PI + 90 };
}

const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedCircle = Animated.createAnimatedComponent(Circle);

/** How long the launch screen stays at least, so the planes get to cross. */
const FLIGHT_MS = 1500;
const MIN_MS = 1900;
const MIN_REDUCED_MS = 500;

export function LaunchScreen({ children }: { children: ReactNode }) {
  const auth = useAuth();
  const reduce = useReducedMotion();
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setWaited(true), reduce ? MIN_REDUCED_MS : MIN_MS);
    return () => clearTimeout(t);
  }, [reduce]);
  const show = !waited || auth.status === 'loading';
  return (
    <View style={styles.fill}>
      {children}
      {show ? (
        <Animated.View exiting={reduce ? undefined : FadeOut.duration(350)} style={styles.overlay} pointerEvents="auto">
          <Scene reduce={!!reduce} />
        </Animated.View>
      ) : null}
    </View>
  );
}

function Scene({ reduce }: { reduce: boolean }) {
  const { width } = useWindowDimensions();
  const box = Math.min(width, 520);
  const s = box / W;
  const progress = useSharedValue(reduce ? 1 : 0);
  const glow = useSharedValue(reduce ? 1 : 0);

  useEffect(() => {
    if (reduce) return;
    progress.value = withTiming(1, { duration: FLIGHT_MS, easing: Easing.inOut(Easing.cubic) });
    glow.value = withDelay(FLIGHT_MS * 0.4, withTiming(1, { duration: 500 }));
  }, [reduce, progress, glow]);

  // Each plane draws its own path on the way up to the apex: amber from the left, teal from the
  // right. They cross over SIN and carry on along the other side's line.
  const amberProps = useAnimatedProps(() => ({ strokeDashoffset: HALF_LENGTH * (1 - Math.min(1, progress.value * 2)) }));
  const tealProps = useAnimatedProps(() => ({ strokeDashoffset: -HALF_LENGTH * (1 - Math.min(1, progress.value * 2)) }));
  const glowProps = useAnimatedProps(() => ({ opacity: glow.value * 0.9 }));
  const haloProps = useAnimatedProps(() => ({ opacity: glow.value * 0.12 }));

  const placed = (progressNow: number, reverse: boolean) => {
    'worklet';
    const p = INSET + progressNow * (1 - 2 * INSET);
    const at = along(reverse ? 1 - p : p);
    return {
      transform: [{ translateX: at.x * s - PLANE / 2 }, { translateY: at.y * s - PLANE / 2 }, { rotate: `${reverse ? at.deg + 180 : at.deg}deg` }],
    };
  };
  const amberPlane = useAnimatedStyle(() => placed(progress.value, false));
  const tealPlane = useAnimatedStyle(() => placed(progress.value, true));
  const dash = `${HALF_LENGTH} ${HALF_LENGTH}`;

  return (
    <View style={styles.scene} accessible accessibilityLabel="CrewJio is loading">
      <View style={{ width: box, height: H * s }}>
        <Svg width={box} height={H * s} viewBox={`0 0 ${W} ${H}`}>
          <Path d={DOTTED} stroke={colors.border} strokeWidth={2} strokeDasharray="2 8" strokeLinecap="round" fill="none" />
          {reduce ? (
            <>
              <Path d={LEFT} stroke={colors.amber} strokeWidth={4} strokeLinecap="round" fill="none" />
              <Path d={RIGHT} stroke={colors.teal} strokeWidth={4} strokeLinecap="round" fill="none" />
              <Circle cx={APEX.x} cy={APEX.y} r={26} fill={colors.cloud} opacity={0.1} />
              <Circle cx={APEX.x} cy={APEX.y} r={14} fill={colors.cloud} />
            </>
          ) : (
            <>
              <AnimatedPath d={LEFT} stroke={colors.amber} strokeWidth={4} strokeLinecap="round" fill="none" strokeDasharray={dash} animatedProps={amberProps} />
              <AnimatedPath d={RIGHT} stroke={colors.teal} strokeWidth={4} strokeLinecap="round" fill="none" strokeDasharray={dash} animatedProps={tealProps} />
              <AnimatedCircle cx={APEX.x} cy={APEX.y} r={26} fill={colors.cloud} animatedProps={haloProps} />
              <AnimatedCircle cx={APEX.x} cy={APEX.y} r={14} fill={colors.cloud} animatedProps={glowProps} />
            </>
          )}
        </Svg>
        {reduce ? null : (
          <>
            <Animated.View style={[styles.plane, amberPlane]} pointerEvents="none">
              <AirplaneIcon size={PLANE} weight="fill" color={colors.amber} />
            </Animated.View>
            <Animated.View style={[styles.plane, tealPlane]} pointerEvents="none">
              <AirplaneIcon size={PLANE} weight="fill" color={colors.teal} />
            </Animated.View>
          </>
        )}
      </View>
      <Animated.View entering={reduce ? undefined : FadeIn.delay(FLIGHT_MS * 0.55).duration(450)} style={styles.word}>
        <Wordmark size={34} />
        <Text style={styles.tag}>Find the days you’re both home.</Text>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.night },
  overlay: { ...StyleSheet.absoluteFill, backgroundColor: colors.night, alignItems: 'center', justifyContent: 'center', zIndex: 100 },
  scene: { alignItems: 'center', justifyContent: 'center', gap: space.lg },
  plane: { position: 'absolute', left: 0, top: 0, width: PLANE, height: PLANE },
  word: { alignItems: 'center', gap: space.sm },
  tag: { fontFamily: fonts.regular, fontSize: 15, color: colors.muted },
});
