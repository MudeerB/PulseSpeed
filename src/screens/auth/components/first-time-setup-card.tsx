import * as Haptics from 'expo-haptics';
import { useRef, useState } from 'react';
import { Keyboard, Platform, Pressable, StyleSheet, Switch, Text, View } from 'react-native';

import {
  PulseColors,
  PulseFonts,
  PulseMotion,
  PulseRadius,
  PulseShadows,
  PulseSpacing,
} from '@/constants/theme';
import {
  EyeIcon,
  FingerprintIcon,
  IdBadgeIcon,
  LockIcon,
  UserIcon,
} from '@/screens/auth/components/auth-icons';
import { AuthInput, AuthInputRef } from '@/screens/auth/components/auth-input';
import { MorphButton, MorphButtonHandle } from '@/screens/auth/components/morph-button';
import { AuthService, BIOMETRIC_PIN_INTERVAL_HOURS } from '@/services/auth-service';
import { BiometricCapability, OfflineUser, SecurityState } from '@/types/auth';
import { PIN_LENGTH, validatePin, validateUserId } from '@/utils/validation';

interface FirstTimeSetupCardProps {
  biometricCapability: BiometricCapability;
  onSetupComplete: (user: OfflineUser, security: SecurityState, message: string) => void;
  onShowToast: (message: string) => void;
}

export function FirstTimeSetupCard({
  biometricCapability,
  onSetupComplete,
  onShowToast,
}: FirstTimeSetupCardProps) {
  const [userId, setUserId] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [enableBiometrics, setEnableBiometrics] = useState(biometricCapability.isAvailable);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [userIdError, setUserIdError] = useState('');
  const [pinError, setPinError] = useState('');
  const [confirmPinError, setConfirmPinError] = useState('');
  const [generalError, setGeneralError] = useState('');

  const displayNameRef = useRef<AuthInputRef>(null);
  const pinRef = useRef<AuthInputRef>(null);
  const confirmPinRef = useRef<AuthInputRef>(null);
  const submitBtnRef = useRef<MorphButtonHandle>(null);

  const handleCreateAccount = async () => {
    if (isSubmitting) return;
    Keyboard.dismiss();
    setGeneralError('');

    let valid = true;
    const idErr = validateUserId(userId);
    if (idErr) {
      setUserIdError(idErr);
      valid = false;
    }

    const pErr = validatePin(pin);
    if (pErr) {
      setPinError(pErr);
      valid = false;
    }

    if (confirmPin !== pin) {
      setConfirmPinError('PINs do not match.');
      valid = false;
    }

    if (!valid) {
      if (Platform.OS !== 'web') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      }
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await AuthService.registerOfflineUser({
        userId,
        displayName,
        pin,
        enableBiometrics,
      });

      if (!result.success || !result.user || !result.security) {
        setGeneralError(result.error ?? 'Unable to create offline vault.');
        if (Platform.OS !== 'web') {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
        }
        setIsSubmitting(false);
        return;
      }

      const { user, security } = result;
      submitBtnRef.current?.triggerSuccess({
        holdMs: PulseMotion.morphHoldMs,
        onComplete: () => {
          setIsSubmitting(false);
          onSetupComplete(
            user,
            security,
            security.biometricsEnabled
              ? 'Offline vault & fingerprint ready'
              : 'Offline vault created'
          );
        },
      });
    } catch {
      setGeneralError('Failed to save profile to offline storage.');
      setIsSubmitting(false);
    }
  };

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <View style={styles.stepPill}>
          <Text style={styles.stepPillText}>First-Time Setup</Text>
        </View>
      </View>

      <View style={styles.fields}>
        <AuthInput
          label="User ID"
          value={userId}
          onChangeText={(text) => {
            setUserId(text);
            if (userIdError) setUserIdError('');
            if (generalError) setGeneralError('');
          }}
          placeholder="your_user_id"
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="next"
          onSubmitEditing={() => displayNameRef.current?.focus()}
          leftIcon={<IdBadgeIcon size={16} color={PulseColors.ink[400]} />}
          error={userIdError}
        />

        <AuthInput
          ref={displayNameRef}
          label="Display Name (Optional)"
          value={displayName}
          onChangeText={setDisplayName}
          placeholder="Your Name"
          autoCapitalize="words"
          returnKeyType="next"
          onSubmitEditing={() => pinRef.current?.focus()}
          leftIcon={<UserIcon size={16} color={PulseColors.ink[400]} />}
        />

        <AuthInput
          ref={pinRef}
          label={`Create ${PIN_LENGTH}-Digit PIN`}
          value={pin}
          onChangeText={(text) => {
            const digitsOnly = text.replace(/\D/g, '').slice(0, PIN_LENGTH);
            setPin(digitsOnly);
            if (pinError) setPinError('');
          }}
          placeholder="••••"
          keyboardType="number-pad"
          maxLength={PIN_LENGTH}
          secureTextEntry={!showPin}
          returnKeyType="next"
          onSubmitEditing={() => confirmPinRef.current?.focus()}
          leftIcon={
            <View style={styles.lockIconNudge}>
              <LockIcon size={16} color={PulseColors.ink[400]} />
            </View>
          }
          rightAdornment={
            <Pressable
              onPress={() => setShowPin((prev) => !prev)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={showPin ? 'Hide PIN' : 'Show PIN'}
              style={({ pressed }) => [styles.eyeButton, pressed && styles.eyeButtonPressed]}
            >
              <EyeIcon size={16} color={PulseColors.ink[400]} visible={showPin} />
            </Pressable>
          }
          error={pinError}
        />

        <AuthInput
          ref={confirmPinRef}
          label="Confirm PIN"
          value={confirmPin}
          onChangeText={(text) => {
            const digitsOnly = text.replace(/\D/g, '').slice(0, PIN_LENGTH);
            setConfirmPin(digitsOnly);
            if (confirmPinError) setConfirmPinError('');
          }}
          placeholder="••••"
          keyboardType="number-pad"
          maxLength={PIN_LENGTH}
          secureTextEntry={!showPin}
          returnKeyType="done"
          onSubmitEditing={handleCreateAccount}
          leftIcon={
            <View style={styles.lockIconNudge}>
              <LockIcon size={16} color={PulseColors.ink[400]} />
            </View>
          }
          error={confirmPinError}
        />

        {/* Biometric Fingerprint Toggle Card */}
        <View style={styles.biometricRow}>
          <View style={styles.biometricIconWrap}>
            <FingerprintIcon
              size={20}
              color={
                biometricCapability.isAvailable
                  ? PulseColors.cobalt[600]
                  : PulseColors.ink[400]
              }
            />
          </View>
          <View style={styles.biometricCopy}>
            <Text style={styles.biometricTitle}>Enable Fingerprint Unlock</Text>
            <Text style={styles.biometricSubtitle}>
              {biometricCapability.isAvailable
                ? `Allows quick fingerprint unlocks for ${BIOMETRIC_PIN_INTERVAL_HOURS} hours before requiring your PIN.`
                : 'No fingerprint enrolled on this device yet. You can enable it later in Settings.'}
            </Text>
          </View>
          <Switch
            value={enableBiometrics}
            onValueChange={(next) => {
              if (!biometricCapability.isAvailable && next) {
                onShowToast('Enroll a fingerprint in Android Settings first');
                return;
              }
              if (Platform.OS !== 'web') {
                Haptics.selectionAsync().catch(() => {});
              }
              setEnableBiometrics(next);
              if (generalError) setGeneralError('');
            }}
            disabled={!biometricCapability.isAvailable}
            trackColor={{
              false: '#CBD5E1',
              true: PulseColors.cobalt[500],
            }}
            thumbColor="#FFFFFF"
            accessibilityLabel="Enable Fingerprint Unlock"
          />
        </View>

        {generalError ? (
          <Text accessibilityRole="alert" style={styles.generalError}>
            {generalError}
          </Text>
        ) : null}

        <View style={styles.submitRow}>
          <MorphButton
            ref={submitBtnRef}
            label="Create Offline Vault"
            onPress={handleCreateAccount}
            disabled={isSubmitting}
          />
        </View>
      </View>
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
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: PulseSpacing.base,
  },
  stepPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: PulseRadius.full,
    backgroundColor: PulseColors.cobalt[100],
  },
  stepPillText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 11.5,
    color: PulseColors.cobalt[600],
  },
  fields: {
    gap: PulseSpacing.md,
  },
  lockIconNudge: {
    transform: [{ translateY: -0.5 }],
  },
  eyeButton: {
    width: 32,
    height: 32,
    borderRadius: PulseRadius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  eyeButtonPressed: {
    backgroundColor: 'rgba(226, 232, 240, 0.7)',
  },
  biometricRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: PulseRadius.input,
    backgroundColor: PulseColors.surface.subtle,
    marginTop: 2,
  },
  biometricIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 11,
    backgroundColor: PulseColors.surface.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  biometricCopy: {
    flex: 1,
  },
  biometricTitle: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 13,
    color: PulseColors.ink[950],
  },
  biometricSubtitle: {
    fontFamily: PulseFonts.regular,
    fontSize: 11.5,
    lineHeight: 16,
    color: PulseColors.ink[500],
    marginTop: 2,
  },
  generalError: {
    fontFamily: PulseFonts.medium,
    fontSize: 12,
    color: PulseColors.semantic.rose600,
    textAlign: 'center',
  },
  submitRow: {
    paddingTop: 4,
    alignItems: 'center',
  },
});

