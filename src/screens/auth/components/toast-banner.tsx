import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  PulseColors,
  PulseFonts,
  PulseRadius,
  PulseShadows,
  PulseSpacing,
} from '@/constants/theme';

interface ToastBannerProps {
  message: string;
  visible: boolean;
}

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);

export function ToastBanner({ message, visible }: ToastBannerProps) {
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();

  const opacity = useSharedValue(0);
  const translateY = useSharedValue(-12);

  useEffect(() => {
    const duration = reducedMotion ? 100 : 260;
    if (visible) {
      opacity.set(withTiming(1, { duration, easing: EASE_OUT }));
      translateY.set(withTiming(0, { duration, easing: EASE_OUT }));
    } else {
      opacity.set(withTiming(0, { duration: 200, easing: EASE_OUT }));
      translateY.set(withTiming(reducedMotion ? 0 : -12, { duration: 200, easing: EASE_OUT }));
    }
  }, [visible, reducedMotion, opacity, translateY]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.get(),
    transform: [{ translateY: translateY.get() }],
  }));

  return (
    <View
      pointerEvents="none"
      accessibilityLiveRegion="polite"
      style={[styles.wrapper, { top: Math.max(insets.top + 10, 20) }]}
    >
      <Animated.View style={[styles.pill, animatedStyle]}>
        <View style={styles.dot} />
        <Text style={styles.text} numberOfLines={1}>
          {message}
        </Text>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: PulseSpacing.base,
    right: PulseSpacing.base,
    zIndex: 60,
    alignItems: 'center',
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: PulseSpacing.sm,
    paddingHorizontal: PulseSpacing.base,
    paddingVertical: 10,
    borderRadius: PulseRadius.full,
    backgroundColor: PulseColors.ink[950],
    boxShadow: PulseShadows.toast,
    elevation: 8,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: PulseRadius.full,
    backgroundColor: PulseColors.semantic.emerald400,
  },
  text: {
    fontFamily: PulseFonts.medium,
    fontSize: 13,
    color: PulseColors.surface.white,
  },
});

