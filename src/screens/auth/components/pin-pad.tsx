import * as Haptics from 'expo-haptics';
import { useEffect, useRef } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { PulseColors, PulseFonts, PulseMotion, PulseRadius, PulseSpacing } from '@/constants/theme';
import { BackspaceIcon, FingerprintIcon } from '@/screens/auth/components/auth-icons';
import { PIN_LENGTH } from '@/utils/validation';

interface PinPadProps {
  pin: string;
  onChangePin: (nextPin: string) => void;
  error?: string;
  disabled?: boolean;
  showBiometricShortcut?: boolean;
  onBiometricPress?: () => void;
}

const KEYPAD_ROWS = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  ['biometric', '0', 'backspace'],
] as const;

export function PinPad({
  pin,
  onChangePin,
  error,
  disabled = false,
  showBiometricShortcut = false,
  onBiometricPress,
}: PinPadProps) {
  const reducedMotion = useReducedMotion();
  const shakeX = useSharedValue(0);
  const prevErrorRef = useRef('');

  useEffect(() => {
    if (error && error !== prevErrorRef.current && !reducedMotion) {
      const step = PulseMotion.shakeStepMs;
      shakeX.set(
        withSequence(
          withTiming(-6, { duration: step }),
          withTiming(6, { duration: step }),
          withTiming(-4, { duration: step }),
          withTiming(4, { duration: step }),
          withTiming(0, { duration: step })
        )
      );
    }
    prevErrorRef.current = error ?? '';
  }, [error, reducedMotion, shakeX]);

  const dotsAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: shakeX.get() }],
  }));

  const handleDigit = (digit: string) => {
    if (disabled || pin.length >= PIN_LENGTH) return;
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    onChangePin(pin + digit);
  };

  const handleBackspace = () => {
    if (disabled || pin.length === 0) return;
    if (Platform.OS !== 'web') {
      Haptics.selectionAsync().catch(() => {});
    }
    onChangePin(pin.slice(0, -1));
  };

  const hasError = Boolean(error);

  return (
    <View style={styles.container}>
      {/* 4 PIN Dots */}
      <Animated.View style={[styles.dotsRow, dotsAnimatedStyle]}>
        {Array.from({ length: PIN_LENGTH }).map((_, index) => {
          const filled = index < pin.length;
          return (
            <View
              key={index}
              style={[
                styles.dot,
                filled && styles.dotFilled,
                hasError && styles.dotError,
              ]}
            />
          );
        })}
      </Animated.View>

      {hasError ? (
        <Text accessibilityRole="alert" style={styles.errorText}>
          {error}
        </Text>
      ) : (
        <Text style={styles.helperText}>Enter your {PIN_LENGTH}-digit vault PIN</Text>
      )}

      {/* Tactile Numeric Keypad */}
      <View style={styles.grid}>
        {KEYPAD_ROWS.map((row, rowIndex) => (
          <View key={rowIndex} style={styles.gridRow}>
            {row.map((cell) => {
              if (cell === 'biometric') {
                if (!showBiometricShortcut || !onBiometricPress) {
                  return <View key="empty-slot" style={styles.keySpacer} />;
                }
                return (
                  <Pressable
                    key="biometric"
                    onPress={onBiometricPress}
                    disabled={disabled}
                    accessibilityRole="button"
                    accessibilityLabel="Use Fingerprint instead"
                    style={({ pressed }) => [
                      styles.keyButton,
                      styles.keyButtonAlt,
                      pressed && styles.keyButtonPressed,
                    ]}
                  >
                    <FingerprintIcon size={22} color={PulseColors.cobalt[600]} />
                  </Pressable>
                );
              }

              if (cell === 'backspace') {
                return (
                  <Pressable
                    key="backspace"
                    onPress={handleBackspace}
                    disabled={disabled || pin.length === 0}
                    accessibilityRole="button"
                    accessibilityLabel="Delete digit"
                    style={({ pressed }) => [
                      styles.keyButton,
                      styles.keyButtonAlt,
                      pressed && styles.keyButtonPressed,
                      pin.length === 0 && styles.keyDisabled,
                    ]}
                  >
                    <BackspaceIcon size={20} color={PulseColors.ink[900]} />
                  </Pressable>
                );
              }

              return (
                <Pressable
                  key={cell}
                  onPress={() => handleDigit(cell)}
                  disabled={disabled}
                  accessibilityRole="button"
                  accessibilityLabel={`Digit ${cell}`}
                  style={({ pressed }) => [
                    styles.keyButton,
                    pressed && styles.keyButtonPressed,
                    disabled && styles.keyDisabled,
                  ]}
                >
                  <Text style={styles.keyDigit}>{cell}</Text>
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
    marginBottom: 10,
  },
  dot: {
    width: 15,
    height: 15,
    borderRadius: PulseRadius.full,
    backgroundColor: PulseColors.surface.subtle,
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
  },
  dotFilled: {
    backgroundColor: PulseColors.cobalt[600],
    borderColor: PulseColors.cobalt[600],
  },
  dotError: {
    backgroundColor: PulseColors.semantic.rose500,
    borderColor: PulseColors.semantic.rose500,
  },
  helperText: {
    fontFamily: PulseFonts.medium,
    fontSize: 12,
    color: PulseColors.ink[500],
    marginBottom: PulseSpacing.base,
  },
  errorText: {
    fontFamily: PulseFonts.medium,
    fontSize: 12,
    color: PulseColors.semantic.rose600,
    marginBottom: PulseSpacing.base,
    textAlign: 'center',
  },
  grid: {
    alignSelf: 'stretch',
    gap: 10,
  },
  gridRow: {
    flexDirection: 'row',
    gap: 10,
  },
  keyButton: {
    flex: 1,
    minHeight: 54,
    borderRadius: PulseRadius.snapshot,
    backgroundColor: PulseColors.surface.subtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyButtonAlt: {
    backgroundColor: '#F8FAFC',
  },
  keyButtonPressed: {
    backgroundColor: '#E2E8F0',
    transform: [{ scale: 0.96 }],
  },
  keyDisabled: {
    opacity: 0.45,
  },
  keySpacer: {
    flex: 1,
    minHeight: 54,
  },
  keyDigit: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 21,
    color: PulseColors.ink[950],
    fontVariant: ['tabular-nums'],
  },
});

