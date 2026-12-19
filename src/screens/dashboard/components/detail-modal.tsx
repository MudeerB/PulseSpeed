import { useEffect, useRef, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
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
import { formatDashboardMoney } from '@/utils/dashboard-ledger';
import { confirmAction } from '@/utils/confirm-action';
import { CloseIcon } from '@/screens/auth/components/auth-icons';
import { MorphButton, MorphButtonHandle } from '@/screens/auth/components/morph-button';
import { CurrencySymbol, DashboardTransaction } from '@/types/dashboard';

interface DetailModalProps {
  transaction: DashboardTransaction | null;
  currency: CurrencySymbol;
  hideBalances: boolean;
  onClose: () => void;
  onEdit: (tx: DashboardTransaction) => void;
  onLogAgain: (tx: DashboardTransaction) => Promise<void>;
  onMarkPaid: (tx: DashboardTransaction) => Promise<void>;
  onMarkUnpaid: (tx: DashboardTransaction) => Promise<void>;
  onDelete: (tx: DashboardTransaction) => Promise<void>;
}

const EASE_SHEET = Easing.bezier(0.16, 1, 0.3, 1);

function DetailSheet({
  transaction,
  currency,
  hideBalances,
  onClose,
  onEdit,
  onLogAgain,
  onMarkPaid,
  onMarkUnpaid,
  onDelete,
}: Omit<DetailModalProps, 'transaction'> & { transaction: DashboardTransaction }) {
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const markPaidBtnRef = useRef<MorphButtonHandle>(null);
  const [isBusy, setIsBusy] = useState(false);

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
  }, [backdropOpacity, panelOpacity, panelTranslateY, reducedMotion]);

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: backdropOpacity.get(),
  }));

  const panelStyle = useAnimatedStyle(() => ({
    opacity: panelOpacity.get(),
    transform: [{ translateY: panelTranslateY.get() }],
  }));

  const handleMarkPaid = async () => {
    if (isBusy) return;
    setIsBusy(true);
    try {
      await onMarkPaid(transaction);
      markPaidBtnRef.current?.triggerSuccess({
        holdMs: 430,
        onComplete: () => {
          setIsBusy(false);
          onClose();
        },
      });
    } catch {
      setIsBusy(false);
    }
  };

  const handleMarkUnpaid = async () => {
    if (isBusy) return;
    setIsBusy(true);
    try {
      await onMarkUnpaid(transaction);
      setIsBusy(false);
      onClose();
    } catch {
      setIsBusy(false);
    }
  };

  const handleDelete = () => {
    if (isBusy) return;
    const isBill = transaction.source === 'bill';
    confirmAction({
      title: `Delete "${transaction.title}"?`,
      message: isBill
        ? 'This removes the bill and cancels its scheduled reminders.'
        : 'This permanently removes the entry from your offline ledger.',
      confirmLabel: 'Delete',
      destructive: true,
      onConfirm: async () => {
        setIsBusy(true);
        try {
          await onDelete(transaction);
          setIsBusy(false);
          onClose();
        } catch {
          setIsBusy(false);
        }
      },
    });
  };

  const handleEditConfirm = () => {
    if (isBusy) return;
    const target = transaction;
    const isBill = target.source === 'bill';
    confirmAction({
      title: `Edit "${target.title}"?`,
      message: isBill
        ? 'Do you want to edit this bill’s details or due date?'
        : 'Do you want to edit this transaction’s details?',
      confirmLabel: 'Yes, Edit',
      onConfirm: () => {
        onClose();
        onEdit(target);
      },
    });
  };

  const handleLogAgain = async () => {
    if (isBusy) return;
    setIsBusy(true);
    try {
      await onLogAgain(transaction);
      setIsBusy(false);
      onClose();
    } catch {
      setIsBusy(false);
    }
  };

  const rawNote = transaction.notes?.trim() ?? '';
  const customNote =
    rawNote && rawNote !== transaction.category && rawNote !== 'Deposit'
      ? rawNote
      : '';

  const badgeLabel =
    transaction.source === 'bill' &&
    transaction.recurrence &&
    transaction.recurrence !== 'none'
      ? `${transaction.category} · ${
          transaction.recurrence === 'monthly' ? 'Monthly Bill' : 'Weekly Bill'
        }`
      : transaction.source === 'bill'
        ? `${transaction.category} · Bill`
        : transaction.category;

  return (
    <View style={styles.root}>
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
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{badgeLabel}</Text>
          </View>
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close details"
            style={({ pressed }) => [styles.closeBtn, pressed && styles.closeBtnPressed]}
          >
            <CloseIcon size={20} color={PulseColors.ink[500]} />
          </Pressable>
        </View>

        <View style={styles.body}>
          <Text style={styles.txTitle}>{transaction.title}</Text>
          <Text style={styles.txSubtitle}>{transaction.subtitle}</Text>
          {customNote ? (
            <View style={styles.notePill}>
              <Text style={styles.notePillText}>{customNote}</Text>
            </View>
          ) : null}
          <Text style={styles.txAmount}>
            {formatDashboardMoney(
              transaction.amount,
              currency,
              hideBalances,
              true,
              transaction.type
            )}
          </Text>
        </View>

        <View style={styles.actions}>
          {transaction.needAction ? (
            <MorphButton
              ref={markPaidBtnRef}
              label="Mark Bill as Paid"
              onPress={handleMarkPaid}
              height={44}
              borderRadius={PulseRadius.input}
              fontSize={13.5}
              disabled={isBusy}
            />
          ) : transaction.source === 'bill' ? (
            <Pressable
              onPress={handleMarkUnpaid}
              disabled={isBusy}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.reopenBtn,
                pressed && styles.reopenBtnPressed,
              ]}
            >
              <Text style={styles.reopenBtnText}>Reopen as Due Bill</Text>
            </Pressable>
          ) : null}

          {transaction.source === 'expense' ? (
            <Pressable
              onPress={handleLogAgain}
              disabled={isBusy}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.repeatBtn,
                pressed && styles.repeatBtnPressed,
              ]}
            >
              <Text style={styles.repeatBtnText}>Log Again Today</Text>
            </Pressable>
          ) : null}

          <Pressable
            onPress={handleEditConfirm}
            disabled={isBusy}
            accessibilityRole="button"
            style={({ pressed }) => [styles.editBtn, pressed && styles.editBtnPressed]}
          >
            <Text style={styles.editBtnText}>
              {transaction.source === 'bill' ? 'Edit Bill' : 'Edit Entry'}
            </Text>
          </Pressable>

          <Pressable
            onPress={handleDelete}
            disabled={isBusy}
            accessibilityRole="button"
            style={({ pressed }) => [styles.deleteBtn, pressed && styles.deleteBtnPressed]}
          >
            <Text style={styles.deleteBtnText}>Delete Entry</Text>
          </Pressable>
        </View>
      </Animated.View>
    </View>
  );
}

export function DetailModal({
  transaction,
  currency,
  hideBalances,
  onClose,
  onEdit,
  onLogAgain,
  onMarkPaid,
  onMarkUnpaid,
  onDelete,
}: DetailModalProps) {
  return (
    <Modal
      visible={Boolean(transaction)}
      transparent
      statusBarTranslucent
      animationType="none"
      onRequestClose={onClose}
    >
      {transaction ? (
        <DetailSheet
          transaction={transaction}
          currency={currency}
          hideBalances={hideBalances}
          onClose={onClose}
          onEdit={onEdit}
          onLogAgain={onLogAgain}
          onMarkPaid={onMarkPaid}
          onMarkUnpaid={onMarkUnpaid}
          onDelete={onDelete}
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
    maxWidth: 420,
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
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: PulseRadius.full,
    backgroundColor: PulseColors.cobalt[100],
  },
  badgeText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 11.5,
    color: PulseColors.cobalt[600],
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
  body: {
    alignItems: 'center',
    paddingVertical: 12,
  },
  txTitle: {
    fontFamily: PulseFonts.bold,
    fontSize: 17,
    color: PulseColors.ink[950],
    textAlign: 'center',
  },
  txSubtitle: {
    fontFamily: PulseFonts.regular,
    fontSize: 12.5,
    color: PulseColors.ink[500],
    marginTop: 4,
    textAlign: 'center',
  },
  txAmount: {
    fontFamily: PulseFonts.bold,
    fontSize: 32,
    color: PulseColors.ink[950],
    marginTop: 12,
    fontVariant: ['tabular-nums'],
  },
  notePill: {
    marginTop: 8,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: PulseRadius.input,
    backgroundColor: PulseColors.surface.subtle,
    maxWidth: '92%',
  },
  notePillText: {
    fontFamily: PulseFonts.medium,
    fontSize: 12,
    color: PulseColors.ink[500],
    textAlign: 'center',
  },
  actions: {
    gap: 10,
    marginTop: 18,
  },
  repeatBtn: {
    minHeight: 44,
    borderRadius: PulseRadius.input,
    backgroundColor: PulseColors.semantic.emerald50,
    alignItems: 'center',
    justifyContent: 'center',
  },
  repeatBtnPressed: {
    backgroundColor: '#D1FAE5',
  },
  repeatBtnText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 13.5,
    color: PulseColors.semantic.emerald600,
  },
  reopenBtn: {
    minHeight: 44,
    borderRadius: PulseRadius.input,
    backgroundColor: PulseColors.surface.subtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reopenBtnPressed: {
    backgroundColor: '#E2E8F0',
  },
  reopenBtnText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 13.5,
    color: PulseColors.ink[900],
  },
  editBtn: {
    minHeight: 44,
    borderRadius: PulseRadius.input,
    backgroundColor: PulseColors.cobalt[100],
    alignItems: 'center',
    justifyContent: 'center',
  },
  editBtnPressed: {
    backgroundColor: '#DBEAFE',
  },
  editBtnText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 13.5,
    color: PulseColors.cobalt[600],
  },
  deleteBtn: {
    minHeight: 44,
    borderRadius: PulseRadius.input,
    backgroundColor: '#FFF1F2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  deleteBtnPressed: {
    backgroundColor: '#FFE4E6',
  },
  deleteBtnText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 13.5,
    color: PulseColors.semantic.rose600,
  },
});
