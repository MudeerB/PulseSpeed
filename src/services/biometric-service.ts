import * as LocalAuthentication from 'expo-local-authentication';
import { Platform } from 'react-native';

import { BiometricCapability } from '@/types/auth';

export const BiometricService = {
  async getCapability(): Promise<BiometricCapability> {
    if (Platform.OS === 'web') {
      return {
        hasHardware: false,
        isEnrolled: false,
        supportsFingerprint: false,
        isAvailable: false,
      };
    }

    try {
      const [hasHardware, isEnrolled, types] = await Promise.all([
        LocalAuthentication.hasHardwareAsync(),
        LocalAuthentication.isEnrolledAsync(),
        LocalAuthentication.supportedAuthenticationTypesAsync(),
      ]);

      const supportsFingerprint = types.includes(
        LocalAuthentication.AuthenticationType.FINGERPRINT
      );

      return {
        hasHardware,
        isEnrolled,
        supportsFingerprint,
        isAvailable: hasHardware && isEnrolled,
      };
    } catch {
      return {
        hasHardware: false,
        isEnrolled: false,
        supportsFingerprint: false,
        isAvailable: false,
      };
    }
  },

  async authenticate(promptMessage = 'Verify fingerprint to unlock PulseSpend') {
    return LocalAuthentication.authenticateAsync({
      promptMessage,
      promptSubtitle: 'Offline Vault Security',
      cancelLabel: 'Enter PIN instead',
      disableDeviceFallback: true,
      requireConfirmation: false,
    });
  },
};

