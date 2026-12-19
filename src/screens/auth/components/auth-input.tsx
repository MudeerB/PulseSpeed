import { ComponentRef, ReactNode, forwardRef, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, TextInput, TextInputProps, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { PulseColors, PulseFonts, PulseMotion, PulseRadius, PulseSpacing } from '@/constants/theme';

interface AuthInputProps extends TextInputProps {
  label?: string;
  labelRight?: ReactNode;
  leftIcon?: ReactNode;
  rightAdornment?: ReactNode;
  error?: string;
  height?: number;
}

export type AuthInputRef = ComponentRef<typeof TextInput>;

export const AuthInput = forwardRef<AuthInputRef, AuthInputProps>(function AuthInput(
  {
    label,
    labelRight,
    leftIcon,
    rightAdornment,
    error,
    height = 48,
    style,
    onFocus,
    onBlur,
    ...textInputProps
  },
  ref
) {
  const reducedMotion = useReducedMotion();
  const [isFocused, setIsFocused] = useState(false);
  const shakeX = useSharedValue(0);
  const prevErrorRef = useRef('');

  useEffect(() => {
    if (error && error !== prevErrorRef.current && !reducedMotion) {
      const step = PulseMotion.shakeStepMs;
      shakeX.set(
        withSequence(
          withTiming(-5, { duration: step }),
          withTiming(5, { duration: step }),
          withTiming(-3, { duration: step }),
          withTiming(3, { duration: step }),
          withTiming(0, { duration: step })
        )
      );
    }
    prevErrorRef.current = error ?? '';
  }, [error, reducedMotion, shakeX]);

  const shakeAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: shakeX.get() }],
  }));

  const hasError = Boolean(error);

  return (
    <View>
      {(label || labelRight) && (
        <View style={styles.labelRow}>
          {label ? <Text style={styles.label}>{label}</Text> : <View />}
          {labelRight}
        </View>
      )}

      <Animated.View
        style={[
          styles.inputBox,
          { minHeight: height },
          isFocused && !hasError && styles.inputBoxFocused,
          hasError && styles.inputBoxError,
          shakeAnimatedStyle,
        ]}
      >
        {leftIcon && <View style={styles.leftIcon}>{leftIcon}</View>}

        <TextInput
          ref={ref}
          placeholderTextColor={PulseColors.ink[600]}
          selectionColor={PulseColors.cobalt[500]}
          onFocus={(e) => {
            setIsFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setIsFocused(false);
            onBlur?.(e);
          }}
          style={[
            styles.input,
            leftIcon ? styles.inputWithLeftIcon : styles.inputNoLeftIcon,
            rightAdornment ? styles.inputWithRight : styles.inputNoRight,
            style,
          ]}
          {...textInputProps}
        />

        {rightAdornment && <View style={styles.rightAdornment}>{rightAdornment}</View>}
      </Animated.View>

      {hasError && (
        <Text accessibilityRole="alert" style={styles.errorText}>
          {error}
        </Text>
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: PulseSpacing.xs,
  },
  label: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 12,
    color: PulseColors.ink[500],
  },
  inputBox: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: PulseColors.surface.subtle,
    borderRadius: PulseRadius.input,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  inputBoxFocused: {
    borderColor: PulseColors.semantic.cobaltRing,
  },
  inputBoxError: {
    borderColor: PulseColors.semantic.roseRing,
    backgroundColor: PulseColors.semantic.rose50Soft,
  },
  leftIcon: {
    position: 'absolute',
    left: 12,
    justifyContent: 'center',
    alignItems: 'center',
    pointerEvents: 'none',
  },
  input: {
    flex: 1,
    fontFamily: PulseFonts.regular,
    fontSize: 14,
    color: PulseColors.ink[950],
    paddingVertical: 11,
  },
  inputWithLeftIcon: {
    paddingLeft: 38,
  },
  inputNoLeftIcon: {
    paddingLeft: 12,
  },
  inputWithRight: {
    paddingRight: 44,
  },
  inputNoRight: {
    paddingRight: 12,
  },
  rightAdornment: {
    position: 'absolute',
    right: 6,
    justifyContent: 'center',
    alignItems: 'center',
  },
  errorText: {
    fontFamily: PulseFonts.medium,
    fontSize: 11.5,
    color: PulseColors.semantic.rose600,
    marginTop: PulseSpacing.xs,
  },
});
