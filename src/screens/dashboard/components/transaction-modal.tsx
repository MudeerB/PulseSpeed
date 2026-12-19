import * as Haptics from 'expo-haptics';
import { ComponentRef, useEffect, useRef, useState } from 'react';
import {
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
import {
  EXPENSE_CATEGORIES,
  formatDisplayDate,
  formatShortCalendarDate,
  inferIconFromCategory,
} from '@/utils/dashboard-ledger';
import { CloseIcon } from '@/screens/auth/components/auth-icons';
import { MorphButton, MorphButtonHandle } from '@/screens/auth/components/morph-button';
import {
  CalendarQuickPreset,
  CalendarSheetModal,
} from '@/screens/dashboard/components/calendar-sheet-modal';
import { CalendarIcon } from '@/screens/dashboard/components/dashboard-icons';
import { ModalErrorBanner } from '@/screens/dashboard/components/modal-error-banner';
import {
  addDaysToIsoDate,
  computeNextDueDate,
  getTodayIsoDate,
} from '@/services/bill-service';
import {
  BillRecurrence,
  CategoryIconKey,
  CategoryName,
  CategoryRecord,
  DashboardTransaction,
  TransactionSource,
  TransactionType,
} from '@/types/dashboard';

export interface TransactionPrefill {
  mode: TransactionType;
  editingId?: string;
  source?: TransactionSource;
  title?: string;
  amount?: string;
  category?: CategoryName;
  needAction?: boolean;
  dueDate?: string;
  spentAt?: string;
  recurrence?: BillRecurrence;
  notes?: string | null;
}

export interface TransactionSavePayload {
  editingId?: string;
  source?: TransactionSource;
  title: string;
  amountCents: number;
  type: TransactionType;
  category: CategoryName;
  icon?: CategoryIconKey;
  isBill: boolean;
  dueDate: string;
  spentAt?: string;
  recurrence: BillRecurrence;
  notes?: string;
}

interface TransactionModalProps {
  visible: boolean;
  prefill: TransactionPrefill | null;
  categories?: CategoryRecord[];
  onOpenAddCategory?: () => void;
  onClose: () => void;
  onPersistEntry: (payload: TransactionSavePayload) => Promise<DashboardTransaction>;
  onSaved: (tx: DashboardTransaction) => void;
}

const EASE_SHEET = Easing.bezier(0.16, 1, 0.3, 1);

const RECURRENCE_OPTIONS: { value: BillRecurrence; label: string }[] = [
  { value: 'none', label: 'One-time' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'weekly', label: 'Weekly' },
];

function TransactionSheet({
  prefill,
  categories = [],
  onOpenAddCategory,
  onClose,
  onPersistEntry,
  onSaved,
}: Omit<TransactionModalProps, 'visible'>) {
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();

  const isEditing = Boolean(prefill?.editingId);
  const isEditingBill = isEditing && prefill?.source === 'bill';

  const todayIso = getTodayIsoDate();
  const initialDueDate = prefill?.dueDate ?? addDaysToIsoDate(todayIso, 2);
  const baseDuePresets = [
    { label: 'Today', date: todayIso },
    { label: 'In 2 days', date: addDaysToIsoDate(todayIso, 2) },
    { label: 'In 6 days', date: addDaysToIsoDate(todayIso, 6) },
    { label: 'Next month', date: computeNextDueDate(todayIso, 'monthly') },
  ];

  const initialMode: TransactionType = prefill?.mode ?? 'expense';
  const [mode, setMode] = useState<TransactionType>(initialMode);
  const [title, setTitle] = useState(prefill?.title ?? '');
  const [amountText, setAmountText] = useState(prefill?.amount ?? '');
  const [category, setCategory] = useState<CategoryName>(
    prefill?.category ?? (initialMode === 'income' ? 'Income' : 'Food & Dining')
  );
  const [needAction, setNeedAction] = useState(
    isEditingBill ? true : Boolean(prefill?.needAction)
  );
  const [dueDate, setDueDate] = useState<string>(initialDueDate);
  const [spentAt, setSpentAt] = useState<string>(prefill?.spentAt ?? todayIso);
  const [calendarTarget, setCalendarTarget] = useState<'spent' | 'due' | null>(null);
  const duePresets = baseDuePresets.some((p) => p.date === dueDate)
    ? baseDuePresets
    : [{ label: formatShortCalendarDate(dueDate), date: dueDate }, ...baseDuePresets];
  const [recurrence, setRecurrence] = useState<BillRecurrence>(
    prefill?.recurrence ?? 'none'
  );
  const rawInitialNote = prefill?.notes?.trim() ?? '';
  const initialCustomNote =
    rawInitialNote &&
    rawInitialNote !== prefill?.category &&
    rawInitialNote !== 'Deposit'
      ? rawInitialNote
      : '';
  const [notes, setNotes] = useState(initialCustomNote);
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
      backdropOpacity.set(withTiming(1, { duration: 200, easing: EASE_SHEET }));
      panelTranslateY.set(
        withTiming(0, { duration: PulseMotion.modalDuration, easing: EASE_SHEET })
      );
      panelOpacity.set(withTiming(1, { duration: 200 }));
    }

    const focusTimer = setTimeout(() => titleRef.current?.focus(), 100);
    return () => clearTimeout(focusTimer);
  }, [backdropOpacity, panelOpacity, panelTranslateY, reducedMotion]);

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: backdropOpacity.get(),
  }));

  const panelStyle = useAnimatedStyle(() => ({
    opacity: panelOpacity.get(),
    transform: [{ translateY: panelTranslateY.get() }],
  }));

  const handleModeSwitch = (nextMode: TransactionType) => {
    setFormError(null);
    setMode(nextMode);
    if (nextMode === 'income') {
      setCategory('Income');
      setNeedAction(false);
    } else if (category === 'Income') {
      setCategory('Food & Dining');
    }
  };

  const handleSubmit = async () => {
    if (isSaving) return;
    Keyboard.dismiss();

    const trimmedTitle = title.trim();
    const parsedAmount = parseFloat(amountText);

    if (!trimmedTitle || isNaN(parsedAmount) || parsedAmount <= 0) {
      if (Platform.OS !== 'web') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      }
      setFormError(
        !trimmedTitle
          ? 'Enter a title or merchant name.'
          : 'Enter a valid amount greater than 0.'
      );
      return;
    }

    setFormError(null);

    const finalCategory: CategoryName = mode === 'income' ? 'Income' : category;
    const matchedCat = categories.find(
      (c) => c.name.toLowerCase() === finalCategory.toLowerCase()
    );
    const resolvedIcon =
      matchedCat?.icon ?? inferIconFromCategory(finalCategory, mode);
    const isBill = isEditingBill || (mode === 'expense' && needAction);
    const amountCents = Math.round(parsedAmount * 100);

    setIsSaving(true);
    try {
      const savedTx = await onPersistEntry({
        editingId: prefill?.editingId,
        source: prefill?.source,
        title: trimmedTitle,
        amountCents,
        type: mode,
        category: finalCategory,
        icon: resolvedIcon,
        isBill,
        dueDate,
        spentAt,
        recurrence: isBill ? recurrence : 'none',
        notes: isBill ? undefined : notes.trim(),
      });

      saveBtnRef.current?.triggerSuccess({
        holdMs: 430,
        onComplete: () => {
          setIsSaving(false);
          onClose();
          onSaved(savedTx);
        },
      });
    } catch {
      setIsSaving(false);
      if (Platform.OS !== 'web') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      }
      setFormError('Could not save entry to offline database. Please try again.');
    }
  };

  const isIncome = mode === 'income';

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={styles.root}
    >
      <Animated.View style={[styles.backdrop, backdropStyle]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
      </Animated.View>

      <Animated.View
        accessibilityViewIsModal
        style={[
          styles.panel,
          { paddingBottom: Math.max(insets.bottom + 20, 24) },
          panelStyle,
        ]}
      >
        <View style={styles.header}>
          <Text style={styles.title}>
            {isEditing
              ? isEditingBill
                ? 'Edit Bill'
                : isIncome
                  ? 'Edit Income'
                  : 'Edit Expense'
              : isIncome
                ? 'Add Income'
                : 'Add Expense'}
          </Text>
          <Pressable
            onPress={onClose}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel="Close modal"
            style={({ pressed }) => [styles.closeBtn, pressed && styles.closeBtnPressed]}
          >
            <CloseIcon size={20} color={PulseColors.ink[500]} />
          </Pressable>
        </View>

        {/* Segmented Type Switcher (hidden while editing an existing bill) */}
        {!isEditingBill ? (
          <View accessibilityRole="tablist" style={styles.segmentTrack}>
            <Pressable
              onPress={() => handleModeSwitch('expense')}
              accessibilityRole="tab"
              accessibilityState={{ selected: !isIncome }}
              style={[styles.segmentBtn, !isIncome && styles.segmentBtnActive]}
            >
              <Text style={[styles.segmentText, !isIncome && styles.segmentTextActive]}>
                {isEditing ? 'Expense' : 'Expense / Bill'}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => handleModeSwitch('income')}
              accessibilityRole="tab"
              accessibilityState={{ selected: isIncome }}
              style={[styles.segmentBtn, isIncome && styles.segmentBtnActive]}
            >
              <Text style={[styles.segmentText, isIncome && styles.segmentTextActive]}>
                Income
              </Text>
            </Pressable>
          </View>
        ) : null}

        <ScrollView
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          style={styles.scrollArea}
          contentContainerStyle={styles.form}
        >
          <View>
            <Text style={styles.label}>Title / Merchant</Text>
            <TextInput
              ref={titleRef}
              value={title}
              onChangeText={(txt) => {
                setTitle(txt);
                if (formError) setFormError(null);
              }}
              placeholder="e.g., Trader Joe's, Internet Bill"
              placeholderTextColor={PulseColors.ink[600]}
              style={styles.input}
              returnKeyType="next"
              onSubmitEditing={() => amountRef.current?.focus()}
            />
          </View>

          <View>
            <Text style={styles.label}>Amount</Text>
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
              onSubmitEditing={handleSubmit}
            />
          </View>

          {!isIncome ? (
            <View>
              <Text style={styles.label}>Category</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.categoryStrip}
              >
                {(categories.length > 0
                  ? categories.map((c) => c.name)
                  : EXPENSE_CATEGORIES
                ).map((cat) => {
                  const active = category === cat;
                  return (
                    <Pressable
                      key={cat}
                      onPress={() => setCategory(cat)}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: active }}
                      accessibilityLabel={`Category ${cat}`}
                      style={[
                        styles.catChip,
                        active ? styles.catChipActive : styles.catChipIdle,
                      ]}
                    >
                      <Text
                        style={[
                          styles.catChipText,
                          active ? styles.catChipTextActive : styles.catChipTextIdle,
                        ]}
                      >
                        {cat}
                      </Text>
                    </Pressable>
                  );
                })}
                {onOpenAddCategory ? (
                  <Pressable
                    onPress={() => {
                      Keyboard.dismiss();
                      onOpenAddCategory();
                    }}
                    accessibilityRole="button"
                    accessibilityLabel="Add custom category"
                    style={[styles.catChip, styles.catChipCalendar]}
                  >
                    <Text style={styles.catChipCalendarText}>+ Custom</Text>
                  </Pressable>
                ) : null}
              </ScrollView>
            </View>
          ) : null}

          {!isIncome && !isEditing ? (
            <View style={styles.billToggleRow}>
              <View style={styles.billToggleCopy}>
                <Text style={styles.billToggleTitle}>Mark as upcoming bill</Text>
                <Text style={styles.billToggleSub}>
                  Saved to offline Bills &amp; shown under Need Actions
                </Text>
              </View>
              <Switch
                value={needAction}
                onValueChange={setNeedAction}
                accessibilityLabel="Mark as upcoming bill"
                trackColor={{ false: '#CBD5E1', true: PulseColors.cobalt[500] }}
                thumbColor="#FFFFFF"
              />
            </View>
          ) : null}

          {!isIncome && (needAction || isEditingBill) ? (
            <View style={styles.billScheduleBox}>
              <View>
                <Text style={styles.label}>Due Date</Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.categoryStrip}
                >
                  {duePresets.map((preset) => {
                    const active = dueDate === preset.date;
                    return (
                      <Pressable
                        key={preset.label}
                        onPress={() => setDueDate(preset.date)}
                        accessibilityRole="radio"
                        accessibilityState={{ checked: active }}
                        accessibilityLabel={`Due date ${preset.label}`}
                        style={[
                          styles.catChip,
                          active ? styles.catChipCobalt : styles.catChipWhite,
                        ]}
                      >
                        <Text
                          style={[
                            styles.catChipText,
                            active ? styles.catChipTextActive : styles.catChipTextIdle,
                          ]}
                        >
                          {preset.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                  <Pressable
                    onPress={() => {
                      Keyboard.dismiss();
                      setCalendarTarget('due');
                    }}
                    style={[styles.catChip, styles.catChipCalendar]}
                  >
                    <CalendarIcon size={13} color={PulseColors.cobalt[600]} />
                    <Text style={styles.catChipCalendarText}>Pick Date</Text>
                  </Pressable>
                </ScrollView>
              </View>

              <View>
                <Text style={styles.label}>Repeat</Text>
                <View style={styles.repeatRow}>
                  {RECURRENCE_OPTIONS.map((opt) => {
                    const active = recurrence === opt.value;
                    return (
                      <Pressable
                        key={opt.value}
                        onPress={() => setRecurrence(opt.value)}
                        accessibilityRole="radio"
                        accessibilityState={{ checked: active }}
                        accessibilityLabel={`Repeat ${opt.label}`}
                        style={[
                          styles.repeatChip,
                          active ? styles.catChipActive : styles.catChipWhite,
                        ]}
                      >
                        <Text
                          style={[
                            styles.catChipText,
                            active ? styles.catChipTextActive : styles.catChipTextIdle,
                          ]}
                        >
                          {opt.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            </View>
          ) : null}

          {!isEditingBill && !(mode === 'expense' && needAction) ? (
            <>
              <View>
                <Text style={styles.label}>Date</Text>
                <Pressable
                  onPress={() => {
                    Keyboard.dismiss();
                    setCalendarTarget('spent');
                  }}
                  accessibilityRole="button"
                  accessibilityLabel="Select entry date"
                  style={({ pressed }) => [
                    styles.datePickerBtn,
                    pressed && styles.datePickerBtnPressed,
                  ]}
                >
                  <View style={styles.datePickerLeft}>
                    <CalendarIcon size={16} color={PulseColors.cobalt[600]} />
                    <Text style={styles.datePickerValue}>
                      {formatDisplayDate(spentAt)}
                    </Text>
                  </View>
                  <Text style={styles.datePickerAction}>Change</Text>
                </Pressable>
              </View>

              <View>
                <Text style={styles.label}>Note (optional)</Text>
                <TextInput
                  value={notes}
                  onChangeText={setNotes}
                  placeholder="e.g., With team, auto-debit, invoice #42"
                  placeholderTextColor={PulseColors.ink[600]}
                  maxLength={80}
                  style={styles.input}
                  returnKeyType="done"
                  onSubmitEditing={handleSubmit}
                />
              </View>
            </>
          ) : null}

          <ModalErrorBanner message={formError} />

          <View style={styles.submitWrap}>
            <MorphButton
              ref={saveBtnRef}
              label={isEditing ? 'Save Changes' : 'Save Entry'}
              onPress={handleSubmit}
              disabled={isSaving}
            />
          </View>
        </ScrollView>
      </Animated.View>

      <CalendarSheetModal
        visible={calendarTarget !== null}
        mode="single"
        title={calendarTarget === 'due' ? 'Select Bill Due Date' : 'Select Entry Date'}
        initialDate={calendarTarget === 'due' ? dueDate : spentAt}
        quickPresets={
          (calendarTarget === 'due'
            ? [
                { label: 'Today', date: todayIso },
                { label: 'In 2 days', date: addDaysToIsoDate(todayIso, 2) },
                { label: 'In 7 days', date: addDaysToIsoDate(todayIso, 7) },
                {
                  label: 'Next month',
                  date: computeNextDueDate(todayIso, 'monthly'),
                },
              ]
            : [
                { label: 'Today', date: todayIso },
                { label: 'Yesterday', date: addDaysToIsoDate(todayIso, -1) },
                { label: '2 days ago', date: addDaysToIsoDate(todayIso, -2) },
                { label: 'Last week', date: addDaysToIsoDate(todayIso, -7) },
              ]) satisfies CalendarQuickPreset[]
        }
        onConfirmSingle={(chosenIso) => {
          if (calendarTarget === 'due') {
            setDueDate(chosenIso);
          } else {
            setSpentAt(chosenIso);
          }
        }}
        onClose={() => setCalendarTarget(null)}
      />
    </KeyboardAvoidingView>
  );
}

export function TransactionModal({
  visible,
  prefill,
  categories,
  onOpenAddCategory,
  onClose,
  onPersistEntry,
  onSaved,
}: TransactionModalProps) {
  return (
    <Modal
      visible={visible}
      transparent
      statusBarTranslucent
      animationType="none"
      onRequestClose={onClose}
    >
      {visible ? (
        <TransactionSheet
          prefill={prefill}
          categories={categories}
          onOpenAddCategory={onOpenAddCategory}
          onClose={onClose}
          onPersistEntry={onPersistEntry}
          onSaved={onSaved}
        />
      ) : null}
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: PulseColors.surface.backdrop,
  },
  panel: {
    width: '100%',
    maxWidth: 440,
    maxHeight: '88%',
    alignSelf: 'center',
    backgroundColor: PulseColors.surface.white,
    borderTopLeftRadius: PulseRadius.sheetTop,
    borderTopRightRadius: PulseRadius.sheetTop,
    paddingHorizontal: PulseSpacing.lg,
    paddingTop: PulseSpacing.lg,
    boxShadow: PulseShadows.modalPanel,
    elevation: 20,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: PulseSpacing.base,
  },
  title: {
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
    marginBottom: PulseSpacing.base,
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
    color: PulseColors.ink[500],
  },
  segmentTextActive: {
    color: PulseColors.ink[950],
  },
  scrollArea: {
    flexGrow: 0,
  },
  form: {
    gap: 14,
  },
  label: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 12,
    color: PulseColors.ink[500],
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
  categoryStrip: {
    gap: 8,
  },
  catChip: {
    minHeight: 40,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    justifyContent: 'center',
  },
  catChipActive: {
    backgroundColor: PulseColors.ink[950],
  },
  catChipCobalt: {
    backgroundColor: PulseColors.cobalt[600],
  },
  catChipIdle: {
    backgroundColor: PulseColors.surface.subtle,
  },
  catChipWhite: {
    backgroundColor: PulseColors.surface.white,
  },
  catChipCalendar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: PulseColors.cobalt[100],
  },
  catChipCalendarText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 12.5,
    color: PulseColors.cobalt[600],
  },
  datePickerBtn: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: PulseRadius.input,
    backgroundColor: PulseColors.surface.subtle,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  datePickerBtnPressed: {
    backgroundColor: '#E2E8F0',
  },
  datePickerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  datePickerValue: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 13.5,
    color: PulseColors.ink[950],
    fontVariant: ['tabular-nums'],
  },
  datePickerAction: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 12,
    color: PulseColors.cobalt[600],
  },
  catChipText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 12.5,
  },
  catChipTextActive: {
    color: PulseColors.surface.white,
  },
  catChipTextIdle: {
    color: PulseColors.ink[500],
  },
  billToggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    backgroundColor: PulseColors.surface.subtle,
    borderRadius: PulseRadius.input,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  billToggleCopy: {
    flex: 1,
  },
  billToggleTitle: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 13,
    color: PulseColors.ink[950],
  },
  billToggleSub: {
    fontFamily: PulseFonts.regular,
    fontSize: 11.5,
    color: PulseColors.ink[600],
    marginTop: 1,
  },
  billScheduleBox: {
    backgroundColor: PulseColors.surface.subtle,
    borderRadius: PulseRadius.input,
    padding: 12,
    gap: 12,
  },
  repeatRow: {
    flexDirection: 'row',
    gap: 8,
  },
  repeatChip: {
    flex: 1,
    minHeight: 44,
    paddingVertical: 8,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitWrap: {
    paddingTop: 6,
    alignItems: 'center',
  },
});
