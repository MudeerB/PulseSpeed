import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState } from 'react';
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
import { CloseIcon, LockIcon } from '@/screens/auth/components/auth-icons';
import { AuthInput, AuthInputRef } from '@/screens/auth/components/auth-input';
import { MorphButton, MorphButtonHandle } from '@/screens/auth/components/morph-button';
import { CheckMarkIcon } from '@/screens/dashboard/components/dashboard-icons';
import { ModalErrorBanner } from '@/screens/dashboard/components/modal-error-banner';
import { AuthService } from '@/services/auth-service';
import { CsvExportRange } from '@/services/backup-service';
import {
  AutoLockSeconds,
  BillReminderMode,
  CurrencySymbol,
} from '@/types/dashboard';
import { PIN_LENGTH } from '@/utils/validation';

const EASE_SHEET = Easing.bezier(0.16, 1, 0.3, 1);

export const CURRENCY_META: {
  symbol: CurrencySymbol;
  code: string;
  label: string;
  name: string;
}[] = [
  { symbol: '$', code: 'USD', label: 'USD $', name: 'US Dollar' },
  { symbol: '₹', code: 'INR', label: 'INR ₹', name: 'Indian Rupee' },
  { symbol: '€', code: 'EUR', label: 'EUR €', name: 'Euro' },
  { symbol: '£', code: 'GBP', label: 'GBP £', name: 'British Pound' },
];

export const REMINDER_MODES: {
  id: BillReminderMode;
  label: string;
  shortLabel: string;
  desc: string;
}[] = [
  {
    id: 'both',
    label: 'Day Before & Due Morning',
    shortLabel: 'Both · 9 AM',
    desc: 'Two reminders at 9:00 AM: 1 day prior and on the due date',
  },
  {
    id: 'day_before',
    label: '1 Day Before',
    shortLabel: '1 Day Prior',
    desc: 'Single reminder at 9:00 AM one day before due date',
  },
  {
    id: 'same_day',
    label: 'Morning Of Due Date',
    shortLabel: 'Due Morning',
    desc: 'Single reminder at 9:00 AM on the due date itself',
  },
];

const CSV_RANGE_OPTIONS: {
  id: CsvExportRange;
  label: string;
  desc: string;
}[] = [
  { id: 'this_month', label: 'This Month', desc: 'Entries and bills from the 1st to end of month' },
  { id: 'last_3_months', label: 'Last 3 Months', desc: 'Past 90 days of ledger history' },
  { id: 'all', label: 'All Time', desc: 'Complete offline transaction & bill history' },
];

export const AUTO_LOCK_OPTIONS: {
  value: AutoLockSeconds;
  label: string;
  shortLabel: string;
  desc: string;
}[] = [
  {
    value: 0,
    label: 'Immediate',
    shortLabel: 'Immediate',
    desc: 'Lock vault as soon as you leave Pulsespeed',
  },
  {
    value: 60,
    label: 'After 1 Minute',
    shortLabel: '1 min',
    desc: 'Recommended balance of security and convenience',
  },
  {
    value: 300,
    label: 'After 5 Minutes',
    shortLabel: '5 min',
    desc: 'Lock after 5 minutes in the background',
  },
  {
    value: -1,
    label: 'Never',
    shortLabel: 'Never',
    desc: 'Stay unlocked until you lock manually',
  },
];

function SheetWrapper({
  visible,
  onClose,
  title,
  subtitle,
  keyboardAware = false,
  children,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  keyboardAware?: boolean;
  children: React.ReactNode;
}) {
  return (
    <Modal
      visible={visible}
      transparent
      statusBarTranslucent
      animationType="none"
      onRequestClose={onClose}
    >
      {visible ? (
        <SheetBody
          onClose={onClose}
          title={title}
          subtitle={subtitle}
          keyboardAware={keyboardAware}
        >
          {children}
        </SheetBody>
      ) : null}
    </Modal>
  );
}

function SheetBody({
  onClose,
  title,
  subtitle,
  keyboardAware,
  children,
}: {
  onClose: () => void;
  title: string;
  subtitle?: string;
  keyboardAware?: boolean;
  children: React.ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();

  const backdropOpacity = useSharedValue(0);
  const panelTranslateY = useSharedValue(20);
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
  }, [backdropOpacity, panelOpacity, panelTranslateY, reducedMotion]);

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: backdropOpacity.get(),
  }));

  const panelStyle = useAnimatedStyle(() => ({
    opacity: panelOpacity.get(),
    transform: [{ translateY: panelTranslateY.get() }],
  }));

  const content = (
    <View style={styles.root}>
      <Animated.View style={[styles.backdrop, backdropStyle]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
      </Animated.View>

      <Animated.View
        accessibilityViewIsModal
        style={[
          styles.panel,
          { paddingBottom: Math.max(insets.bottom + 18, 22) },
          panelStyle,
        ]}
      >
        <View style={styles.grabHandle} />
        <View style={styles.header}>
          <View style={styles.headerCopy}>
            <Text style={styles.title}>{title}</Text>
            {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
          </View>
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel={`Close ${title}`}
            style={({ pressed }) => [styles.closeBtn, pressed && styles.closeBtnPressed]}
          >
            <CloseIcon size={18} color={PulseColors.ink[500]} />
          </Pressable>
        </View>
        {children}
      </Animated.View>
    </View>
  );

  if (keyboardAware) {
    return (
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.flexOne}
      >
        {content}
      </KeyboardAvoidingView>
    );
  }

  return content;
}

export function CurrencyPickerModal({
  visible,
  currency,
  onSelect,
  onClose,
}: {
  visible: boolean;
  currency: CurrencySymbol;
  onSelect: (c: CurrencySymbol) => Promise<void>;
  onClose: () => void;
}) {
  return (
    <SheetWrapper
      visible={visible}
      onClose={onClose}
      title="Display Currency"
      subtitle="Updates all balances, analytics, and bills"
    >
      <View style={styles.optionList}>
        {CURRENCY_META.map((c) => {
          const active = c.symbol === currency;
          return (
            <Pressable
              key={c.symbol}
              onPress={async () => {
                if (Platform.OS !== 'web') {
                  Haptics.selectionAsync().catch(() => {});
                }
                await onSelect(c.symbol);
                onClose();
              }}
              style={({ pressed }) => [
                styles.radioRow,
                active && styles.radioRowActive,
                pressed && styles.radioRowPressed,
              ]}
            >
              <View style={styles.radioCopy}>
                <Text style={[styles.radioTitle, active && styles.radioTitleActive]}>
                  {c.name} ({c.symbol})
                </Text>
                <Text style={styles.radioDesc}>{c.code}</Text>
              </View>
              <View style={[styles.radioCircle, active && styles.radioCircleActive]}>
                {active ? <CheckMarkIcon size={12} color="#FFFFFF" /> : null}
              </View>
            </Pressable>
          );
        })}
      </View>
    </SheetWrapper>
  );
}

export function ReminderScheduleModal({
  visible,
  billReminderMode,
  onSelectMode,
  onSendTest,
  onClose,
}: {
  visible: boolean;
  billReminderMode: BillReminderMode;
  onSelectMode: (mode: BillReminderMode) => Promise<void>;
  onSendTest: () => Promise<void>;
  onClose: () => void;
}) {
  return (
    <SheetWrapper
      visible={visible}
      onClose={onClose}
      title="Bill Reminder Timing"
      subtitle="Offline local alerts trigger at 9:00 AM"
    >
      <View style={styles.optionList}>
        {REMINDER_MODES.map((opt) => {
          const active = billReminderMode === opt.id;
          return (
            <Pressable
              key={opt.id}
              onPress={async () => {
                if (Platform.OS !== 'web') {
                  Haptics.selectionAsync().catch(() => {});
                }
                await onSelectMode(opt.id);
              }}
              style={({ pressed }) => [
                styles.radioRow,
                active && styles.radioRowActive,
                pressed && styles.radioRowPressed,
              ]}
            >
              <View style={styles.radioCopy}>
                <Text style={[styles.radioTitle, active && styles.radioTitleActive]}>
                  {opt.label}
                </Text>
                <Text style={styles.radioDesc}>{opt.desc}</Text>
              </View>
              <View style={[styles.radioCircle, active && styles.radioCircleActive]}>
                {active ? <CheckMarkIcon size={12} color="#FFFFFF" /> : null}
              </View>
            </Pressable>
          );
        })}
      </View>

      <Pressable
        onPress={async () => {
          await onSendTest();
          onClose();
        }}
        style={({ pressed }) => [styles.primaryBtn, pressed && styles.primaryBtnPressed]}
      >
        <Text style={styles.primaryBtnText}>Send 3-Second Test Notification</Text>
      </Pressable>
    </SheetWrapper>
  );
}

export function CsvExportModal({
  visible,
  onExport,
  onClose,
}: {
  visible: boolean;
  onExport: (range: CsvExportRange) => Promise<void>;
  onClose: () => void;
}) {
  const [range, setRange] = useState<CsvExportRange>('all');
  const [busy, setBusy] = useState(false);

  return (
    <SheetWrapper
      visible={visible}
      onClose={onClose}
      title="Export CSV Spreadsheet"
      subtitle="Select date scope for your UTF-8 .csv file"
    >
      <View style={styles.optionList}>
        {CSV_RANGE_OPTIONS.map((opt) => {
          const active = range === opt.id;
          return (
            <Pressable
              key={opt.id}
              onPress={() => setRange(opt.id)}
              style={({ pressed }) => [
                styles.radioRow,
                active && styles.radioRowActive,
                pressed && styles.radioRowPressed,
              ]}
            >
              <View style={styles.radioCopy}>
                <Text style={[styles.radioTitle, active && styles.radioTitleActive]}>
                  {opt.label}
                </Text>
                <Text style={styles.radioDesc}>{opt.desc}</Text>
              </View>
              <View style={[styles.radioCircle, active && styles.radioCircleActive]}>
                {active ? <CheckMarkIcon size={12} color="#FFFFFF" /> : null}
              </View>
            </Pressable>
          );
        })}
      </View>

      <Pressable
        disabled={busy}
        onPress={async () => {
          if (busy) return;
          setBusy(true);
          try {
            await onExport(range);
            onClose();
          } finally {
            setBusy(false);
          }
        }}
        style={({ pressed }) => [
          styles.primaryBtn,
          pressed && styles.primaryBtnPressed,
          busy && styles.disabledOpacity,
        ]}
      >
        <Text style={styles.primaryBtnText}>
          {busy ? 'Preparing CSV...' : 'Export CSV Spreadsheet'}
        </Text>
      </Pressable>
    </SheetWrapper>
  );
}

export function ChangePinModal({
  visible,
  onClose,
  onSuccess,
}: {
  visible: boolean;
  onClose: () => void;
  onSuccess: () => Promise<void>;
}) {
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmNewPin, setConfirmNewPin] = useState('');
  const [pinError, setPinError] = useState('');

  const btnRef = useRef<MorphButtonHandle>(null);
  const newPinRef = useRef<AuthInputRef>(null);
  const confirmPinRef = useRef<AuthInputRef>(null);

  const handleSave = async () => {
    Keyboard.dismiss();
    if (currentPin.length !== PIN_LENGTH || newPin.length !== PIN_LENGTH) {
      setPinError(`All PIN fields must be ${PIN_LENGTH} digits.`);
      return;
    }
    if (newPin !== confirmNewPin) {
      setPinError('New PIN and confirmation do not match.');
      return;
    }
    if (currentPin === newPin) {
      setPinError('Choose a different PIN from your current PIN.');
      return;
    }

    const res = await AuthService.changePin(currentPin, newPin);
    if (!res.success) {
      setPinError(res.error ?? 'Failed to change PIN.');
      if (Platform.OS !== 'web') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      }
      return;
    }

    setPinError('');
    btnRef.current?.triggerSuccess({
      holdMs: 600,
      onComplete: async () => {
        setCurrentPin('');
        setNewPin('');
        setConfirmNewPin('');
        onClose();
        await onSuccess();
      },
    });
  };

  return (
    <SheetWrapper
      visible={visible}
      onClose={onClose}
      title="Change 4-Digit PIN"
      subtitle="Used to unlock your offline vault"
      keyboardAware
    >
      <View style={styles.pinForm}>
        <AuthInput
          label="Current PIN"
          value={currentPin}
          onChangeText={(t) => {
            setCurrentPin(t.replace(/\D/g, '').slice(0, PIN_LENGTH));
            setPinError('');
          }}
          placeholder="••••"
          keyboardType="number-pad"
          maxLength={PIN_LENGTH}
          secureTextEntry
          returnKeyType="next"
          onSubmitEditing={() => newPinRef.current?.focus()}
          leftIcon={<LockIcon size={16} color={PulseColors.ink[400]} />}
        />
        <AuthInput
          ref={newPinRef}
          label="New 4-Digit PIN"
          value={newPin}
          onChangeText={(t) => {
            setNewPin(t.replace(/\D/g, '').slice(0, PIN_LENGTH));
            setPinError('');
          }}
          placeholder="••••"
          keyboardType="number-pad"
          maxLength={PIN_LENGTH}
          secureTextEntry
          returnKeyType="next"
          onSubmitEditing={() => confirmPinRef.current?.focus()}
          leftIcon={<LockIcon size={16} color={PulseColors.ink[400]} />}
        />
        <AuthInput
          ref={confirmPinRef}
          label="Confirm New PIN"
          value={confirmNewPin}
          onChangeText={(t) => {
            setConfirmNewPin(t.replace(/\D/g, '').slice(0, PIN_LENGTH));
            setPinError('');
          }}
          placeholder="••••"
          keyboardType="number-pad"
          maxLength={PIN_LENGTH}
          secureTextEntry
          returnKeyType="done"
          onSubmitEditing={handleSave}
          leftIcon={<LockIcon size={16} color={PulseColors.ink[400]} />}
          error={pinError}
        />
        <MorphButton
          ref={btnRef}
          label="Update PIN"
          onPress={handleSave}
          height={46}
          borderRadius={PulseRadius.input}
          fontSize={14}
        />
      </View>
    </SheetWrapper>
  );
}

export function AutoLockModal({
  visible,
  autoLockSeconds,
  onSelect,
  onClose,
}: {
  visible: boolean;
  autoLockSeconds: AutoLockSeconds;
  onSelect: (seconds: AutoLockSeconds) => Promise<void>;
  onClose: () => void;
}) {
  return (
    <SheetWrapper
      visible={visible}
      onClose={onClose}
      title="Auto-Lock Timeout"
      subtitle="Lock your vault automatically when switching away"
    >
      <View style={styles.optionList}>
        {AUTO_LOCK_OPTIONS.map((opt) => {
          const active = opt.value === autoLockSeconds;
          return (
            <Pressable
              key={opt.value}
              onPress={async () => {
                if (Platform.OS !== 'web') {
                  Haptics.selectionAsync().catch(() => {});
                }
                await onSelect(opt.value);
                onClose();
              }}
              accessibilityRole="radio"
              accessibilityState={{ checked: active }}
              accessibilityLabel={`${opt.label}, ${opt.desc}`}
              style={({ pressed }) => [
                styles.radioRow,
                active && styles.radioRowActive,
                pressed && styles.radioRowPressed,
              ]}
            >
              <View style={styles.radioCopy}>
                <Text style={[styles.radioTitle, active && styles.radioTitleActive]}>
                  {opt.label}
                </Text>
                <Text style={styles.radioDesc}>{opt.desc}</Text>
              </View>
              <View style={[styles.radioCircle, active && styles.radioCircleActive]}>
                {active ? <CheckMarkIcon size={12} color="#FFFFFF" /> : null}
              </View>
            </Pressable>
          );
        })}
      </View>
    </SheetWrapper>
  );
}

function StartingBalanceForm({
  currency,
  startingBalance,
  onSave,
  onClose,
}: {
  currency: CurrencySymbol;
  startingBalance: number;
  onSave: (balance: number) => Promise<void>;
  onClose: () => void;
}) {
  const [amountText, setAmountText] = useState(String(startingBalance));
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const btnRef = useRef<MorphButtonHandle>(null);

  const handleSubmit = async () => {
    if (isSaving) return;
    Keyboard.dismiss();

    const trimmed = amountText.trim();
    const parsed = trimmed === '' ? NaN : parseFloat(trimmed);
    if (isNaN(parsed) || !Number.isFinite(parsed)) {
      if (Platform.OS !== 'web') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      }
      setFormError('Enter a valid starting balance (0 or any amount).');
      return;
    }

    setFormError(null);
    setIsSaving(true);
    try {
      await onSave(parsed);
      btnRef.current?.triggerSuccess({
        holdMs: 420,
        onComplete: () => {
          setIsSaving(false);
          onClose();
        },
      });
    } catch {
      setIsSaving(false);
      setFormError('Unable to update starting balance.');
    }
  };

  return (
    <View style={styles.pinForm}>
      <View>
        <Text style={styles.balanceInputLabel}>Opening Balance ({currency})</Text>
        <TextInput
          value={amountText}
          onChangeText={(txt) => {
            setAmountText(txt);
            if (formError) setFormError(null);
          }}
          placeholder="0"
          placeholderTextColor={PulseColors.ink[600]}
          keyboardType={Platform.OS === 'ios' ? 'numbers-and-punctuation' : 'decimal-pad'}
          selectTextOnFocus
          style={styles.balanceInput}
          returnKeyType="done"
          onSubmitEditing={handleSubmit}
        />
      </View>

      <View style={styles.balanceZeroRow}>
        <Text style={styles.balanceZeroHint}>
          Total Balance = Starting + Income − Expenses
        </Text>
        <Pressable
          onPress={() => {
            setAmountText('0');
            if (formError) setFormError(null);
          }}
          accessibilityRole="button"
          accessibilityLabel="Set starting balance to 0"
          style={({ pressed }) => [
            styles.balanceZeroBtn,
            pressed && styles.balanceZeroBtnPressed,
          ]}
        >
          <Text style={styles.balanceZeroBtnText}>Set 0</Text>
        </Pressable>
      </View>

      <ModalErrorBanner message={formError} />

      <MorphButton
        ref={btnRef}
        label="Save Starting Balance"
        onPress={handleSubmit}
        height={46}
        borderRadius={PulseRadius.input}
        fontSize={14}
        disabled={isSaving}
      />
    </View>
  );
}

export function StartingBalanceModal({
  visible,
  currency,
  startingBalance,
  onSave,
  onClose,
}: {
  visible: boolean;
  currency: CurrencySymbol;
  startingBalance: number;
  onSave: (balance: number) => Promise<void>;
  onClose: () => void;
}) {
  return (
    <SheetWrapper
      visible={visible}
      onClose={onClose}
      title="Starting Balance"
      subtitle="Opening cash / bank balance before logged entries"
      keyboardAware
    >
      <StartingBalanceForm
        currency={currency}
        startingBalance={startingBalance}
        onSave={onSave}
        onClose={onClose}
      />
    </SheetWrapper>
  );
}

const styles = StyleSheet.create({
  flexOne: {
    flex: 1,
  },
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
    alignSelf: 'center',
    backgroundColor: PulseColors.surface.white,
    borderTopLeftRadius: PulseRadius.sheetTop,
    borderTopRightRadius: PulseRadius.sheetTop,
    paddingHorizontal: PulseSpacing.lg,
    paddingTop: 10,
    boxShadow: PulseShadows.modalPanel,
    elevation: 22,
  },
  grabHandle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#CBD5E1',
    alignSelf: 'center',
    marginBottom: 14,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 16,
  },
  headerCopy: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontFamily: PulseFonts.bold,
    fontSize: 18,
    color: PulseColors.ink[950],
  },
  subtitle: {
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
  optionList: {
    gap: 8,
  },
  radioRow: {
    minHeight: 54,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: PulseColors.surface.subtle,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  radioRowActive: {
    backgroundColor: PulseColors.cobalt[100],
    borderColor: PulseColors.cobalt[500],
  },
  radioRowPressed: {
    opacity: 0.85,
  },
  radioCopy: {
    flex: 1,
    minWidth: 0,
  },
  radioTitle: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 13.5,
    color: PulseColors.ink[950],
  },
  radioTitleActive: {
    color: PulseColors.cobalt[600],
  },
  radioDesc: {
    fontFamily: PulseFonts.regular,
    fontSize: 11.5,
    color: PulseColors.ink[500],
    marginTop: 2,
  },
  radioCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: '#CBD5E1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioCircleActive: {
    backgroundColor: PulseColors.cobalt[600],
    borderColor: PulseColors.cobalt[600],
  },
  primaryBtn: {
    marginTop: 14,
    minHeight: 46,
    borderRadius: PulseRadius.input,
    backgroundColor: PulseColors.cobalt[600],
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnPressed: {
    backgroundColor: PulseColors.cobalt[500],
  },
  primaryBtnText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 14,
    color: PulseColors.surface.white,
  },
  disabledOpacity: {
    opacity: 0.55,
  },
  pinForm: {
    gap: 12,
  },
  balanceInputLabel: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 12,
    color: PulseColors.ink[600],
    marginBottom: 6,
  },
  balanceInput: {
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
  balanceZeroRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  balanceZeroHint: {
    flex: 1,
    fontFamily: PulseFonts.regular,
    fontSize: 12,
    color: PulseColors.ink[500],
  },
  balanceZeroBtn: {
    minHeight: 44,
    minWidth: 56,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: PulseRadius.full,
    backgroundColor: PulseColors.cobalt[100],
    alignItems: 'center',
    justifyContent: 'center',
  },
  balanceZeroBtnPressed: {
    backgroundColor: '#DBEAFE',
  },
  balanceZeroBtnText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 12,
    color: PulseColors.cobalt[600],
  },
});

