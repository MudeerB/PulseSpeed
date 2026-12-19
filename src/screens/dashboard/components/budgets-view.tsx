import * as Haptics from 'expo-haptics';
import { ComponentRef, useEffect, useRef, useState } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  PulseColors,
  PulseFonts,
  PulseMotion,
  PulseRadius,
  PulseShadows,
  PulseSpacing,
} from '@/constants/theme';
import { CloseIcon } from '@/screens/auth/components/auth-icons';
import { MorphButton, MorphButtonHandle } from '@/screens/auth/components/morph-button';
import {
  CategoryIcon,
  EditPencilIcon,
} from '@/screens/dashboard/components/dashboard-icons';
import { ModalErrorBanner } from '@/screens/dashboard/components/modal-error-banner';
import {
  CategoryIconKey,
  CategoryName,
  ComputedMetrics,
  CurrencySymbol,
  DashboardState,
} from '@/types/dashboard';
import {
  buildAllMonthsSeries,
  formatDashboardMoney,
  getCurrentMonthKey,
  resolveCategoryEnvelopesForMonth,
  resolveMonthlyLimitForMonth,
} from '@/utils/dashboard-ledger';
import { confirmAction } from '@/utils/confirm-action';

type EditableCategory = Exclude<CategoryName, 'Income'>;

type LimitEditTarget =
  | { kind: 'monthly'; currentLimit: number }
  | {
      kind: 'category';
      category: EditableCategory;
      icon: CategoryIconKey;
      currentLimit: number;
    };

interface BudgetsViewProps {
  state: DashboardState;
  metrics: ComputedMetrics;
  embeddedInInsights?: boolean;
  onSaveMonthlyLimit: (limit: number, monthKey: string) => Promise<void>;
  onSaveCategoryLimit: (
    category: EditableCategory,
    limit: number,
    monthKey: string,
    icon?: CategoryIconKey
  ) => Promise<void>;
  onOpenAddCategory?: () => void;
  onShowToast: (message: string) => void;
}

const EASE_SHEET = Easing.bezier(0.16, 1, 0.3, 1);

function EditLimitSheet({
  target,
  monthLabel,
  currency,
  onClose,
  onSave,
  onShowToast,
}: {
  target: LimitEditTarget;
  monthLabel: string;
  currency: CurrencySymbol;
  onClose: () => void;
  onSave: (limit: number) => Promise<void>;
  onShowToast: (message: string) => void;
}) {
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();

  const [amountText, setAmountText] = useState(String(target.currentLimit));
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const saveBtnRef = useRef<MorphButtonHandle>(null);

  const backdropOpacity = useSharedValue(0);
  const panelTranslateY = useSharedValue(18);
  const panelOpacity = useSharedValue(0);

  useEffect(() => {
    if (reducedMotion) {
      backdropOpacity.set(1);
      panelTranslateY.set(0);
      panelOpacity.set(1);
    } else {
      backdropOpacity.set(withTiming(1, { duration: 180, easing: EASE_SHEET }));
      panelTranslateY.set(
        withTiming(0, { duration: PulseMotion.modalDuration, easing: EASE_SHEET })
      );
      panelOpacity.set(withTiming(1, { duration: 180 }));
    }

    const focusTimer = setTimeout(() => inputRef.current?.focus(), 100);
    return () => clearTimeout(focusTimer);
  }, [backdropOpacity, panelOpacity, panelTranslateY, reducedMotion]);

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: backdropOpacity.get(),
  }));

  const panelStyle = useAnimatedStyle(() => ({
    opacity: panelOpacity.get(),
    transform: [{ translateY: panelTranslateY.get() }],
  }));

  const handleSubmit = async () => {
    if (isSaving) return;
    Keyboard.dismiss();

    const trimmed = amountText.trim();
    const parsed = trimmed === '' ? NaN : parseFloat(trimmed);
    if (isNaN(parsed) || parsed < 0 || !Number.isFinite(parsed)) {
      if (Platform.OS !== 'web') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      }
      setFormError('Enter 0 or a valid positive amount.');
      return;
    }

    setFormError(null);
    setIsSaving(true);
    try {
      await onSave(parsed);
      saveBtnRef.current?.triggerSuccess({
        holdMs: 420,
        onComplete: () => {
          setIsSaving(false);
          onClose();
          onShowToast(
            target.kind === 'monthly'
              ? `Monthly spending limit updated`
              : `${target.category} limit updated`
          );
        },
      });
    } catch {
      setIsSaving(false);
      if (Platform.OS !== 'web') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      }
      setFormError('Unable to save limit. Please try again.');
    }
  };

  const title =
    target.kind === 'monthly'
      ? 'Monthly Spending Limit'
      : `${target.category} Limit`;

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={styles.sheetRoot}
    >
      <Animated.View style={[styles.sheetBackdrop, backdropStyle]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
      </Animated.View>

      <Animated.View
        accessibilityViewIsModal
        style={[
          styles.sheetPanel,
          { paddingBottom: Math.max(insets.bottom + 20, 24) },
          panelStyle,
        ]}
      >
        <View style={styles.sheetHeader}>
          <View>
            <Text style={styles.sheetTitle}>{title}</Text>
            <Text style={styles.sheetSub}>Applies to {monthLabel}</Text>
          </View>
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close limit editor"
            style={({ pressed }) => [styles.closeBtn, pressed && styles.closeBtnPressed]}
          >
            <CloseIcon size={18} color={PulseColors.ink[500]} />
          </Pressable>
        </View>

        <View style={styles.sheetForm}>
          <View>
            <Text style={styles.inputLabel}>Spending Limit ({currency})</Text>
            <TextInput
              ref={inputRef}
              value={amountText}
              onChangeText={(txt) => {
                setAmountText(txt);
                if (formError) setFormError(null);
              }}
              placeholder="0"
              placeholderTextColor={PulseColors.ink[600]}
              keyboardType="decimal-pad"
              selectTextOnFocus
              style={styles.amountInput}
              returnKeyType="done"
              onSubmitEditing={handleSubmit}
            />
          </View>

          <View style={styles.zeroRow}>
            <Text style={styles.zeroHint}>
              Enter 0 for no cap on this {target.kind === 'monthly' ? 'month' : 'category'}
            </Text>
            <Pressable
              onPress={() => {
                setAmountText('0');
                if (formError) setFormError(null);
              }}
              accessibilityRole="button"
              accessibilityLabel="Set limit to 0"
              style={({ pressed }) => [
                styles.zeroBtn,
                pressed && styles.zeroBtnPressed,
              ]}
            >
              <Text style={styles.zeroBtnText}>Set 0</Text>
            </Pressable>
          </View>

          <ModalErrorBanner message={formError} />

          <View style={styles.saveWrap}>
            <MorphButton
              ref={saveBtnRef}
              label="Save Limit"
              onPress={handleSubmit}
              disabled={isSaving}
            />
          </View>
        </View>
      </Animated.View>
    </KeyboardAvoidingView>
  );
}

export function BudgetsView({
  state,
  metrics: _metrics,
  embeddedInInsights = false,
  onSaveMonthlyLimit,
  onSaveCategoryLimit,
  onOpenAddCategory,
  onShowToast,
}: BudgetsViewProps) {
  const { currency, hideBalances, selectedMonthKey } = state;
  const activeMonthKey = selectedMonthKey || getCurrentMonthKey();

  const allMonths = buildAllMonthsSeries(state.transactions);
  const selectedMonthObj =
    allMonths.find((m) => m.key === activeMonthKey) ?? allMonths[allMonths.length - 1];
  const monthLabel = selectedMonthObj?.label ?? activeMonthKey;

  const activeMonthlyLimit = resolveMonthlyLimitForMonth(
    activeMonthKey,
    state.monthlyLimitsByMonth,
    state.monthlyLimit
  );
  const monthSpent = selectedMonthObj?.amount ?? 0;
  const monthCategoryTotals = selectedMonthObj?.categoryTotals ?? {};
  const monthRawPct =
    activeMonthlyLimit > 0 ? Math.round((monthSpent / activeMonthlyLimit) * 100) : 0;
  const monthRemaining = Math.max(0, activeMonthlyLimit - monthSpent);

  const [editTarget, setEditTarget] = useState<LimitEditTarget | null>(null);

  const categories = resolveCategoryEnvelopesForMonth(
    activeMonthKey,
    state.categoryBudgetsByMonth,
    state.categories,
    state.budgetEnvelopes
  );

  const handleRequestEdit = (target: LimitEditTarget) => {
    if (Platform.OS !== 'web') {
      Haptics.selectionAsync().catch(() => {});
    }
    const subject =
      target.kind === 'monthly'
        ? `${monthLabel} Spending Limit`
        : `${target.category} Limit (${monthLabel})`;
    confirmAction({
      title: `Edit ${subject}?`,
      message: `Current limit is ${formatDashboardMoney(
        target.currentLimit,
        currency,
        hideBalances
      )}. Do you want to change it?`,
      confirmLabel: 'Yes, Edit',
      onConfirm: () => setEditTarget(target),
    });
  };

  return (
    <View style={[styles.root, embeddedInInsights && styles.rootEmbedded]}>
      {/* Top Page Header (positions Monthly Spending Limit at Home's Total Balance height) */}
      {!embeddedInInsights ? (
        <View style={styles.pageHeader}>
          <Text style={styles.pageTitle}>Budgets</Text>
          <View style={styles.monthBadge}>
            <Text style={styles.monthBadgeText}>{monthLabel}</Text>
          </View>
        </View>
      ) : null}

      {/* Hero Monthly Spending Limit (matches Home Total Balance layout) */}
      <View style={styles.heroSection}>
        <Text style={styles.heroLabel}>{monthLabel} Spending Limit</Text>

        <View style={styles.balanceRow}>
          <Text style={styles.balanceValue} numberOfLines={1} adjustsFontSizeToFit>
            {formatDashboardMoney(activeMonthlyLimit, currency, hideBalances)}
          </Text>
          <Pressable
            onPress={() =>
              handleRequestEdit({ kind: 'monthly', currentLimit: activeMonthlyLimit })
            }
            accessibilityRole="button"
            accessibilityLabel={`Edit ${monthLabel} spending limit`}
            style={({ pressed }) => [styles.editIconBtn, pressed && styles.editIconBtnPressed]}
          >
            <EditPencilIcon size={20} color="rgba(255,255,255,0.85)" />
          </Pressable>
        </View>

        <Text style={styles.heroSubMetric}>
          {hideBalances
            ? 'Privacy mode active · Tap edit icon to change limit'
            : activeMonthlyLimit > 0
              ? `${monthRawPct}% of monthly limit · ${formatDashboardMoney(
                  monthRemaining,
                  currency,
                  false
                )} left`
              : `${formatDashboardMoney(monthSpent, currency, false)} spent in ${monthLabel} · No limit set`}
        </Text>
      </View>

      {/* Editable Category Limits Card */}
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <View style={styles.headerRow}>
            <View style={styles.headerCopy}>
              <Text style={styles.cardTitle}>{monthLabel} Category Limits</Text>
              <Text style={styles.cardSub}>
                Saved per month · 0 = no cap
              </Text>
            </View>
            {onOpenAddCategory ? (
              <Pressable
                onPress={onOpenAddCategory}
                accessibilityRole="button"
                accessibilityLabel="Add custom category"
                style={({ pressed }) => [
                  styles.addCatBtn,
                  pressed && styles.addCatBtnPressed,
                ]}
              >
                <Text style={styles.addCatBtnText}>+ Category</Text>
              </Pressable>
            ) : null}
          </View>
        </View>

        <View style={styles.grid}>
          {categories.map((env) => {
            const spent = monthCategoryTotals[env.name] || 0;
            const hasLimit = env.limit > 0;
            const pct = hasLimit
              ? Math.min(100, Math.round((spent / env.limit) * 100))
              : 0;
            const barColor =
              pct > 85 ? PulseColors.semantic.rose500 : PulseColors.cobalt[600];

            return (
              <Pressable
                key={env.name}
                onPress={() =>
                  handleRequestEdit({
                    kind: 'category',
                    category: env.name,
                    icon: env.icon,
                    currentLimit: env.limit,
                  })
                }
                accessibilityRole="button"
                accessibilityLabel={`Edit ${env.name} spending limit for ${monthLabel}`}
                style={({ pressed }) => [
                  styles.envCard,
                  pressed && styles.envCardPressed,
                ]}
              >
                <View style={styles.envTop}>
                  <View style={styles.envLeft}>
                    <View style={styles.envIconCircle}>
                      <CategoryIcon iconKey={env.icon} size={18} color="#339AF8" />
                    </View>
                    <View style={styles.envTextCol}>
                      <Text style={styles.envName}>{env.name}</Text>
                      <Text style={styles.envMeta} numberOfLines={1}>
                        {hasLimit
                          ? `${formatDashboardMoney(spent, currency, hideBalances)} of ${formatDashboardMoney(
                              env.limit,
                              currency,
                              hideBalances
                            )}`
                          : `${formatDashboardMoney(spent, currency, hideBalances)} spent · Limit ${formatDashboardMoney(
                              0,
                              currency,
                              hideBalances
                            )}`}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.envRight}>
                    <Text style={[styles.envPct, !hasLimit && styles.envPctZero]}>
                      {hasLimit ? `${pct}%` : 'No limit'}
                    </Text>
                    <View style={styles.editCatPill}>
                      <EditPencilIcon size={11} color={PulseColors.cobalt[600]} />
                      <Text style={styles.editCatText}>Edit</Text>
                    </View>
                  </View>
                </View>

                <View style={styles.track}>
                  <View
                    style={[
                      styles.fill,
                      { width: `${pct}%`, backgroundColor: barColor },
                    ]}
                  />
                </View>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* Edit Limit Bottom Sheet */}
      <Modal
        visible={Boolean(editTarget)}
        transparent
        statusBarTranslucent
        animationType="none"
        onRequestClose={() => setEditTarget(null)}
      >
        {editTarget ? (
          <EditLimitSheet
            target={editTarget}
            monthLabel={monthLabel}
            currency={currency}
            onClose={() => setEditTarget(null)}
            onSave={async (limit) => {
              if (editTarget.kind === 'monthly') {
                await onSaveMonthlyLimit(limit, activeMonthKey);
              } else {
                await onSaveCategoryLimit(
                  editTarget.category,
                  limit,
                  activeMonthKey,
                  editTarget.icon
                );
              }
            }}
            onShowToast={onShowToast}
          />
        ) : null}
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    paddingHorizontal: PulseSpacing.base,
    gap: PulseSpacing.lg,
  },
  rootEmbedded: {
    paddingHorizontal: 0,
  },
  heroSection: {
    marginBottom: 4,
  },
  heroLabel: {
    fontFamily: PulseFonts.medium,
    fontSize: 13,
    color: 'rgba(255,255,255,0.8)',
    marginBottom: 4,
  },
  pageHeader: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  pageTitle: {
    fontFamily: PulseFonts.bold,
    fontSize: 22,
    color: PulseColors.surface.white,
    letterSpacing: -0.4,
  },
  monthBadge: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: PulseRadius.full,
    backgroundColor: PulseColors.glass.surface,
    borderWidth: 1,
    borderColor: PulseColors.glass.borderSoft,
  },
  monthBadgeText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 12,
    color: PulseColors.surface.white,
  },
  balanceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  balanceValue: {
    fontFamily: PulseFonts.bold,
    fontSize: 34,
    color: PulseColors.surface.white,
    letterSpacing: -1.0,
    lineHeight: 40,
    fontVariant: ['tabular-nums'],
  },
  editIconBtn: {
    width: 44,
    height: 44,
    borderRadius: PulseRadius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  editIconBtnPressed: {
    backgroundColor: 'rgba(255,255,255,0.15)',
  },
  heroSubMetric: {
    fontFamily: PulseFonts.medium,
    fontSize: 12.5,
    color: PulseColors.glass.textSubtle,
    marginTop: 6,
    fontVariant: ['tabular-nums'],
  },
  card: {
    backgroundColor: PulseColors.surface.white,
    borderRadius: 22,
    padding: PulseSpacing.lg,
    borderWidth: 1,
    borderColor: '#F1F5F9',
    boxShadow: PulseShadows.heroCard,
    elevation: 6,
  },
  cardHeader: {
    gap: 4,
    marginBottom: 18,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  headerCopy: {
    flex: 1,
    gap: 2,
  },
  addCatBtn: {
    minHeight: 44,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: PulseRadius.full,
    backgroundColor: PulseColors.cobalt[100],
    justifyContent: 'center',
  },
  addCatBtnPressed: {
    backgroundColor: '#DBEAFE',
  },
  addCatBtnText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 12.5,
    color: PulseColors.cobalt[600],
  },
  cardTitle: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 16,
    color: PulseColors.ink[950],
  },
  cardSub: {
    fontFamily: PulseFonts.regular,
    fontSize: 12.5,
    color: PulseColors.ink[500],
  },
  grid: {
    gap: 14,
  },
  envCard: {
    backgroundColor: PulseColors.surface.subtle,
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  envCardPressed: {
    backgroundColor: '#EDF2F7',
  },
  envTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 12,
  },
  envLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minWidth: 0,
  },
  envIconCircle: {
    width: 40,
    height: 40,
    borderRadius: PulseRadius.full,
    backgroundColor: PulseColors.surface.white,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 1,
  },
  envTextCol: {
    flex: 1,
    minWidth: 0,
  },
  envName: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 14,
    color: PulseColors.ink[950],
  },
  envMeta: {
    fontFamily: PulseFonts.regular,
    fontSize: 12,
    color: PulseColors.ink[600],
    fontVariant: ['tabular-nums'],
    marginTop: 1,
  },
  envRight: {
    alignItems: 'flex-end',
    gap: 4,
  },
  envPct: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 12,
    color: PulseColors.ink[950],
    fontVariant: ['tabular-nums'],
  },
  envPctZero: {
    color: PulseColors.ink[600],
  },
  editCatPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: PulseRadius.full,
    backgroundColor: PulseColors.cobalt[100],
  },
  editCatText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 11,
    color: PulseColors.cobalt[600],
  },
  track: {
    height: 8,
    borderRadius: PulseRadius.full,
    backgroundColor: PulseColors.surface.white,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: PulseRadius.full,
  },
  sheetRoot: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheetBackdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: PulseColors.surface.backdrop,
  },
  sheetPanel: {
    width: '100%',
    maxWidth: 420,
    alignSelf: 'center',
    backgroundColor: PulseColors.surface.white,
    borderTopLeftRadius: PulseRadius.sheetTop,
    borderTopRightRadius: PulseRadius.sheetTop,
    paddingHorizontal: PulseSpacing.lg,
    paddingTop: PulseSpacing.lg,
    boxShadow: PulseShadows.modalPanel,
    elevation: 22,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  sheetTitle: {
    fontFamily: PulseFonts.bold,
    fontSize: 18,
    color: PulseColors.ink[950],
  },
  sheetSub: {
    fontFamily: PulseFonts.regular,
    fontSize: 12,
    color: PulseColors.ink[500],
    marginTop: 2,
  },
  closeBtn: {
    width: 44,
    height: 44,
    borderRadius: PulseRadius.full,
    backgroundColor: PulseColors.surface.subtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeBtnPressed: {
    backgroundColor: '#E2E8F0',
  },
  sheetForm: {
    gap: 12,
  },
  inputLabel: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 12,
    color: PulseColors.ink[500],
    marginBottom: 6,
  },
  amountInput: {
    minHeight: 48,
    paddingHorizontal: 14,
    borderRadius: PulseRadius.input,
    backgroundColor: PulseColors.surface.subtle,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    fontFamily: PulseFonts.bold,
    fontSize: 20,
    color: PulseColors.ink[950],
    fontVariant: ['tabular-nums'],
  },
  zeroRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  zeroHint: {
    flex: 1,
    fontFamily: PulseFonts.regular,
    fontSize: 12,
    color: PulseColors.ink[500],
  },
  zeroBtn: {
    minHeight: 44,
    minWidth: 56,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: PulseRadius.full,
    backgroundColor: PulseColors.cobalt[100],
    alignItems: 'center',
    justifyContent: 'center',
  },
  zeroBtnPressed: {
    backgroundColor: '#DBEAFE',
  },
  zeroBtnText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 12,
    color: PulseColors.cobalt[600],
  },
  saveWrap: {
    paddingTop: 6,
    alignItems: 'center',
  },
});
