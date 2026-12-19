import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';

import { BiometricService } from '@/services/biometric-service';
import { getOfflineDb, initializeEmptyUserLedger } from '@/services/offline-db';
import {
  AuthActionResult,
  OfflineAuthState,
  OfflineUser,
  PinRequiredReason,
  RegisterOfflinePayload,
  SecurityState,
} from '@/types/auth';
import { normalizeUserId, validatePin, validateUserId } from '@/utils/validation';

export const MAX_BIOMETRIC_USES_BEFORE_PIN = 3;
export const BIOMETRIC_PIN_INTERVAL_HOURS = 72;
const BIOMETRIC_PIN_INTERVAL_MS = BIOMETRIC_PIN_INTERVAL_HOURS * 60 * 60 * 1000;
export const MAX_BIOMETRIC_FAILURES_BEFORE_PIN = 3;
export const MAX_PIN_ATTEMPTS_BEFORE_COOLDOWN = 5;
const PIN_COOLDOWN_MS = 30_000;

type PinVerifyStatus = 'valid' | 'invalid' | 'missing_secret' | 'error';

interface UserRow {
  id: string;
  display_name: string;
  currency_code: string;
  created_at: string;
  updated_at: string;
}

interface SecurityRow {
  user_id: string;
  biometrics_enabled: number;
  biometric_unlock_count: number;
  max_biometric_uses: number;
  biometric_failed_attempts: number;
  pin_locked_reason: string | null;
  failed_pin_attempts: number;
  pin_cooldown_until: number;
  last_pin_verified_at: string | null;
  last_unlocked_at: string | null;
}

interface StoredPinSecret {
  salt: string;
  hash: string;
}

function getSecretKey(userId: string): string {
  return `pulsespend_pin_secret_${userId}`;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

async function createPinSecret(userId: string, pin: string): Promise<StoredPinSecret> {
  const randomBytes = await Crypto.getRandomBytesAsync(16);
  const salt = bytesToHex(randomBytes);
  const hash = await Crypto.digestStringAsync(
    Crypto.CryptoDigestAlgorithm.SHA256,
    `${salt}:${pin}:${userId}`
  );
  return { salt, hash };
}

async function verifyPinSecret(userId: string, pin: string): Promise<PinVerifyStatus> {
  try {
    const raw = await SecureStore.getItemAsync(getSecretKey(userId));
    if (!raw) {
      if (__DEV__) {
        console.warn(`[auth] SecureStore secret missing for userId="${userId}"`);
      }
      return 'missing_secret';
    }

    const parsed = JSON.parse(raw) as StoredPinSecret;
    if (!parsed?.salt || !parsed?.hash) {
      if (__DEV__) {
        console.warn(`[auth] SecureStore secret malformed for userId="${userId}"`);
      }
      return 'missing_secret';
    }
    const candidate = await Crypto.digestStringAsync(
      Crypto.CryptoDigestAlgorithm.SHA256,
      `${parsed.salt}:${pin}:${userId}`
    );
    const matches = candidate === parsed.hash;
    if (!matches && __DEV__) {
      console.warn(
        `[auth] PIN hash mismatch for userId="${userId}" (saltLen=${parsed.salt.length}, hashLen=${parsed.hash.length}, candidateLen=${candidate.length})`
      );
    }
    return matches ? 'valid' : 'invalid';
  } catch (err) {
    if (__DEV__) {
      console.warn(`[auth] verifyPinSecret failed for userId="${userId}"`, err);
    }
    return 'error';
  }
}

function mapUserRow(row: UserRow): OfflineUser {
  return {
    id: row.id,
    displayName: row.display_name,
    currencyCode: row.currency_code,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    availableBalance: '$0.00',
    billsDueCount: 0,
  };
}

function mapSecurityRow(row: SecurityRow): SecurityState {
  const reason =
    row.pin_locked_reason === 'periodic' || row.pin_locked_reason === 'biometric_failures'
      ? row.pin_locked_reason
      : null;

  return {
    userId: row.user_id,
    biometricsEnabled: row.biometrics_enabled === 1,
    biometricUnlockCount: row.biometric_unlock_count,
    maxBiometricUses: row.max_biometric_uses,
    biometricFailedAttempts: row.biometric_failed_attempts,
    pinLockedReason: reason,
    failedPinAttempts: row.failed_pin_attempts,
    pinCooldownUntil: row.pin_cooldown_until,
    lastPinVerifiedAt: row.last_pin_verified_at,
    lastUnlockedAt: row.last_unlocked_at,
  };
}

function computePinRequirement(security: SecurityState): {
  isPinRequired: boolean;
  pinRequiredReason: PinRequiredReason;
  remainingBiometricUses: number;
  biometricRemainingHours: number;
} {
  if (!security.biometricsEnabled) {
    return {
      isPinRequired: true,
      pinRequiredReason: null,
      remainingBiometricUses: 0,
      biometricRemainingHours: 0,
    };
  }

  if (security.pinLockedReason === 'biometric_failures') {
    return {
      isPinRequired: true,
      pinRequiredReason: 'biometric_failures',
      remainingBiometricUses: 0,
      biometricRemainingHours: 0,
    };
  }

  const lastPinMs = security.lastPinVerifiedAt
    ? Date.parse(security.lastPinVerifiedAt)
    : NaN;
  const elapsedMs = Number.isFinite(lastPinMs)
    ? Math.max(0, Date.now() - lastPinMs)
    : Infinity;

  if (elapsedMs >= BIOMETRIC_PIN_INTERVAL_MS) {
    return {
      isPinRequired: true,
      pinRequiredReason: 'periodic',
      remainingBiometricUses: 0,
      biometricRemainingHours: 0,
    };
  }

  const remainingHours = Math.max(
    1,
    Math.ceil((BIOMETRIC_PIN_INTERVAL_MS - elapsedMs) / 3_600_000)
  );

  return {
    isPinRequired: false,
    pinRequiredReason: null,
    remainingBiometricUses: security.maxBiometricUses,
    biometricRemainingHours: remainingHours,
  };
}

async function loadActiveUserAndSecurity(): Promise<{
  user: OfflineUser | null;
  security: SecurityState | null;
}> {
  const db = await getOfflineDb();
  const userRow = await db.getFirstAsync<UserRow>(
    'SELECT id, display_name, currency_code, created_at, updated_at FROM users ORDER BY created_at ASC LIMIT 1'
  );
  if (!userRow) {
    return { user: null, security: null };
  }

  const securityRow = await db.getFirstAsync<SecurityRow>(
    `SELECT user_id, biometrics_enabled, biometric_unlock_count, max_biometric_uses,
            biometric_failed_attempts, pin_locked_reason, failed_pin_attempts,
            pin_cooldown_until, last_pin_verified_at, last_unlocked_at
     FROM auth_security WHERE user_id = ?`,
    [userRow.id]
  );

  return {
    user: mapUserRow(userRow),
    security: securityRow ? mapSecurityRow(securityRow) : null,
  };
}

export const AuthService = {
  async getOfflineAuthState(): Promise<OfflineAuthState> {
    const [{ user, security }, biometricCapability] = await Promise.all([
      loadActiveUserAndSecurity(),
      BiometricService.getCapability(),
    ]);

    if (!user || !security) {
      return {
        hasAccount: false,
        user: null,
        security: null,
        biometricCapability,
        isPinRequired: true,
        pinRequiredReason: null,
        remainingBiometricUses: 0,
        biometricRemainingHours: 0,
      };
    }

    const req = computePinRequirement(security);
    return {
      hasAccount: true,
      user,
      security,
      biometricCapability,
      isPinRequired: req.isPinRequired,
      pinRequiredReason: req.pinRequiredReason,
      remainingBiometricUses: req.remainingBiometricUses,
      biometricRemainingHours: req.biometricRemainingHours,
    };
  },

  async registerOfflineUser(payload: RegisterOfflinePayload): Promise<AuthActionResult> {
    const idError = validateUserId(payload.userId);
    if (idError) {
      return { success: false, error: idError };
    }

    const pinError = validatePin(payload.pin);
    if (pinError) {
      return { success: false, error: pinError };
    }

    const userId = normalizeUserId(payload.userId);
    const displayName = payload.displayName?.trim() || payload.userId.trim();
    const capability = await BiometricService.getCapability();

    let biometricsEnabled = false;
    if (payload.enableBiometrics) {
      if (!capability.isAvailable) {
        return {
          success: false,
          error:
            'No fingerprint or biometric sensor is enrolled on this device. Disable fingerprint or enroll one in Android Settings.',
        };
      }

      const bioResult = await BiometricService.authenticate(
        'Confirm your fingerprint to finish vault setup'
      );
      if (!bioResult.success) {
        return {
          success: false,
          error:
            'Fingerprint verification was cancelled or failed. Try again or disable fingerprint for now.',
        };
      }
      biometricsEnabled = true;
    }

    const secret = await createPinSecret(userId, payload.pin);
    await SecureStore.setItemAsync(getSecretKey(userId), JSON.stringify(secret));
    const verifiedStored = await SecureStore.getItemAsync(getSecretKey(userId));
    if (!verifiedStored) {
      return {
        success: false,
        error: 'Secure device storage is unavailable. Unable to save vault PIN.',
      };
    }

    const db = await getOfflineDb();
    const nowIso = new Date().toISOString();

    await db.withTransactionAsync(async () => {
      await db.runAsync('DELETE FROM users');
      await db.runAsync(
        `INSERT INTO users (id, display_name, currency_code, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?)`,
        [userId, displayName, 'USD', nowIso, nowIso]
      );
      await db.runAsync(
        `INSERT INTO auth_security (
          user_id, biometrics_enabled, biometric_unlock_count, max_biometric_uses,
          biometric_failed_attempts, pin_locked_reason, failed_pin_attempts,
          pin_cooldown_until, last_pin_verified_at, last_unlocked_at
        ) VALUES (?, ?, 0, ?, 0, NULL, 0, 0, ?, ?)`,
        [userId, biometricsEnabled ? 1 : 0, MAX_BIOMETRIC_USES_BEFORE_PIN, nowIso, nowIso]
      );
      await initializeEmptyUserLedger(db, userId);
    });

    const { user, security } = await loadActiveUserAndSecurity();
    return {
      success: true,
      user: user ?? undefined,
      security: security ?? undefined,
      remainingBiometricUses: biometricsEnabled ? MAX_BIOMETRIC_USES_BEFORE_PIN : 0,
    };
  },

  async unlockWithPin(pin: string): Promise<AuthActionResult> {
    const pinError = validatePin(pin);
    if (pinError) {
      return { success: false, error: pinError };
    }

    const { user, security } = await loadActiveUserAndSecurity();
    if (!user || !security) {
      return { success: false, error: 'No offline profile found. Create one first.' };
    }

    const nowMs = Date.now();
    if (security.pinCooldownUntil > nowMs) {
      const cooldownSeconds = Math.ceil((security.pinCooldownUntil - nowMs) / 1000);
      return {
        success: false,
        cooldownSeconds,
        error: `Too many wrong PINs. Try again in ${cooldownSeconds}s.`,
      };
    }

    const verifyStatus = await verifyPinSecret(user.id, pin);
    if (verifyStatus === 'missing_secret' || verifyStatus === 'error') {
      return {
        success: false,
        secretMissing: true,
        error:
          'Vault PIN key is missing from device secure storage. Reset vault setup to create a new PIN.',
      };
    }

    const db = await getOfflineDb();

    if (verifyStatus === 'invalid') {
      const nextFailed = security.failedPinAttempts + 1;
      if (nextFailed >= MAX_PIN_ATTEMPTS_BEFORE_COOLDOWN) {
        const cooldownUntil = nowMs + PIN_COOLDOWN_MS;
        await db.runAsync(
          `UPDATE auth_security
           SET failed_pin_attempts = 0, pin_cooldown_until = ?
           WHERE user_id = ?`,
          [cooldownUntil, user.id]
        );
        return {
          success: false,
          remainingPinAttempts: 0,
          cooldownSeconds: Math.ceil(PIN_COOLDOWN_MS / 1000),
          error: 'Too many wrong PIN attempts. Locked for 30s.',
        };
      }

      await db.runAsync(
        `UPDATE auth_security SET failed_pin_attempts = ? WHERE user_id = ?`,
        [nextFailed, user.id]
      );
      const remainingPinAttempts = MAX_PIN_ATTEMPTS_BEFORE_COOLDOWN - nextFailed;
      return {
        success: false,
        remainingPinAttempts,
        error: `Incorrect PIN. ${remainingPinAttempts} ${
          remainingPinAttempts === 1 ? 'attempt' : 'attempts'
        } left.`,
      };
    }

    const nowIso = new Date().toISOString();
    await db.runAsync(
      `UPDATE auth_security
       SET biometric_unlock_count = 0,
           biometric_failed_attempts = 0,
           pin_locked_reason = NULL,
           failed_pin_attempts = 0,
           pin_cooldown_until = 0,
           last_pin_verified_at = ?,
           last_unlocked_at = ?
       WHERE user_id = ?`,
      [nowIso, nowIso, user.id]
    );

    const updated = await loadActiveUserAndSecurity();
    return {
      success: true,
      user: updated.user ?? undefined,
      security: updated.security ?? undefined,
      lockedToPin: false,
      pinRequiredReason: null,
      remainingBiometricUses: updated.security?.biometricsEnabled
        ? updated.security.maxBiometricUses
        : 0,
    };
  },

  async unlockWithBiometrics(): Promise<AuthActionResult> {
    const { user, security } = await loadActiveUserAndSecurity();
    if (!user || !security) {
      return { success: false, error: 'No offline profile found.' };
    }

    if (!security.biometricsEnabled) {
      return {
        success: false,
        lockedToPin: true,
        error: 'Fingerprint unlock is not enabled. Enter your PIN.',
      };
    }

    const req = computePinRequirement(security);
    if (req.isPinRequired) {
      const db = await getOfflineDb();
      const reason = req.pinRequiredReason ?? 'periodic';
      await db.runAsync(
        `UPDATE auth_security SET pin_locked_reason = ? WHERE user_id = ?`,
        [reason, user.id]
      );
      return {
        success: false,
        lockedToPin: true,
        pinRequiredReason: reason,
        remainingBiometricUses: 0,
        biometricRemainingHours: 0,
        error:
          reason === 'biometric_failures'
            ? 'Fingerprint locked after failed attempts. Enter your PIN.'
            : `Security check: Enter your PIN after ${BIOMETRIC_PIN_INTERVAL_HOURS} hours to re-enable biometrics.`,
      };
    }

    const capability = await BiometricService.getCapability();
    if (!capability.isAvailable) {
      return {
        success: false,
        lockedToPin: false,
        error: 'Fingerprint sensor unavailable. Enter PIN instead.',
      };
    }

    const bioResult = await BiometricService.authenticate(
      `Verify fingerprint for @${user.id}`
    );
    const db = await getOfflineDb();

    if (bioResult.success) {
      const nextCount = security.biometricUnlockCount + 1;
      const nowIso = new Date().toISOString();

      await db.runAsync(
        `UPDATE auth_security
         SET biometric_unlock_count = ?,
             biometric_failed_attempts = 0,
             pin_locked_reason = NULL,
             last_unlocked_at = ?
         WHERE user_id = ?`,
        [nextCount, nowIso, user.id]
      );

      const updated = await loadActiveUserAndSecurity();
      const updatedReq = updated.security ? computePinRequirement(updated.security) : null;
      return {
        success: true,
        user: updated.user ?? undefined,
        security: updated.security ?? undefined,
        lockedToPin: false,
        pinRequiredReason: null,
        remainingBiometricUses: updatedReq?.remainingBiometricUses ?? 0,
        biometricRemainingHours: updatedReq?.biometricRemainingHours ?? BIOMETRIC_PIN_INTERVAL_HOURS,
      };
    }

    const isUserSwitchToPin =
      bioResult.error === 'user_cancel' ||
      bioResult.error === 'user_fallback' ||
      bioResult.error === 'app_cancel' ||
      bioResult.error === 'system_cancel';

    if (isUserSwitchToPin) {
      return {
        success: false,
        lockedToPin: false,
        error: 'Switched to PIN entry',
      };
    }

    const nextFailed = security.biometricFailedAttempts + 1;
    const hitLimit =
      nextFailed >= MAX_BIOMETRIC_FAILURES_BEFORE_PIN || bioResult.error === 'lockout';

    if (hitLimit) {
      await db.runAsync(
        `UPDATE auth_security
         SET biometric_failed_attempts = ?, pin_locked_reason = 'biometric_failures'
         WHERE user_id = ?`,
        [nextFailed, user.id]
      );
      return {
        success: false,
        lockedToPin: true,
        pinRequiredReason: 'biometric_failures',
        remainingBiometricUses: 0,
        error: 'Too many failed fingerprint tries. Enter your PIN to unlock.',
      };
    }

    await db.runAsync(
      `UPDATE auth_security SET biometric_failed_attempts = ? WHERE user_id = ?`,
      [nextFailed, user.id]
    );
    return {
      success: false,
      lockedToPin: false,
      error: 'Fingerprint not recognized. Try again or enter PIN instead.',
    };
  },

  async changePin(currentPin: string, newPin: string): Promise<AuthActionResult> {
    const newPinError = validatePin(newPin);
    if (newPinError) {
      return { success: false, error: newPinError };
    }
    if (currentPin === newPin) {
      return { success: false, error: 'New PIN must be different from your current PIN.' };
    }

    const { user } = await loadActiveUserAndSecurity();
    if (!user) {
      return { success: false, error: 'No offline profile found.' };
    }

    const currentStatus = await verifyPinSecret(user.id, currentPin);
    if (currentStatus === 'missing_secret' || currentStatus === 'error') {
      return {
        success: false,
        secretMissing: true,
        error: 'Vault PIN key is missing from device secure storage.',
      };
    }
    if (currentStatus !== 'valid') {
      return { success: false, error: 'Current PIN is incorrect.' };
    }

    const nextSecret = await createPinSecret(user.id, newPin);
    await SecureStore.setItemAsync(getSecretKey(user.id), JSON.stringify(nextSecret));
    const verifiedStored = await SecureStore.getItemAsync(getSecretKey(user.id));
    if (!verifiedStored) {
      return {
        success: false,
        error: 'Secure device storage is unavailable. Unable to update PIN.',
      };
    }

    const db = await getOfflineDb();
    const nowIso = new Date().toISOString();
    await db.runAsync(
      `UPDATE auth_security
       SET biometric_unlock_count = 0,
           biometric_failed_attempts = 0,
           pin_locked_reason = NULL,
           failed_pin_attempts = 0,
           pin_cooldown_until = 0,
           last_pin_verified_at = ?
       WHERE user_id = ?`,
      [nowIso, user.id]
    );

    const updated = await loadActiveUserAndSecurity();
    return {
      success: true,
      user: updated.user ?? undefined,
      security: updated.security ?? undefined,
    };
  },

  async setBiometricsEnabled(enabled: boolean): Promise<AuthActionResult> {
    const { user, security } = await loadActiveUserAndSecurity();
    if (!user || !security) {
      return { success: false, error: 'No offline profile found.' };
    }

    if (enabled) {
      const capability = await BiometricService.getCapability();
      if (!capability.isAvailable) {
        return {
          success: false,
          error: 'No fingerprint is enrolled on this device.',
        };
      }
      const bioResult = await BiometricService.authenticate(
        'Verify fingerprint to enable biometric unlock'
      );
      if (!bioResult.success) {
        return {
          success: false,
          error: 'Fingerprint verification was cancelled or failed.',
        };
      }
    }

    const db = await getOfflineDb();
    const nowIso = new Date().toISOString();
    await db.runAsync(
      `UPDATE auth_security
       SET biometrics_enabled = ?,
           biometric_unlock_count = 0,
           biometric_failed_attempts = 0,
           pin_locked_reason = NULL,
           last_pin_verified_at = COALESCE(last_pin_verified_at, ?)
       WHERE user_id = ?`,
      [enabled ? 1 : 0, nowIso, user.id]
    );

    const updated = await loadActiveUserAndSecurity();
    return {
      success: true,
      user: updated.user ?? undefined,
      security: updated.security ?? undefined,
    };
  },

  async resetPinWithBiometrics(newPin: string): Promise<AuthActionResult> {
    const newPinError = validatePin(newPin);
    if (newPinError) {
      return { success: false, error: newPinError };
    }

    const { user, security } = await loadActiveUserAndSecurity();
    if (!user || !security) {
      return { success: false, error: 'No offline profile found.' };
    }

    if (!security.biometricsEnabled) {
      return {
        success: false,
        error: 'Fingerprint unlock is not enabled on this vault.',
      };
    }

    const capability = await BiometricService.getCapability();
    if (!capability.isAvailable) {
      return {
        success: false,
        error: 'No fingerprint sensor is available on this device.',
      };
    }

    const bioResult = await BiometricService.authenticate(
      `Verify fingerprint to reset PIN for @${user.id}`
    );
    if (!bioResult.success) {
      return {
        success: false,
        error: 'Fingerprint verification was cancelled or failed.',
      };
    }

    const nextSecret = await createPinSecret(user.id, newPin);
    await SecureStore.setItemAsync(getSecretKey(user.id), JSON.stringify(nextSecret));
    const verifiedStored = await SecureStore.getItemAsync(getSecretKey(user.id));
    if (!verifiedStored) {
      return {
        success: false,
        error: 'Secure device storage is unavailable. Unable to save new PIN.',
      };
    }

    const db = await getOfflineDb();
    const nowIso = new Date().toISOString();
    await db.runAsync(
      `UPDATE auth_security
       SET biometric_unlock_count = 0,
           biometric_failed_attempts = 0,
           pin_locked_reason = NULL,
           failed_pin_attempts = 0,
           pin_cooldown_until = 0,
           last_pin_verified_at = ?,
           last_unlocked_at = ?
       WHERE user_id = ?`,
      [nowIso, nowIso, user.id]
    );

    const updated = await loadActiveUserAndSecurity();
    return {
      success: true,
      user: updated.user ?? undefined,
      security: updated.security ?? undefined,
      lockedToPin: false,
      pinRequiredReason: null,
      remainingBiometricUses: updated.security?.biometricsEnabled
        ? updated.security.maxBiometricUses
        : 0,
      biometricRemainingHours: BIOMETRIC_PIN_INTERVAL_HOURS,
    };
  },

  async resetOfflineAccount(): Promise<void> {
    const { user } = await loadActiveUserAndSecurity();
    if (user) {
      try {
        await SecureStore.deleteItemAsync(getSecretKey(user.id));
      } catch {
        // Ignore
      }
    }
    const db = await getOfflineDb();
    await db.execAsync('DELETE FROM users;');
  },
};
