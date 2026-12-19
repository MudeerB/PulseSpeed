import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  PulseColors,
  PulseFonts,
  PulseMotion,
  PulseRadius,
  PulseShadows,
  PulseSpacing,
} from '@/constants/theme';
import { PulseLogoIcon, ShieldCheckIcon } from '@/screens/auth/components/auth-icons';
import { FirstTimeSetupCard } from '@/screens/auth/components/first-time-setup-card';
import { ToastBanner } from '@/screens/auth/components/toast-banner';
import { VaultLockCard } from '@/screens/auth/components/vault-lock-card';
import { RefreshIcon } from '@/screens/dashboard/components/dashboard-icons';
import { AuthService } from '@/services/auth-service';
import { OfflineAuthState, OfflineUser, SecurityState } from '@/types/auth';

export function AuthScreen() {
  const insets = useSafeAreaInsets();

  const [authState, setAuthState] = useState<OfflineAuthState | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [toastMessage, setToastMessage] = useState('');
  const [toastVisible, setToastVisible] = useState(false);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((message: string) => {
    setToastMessage(message);
    setToastVisible(true);
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = setTimeout(() => {
      setToastVisible(false);
    }, PulseMotion.toastHoldMs);
  }, []);

  const refreshState = useCallback(async () => {
    const next = await AuthService.getOfflineAuthState();
    setAuthState(next);
  }, []);

  const handleManualRefresh = useCallback(async () => {
    if (isRefreshing) return;
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    setIsRefreshing(true);
    try {
      await refreshState();
      showToast('Vault status refreshed');
    } finally {
      setIsRefreshing(false);
    }
  }, [isRefreshing, refreshState, showToast]);

  useFocusEffect(
    useCallback(() => {
      refreshState();
    }, [refreshState])
  );

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const handleAuthComplete = useCallback(
    async (_user: OfflineUser, _security: SecurityState, _message: string) => {
      router.replace('/dashboard');
    },
    []
  );

  const hasAccount = authState?.hasAccount ?? false;
  const activeUser = authState?.user ?? null;
  const firstName = activeUser?.displayName.split(' ')[0] ?? '';

  const heroHeadingText = !authState
    ? 'Loading vault'
    : !hasAccount
      ? 'Set up your vault'
      : `Welcome back, ${firstName}`;

  const heroSubheadingText = !authState
    ? 'Preparing offline SQLite storage...'
    : !hasAccount
      ? 'Create your offline User ID, 4-digit PIN, and fingerprint unlock.'
      : 'Verify with fingerprint or PIN to open your offline expenses.';

  return (
    <View style={styles.screenRoot}>
      <ToastBanner message={toastMessage} visible={toastVisible} />

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.flexOne}
      >
        <ScrollView
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={handleManualRefresh}
              colors={[PulseColors.cobalt[600]]}
              tintColor="#FFFFFF"
              progressBackgroundColor="#FFFFFF"
            />
          }
          contentContainerStyle={[
            styles.scrollContent,
            {
              paddingTop: Math.max(insets.top + 16, 28),
              paddingBottom: Math.max(insets.bottom + 24, 36),
            },
          ]}
        >
          <LinearGradient
            colors={[...PulseColors.gradient.heroStops]}
            locations={[...PulseColors.gradient.heroLocations]}
            pointerEvents="none"
            style={styles.heroBackdrop}
          />

          <View style={styles.container}>
            <View>
              {/* Top Brand Bar */}
              <View style={styles.brandBar}>
                <View style={styles.brandIdentity}>
                  <View style={styles.brandBadge}>
                    <PulseLogoIcon size={20} color="#FFFFFF" />
                  </View>
                  <View>
                    <Text style={styles.brandName}>Pulsespeed</Text>
                    <Text style={styles.brandTagline}>Offline Expense Vault</Text>
                  </View>
                </View>

                <View style={styles.brandActions}>
                  <Pressable
                    onPress={handleManualRefresh}
                    disabled={isRefreshing}
                    hitSlop={6}
                    accessibilityRole="button"
                    accessibilityLabel="Refresh vault status"
                    style={({ pressed }) => [
                      styles.refreshBtn,
                      pressed && styles.refreshBtnPressed,
                      isRefreshing && styles.refreshBtnBusy,
                    ]}
                  >
                    <RefreshIcon size={16} color="#FFFFFF" />
                  </Pressable>

                  <View style={styles.statusPill}>
                    <View style={[styles.statusDot, styles.statusDotOffline]} />
                    <Text style={styles.statusText}>
                      {!hasAccount ? 'Setup' : 'Locked'}
                    </Text>
                  </View>
                </View>
              </View>

              {/* Hero Greeting */}
              <View style={styles.heroGreeting}>
                <Text style={styles.heroHeading}>{heroHeadingText}</Text>
                <Text style={styles.heroSubheading}>{heroSubheadingText}</Text>
              </View>

              {/* Main Card */}
              {!authState ? (
                <View style={styles.loadingCard}>
                  <ActivityIndicator size="small" color={PulseColors.cobalt[600]} />
                </View>
              ) : !hasAccount ? (
                <FirstTimeSetupCard
                  biometricCapability={authState.biometricCapability}
                  onSetupComplete={handleAuthComplete}
                  onShowToast={showToast}
                />
              ) : (
                <VaultLockCard
                  authState={authState}
                  onUnlockSuccess={handleAuthComplete}
                  onStateRefresh={refreshState}
                />
              )}
            </View>

            {/* Footer Security Note */}
            <View style={styles.footer}>
              <ShieldCheckIcon size={14} color={PulseColors.semantic.emerald500} />
              <Text style={styles.footerText}>
                100% offline • Encrypted Android Keystore &amp; SQLite
              </Text>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  screenRoot: {
    flex: 1,
    backgroundColor: PulseColors.surface.white,
  },
  flexOne: {
    flex: 1,
  },
  heroBackdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 355,
  },
  scrollContent: {
    flexGrow: 1,
  },
  container: {
    flex: 1,
    width: '100%',
    maxWidth: 440,
    paddingHorizontal: PulseSpacing.base,
    alignSelf: 'center',
    justifyContent: 'space-between',
  },
  brandBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: PulseSpacing.md,
    marginBottom: PulseSpacing.xxl,
  },
  brandIdentity: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  brandBadge: {
    width: 40,
    height: 40,
    borderRadius: PulseRadius.md,
    backgroundColor: PulseColors.glass.surface,
    borderWidth: 1,
    borderColor: PulseColors.glass.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: PulseShadows.brandBadge,
  },
  brandName: {
    fontFamily: PulseFonts.bold,
    fontSize: 16,
    color: PulseColors.surface.white,
    letterSpacing: -0.25,
    lineHeight: 18,
  },
  brandTagline: {
    fontFamily: PulseFonts.medium,
    fontSize: 11,
    color: PulseColors.glass.textMuted,
    marginTop: 2,
  },
  brandActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  refreshBtn: {
    width: 44,
    height: 44,
    borderRadius: PulseRadius.full,
    backgroundColor: PulseColors.glass.surface,
    borderWidth: 1,
    borderColor: PulseColors.glass.borderSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  refreshBtnPressed: {
    backgroundColor: PulseColors.glass.surfacePressed,
    transform: [{ scale: 0.95 }],
  },
  refreshBtnBusy: {
    opacity: 0.6,
  },
  statusPill: {
    minHeight: 34,
    paddingHorizontal: 12,
    borderRadius: PulseRadius.full,
    backgroundColor: PulseColors.glass.surface,
    borderWidth: 1,
    borderColor: PulseColors.glass.borderSoft,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: PulseRadius.full,
  },
  statusDotOffline: {
    backgroundColor: '#FDE68A',
  },
  statusText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 12,
    color: PulseColors.surface.white,
  },
  heroGreeting: {
    marginBottom: PulseSpacing.xl,
  },
  heroHeading: {
    fontFamily: PulseFonts.bold,
    fontSize: 28,
    color: PulseColors.surface.white,
    letterSpacing: -0.84,
    lineHeight: 34,
  },
  heroSubheading: {
    fontFamily: PulseFonts.medium,
    fontSize: 13.5,
    color: PulseColors.glass.textSubtle,
    marginTop: PulseSpacing.xs,
    lineHeight: 19,
  },
  loadingCard: {
    backgroundColor: PulseColors.surface.white,
    borderRadius: PulseRadius.card,
    padding: PulseSpacing.xxxl,
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: PulseShadows.heroCard,
    elevation: 6,
  },
  footer: {
    marginTop: PulseSpacing.xxl,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  footerText: {
    fontFamily: PulseFonts.regular,
    fontSize: 12,
    color: PulseColors.ink[500],
  },
});
