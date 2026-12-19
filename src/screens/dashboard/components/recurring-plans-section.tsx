import { ComponentRef, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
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
import { CalendarSheetModal } from '@/screens/dashboard/components/calendar-sheet-modal';
import {
  CalendarIcon,
  CategoryIcon,
  ChevronDownIcon,
  EditPencilIcon,
} from '@/screens/dashboard/components/dashboard-icons';
import { ModalErrorBanner } from '@/screens/dashboard/components/modal-error-banner';
import { addDaysToIsoDate, computeNextDueDate, getTodayIsoDate } from '@/services/bill-service';
import { NotificationService } from '@/services/notification-service';
import {
  computeTotalInstallments,
  RecurringPlanService,
} from '@/services/recurring-plan-service';
import {
  CurrencySymbol,
  RecurringPlanRecord,
  RecurringPlanStatus,
  RecurringPlanType,
} from '@/types/dashboard';
import {
  formatDashboardMoney,
  formatShortCalendarDate,
} from '@/utils/dashboard-ledger';
import { confirmAction } from '@/utils/confirm-action';

type TypeFilter = 'all' | RecurringPlanType;
type StatusFilter = 'all' | 'active' | 'paused' | 'completed';

const EASE_SHEET = Easing.bezier(0.16, 1, 0.3, 1);
const QUICK_DAYS = [1, 5, 10, 15, 20, 28];

function ordinalSuffix(day: number): string {
  if (day >= 11 && day <= 13) return `${day}th`;
  switch (day % 10) {
    case 1:
      return `${day}st`;
    case 2:
      return `${day}nd`;
    case 3:
      return `${day}rd`;
    default:
      return `${day}th`;
  }
}

interface PlanEditorSheetProps {
  editingPlan: RecurringPlanRecord | null;
  currency: CurrencySymbol;
  onClose: () => void;
  onSave: (payload: {
    editingId?: string;
    planType: RecurringPlanType;
    title: string;
    amountCents: number;
    billingDay: number;
    startDate: string;
    endDate: string | null;
    remindersEnabled: boolean;
  }) => Promise<{ postedNow: number }>;
  onShowToast: (msg: string) => void;
}

function PlanEditorSheet({
  editingPlan,
  currency,
  onClose,
  onSave,
  onShowToast,
}: PlanEditorSheetProps) {
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const todayIso = getTodayIsoDate();

  const defaultDay = new Date().getDate();
  const [planType, setPlanType] = useState<RecurringPlanType>(
    editingPlan?.planType ?? 'subscription'
  );
  const [title, setTitle] = useState(editingPlan?.title ?? '');
  const [amountText, setAmountText] = useState(
    editingPlan ? String(editingPlan.amountCents / 100) : ''
  );
  const [billingDayText, setBillingDayText] = useState(
    String(editingPlan?.billingDay ?? defaultDay)
  );
  const [startDate, setStartDate] = useState(editingPlan?.startDate ?? todayIso);
  const [isOngoing, setIsOngoing] = useState(
    editingPlan ? editingPlan.endDate === null : true
  );
  const [endDate, setEndDate] = useState(
    editingPlan?.endDate ?? addDaysToIsoDate(todayIso, 365)
  );
  const [remindersEnabled, setRemindersEnabled] = useState(
    editingPlan ? editingPlan.remindersEnabled : true
  );
  const [calendarTarget, setCalendarTarget] = useState<'start' | 'end' | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const titleRef = useRef<ComponentRef<typeof TextInput>>(null);
  const amountRef = useRef<ComponentRef<typeof TextInput>>(null);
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
    const timer = setTimeout(() => titleRef.current?.focus(), 100);
    return () => clearTimeout(timer);
  }, [backdropOpacity, panelOpacity, panelTranslateY, reducedMotion]);

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: backdropOpacity.get(),
  }));

  const panelStyle = useAnimatedStyle(() => ({
    opacity: panelOpacity.get(),
    transform: [{ translateY: panelTranslateY.get() }],
  }));

  const parsedDay = Math.min(31, Math.max(1, parseInt(billingDayText, 10) || 1));
  const effectiveEndDate = planType === 'emi' || !isOngoing ? endDate : null;
  const installmentCount = computeTotalInstallments(
    startDate,
    effectiveEndDate,
    parsedDay
  );
  const parsedAmount = parseFloat(amountText);

  const handleTypeChange = (nextType: RecurringPlanType) => {
    setFormError(null);
    setPlanType(nextType);
    if (nextType === 'emi') {
      setIsOngoing(false);
    }
  };

  const handleSubmit = async () => {
    if (isSaving) return;
    Keyboard.dismiss();

    const trimmedTitle = title.trim();
    if (!trimmedTitle || isNaN(parsedAmount) || parsedAmount <= 0) {
      setFormError(
        !trimmedTitle
          ? `Enter a ${planType === 'emi' ? 'loan or EMI' : 'subscription'} name.`
          : 'Enter a monthly amount greater than 0.'
      );
      return;
    }
    if (effectiveEndDate && effectiveEndDate < startDate) {
      setFormError('End date must be on or after the start date.');
      return;
    }

    setFormError(null);
    setIsSaving(true);
    try {
      const { postedNow } = await onSave({
        editingId: editingPlan?.id,
        planType,
        title: trimmedTitle,
        amountCents: Math.round(parsedAmount * 100),
        billingDay: parsedDay,
        startDate,
        endDate: effectiveEndDate,
        remindersEnabled,
      });

      saveBtnRef.current?.triggerSuccess({
        holdMs: 420,
        onComplete: () => {
          setIsSaving(false);
          onClose();
          if (postedNow > 0) {
            onShowToast(
              `Saved & auto-deducted ${postedNow} due ${
                postedNow === 1 ? 'cycle' : 'cycles'
              }`
            );
          } else {
            onShowToast(
              editingPlan
                ? `${planType === 'emi' ? 'EMI' : 'Subscription'} updated`
                : `${planType === 'emi' ? 'EMI' : 'Subscription'} scheduled`
            );
          }
        },
      });
    } catch (err) {
      setIsSaving(false);
      setFormError(err instanceof Error ? err.message : 'Unable to save plan.');
    }
  };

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
          { paddingBottom: Math.max(insets.bottom + 18, 22) },
          panelStyle,
        ]}
      >
        <View style={styles.sheetHeader}>
          <Text style={styles.sheetTitle}>
            {editingPlan
              ? `Edit ${planType === 'emi' ? 'EMI' : 'Subscription'}`
              : 'New Subscription / EMI'}
          </Text>
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close plan editor"
            style={({ pressed }) => [styles.closeBtn, pressed && styles.closeBtnPressed]}
          >
            <CloseIcon size={18} color={PulseColors.ink[500]} />
          </Pressable>
        </View>

        <View accessibilityRole="tablist" style={styles.segmentTrack}>
          {(['subscription', 'emi'] as RecurringPlanType[]).map((t) => {
            const active = planType === t;
            return (
              <Pressable
                key={t}
                onPress={() => handleTypeChange(t)}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                style={[styles.segmentBtn, active && styles.segmentBtnActive]}
              >
                <Text
                  style={[styles.segmentText, active && styles.segmentTextActive]}
                >
                  {t === 'subscription' ? 'Subscription' : 'EMI'}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <ScrollView
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          style={styles.sheetScroll}
          contentContainerStyle={styles.sheetForm}
        >
          <View>
            <Text style={styles.fieldLabel}>
              {planType === 'emi' ? 'EMI Name / Loan' : 'Subscription Name'}
            </Text>
            <TextInput
              ref={titleRef}
              value={title}
              onChangeText={(txt) => {
                setTitle(txt);
                if (formError) setFormError(null);
              }}
              placeholder={
                planType === 'emi'
                  ? 'e.g., Phone EMI, Car Loan'
                  : 'e.g., Netflix, Spotify, iCloud'
              }
              placeholderTextColor={PulseColors.ink[600]}
              style={styles.input}
              returnKeyType="next"
              onSubmitEditing={() => amountRef.current?.focus()}
            />
          </View>

          <View>
            <Text style={styles.fieldLabel}>Monthly Amount ({currency})</Text>
            <TextInput
              ref={amountRef}
              value={amountText}
              onChangeText={(txt) => {
                setAmountText(txt);
                if (formError) setFormError(null);
              }}
              placeholder="0.00"
              placeholderTextColor={PulseColors.ink[600]}
              keyboardType="decimal-pad"
              style={[styles.input, styles.amountInput]}
              returnKeyType="done"
            />
          </View>

          {/* Auto-Deduction Day of Month */}
          <View>
            <View style={styles.dayHeaderRow}>
              <Text style={styles.fieldLabel}>Auto-Deduct Day of Month</Text>
              <Text style={styles.dayPreviewPill}>
                Every {ordinalSuffix(parsedDay)}
              </Text>
            </View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.daysStrip}
            >
              {QUICK_DAYS.map((d) => {
                const active = parsedDay === d;
                return (
                  <Pressable
                    key={d}
                    onPress={() => setBillingDayText(String(d))}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    accessibilityLabel={`Deduct on the ${ordinalSuffix(d)}`}
                    style={[styles.dayChip, active && styles.dayChipActive]}
                  >
                    <Text style={[styles.dayChipText, active && styles.dayChipTextActive]}>
                      {ordinalSuffix(d)}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
            <View style={styles.dayStepperRow}>
              <Pressable
                onPress={() => setBillingDayText(String(Math.max(1, parsedDay - 1)))}
                accessibilityRole="button"
                accessibilityLabel="Decrease billing day"
                style={styles.stepperBtn}
              >
                <Text style={styles.stepperBtnText}>−</Text>
              </Pressable>
              <TextInput
                value={billingDayText}
                onChangeText={(txt) => {
                  const digits = txt.replace(/\D/g, '').slice(0, 2);
                  setBillingDayText(digits);
                }}
                keyboardType="number-pad"
                maxLength={2}
                accessibilityLabel="Billing day of month"
                style={styles.dayInput}
              />
              <Pressable
                onPress={() => setBillingDayText(String(Math.min(31, parsedDay + 1)))}
                accessibilityRole="button"
                accessibilityLabel="Increase billing day"
                style={styles.stepperBtn}
              >
                <Text style={styles.stepperBtnText}>+</Text>
              </Pressable>
              <Text style={styles.dayClampHint}>
                Short months clamp to the last day
              </Text>
            </View>
          </View>

          {/* Timeline From -> To */}
          <View style={styles.timelineBox}>
            <Text style={styles.fieldLabel}>Timeline</Text>

            <Pressable
              onPress={() => {
                Keyboard.dismiss();
                setCalendarTarget('start');
              }}
              accessibilityRole="button"
              accessibilityLabel={`Select start date, currently ${formatShortCalendarDate(startDate)}`}
              style={({ pressed }) => [
                styles.datePillBtn,
                pressed && styles.datePillBtnPressed,
              ]}
            >
              <View style={styles.datePillLeft}>
                <CalendarIcon size={15} color={PulseColors.cobalt[600]} />
                <Text style={styles.datePillCaption}>From</Text>
              </View>
              <Text style={styles.datePillValue}>
                {formatShortCalendarDate(startDate)}
              </Text>
            </Pressable>

            {planType === 'subscription' ? (
              <View style={styles.switchRow}>
                <View style={styles.switchCopy}>
                  <Text style={styles.switchTitle}>Ongoing (No end date)</Text>
                  <Text style={styles.switchSub}>
                    Keep renewing monthly until paused or stopped
                  </Text>
                </View>
                <Switch
                  value={isOngoing}
                  onValueChange={setIsOngoing}
                  accessibilityLabel="Ongoing subscription with no end date"
                  trackColor={{ false: '#CBD5E1', true: PulseColors.cobalt[500] }}
                  thumbColor="#FFFFFF"
                />
              </View>
            ) : null}

            {planType === 'emi' || !isOngoing ? (
              <Pressable
                onPress={() => {
                  Keyboard.dismiss();
                  setCalendarTarget('end');
                }}
                accessibilityRole="button"
                accessibilityLabel={`Select end date, currently ${formatShortCalendarDate(endDate)}`}
                style={({ pressed }) => [
                  styles.datePillBtn,
                  pressed && styles.datePillBtnPressed,
                ]}
              >
                <View style={styles.datePillLeft}>
                  <CalendarIcon size={15} color={PulseColors.cobalt[600]} />
                  <Text style={styles.datePillCaption}>To</Text>
                </View>
                <Text style={styles.datePillValue}>
                  {formatShortCalendarDate(endDate)}
                </Text>
              </Pressable>
            ) : null}

            {installmentCount !== null && !isNaN(parsedAmount) && parsedAmount > 0 ? (
              <Text style={styles.tenureSummary}>
                {installmentCount}{' '}
                {installmentCount === 1 ? 'monthly deduction' : 'monthly deductions'} ·{' '}
                {formatDashboardMoney(installmentCount * parsedAmount, currency, false)}{' '}
                total
              </Text>
            ) : null}
          </View>

          {/* Reminder Toggle */}
          <View style={styles.switchRow}>
            <View style={styles.switchCopy}>
              <Text style={styles.switchTitle}>Deduction Alerts (9:00 AM)</Text>
              <Text style={styles.switchSub}>
                Notify 1 day before and on deduction day
              </Text>
            </View>
            <Switch
              value={remindersEnabled}
              onValueChange={setRemindersEnabled}
              accessibilityLabel="Enable 9 AM deduction alerts"
              trackColor={{ false: '#CBD5E1', true: PulseColors.cobalt[500] }}
              thumbColor="#FFFFFF"
            />
          </View>

          <ModalErrorBanner message={formError} />

          <View style={styles.submitWrap}>
            <MorphButton
              ref={saveBtnRef}
              label={
                editingPlan
                  ? 'Save Changes'
                  : planType === 'emi'
                    ? 'Save EMI'
                    : 'Save Subscription'
              }
              onPress={handleSubmit}
              disabled={isSaving}
            />
          </View>
        </ScrollView>
      </Animated.View>

      <CalendarSheetModal
        visible={calendarTarget !== null}
        mode="single"
        title={
          calendarTarget === 'start' ? 'Select Start Date' : 'Select End Date'
        }
        initialDate={calendarTarget === 'start' ? startDate : endDate}
        quickPresets={
          calendarTarget === 'start'
            ? [
                { label: 'Today', date: todayIso },
                {
                  label: 'Next Month',
                  date: computeNextDueDate(todayIso, 'monthly'),
                },
              ]
            : [
                { label: '3 Months', date: addDaysToIsoDate(startDate, 90) },
                { label: '6 Months', date: addDaysToIsoDate(startDate, 180) },
                { label: '1 Year', date: addDaysToIsoDate(startDate, 365) },
                { label: '2 Years', date: addDaysToIsoDate(startDate, 730) },
              ]
        }
        onConfirmSingle={(chosen) => {
          if (formError) setFormError(null);
          if (calendarTarget === 'start') {
            setStartDate(chosen);
          } else {
            setEndDate(chosen);
          }
        }}
        onClose={() => setCalendarTarget(null)}
      />
    </KeyboardAvoidingView>
  );
}

interface RecurringPlansSectionProps {
  userId: string | null;
  currency: CurrencySymbol;
  hideBalances: boolean;
  plans: RecurringPlanRecord[];
  isLoading?: boolean;
  editorVisible: boolean;
  editingPlan: RecurringPlanRecord | null;
  onOpenCreate: () => void;
  onOpenEdit: (plan: RecurringPlanRecord) => void;
  onCloseEditor: () => void;
  onPlansChanged: () => Promise<void>;
  onShowToast: (message: string) => void;
}

export function RecurringPlansSection({
  userId,
  currency,
  hideBalances,
  plans,
  isLoading = false,
  editorVisible,
  editingPlan,
  onOpenCreate,
  onOpenEdit,
  onCloseEditor,
  onPlansChanged,
  onShowToast,
}: RecurringPlansSectionProps) {
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [expandedPlanIds, setExpandedPlanIds] = useState<Record<string, boolean>>({});

  const togglePlanExpanded = (planId: string) => {
    setExpandedPlanIds((prev) => ({ ...prev, [planId]: !prev[planId] }));
  };

  const handleSavePlan = async (payload: {
    editingId?: string;
    planType: RecurringPlanType;
    title: string;
    amountCents: number;
    billingDay: number;
    startDate: string;
    endDate: string | null;
    remindersEnabled: boolean;
  }): Promise<{ postedNow: number }> => {
    if (!userId) throw new Error('No active offline user.');

    if (payload.remindersEnabled && Platform.OS !== 'web') {
      await NotificationService.requestReminderPermission().catch(() => false);
    }

    let postedNow = 0;
    if (payload.editingId) {
      const res = await RecurringPlanService.updatePlan(userId, payload.editingId, {
        planType: payload.planType,
        title: payload.title,
        amountCents: payload.amountCents,
        billingDay: payload.billingDay,
        startDate: payload.startDate,
        endDate: payload.endDate,
        remindersEnabled: payload.remindersEnabled,
      });
      postedNow = res.postedNow;
    } else {
      const res = await RecurringPlanService.createPlan(userId, {
        planType: payload.planType,
        title: payload.title,
        amountCents: payload.amountCents,
        billingDay: payload.billingDay,
        startDate: payload.startDate,
        endDate: payload.endDate,
        remindersEnabled: payload.remindersEnabled,
      });
      postedNow = res.postedNow;
    }

    await onPlansChanged();
    return { postedNow };
  };

  const handleTogglePause = async (plan: RecurringPlanRecord) => {
    if (!userId) return;
    const nextStatus: RecurringPlanStatus =
      plan.status === 'paused' ? 'active' : 'paused';
    await RecurringPlanService.setPlanStatus(userId, plan.id, nextStatus);
    await onPlansChanged();
    onShowToast(
      nextStatus === 'paused'
        ? `Paused "${plan.title}"`
        : `Resumed "${plan.title}"`
    );
  };

  const handleEditPlan = (plan: RecurringPlanRecord) => {
    confirmAction({
      title: `Edit "${plan.title}"?`,
      message: 'Do you want to edit this recurring schedule or amount?',
      confirmLabel: 'Yes, Edit',
      onConfirm: () => onOpenEdit(plan),
    });
  };

  const handleDeletePlan = (plan: RecurringPlanRecord) => {
    confirmAction({
      title: `Delete ${plan.title}?`,
      message:
        'Future auto-deductions and reminders will stop. Past already-deducted entries stay in your expense history.',
      confirmLabel: 'Delete',
      destructive: true,
      onConfirm: async () => {
        if (!userId) return;
        await RecurringPlanService.deletePlan(userId, plan.id);
        await onPlansChanged();
        onShowToast(`Deleted "${plan.title}"`);
      },
    });
  };

  const filteredPlans = plans.filter((p) => {
    if (typeFilter !== 'all' && p.planType !== typeFilter) return false;
    if (statusFilter !== 'all' && p.status !== statusFilter) return false;
    return true;
  });

  return (
    <View style={styles.sectionRoot}>
      {/* Compact Filter Card */}
      <View style={styles.filterCard}>
        <View accessibilityRole="tablist" style={styles.chipRow}>
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'subscription', label: 'Subscriptions' },
              { id: 'emi', label: 'EMIs' },
            ] as { id: TypeFilter; label: string }[]
          ).map((opt) => {
            const active = typeFilter === opt.id;
            return (
              <Pressable
                key={opt.id}
                onPress={() => setTypeFilter(opt.id)}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                style={[styles.filterChip, active && styles.filterChipActive]}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    active && styles.filterChipTextActive,
                  ]}
                >
                  {opt.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <View accessibilityRole="tablist" style={styles.chipRow}>
          {(
            [
              { id: 'all', label: 'All Status' },
              { id: 'active', label: 'Active' },
              { id: 'paused', label: 'Paused' },
              { id: 'completed', label: 'Completed' },
            ] as { id: StatusFilter; label: string }[]
          ).map((opt) => {
            const active = statusFilter === opt.id;
            return (
              <Pressable
                key={opt.id}
                onPress={() => setStatusFilter(opt.id)}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                style={[
                  styles.statusChip,
                  active && styles.statusChipActive,
                ]}
              >
                <Text
                  style={[
                    styles.statusChipText,
                    active && styles.statusChipTextActive,
                  ]}
                >
                  {opt.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {isLoading ? (
        <View style={styles.loadingCard}>
          <ActivityIndicator color={PulseColors.cobalt[600]} />
          <Text style={styles.loadingText}>Loading scheduled plans...</Text>
        </View>
      ) : filteredPlans.length === 0 ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyTitle}>
            {plans.length === 0 ? 'No auto-pay plans yet' : 'No matching plans'}
          </Text>
          <Text style={styles.emptyBody}>
            {plans.length === 0
              ? 'Add recurring subscriptions or fixed EMIs with a deduction day and timeline. Pulsespeed auto-logs each cycle at 9:00 AM and alerts you before and on deduction day.'
              : 'Try switching the type or status filter above.'}
          </Text>
          {plans.length === 0 ? (
            <Pressable
              onPress={onOpenCreate}
              accessibilityRole="button"
              accessibilityLabel="Create first subscription or EMI plan"
              style={({ pressed }) => [
                styles.emptyCta,
                pressed && styles.emptyCtaPressed,
              ]}
            >
              <Text style={styles.emptyCtaText}>+ Create First Plan</Text>
            </Pressable>
          ) : null}
        </View>
      ) : (
        <View style={styles.listStack}>
          {filteredPlans.map((plan) => {
            const isEmi = plan.planType === 'emi';
            const totalInst = plan.totalInstallments;
            const progressPct =
              totalInst && totalInst > 0
                ? Math.min(100, Math.round((plan.postedCount / totalInst) * 100))
                : 0;
            const remainingCount =
              totalInst !== null ? Math.max(0, totalInst - plan.postedCount) : 0;

            const isExpanded = Boolean(expandedPlanIds[plan.id]);
            const collapsedHint = plan.nextDeductionDate
              ? `Next ${formatShortCalendarDate(plan.nextDeductionDate)}`
              : `Every ${ordinalSuffix(plan.billingDay)}`;

            return (
              <View key={plan.id} style={styles.planCard}>
                <Pressable
                  onPress={() => togglePlanExpanded(plan.id)}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: isExpanded }}
                  accessibilityLabel={`${plan.title}, ${
                    isEmi ? 'EMI' : 'Subscription'
                  }, ${plan.status}, ${formatDashboardMoney(
                    plan.amountCents / 100,
                    currency,
                    hideBalances
                  )}. ${isExpanded ? 'Collapse details' : 'Expand details'}`}
                  style={({ pressed }) => [
                    styles.planTop,
                    pressed && styles.planTopPressed,
                  ]}
                >
                  <View style={styles.planLeft}>
                    <View
                      style={[
                        styles.planIconBox,
                        isEmi ? styles.planIconEmi : styles.planIconSub,
                      ]}
                    >
                      <CategoryIcon
                        iconKey={plan.icon}
                        size={18}
                        color={isEmi ? '#7C3AED' : PulseColors.cobalt[600]}
                      />
                    </View>
                    <View style={styles.planTitleCol}>
                      <Text style={styles.planTitle} numberOfLines={1}>
                        {plan.title}
                      </Text>
                      <View style={styles.badgesRow}>
                        <View
                          style={[
                            styles.typeBadge,
                            isEmi ? styles.typeBadgeEmi : styles.typeBadgeSub,
                          ]}
                        >
                          <Text
                            style={[
                              styles.typeBadgeText,
                              isEmi
                                ? styles.typeBadgeTextEmi
                                : styles.typeBadgeTextSub,
                            ]}
                          >
                            {isEmi ? 'EMI' : 'Subscription'}
                          </Text>
                        </View>

                        <View
                          style={[
                            styles.stateBadge,
                            plan.status === 'active'
                              ? styles.stateActive
                              : plan.status === 'paused'
                                ? styles.statePaused
                                : styles.stateCompleted,
                          ]}
                        >
                          <Text
                            style={[
                              styles.stateBadgeText,
                              plan.status === 'active'
                                ? styles.stateTextActive
                                : plan.status === 'paused'
                                  ? styles.stateTextPaused
                                  : styles.stateTextCompleted,
                            ]}
                          >
                            {plan.status.charAt(0).toUpperCase() +
                              plan.status.slice(1)}
                          </Text>
                        </View>
                      </View>
                      {!isExpanded ? (
                        <Text style={styles.collapsedHint} numberOfLines={1}>
                          {collapsedHint}
                        </Text>
                      ) : null}
                    </View>
                  </View>

                  <View style={styles.planRightWrap}>
                    <View style={styles.planRight}>
                      <Text style={styles.planAmount}>
                        {formatDashboardMoney(
                          plan.amountCents / 100,
                          currency,
                          hideBalances
                        )}
                      </Text>
                      <Text style={styles.planPerMo}>per month</Text>
                    </View>
                    <View
                      style={[
                        styles.chevronWrap,
                        isExpanded && styles.chevronRotated,
                      ]}
                    >
                      <ChevronDownIcon size={16} color={PulseColors.ink[500]} />
                    </View>
                  </View>
                </Pressable>

                {isExpanded ? (
                  <>
                    <View style={styles.metaGrid}>
                      <Text style={styles.metaLine}>
                        Auto-deducts on {ordinalSuffix(plan.billingDay)} (9:00 AM)
                      </Text>
                      <Text style={styles.metaLine}>
                        Timeline: {formatShortCalendarDate(plan.startDate)} –{' '}
                        {plan.endDate ? formatShortCalendarDate(plan.endDate) : 'Ongoing'}
                      </Text>
                      {plan.nextDeductionDate ? (
                        <Text style={styles.metaHighlight}>
                          Next deduction: {formatShortCalendarDate(plan.nextDeductionDate)}
                        </Text>
                      ) : null}
                    </View>

                    {totalInst !== null ? (
                      <View style={styles.progressWrap}>
                        <View style={styles.progressTop}>
                          <Text style={styles.progressLabel}>
                            {plan.postedCount} of {totalInst} paid
                          </Text>
                          <Text style={styles.progressRemaining}>
                            {formatDashboardMoney(
                              (remainingCount * plan.amountCents) / 100,
                              currency,
                              hideBalances
                            )}{' '}
                            left
                          </Text>
                        </View>
                        <View style={styles.progressTrack}>
                          <View
                            style={[styles.progressFill, { width: `${progressPct}%` }]}
                          />
                        </View>
                      </View>
                    ) : (
                      <Text style={styles.ongoingCount}>
                        {plan.postedCount}{' '}
                        {plan.postedCount === 1 ? 'cycle deducted' : 'cycles deducted'} so
                        far
                      </Text>
                    )}

                    <View style={styles.planActions}>
                      <Pressable
                        onPress={() => handleEditPlan(plan)}
                        accessibilityRole="button"
                        accessibilityLabel={`Edit ${plan.title}`}
                        style={({ pressed }) => [
                          styles.actionPillBtn,
                          pressed && styles.actionPillBtnPressed,
                        ]}
                      >
                        <EditPencilIcon size={13} color={PulseColors.cobalt[600]} />
                        <Text style={styles.actionPillBlue}>Edit</Text>
                      </Pressable>

                      {plan.status === 'active' || plan.status === 'paused' ? (
                        <Pressable
                          onPress={() => handleTogglePause(plan)}
                          accessibilityRole="button"
                          accessibilityLabel={`${
                            plan.status === 'paused' ? 'Resume' : 'Pause'
                          } ${plan.title}`}
                          style={({ pressed }) => [
                            styles.actionPillBtn,
                            pressed && styles.actionPillBtnPressed,
                          ]}
                        >
                          <Text style={styles.actionPillDark}>
                            {plan.status === 'paused' ? 'Resume' : 'Pause'}
                          </Text>
                        </Pressable>
                      ) : null}

                      <Pressable
                        onPress={() => handleDeletePlan(plan)}
                        accessibilityRole="button"
                        accessibilityLabel={`Delete ${plan.title}`}
                        style={({ pressed }) => [
                          styles.actionDeleteBtn,
                          pressed && styles.actionDeleteBtnPressed,
                        ]}
                      >
                        <Text style={styles.actionDeleteText}>Delete</Text>
                      </Pressable>
                    </View>
                  </>
                ) : null}
              </View>
            );
          })}
        </View>
      )}

      <Modal
        visible={editorVisible}
        transparent
        statusBarTranslucent
        animationType="none"
        onRequestClose={onCloseEditor}
      >
        {editorVisible ? (
          <PlanEditorSheet
            editingPlan={editingPlan}
            currency={currency}
            onClose={onCloseEditor}
            onSave={handleSavePlan}
            onShowToast={onShowToast}
          />
        ) : null}
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  sectionRoot: {
    gap: PulseSpacing.base,
  },
  filterCard: {
    backgroundColor: PulseColors.surface.white,
    borderRadius: 20,
    padding: 12,
    gap: 8,
    borderWidth: 1,
    borderColor: '#F1F5F9',
    boxShadow: PulseShadows.heroCard,
    elevation: 4,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  filterChip: {
    minHeight: 44,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: PulseRadius.full,
    backgroundColor: PulseColors.surface.subtle,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    justifyContent: 'center',
  },
  filterChipActive: {
    backgroundColor: PulseColors.ink[950],
    borderColor: PulseColors.ink[950],
  },
  filterChipText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 12,
    color: PulseColors.ink[600],
  },
  filterChipTextActive: {
    color: PulseColors.surface.white,
  },
  statusChip: {
    minHeight: 44,
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: PulseRadius.full,
    backgroundColor: PulseColors.surface.subtle,
    justifyContent: 'center',
  },
  statusChipActive: {
    backgroundColor: PulseColors.cobalt[100],
  },
  statusChipText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 11.5,
    color: PulseColors.ink[600],
  },
  statusChipTextActive: {
    color: PulseColors.cobalt[600],
  },
  loadingCard: {
    backgroundColor: PulseColors.surface.white,
    borderRadius: 22,
    padding: 36,
    alignItems: 'center',
    gap: 10,
    boxShadow: PulseShadows.heroCard,
    elevation: 4,
  },
  loadingText: {
    fontFamily: PulseFonts.medium,
    fontSize: 13,
    color: PulseColors.ink[500],
  },
  emptyCard: {
    backgroundColor: PulseColors.surface.white,
    borderRadius: 22,
    padding: PulseSpacing.xl,
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderColor: '#F1F5F9',
    boxShadow: PulseShadows.heroCard,
    elevation: 4,
  },
  emptyTitle: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 16,
    color: PulseColors.ink[950],
  },
  emptyBody: {
    fontFamily: PulseFonts.regular,
    fontSize: 13,
    color: PulseColors.ink[500],
    textAlign: 'center',
    lineHeight: 20,
  },
  emptyCta: {
    minHeight: 44,
    marginTop: 4,
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: PulseRadius.full,
    backgroundColor: PulseColors.cobalt[600],
    justifyContent: 'center',
  },
  emptyCtaPressed: {
    backgroundColor: PulseColors.cobalt[500],
  },
  emptyCtaText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 13.5,
    color: PulseColors.surface.white,
  },
  listStack: {
    gap: 12,
  },
  planCard: {
    backgroundColor: PulseColors.surface.white,
    borderRadius: 20,
    padding: 16,
    gap: 12,
    borderWidth: 1,
    borderColor: '#F1F5F9',
    boxShadow: PulseShadows.heroCard,
    elevation: 4,
  },
  planTop: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  planTopPressed: {
    opacity: 0.78,
  },
  collapsedHint: {
    fontFamily: PulseFonts.medium,
    fontSize: 11.5,
    color: PulseColors.ink[500],
    marginTop: 1,
    fontVariant: ['tabular-nums'],
  },
  planRightWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  chevronWrap: {
    width: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chevronRotated: {
    transform: [{ rotate: '180deg' }],
  },
  planLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minWidth: 0,
  },
  planIconBox: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  planIconSub: {
    backgroundColor: PulseColors.cobalt[100],
  },
  planIconEmi: {
    backgroundColor: '#F3E8FF',
  },
  planTitleCol: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  planTitle: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 15,
    color: PulseColors.ink[950],
  },
  badgesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  typeBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: PulseRadius.full,
  },
  typeBadgeSub: {
    backgroundColor: PulseColors.cobalt[100],
  },
  typeBadgeEmi: {
    backgroundColor: '#F3E8FF',
  },
  typeBadgeText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 10.5,
  },
  typeBadgeTextSub: {
    color: PulseColors.cobalt[600],
  },
  typeBadgeTextEmi: {
    color: '#7C3AED',
  },
  stateBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: PulseRadius.full,
  },
  stateActive: {
    backgroundColor: PulseColors.semantic.emerald50,
  },
  statePaused: {
    backgroundColor: '#FEF3C7',
  },
  stateCompleted: {
    backgroundColor: PulseColors.surface.subtle,
  },
  stateBadgeText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 10.5,
  },
  stateTextActive: {
    color: PulseColors.semantic.emerald600,
  },
  stateTextPaused: {
    color: PulseColors.semantic.amber600,
  },
  stateTextCompleted: {
    color: PulseColors.ink[500],
  },
  planRight: {
    alignItems: 'flex-end',
  },
  planAmount: {
    fontFamily: PulseFonts.bold,
    fontSize: 16,
    color: PulseColors.ink[950],
    fontVariant: ['tabular-nums'],
  },
  planPerMo: {
    fontFamily: PulseFonts.regular,
    fontSize: 11,
    color: PulseColors.ink[500],
  },
  metaGrid: {
    backgroundColor: PulseColors.surface.subtle,
    borderRadius: 12,
    padding: 10,
    gap: 3,
  },
  metaLine: {
    fontFamily: PulseFonts.regular,
    fontSize: 12,
    color: PulseColors.ink[600],
    fontVariant: ['tabular-nums'],
  },
  metaHighlight: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 12,
    color: PulseColors.cobalt[600],
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  progressWrap: {
    gap: 6,
  },
  progressTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },
  progressLabel: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 12,
    color: PulseColors.ink[950],
    fontVariant: ['tabular-nums'],
  },
  progressRemaining: {
    fontFamily: PulseFonts.medium,
    fontSize: 12,
    color: PulseColors.ink[500],
    fontVariant: ['tabular-nums'],
  },
  progressTrack: {
    height: 8,
    borderRadius: PulseRadius.full,
    backgroundColor: PulseColors.surface.subtle,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: PulseRadius.full,
    backgroundColor: PulseColors.cobalt[600],
  },
  ongoingCount: {
    fontFamily: PulseFonts.regular,
    fontSize: 12,
    color: PulseColors.ink[500],
    fontVariant: ['tabular-nums'],
  },
  planActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingTop: 4,
    borderTopWidth: 1,
    borderTopColor: PulseColors.surface.divider,
  },
  actionPillBtn: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: PulseColors.surface.subtle,
  },
  actionPillBtnPressed: {
    backgroundColor: '#E2E8F0',
  },
  actionPillBlue: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 12,
    color: PulseColors.cobalt[600],
  },
  actionPillDark: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 12,
    color: PulseColors.ink[900],
  },
  actionDeleteBtn: {
    minHeight: 44,
    marginLeft: 'auto',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: '#FFF1F2',
    justifyContent: 'center',
  },
  actionDeleteBtnPressed: {
    backgroundColor: '#FFE4E6',
  },
  actionDeleteText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 12,
    color: PulseColors.semantic.rose700,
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
    maxWidth: 440,
    maxHeight: '90%',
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
    marginBottom: 14,
  },
  sheetTitle: {
    fontFamily: PulseFonts.bold,
    fontSize: 18,
    color: PulseColors.ink[950],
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
  segmentTrack: {
    flexDirection: 'row',
    gap: 6,
    padding: 4,
    borderRadius: PulseRadius.input,
    backgroundColor: PulseColors.surface.subtle,
    marginBottom: 14,
  },
  segmentBtn: {
    flex: 1,
    minHeight: 44,
    paddingVertical: 8,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentBtnActive: {
    backgroundColor: PulseColors.surface.white,
    boxShadow: PulseShadows.segmentThumb,
  },
  segmentText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 13,
    color: PulseColors.ink[600],
  },
  segmentTextActive: {
    color: PulseColors.ink[950],
  },
  sheetScroll: {
    flexGrow: 0,
  },
  sheetForm: {
    gap: 14,
  },
  fieldLabel: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 12,
    color: PulseColors.ink[600],
    marginBottom: 6,
  },
  input: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: PulseRadius.input,
    backgroundColor: PulseColors.surface.subtle,
    fontFamily: PulseFonts.regular,
    fontSize: 14,
    color: PulseColors.ink[950],
  },
  amountInput: {
    fontFamily: PulseFonts.semiBold,
    fontVariant: ['tabular-nums'],
  },
  dayHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  dayPreviewPill: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 11.5,
    color: PulseColors.cobalt[600],
    marginBottom: 6,
  },
  daysStrip: {
    gap: 8,
    paddingBottom: 10,
  },
  dayChip: {
    minHeight: 44,
    minWidth: 44,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 11,
    backgroundColor: PulseColors.surface.subtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayChipActive: {
    backgroundColor: PulseColors.ink[950],
  },
  dayChipText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 12,
    color: PulseColors.ink[600],
    fontVariant: ['tabular-nums'],
  },
  dayChipTextActive: {
    color: PulseColors.surface.white,
  },
  dayStepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  stepperBtn: {
    width: 44,
    height: 44,
    borderRadius: 11,
    backgroundColor: PulseColors.surface.subtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperBtnText: {
    fontFamily: PulseFonts.bold,
    fontSize: 18,
    color: PulseColors.ink[950],
  },
  dayInput: {
    width: 54,
    height: 44,
    borderRadius: 11,
    backgroundColor: PulseColors.surface.subtle,
    textAlign: 'center',
    fontFamily: PulseFonts.bold,
    fontSize: 14,
    color: PulseColors.ink[950],
    fontVariant: ['tabular-nums'],
  },
  dayClampHint: {
    flex: 1,
    fontFamily: PulseFonts.regular,
    fontSize: 11,
    color: PulseColors.ink[500],
  },
  timelineBox: {
    backgroundColor: PulseColors.surface.subtle,
    borderRadius: PulseRadius.input,
    padding: 12,
    gap: 10,
  },
  datePillBtn: {
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: PulseColors.surface.white,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  datePillBtnPressed: {
    backgroundColor: '#F8FAFC',
  },
  datePillLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  datePillCaption: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 12.5,
    color: PulseColors.ink[500],
  },
  datePillValue: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 13,
    color: PulseColors.ink[950],
    fontVariant: ['tabular-nums'],
  },
  tenureSummary: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 12,
    color: PulseColors.cobalt[600],
    fontVariant: ['tabular-nums'],
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    backgroundColor: PulseColors.surface.subtle,
    borderRadius: PulseRadius.input,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  switchCopy: {
    flex: 1,
    minWidth: 0,
  },
  switchTitle: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 13,
    color: PulseColors.ink[950],
  },
  switchSub: {
    fontFamily: PulseFonts.regular,
    fontSize: 11.5,
    color: PulseColors.ink[600],
    marginTop: 1,
  },
  submitWrap: {
    paddingTop: 6,
    alignItems: 'center',
  },
});

