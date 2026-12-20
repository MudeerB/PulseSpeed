import * as Haptics from 'expo-haptics';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import {
  PulseColors,
  PulseFonts,
  PulseMotion,
  PulseRadius,
  PulseShadows,
  PulseSpacing,
} from '@/constants/theme';
import { FingerprintIcon, UserAvatarSvg } from '@/screens/auth/components/auth-icons';
import { MorphButton, MorphButtonHandle } from '@/screens/auth/components/morph-button';
import { PinPad } from '@/screens/auth/components/pin-pad';
import { AuthService, BIOMETRIC_PIN_INTERVAL_HOURS } from '@/services/auth-service';
import { OfflineAuthState, OfflineUser, SecurityState } from '@/types/auth';
import { PIN_LENGTH } from '@/utils/validation';

interface VaultLockCardProps {
  authState: OfflineAuthState;
  onUnlockSuccess: (user: OfflineUser, security: SecurityState, message: string) => void;
  onStateRefresh: () => Promise<void>;
}

const EASE_PULSE = Easing.bezier(0.16, 1, 0.3, 1);

export function VaultLockCard({
  authState,
  onUnlockSuccess,
  onStateRefresh,
}: VaultLockCardProps) {
  const reducedMotion = useReducedMotion();
  const user = authState.user!;
  const security = authState.security!;

  const canResetPinWithBiometrics =
    security.biometricsEnabled && authState.biometricCapability.isAvailable;

  const canUseBiometrics =
    canResetPinWithBiometrics && !authState.isPinRequired;

  const [entryMode, setEntryMode] = useState<'biometric' | 'pin'>(
    canUseBiometrics ? 'biometric' : 'pin'
  );
  const effectiveMode = canUseBiometrics ? entryMode : 'pin';
  const [pin, setPin] = useState('');
  const [pinError, setPinError] = useState('');
  const [bioError, setBioError] = useState('');
  const [secretMissing, setSecretMissing] = useState(false);
  const [isResettingPin, setIsResettingPin] = useState(false);
  const [isBusy, setIsBusy] = useState(false);

  const bioMorphRef = useRef<MorphButtonHandle>(null);
  const hasAutoPromptedRef = useRef(false);
  const pinVerifyInFlightRef = useRef(false);

  const pulseScale = useSharedValue(0.95);
  const pulseOpacity = useSharedValue(0.7);

  useEffect(() => {
    if (effectiveMode === 'biometric' && !reducedMotion) {
      pulseScale.set(0.95);
      pulseOpacity.set(0.7);
      pulseScale.set(withRepeat(withTiming(1.26, { duration: 1800, easing: EASE_PULSE }), -1, false));
      pulseOpacity.set(withRepeat(withTiming(0, { duration: 1800, easing: EASE_PULSE }), -1, false));
    } else {
      cancelAnimation(pulseScale);
      cancelAnimation(pulseOpacity);
      pulseScale.set(0.95);
      pulseOpacity.set(0);
    }
    return () => {
      cancelAnimation(pulseScale);
      cancelAnimation(pulseOpacity);
    };
  }, [effectiveMode, pulseOpacity, pulseScale, reducedMotion]);

  const pulseRingStyle = useAnimatedStyle(() => ({
    opacity: pulseOpacity.get(),
    transform: [{ scale: pulseScale.get() }],
  }));

  const handleBiometricVerify = useCallback(async () => {
    if (isBusy) return;
    setBioError('');
    setIsBusy(true);

    try {
      const result = await AuthService.unlockWithBiometrics();
      if (result.success && result.user && result.security) {
        const remainingHours =
          result.biometricRemainingHours ?? BIOMETRIC_PIN_INTERVAL_HOURS;
        const msg = `Fingerprint verified (${remainingHours}h until next PIN check)`;

        bioMorphRef.current?.triggerSuccess({
          holdMs: PulseMotion.morphHoldMs,
          onComplete: () => {
            setIsBusy(false);
            onUnlockSuccess(result.user!, result.security!, msg);
          },
        });
        return;
      }

      await onStateRefresh();
      setIsBusy(false);

      if (result.lockedToPin) {
        setEntryMode('pin');
        setPin('');
        setPinError(result.error ?? 'PIN required to continue.');
        if (Platform.OS !== 'web') {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
        }
        return;
      }

      if (result.error === 'Switched to PIN entry') {
        setEntryMode('pin');
        setPin('');
        setPinError('');
        return;
      }

      setBioError(result.error ?? 'Fingerprint verification failed.');
    } catch {
      setIsBusy(false);
      setBioError('Biometric check unavailable. Enter PIN instead.');
    }
  }, [isBusy, onStateRefresh, onUnlockSuccess]);

  useEffect(() => {
    if (canUseBiometrics && !hasAutoPromptedRef.current) {
      hasAutoPromptedRef.current = true;
      const timer = setTimeout(() => {
        handleBiometricVerify();
      }, 280);
      return () => clearTimeout(timer);
    }
  }, [canUseBiometrics, handleBiometricVerify]);

  const handlePinChange = async (nextPin: string) => {
    setPin(nextPin);
    if (pinError) setPinError('');
    if (secretMissing) setSecretMissing(false);

    if (nextPin.length === PIN_LENGTH && !isBusy && !pinVerifyInFlightRef.current) {
      pinVerifyInFlightRef.current = true;
      setIsBusy(true);
      try {
        if (isResettingPin) {
          const result = await AuthService.resetPinWithBiometrics(nextPin);

          if (result.success && result.user && result.security) {
            if (Platform.OS !== 'web') {
              Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
            }
            setIsResettingPin(false);
            onUnlockSuccess(
              result.user,
              result.security,
              'PIN reset • Fingerprint re-enabled for 72h'
            );
            return;
          }

          if (Platform.OS !== 'web') {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
          }
          setPin('');
          setPinError(result.error ?? 'Unable to reset PIN.');
          return;
        }

        const result = await AuthService.unlockWithPin(nextPin);

        if (result.success && result.user && result.security) {
          if (Platform.OS !== 'web') {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
          }
          const restoredMsg = result.security.biometricsEnabled
            ? 'PIN verified • Fingerprint re-enabled for 72h'
            : 'Vault unlocked';
          onUnlockSuccess(result.user, result.security, restoredMsg);
          return;
        }

        if (Platform.OS !== 'web') {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
        }
        setPin('');
        setSecretMissing(Boolean(result.secretMissing));
        setPinError(result.error ?? 'Incorrect PIN.');
      } catch {
        if (Platform.OS !== 'web') {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
        }
        setPin('');
        setPinError('Unable to verify PIN right now. Please try again.');
      } finally {
        pinVerifyInFlightRef.current = false;
        setIsBusy(false);
      }
    }
  };

  const handleResetVaultSetup = () => {
    const performReset = async () => {
      await AuthService.resetOfflineAccount();
      await onStateRefresh();
    };

    if (Platform.OS === 'web') {
      const confirmed =
        typeof window !== 'undefined' &&
        window.confirm(
          'Reset Vault Setup? This clears your local profile, PIN, and offline data so you can set a new PIN.'
        );
      if (confirmed) {
        void performReset();
      }
      return;
    }

    Alert.alert(
      'Reset Vault Setup?',
      'Your device keystore no longer has the saved PIN key. Resetting lets you set up a new User ID and PIN.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Reset Vault',
          style: 'destructive',
          onPress: () => {
            void performReset();
          },
        },
      ]
    );
  };

  const lockBannerText =
    authState.pinRequiredReason === 'periodic'
      ? `Security check: Enter your PIN after ${BIOMETRIC_PIN_INTERVAL_HOURS} hours to re-enable biometrics.`
      : authState.pinRequiredReason === 'biometric_failures'
        ? 'Fingerprint locked after failed attempts. Enter your PIN to unlock and reset.'
        : null;

  return (
    <View style={styles.card}>
      {/* User Identity Header */}
      <View style={styles.userRow}>
        <View style={styles.avatarRing}>
          <UserAvatarSvg size={44} />
        </View>
        <View style={styles.userMeta}>
          <Text style={styles.userName}>{user.displayName}</Text>
          <Text style={styles.userId}>@{user.id} • Offline Vault</Text>
        </View>
      </View>

      {effectiveMode === 'biometric' ? (
        <View style={styles.biometricPanel}>
          <View style={styles.bioRingContainer}>
            <Animated.View style={[styles.pulseRing, pulseRingStyle]} />
            <View style={styles.bioCircle}>
              <FingerprintIcon size={34} color={PulseColors.cobalt[600]} />
            </View>
          </View>

          <View style={styles.counterPill}>
            <View style={styles.counterDot} />
            <Text style={styles.counterText}>
              Fingerprint active · {authState.biometricRemainingHours}h left before PIN check
            </Text>
          </View>

          <Text style={styles.bioTitle}>Touch Fingerprint Sensor</Text>
          <Text style={styles.bioSubtitle}>
            Verify your identity to open your offline expense tracker.
          </Text>

          {bioError ? (
            <Text accessibilityRole="alert" style={styles.bioError}>
              {bioError}
            </Text>
          ) : null}

          <View style={styles.bioActions}>
            <MorphButton
              ref={bioMorphRef}
              label="Verify with Fingerprint"
              onPress={handleBiometricVerify}
              disabled={isBusy}
            />

            <Pressable
              onPress={() => {
                if (Platform.OS !== 'web') {
                  Haptics.selectionAsync().catch(() => {});
                }
                setBioError('');
                setPin('');
                setPinError('');
                setEntryMode('pin');
              }}
              accessibilityRole="button"
              accessibilityLabel="Enter PIN instead"
              style={({ pressed }) => [
                styles.enterPinBtn,
                pressed && styles.enterPinBtnPressed,
              ]}
            >
              <Text style={styles.enterPinBtnText}>Enter PIN instead</Text>
            </Pressable>
          </View>
        </View>
      ) : (
        <View style={styles.pinPanel}>
          {isResettingPin ? (
            <View style={styles.resetInfoBanner}>
              <Text style={styles.resetInfoBannerText}>
                Enter a new {PIN_LENGTH}-digit PIN. You&apos;ll confirm with your fingerprint to save it without erasing any data.
              </Text>
            </View>
          ) : lockBannerText ? (
            <View style={styles.lockBanner}>
              <Text style={styles.lockBannerText}>{lockBannerText}</Text>
            </View>
          ) : null}

          <PinPad
            pin={pin}
            onChangePin={handlePinChange}
            error={pinError}
            disabled={isBusy}
            showBiometricShortcut={canUseBiometrics && !isResettingPin}
            onBiometricPress={() => {
              setPinError('');
              setBioError('');
              setEntryMode('biometric');
              setTimeout(() => handleBiometricVerify(), 80);
            }}
          />

          {isResettingPin ? (
            <Pressable
              onPress={() => {
                setIsResettingPin(false);
                setPin('');
                setPinError('');
              }}
              accessibilityRole="button"
              accessibilityLabel="Cancel PIN reset"
              style={({ pressed }) => [
                styles.enterPinBtn,
                pressed && styles.enterPinBtnPressed,
              ]}
            >
              <Text style={styles.enterPinBtnText}>Cancel</Text>
            </Pressable>
          ) : canResetPinWithBiometrics ? (
            <Pressable
              onPress={() => {
                if (Platform.OS !== 'web') {
                  Haptics.selectionAsync().catch(() => {});
                }
                setIsResettingPin(true);
                setPin('');
                setPinError('');
                setSecretMissing(false);
              }}
              accessibilityRole="button"
              accessibilityLabel="Forgot PIN? Reset with Fingerprint"
              style={({ pressed }) => [
                styles.recoverPinBtn,
                pressed && styles.recoverPinBtnPressed,
              ]}
            >
              <Text style={styles.recoverPinBtnText}>
                Forgot PIN? Reset with Fingerprint
              </Text>
            </Pressable>
          ) : null}

          {secretMissing && !isResettingPin ? (
            <Pressable
              onPress={handleResetVaultSetup}
              accessibilityRole="button"
              accessibilityLabel="Reset Vault Setup"
              style={({ pressed }) => [
                styles.resetVaultBtn,
                pressed && styles.resetVaultBtnPressed,
              ]}
            >
              <Text style={styles.resetVaultBtnText}>Reset Vault Setup</Text>
            </Pressable>
          ) : null}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: PulseColors.surface.white,
    borderRadius: PulseRadius.card,
    padding: PulseSpacing.lg,
    borderWidth: 1,
    borderColor: PulseColors.surface.cardBorder,
    boxShadow: PulseShadows.heroCard,
    elevation: 6,
  },
  userRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingBottom: PulseSpacing.base,
    marginBottom: PulseSpacing.base,
    borderBottomWidth: 1,
    borderBottomColor: PulseColors.surface.divider,
  },
  avatarRing: {
    width: 50,
    height: 50,
    borderRadius: PulseRadius.full,
    backgroundColor: PulseColors.avatar.ring,
    alignItems: 'center',
    justifyContent: 'center',
  },
  userMeta: {
    flex: 1,
  },
  userName: {
    fontFamily: PulseFonts.bold,
    fontSize: 16,
    color: PulseColors.ink[950],
  },
  userId: {
    fontFamily: PulseFonts.medium,
    fontSize: 12,
    color: PulseColors.ink[500],
    marginTop: 2,
  },
  biometricPanel: {
    alignItems: 'center',
  },
  bioRingContainer: {
    width: 72,
    height: 72,
    marginVertical: PulseSpacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pulseRing: {
    ...StyleSheet.absoluteFill,
    borderRadius: PulseRadius.full,
    backgroundColor: PulseColors.semantic.passkeyRing,
  },
  bioCircle: {
    width: 72,
    height: 72,
    borderRadius: PulseRadius.full,
    backgroundColor: PulseColors.cobalt[100],
    alignItems: 'center',
    justifyContent: 'center',
  },
  counterPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: PulseRadius.full,
    backgroundColor: PulseColors.surface.subtle,
    marginTop: PulseSpacing.sm,
    marginBottom: PulseSpacing.md,
  },
  counterDot: {
    width: 6,
    height: 6,
    borderRadius: PulseRadius.full,
    backgroundColor: PulseColors.cobalt[500],
  },
  counterText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 11.5,
    color: PulseColors.ink[500],
  },
  bioTitle: {
    fontFamily: PulseFonts.bold,
    fontSize: 17,
    color: PulseColors.ink[950],
    textAlign: 'center',
  },
  bioSubtitle: {
    fontFamily: PulseFonts.regular,
    fontSize: 12.5,
    lineHeight: 18,
    color: PulseColors.ink[500],
    textAlign: 'center',
    marginTop: 4,
    marginBottom: PulseSpacing.lg,
  },
  bioError: {
    fontFamily: PulseFonts.medium,
    fontSize: 12,
    color: PulseColors.semantic.rose600,
    textAlign: 'center',
    marginBottom: PulseSpacing.md,
  },
  bioActions: {
    alignSelf: 'stretch',
    gap: 10,
  },
  enterPinBtn: {
    minHeight: 48,
    borderRadius: PulseRadius.button,
    backgroundColor: PulseColors.surface.subtle,
    borderWidth: 1,
    borderColor: PulseColors.surface.oauthBorder,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  enterPinBtnPressed: {
    backgroundColor: '#E2E8F0',
  },
  enterPinBtnText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 13.5,
    color: PulseColors.ink[900],
  },
  pinPanel: {
    gap: PulseSpacing.md,
  },
  lockBanner: {
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: PulseRadius.input,
    padding: 12,
    marginBottom: 4,
  },
  lockBannerText: {
    fontFamily: PulseFonts.medium,
    fontSize: 12,
    lineHeight: 17,
    color: '#92400E',
    textAlign: 'center',
  },
  resetInfoBanner: {
    backgroundColor: PulseColors.cobalt[100],
    borderWidth: 1,
    borderColor: '#BFDBFE',
    borderRadius: PulseRadius.input,
    padding: 12,
    marginBottom: 4,
  },
  resetInfoBannerText: {
    fontFamily: PulseFonts.medium,
    fontSize: 12,
    lineHeight: 17,
    color: PulseColors.cobalt[600],
    textAlign: 'center',
  },
  recoverPinBtn: {
    marginTop: 4,
    minHeight: 44,
    borderRadius: PulseRadius.input,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  recoverPinBtnPressed: {
    backgroundColor: PulseColors.cobalt[100],
  },
  recoverPinBtnText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 13,
    color: PulseColors.cobalt[600],
  },
  resetVaultBtn: {
    marginTop: 12,
    minHeight: 44,
    borderRadius: PulseRadius.input,
    backgroundColor: '#FFF1F2',
    borderWidth: 1,
    borderColor: 'rgba(225, 29, 72, 0.25)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  resetVaultBtnPressed: {
    backgroundColor: '#FFE4E6',
  },
  resetVaultBtnText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 13,
    color: PulseColors.semantic.rose700,
  },
});

