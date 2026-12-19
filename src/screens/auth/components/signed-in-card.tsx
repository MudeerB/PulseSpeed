import * as Haptics from 'expo-haptics';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import {
  PulseColors,
  PulseFonts,
  PulseRadius,
  PulseShadows,
  PulseSpacing,
} from '@/constants/theme';
import { ArrowRightIcon, UserAvatarSvg } from '@/screens/auth/components/auth-icons';
import { BIOMETRIC_PIN_INTERVAL_HOURS } from '@/services/auth-service';
import { OfflineUser, SecurityState } from '@/types/auth';

interface SignedInCardProps {
  user: OfflineUser;
  security: SecurityState;
  onOpenDashboard: () => void;
  onLockVault: () => void;
}

export function SignedInCard({
  user,
  security,
  onOpenDashboard,
  onLockVault,
}: SignedInCardProps) {
  const securityStatusLabel = !security.biometricsEnabled
    ? 'PIN Lock active'
    : security.pinLockedReason === 'biometric_failures'
      ? 'PIN required on next unlock'
      : `Fingerprint active • PIN check every ${BIOMETRIC_PIN_INTERVAL_HOURS}h`;

  const handleOpenDashboard = () => {
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    onOpenDashboard();
  };

  const handleLockVault = () => {
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    onLockVault();
  };

  return (
    <View style={styles.card}>
      {/* Avatar */}
      <View style={styles.avatarRing}>
        <View style={styles.avatarInner}>
          <UserAvatarSvg size={56} />
        </View>
      </View>

      {/* Authenticated Badge */}
      <View style={styles.badge}>
        <View style={styles.badgeDot} />
        <Text style={styles.badgeText}>Vault Unlocked</Text>
      </View>

      {/* Name & ID */}
      <Text style={styles.name}>{user.displayName}</Text>
      <Text style={styles.email}>
        @{user.id} • {securityStatusLabel}
      </Text>

      {/* Compact Snapshot Pill */}
      <View style={styles.snapshotPill}>
        <View>
          <Text style={styles.snapshotLabel}>Available Balance</Text>
          <Text style={styles.snapshotAmount}>{user.availableBalance}</Text>
        </View>
        <View style={styles.billsPill}>
          <Text style={styles.billsText}>{user.billsDueCount} bills due</Text>
        </View>
      </View>

      {/* Actions */}
      <View style={styles.actions}>
        <Pressable
          onPress={handleOpenDashboard}
          accessibilityRole="button"
          accessibilityLabel="Open Dashboard and Security"
          style={({ pressed }) => [styles.primaryBtn, pressed && styles.primaryBtnPressed]}
        >
          <Text style={styles.primaryBtnText}>Open Dashboard &amp; Security</Text>
          <View style={styles.arrowNudge}>
            <ArrowRightIcon size={16} color="#FFFFFF" />
          </View>
        </Pressable>

        <Pressable
          onPress={handleLockVault}
          accessibilityRole="button"
          accessibilityLabel="Lock Vault and Test Unlock"
          hitSlop={4}
          style={({ pressed }) => [
            styles.secondaryBtn,
            pressed && styles.secondaryBtnPressed,
          ]}
        >
          <Text style={styles.secondaryBtnText}>Lock Vault &amp; Test Unlock</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: PulseColors.surface.white,
    borderRadius: PulseRadius.card,
    padding: PulseSpacing.xl,
    borderWidth: 1,
    borderColor: PulseColors.surface.cardBorder,
    boxShadow: PulseShadows.heroCard,
    elevation: 6,
    alignItems: 'center',
  },
  avatarRing: {
    width: 68,
    height: 68,
    borderRadius: PulseRadius.full,
    backgroundColor: PulseColors.avatar.ring,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: PulseSpacing.base,
  },
  avatarInner: {
    width: 60,
    height: 60,
    borderRadius: PulseRadius.full,
    backgroundColor: PulseColors.avatar.outerBg,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: PulseRadius.full,
    backgroundColor: PulseColors.semantic.emerald50,
    marginBottom: PulseSpacing.sm,
  },
  badgeDot: {
    width: 6,
    height: 6,
    borderRadius: PulseRadius.full,
    backgroundColor: PulseColors.semantic.emerald500,
  },
  badgeText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 12,
    color: PulseColors.semantic.emerald600,
  },
  name: {
    fontFamily: PulseFonts.bold,
    fontSize: 20,
    color: PulseColors.ink[950],
    letterSpacing: -0.3,
    textAlign: 'center',
  },
  email: {
    fontFamily: PulseFonts.regular,
    fontSize: 12.5,
    color: PulseColors.ink[500],
    marginTop: 4,
    textAlign: 'center',
  },
  snapshotPill: {
    alignSelf: 'stretch',
    marginTop: PulseSpacing.lg,
    marginBottom: PulseSpacing.lg,
    backgroundColor: PulseColors.surface.subtle,
    borderRadius: PulseRadius.snapshot,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: PulseSpacing.md,
  },
  snapshotLabel: {
    fontFamily: PulseFonts.medium,
    fontSize: 11.5,
    color: PulseColors.ink[600],
  },
  snapshotAmount: {
    fontFamily: PulseFonts.bold,
    fontSize: 18,
    color: PulseColors.ink[950],
    fontVariant: ['tabular-nums'],
    marginTop: 2,
  },
  billsPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: PulseRadius.full,
    backgroundColor: PulseColors.cobalt[100],
  },
  billsText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 11.5,
    color: PulseColors.cobalt[600],
  },
  actions: {
    alignSelf: 'stretch',
    gap: 10,
  },
  primaryBtn: {
    minHeight: 48,
    borderRadius: PulseRadius.button,
    backgroundColor: PulseColors.cobalt[600],
    boxShadow: PulseShadows.actionBtn,
    elevation: 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 16,
  },
  primaryBtnPressed: {
    backgroundColor: PulseColors.cobalt[500],
    transform: [{ scale: 0.99 }],
  },
  primaryBtnText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 14,
    color: PulseColors.surface.white,
  },
  arrowNudge: {
    transform: [{ translateX: 0.5 }],
  },
  secondaryBtn: {
    minHeight: 48,
    borderRadius: PulseRadius.input,
    backgroundColor: PulseColors.surface.subtle,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  secondaryBtnPressed: {
    backgroundColor: '#E2E8F0',
  },
  secondaryBtnText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 13,
    color: PulseColors.ink[900],
  },
});
