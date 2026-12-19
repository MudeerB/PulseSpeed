import * as Haptics from 'expo-haptics';
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import {
  LayoutChangeEvent,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated, {
  Easing,
  interpolateColor,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import { PulseColors, PulseFonts, PulseMotion, PulseRadius, PulseShadows } from '@/constants/theme';

const AnimatedPath = Animated.createAnimatedComponent(Path);

const EASE_OUT = Easing.bezier(0.16, 1, 0.3, 1);
const EASE_BOUNCE_WIDTH = Easing.bezier(0.34, 1.3, 0.64, 1);
const EASE_BOUNCE_CHECK = Easing.bezier(0.34, 1.45, 0.64, 1);

export interface MorphButtonHandle {
  triggerSuccess: (options?: { holdMs?: number; onComplete?: () => void }) => boolean;
  reset: () => void;
}

interface MorphButtonProps {
  label: string;
  onPress: () => void;
  variant?: 'cobalt' | 'dark';
  height?: number;
  borderRadius?: number;
  fontSize?: number;
  disabled?: boolean;
  accessibilityLabel?: string;
}

export const MorphButton = forwardRef<MorphButtonHandle, MorphButtonProps>(
  function MorphButton(
    {
      label,
      onPress,
      variant = 'cobalt',
      height = 48,
      borderRadius = PulseRadius.button,
      fontSize = 14.5,
      disabled = false,
      accessibilityLabel,
    },
    ref
  ) {
    const reducedMotion = useReducedMotion();
    const [containerWidth, setContainerWidth] = useState(0);
    const [isMorphing, setIsMorphing] = useState(false);

    const morphingRef = useRef(false);
    const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);

    const baseBg = variant === 'dark' ? PulseColors.ink[950] : PulseColors.cobalt[600];

    const pressScale = useSharedValue(1);
    const widthProgress = useSharedValue(0); // 0 = full width, 1 = circle
    const colorProgress = useSharedValue(0); // 0 = baseBg, 1 = emerald500
    const radiusValue = useSharedValue(borderRadius);
    const labelOpacity = useSharedValue(1);
    const labelScale = useSharedValue(1);
    const checkOpacity = useSharedValue(0);
    const checkScale = useSharedValue(0.65);
    const checkOffset = useSharedValue(24);

    const clearTimers = useCallback(() => {
      timersRef.current.forEach((id) => clearTimeout(id));
      timersRef.current = [];
    }, []);

    const reset = useCallback(() => {
      clearTimers();
      morphingRef.current = false;
      setIsMorphing(false);

      pressScale.set(1);
      widthProgress.set(0);
      colorProgress.set(0);
      radiusValue.set(borderRadius);
      labelOpacity.set(1);
      labelScale.set(1);
      checkOpacity.set(0);
      checkScale.set(0.65);
      checkOffset.set(24);
    }, [
      borderRadius,
      checkOffset,
      checkOpacity,
      checkScale,
      clearTimers,
      colorProgress,
      labelOpacity,
      labelScale,
      pressScale,
      radiusValue,
      widthProgress,
    ]);

    useEffect(() => {
      return () => clearTimers();
    }, [clearTimers]);

    const triggerSuccess = useCallback(
      ({ holdMs = PulseMotion.morphHoldMs, onComplete }: { holdMs?: number; onComplete?: () => void } = {}) => {
        if (morphingRef.current) return false;

        morphingRef.current = true;
        setIsMorphing(true);

        if (Platform.OS !== 'web') {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        }

        if (reducedMotion) {
          colorProgress.set(withTiming(1, { duration: 100 }));
          labelOpacity.set(withTiming(0, { duration: 80 }));
          checkOpacity.set(withTiming(1, { duration: 100 }));
          checkScale.set(1);
          checkOffset.set(0);
        } else {
          widthProgress.set(withTiming(1, { duration: 260, easing: EASE_BOUNCE_WIDTH }));
          radiusValue.set(withTiming(height / 2, { duration: 240, easing: EASE_OUT }));
          colorProgress.set(withTiming(1, { duration: 200 }));
          labelOpacity.set(withTiming(0, { duration: 130 }));
          labelScale.set(withTiming(0.82, { duration: 160 }));
          checkOpacity.set(withDelay(90, withTiming(1, { duration: 150 })));
          checkScale.set(withDelay(90, withTiming(1, { duration: 240, easing: EASE_BOUNCE_CHECK })));
          checkOffset.set(withDelay(120, withTiming(0, { duration: 230, easing: EASE_OUT })));
        }

        const waitMs = reducedMotion ? Math.min(140, holdMs) : holdMs;
        const primaryTimer = setTimeout(() => {
          onComplete?.();
          const cleanupTimer = setTimeout(() => {
            reset();
          }, 240);
          timersRef.current.push(cleanupTimer);
        }, waitMs);

        timersRef.current.push(primaryTimer);
        return true;
      },
      [
        checkOffset,
        checkOpacity,
        checkScale,
        colorProgress,
        height,
        labelOpacity,
        labelScale,
        radiusValue,
        reducedMotion,
        reset,
        widthProgress,
      ]
    );

    useImperativeHandle(ref, () => ({ triggerSuccess, reset }), [reset, triggerSuccess]);

    const handleLayout = (event: LayoutChangeEvent) => {
      const nextWidth = event.nativeEvent.layout.width;
      if (nextWidth > 0 && nextWidth !== containerWidth) {
        setContainerWidth(nextWidth);
      }
    };

    const handlePressIn = () => {
      if (disabled || isMorphing) return;
      if (!reducedMotion) {
        pressScale.set(withTiming(0.985, { duration: 110, easing: EASE_OUT }));
      }
    };

    const handlePressOut = () => {
      if (!reducedMotion) {
        pressScale.set(withTiming(1, { duration: 140, easing: EASE_OUT }));
      }
    };

    const handlePress = () => {
      if (disabled || isMorphing) return;
      if (Platform.OS !== 'web') {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      }
      onPress();
    };

    const buttonAnimatedStyle = useAnimatedStyle(() => {
      const progress = widthProgress.get();
      const targetWidth =
        containerWidth > height
          ? containerWidth - (containerWidth - height) * progress
          : undefined;

      return {
        width: targetWidth ?? '100%',
        borderRadius: radiusValue.get(),
        backgroundColor: interpolateColor(
          colorProgress.get(),
          [0, 1],
          [baseBg, PulseColors.semantic.emerald500]
        ),
        transform: [{ scale: pressScale.get() }],
      };
    });

    const labelAnimatedStyle = useAnimatedStyle(() => ({
      opacity: labelOpacity.get(),
      transform: [{ scale: labelScale.get() }],
    }));

    const checkAnimatedStyle = useAnimatedStyle(() => ({
      opacity: checkOpacity.get(),
      transform: [{ scale: checkScale.get() }],
    }));

    const checkPathProps = useAnimatedProps(() => ({
      strokeDashoffset: checkOffset.get(),
    }));

    return (
      <View onLayout={handleLayout} style={styles.outerWrapper}>
        <Pressable
          onPress={handlePress}
          onPressIn={handlePressIn}
          onPressOut={handlePressOut}
          disabled={disabled || isMorphing}
          pressRetentionOffset={12}
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabel ?? label}
          accessibilityState={{ disabled: disabled || isMorphing, busy: isMorphing }}
          style={styles.pressableCenter}
        >
          <Animated.View
            style={[
              styles.button,
              {
                height,
                boxShadow: isMorphing ? PulseShadows.morphSuccess : PulseShadows.actionBtn,
              },
              buttonAnimatedStyle,
            ]}
          >
            <Animated.View
              pointerEvents="none"
              style={[styles.labelWrapper, labelAnimatedStyle]}
            >
              <Text style={[styles.label, { fontSize }]} numberOfLines={1}>
                {label}
              </Text>
            </Animated.View>

            <Animated.View
              pointerEvents="none"
              style={[styles.checkOverlay, checkAnimatedStyle]}
            >
              <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
                <AnimatedPath
                  d="M5 13l4 4L19 7"
                  stroke="#FFFFFF"
                  strokeWidth={2.6}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeDasharray="24"
                  animatedProps={checkPathProps}
                />
              </Svg>
            </Animated.View>
          </Animated.View>
        </Pressable>
      </View>
    );
  }
);

const styles = StyleSheet.create({
  outerWrapper: {
    width: '100%',
    alignItems: 'center',
  },
  pressableCenter: {
    width: '100%',
    alignItems: 'center',
  },
  button: {
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    elevation: 4,
  },
  labelWrapper: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  label: {
    fontFamily: PulseFonts.semiBold,
    color: PulseColors.surface.white,
    letterSpacing: -0.1,
  },
  checkOverlay: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    transform: [{ translateY: -0.5 }],
  },
});
