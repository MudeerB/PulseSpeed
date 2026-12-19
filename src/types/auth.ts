export interface OfflineUser {
  id: string;
  displayName: string;
  currencyCode: string;
  createdAt: string;
  updatedAt: string;
  availableBalance: string;
  billsDueCount: number;
}

export type PinRequiredReason = 'periodic' | 'biometric_failures' | null;

export interface SecurityState {
  userId: string;
  biometricsEnabled: boolean;
  biometricUnlockCount: number;
  maxBiometricUses: number;
  biometricFailedAttempts: number;
  pinLockedReason: PinRequiredReason;
  failedPinAttempts: number;
  pinCooldownUntil: number;
  lastPinVerifiedAt: string | null;
  lastUnlockedAt: string | null;
}

export interface BiometricCapability {
  hasHardware: boolean;
  isEnrolled: boolean;
  supportsFingerprint: boolean;
  isAvailable: boolean;
}

export interface OfflineAuthState {
  hasAccount: boolean;
  user: OfflineUser | null;
  security: SecurityState | null;
  biometricCapability: BiometricCapability;
  isPinRequired: boolean;
  pinRequiredReason: PinRequiredReason;
  remainingBiometricUses: number;
  biometricRemainingHours: number;
}

export interface RegisterOfflinePayload {
  userId: string;
  displayName?: string;
  pin: string;
  enableBiometrics: boolean;
}

export interface AuthActionResult {
  success: boolean;
  error?: string;
  secretMissing?: boolean;
  lockedToPin?: boolean;
  pinRequiredReason?: PinRequiredReason;
  remainingBiometricUses?: number;
  biometricRemainingHours?: number;
  remainingPinAttempts?: number;
  cooldownSeconds?: number;
  user?: OfflineUser;
  security?: SecurityState;
}
