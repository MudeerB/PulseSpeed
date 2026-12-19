import { useEffect, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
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
import {
  BellIcon,
  CategoryIcon,
  CheckMarkIcon,
  ChevronRightIcon,
} from '@/screens/dashboard/components/dashboard-icons';
import {
  BillsSubTab,
  CurrencySymbol,
  DashboardTransaction,
  RecurringPlanRecord,
} from '@/types/dashboard';
import {
  formatDashboardMoney,
  formatShortCalendarDate,
} from '@/utils/dashboard-ledger';

interface NotificationsSheetModalProps {
  visible: boolean;
  pendingBills: DashboardTransaction[];
  upcomingPlans: RecurringPlanRecord[];
  currency: CurrencySymbol;
  hideBalances: boolean;
  onClose: () => void;
  onSelectBill: (tx: DashboardTransaction) => void;
  onQuickMarkPaid: (tx: DashboardTransaction) => Promise<void>;
  onGoToBills: (subTab?: BillsSubTab) => void;
}

const EASE_SHEET = Easing.bezier(0.16, 1, 0.3, 1);

function NotificationsSheetBody({
  pendingBills,
  upcomingPlans,
  currency,
  hideBalances,
  onClose,
  onSelectBill,
  onQuickMarkPaid,
  onGoToBills,
}: Omit<NotificationsSheetModalProps, 'visible'>) {
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const [busyId, setBusyId] = useState<string | null>(null);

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
  }, [backdropOpacity, panelOpacity, panelTranslateY, reducedMotion]);

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: backdropOpacity.get(),
  }));

  const panelStyle = useAnimatedStyle(() => ({
    opacity: panelOpacity.get(),
    transform: [{ translateY: panelTranslateY.get() }],
  }));

  const pendingTotal = pendingBills.reduce((sum, b) => sum + b.amount, 0);

  return (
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
          <View style={styles.headerLeft}>
            <View style={styles.headerIconCircle}>
              <BellIcon size={18} color={PulseColors.cobalt[600]} />
            </View>
            <View style={styles.headerCopy}>
              <Text style={styles.title}>Upcoming Dues &amp; Alerts</Text>
              <Text style={styles.subtitle}>
                {pendingBills.length > 0
                  ? `${pendingBills.length} ${
                      pendingBills.length === 1 ? 'bill due' : 'bills due'
                    } · ${formatDashboardMoney(pendingTotal, currency, hideBalances)}`
                  : 'No unpaid bills waiting right now'}
              </Text>
            </View>
          </View>

          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close alerts"
            style={({ pressed }) => [styles.closeBtn, pressed && styles.closeBtnPressed]}
          >
            <CloseIcon size={18} color={PulseColors.ink[500]} />
          </Pressable>
        </View>

        <ScrollView
          showsVerticalScrollIndicator={false}
          style={styles.scrollBody}
          contentContainerStyle={styles.scrollContent}
        >
          {pendingBills.length === 0 ? (
            <View style={styles.caughtUpCard}>
              <View style={styles.caughtUpIcon}>
                <CheckMarkIcon size={20} color={PulseColors.semantic.emerald600} />
              </View>
              <Text style={styles.caughtUpTitle}>All bills are caught up</Text>
              <Text style={styles.caughtUpSub}>
                Scheduled bills and recurring deductions will appear here as they come due.
              </Text>
            </View>
          ) : (
            <View style={styles.section}>
              <Text style={styles.sectionLabel}>Due Bills</Text>
              <View style={styles.listCard}>
                {pendingBills.map((bill, idx) => {
                  const isBusy = busyId === bill.id;
                  const isLast = idx === pendingBills.length - 1;
                  const isOverdue = bill.subtitle.toLowerCase().includes('overdue');

                  return (
                    <View
                      key={bill.id}
                      style={[styles.billRow, !isLast && styles.rowDivider]}
                    >
                      <Pressable
                        onPress={() => {
                          onClose();
                          onSelectBill(bill);
                        }}
                        accessibilityRole="button"
                        accessibilityLabel={`Inspect ${bill.title}, ${formatDashboardMoney(
                          bill.amount,
                          currency,
                          hideBalances
                        )}`}
                        style={({ pressed }) => [
                          styles.billMainPress,
                          pressed && styles.rowPressed,
                        ]}
                      >
                        <View
                          style={[
                            styles.billIconBox,
                            isOverdue ? styles.billIconOverdue : styles.billIconDue,
                          ]}
                        >
                          <CategoryIcon
                            iconKey={bill.icon}
                            size={17}
                            color={
                              isOverdue
                                ? PulseColors.semantic.rose600
                                : PulseColors.cobalt[600]
                            }
                          />
                        </View>
                        <View style={styles.billCopy}>
                          <Text style={styles.billTitle} numberOfLines={1}>
                            {bill.title}
                          </Text>
                          <Text
                            style={[
                              styles.billSub,
                              isOverdue && styles.billSubOverdue,
                            ]}
                            numberOfLines={1}
                          >
                            {bill.subtitle}
                          </Text>
                        </View>
                        <Text style={styles.billAmount}>
                          {formatDashboardMoney(bill.amount, currency, hideBalances)}
                        </Text>
                      </Pressable>

                      <Pressable
                        disabled={isBusy}
                        onPress={async () => {
                          if (busyId) return;
                          setBusyId(bill.id);
                          try {
                            await onQuickMarkPaid(bill);
                          } finally {
                            setBusyId(null);
                          }
                        }}
                        accessibilityRole="button"
                        accessibilityLabel={`Mark ${bill.title} as paid`}
                        style={({ pressed }) => [
                          styles.payBtn,
                          pressed && styles.payBtnPressed,
                        ]}
                      >
                        <Text style={styles.payBtnText}>
                          {isBusy ? 'Saving...' : 'Mark Paid'}
                        </Text>
                      </Pressable>
                    </View>
                  );
                })}
              </View>
            </View>
          )}

          {upcomingPlans.length > 0 ? (
            <View style={styles.section}>
              <Text style={styles.sectionLabel}>Upcoming Auto-Pay (Next 7 Days)</Text>
              <View style={styles.listCard}>
                {upcomingPlans.map((plan, idx) => {
                  const isLast = idx === upcomingPlans.length - 1;
                  return (
                    <Pressable
                      key={plan.id}
                      onPress={() => {
                        onClose();
                        onGoToBills('plans');
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={`Open ${plan.title} in Subs and EMI`}
                      style={({ pressed }) => [
                        styles.planRow,
                        !isLast && styles.rowDivider,
                        pressed && styles.rowPressed,
                      ]}
                    >
                      <View style={styles.planLeft}>
                        <View style={styles.billIconBox}>
                          <CategoryIcon
                            iconKey={plan.icon}
                            size={17}
                            color={PulseColors.cobalt[600]}
                          />
                        </View>
                        <View style={styles.billCopy}>
                          <Text style={styles.billTitle} numberOfLines={1}>
                            {plan.title}
                          </Text>
                          <Text style={styles.billSub} numberOfLines={1}>
                            Auto-deducts{' '}
                            {plan.nextDeductionDate
                              ? formatShortCalendarDate(plan.nextDeductionDate)
                              : 'soon'}
                          </Text>
                        </View>
                      </View>
                      <Text style={styles.billAmount}>
                        {formatDashboardMoney(
                          plan.amountCents / 100,
                          currency,
                          hideBalances
                        )}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ) : null}
        </ScrollView>

        <View style={styles.footer}>
          <Pressable
            onPress={() => {
              onClose();
              onGoToBills('bills');
            }}
            accessibilityRole="button"
            accessibilityLabel="Open Bills screen"
            style={({ pressed }) => [
              styles.footerBtn,
              pressed && styles.footerBtnPressed,
            ]}
          >
            <Text style={styles.footerBtnText}>Open Bills &amp; Auto-Pay</Text>
            <ChevronRightIcon size={15} color="#FFFFFF" />
          </Pressable>
        </View>
      </Animated.View>
    </View>
  );
}

export function NotificationsSheetModal(props: NotificationsSheetModalProps) {
  return (
    <Modal
      visible={props.visible}
      transparent
      statusBarTranslucent
      animationType="none"
      onRequestClose={props.onClose}
    >
      {props.visible ? <NotificationsSheetBody {...props} /> : null}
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
    maxHeight: '84%',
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
    marginBottom: 14,
  },
  headerLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minWidth: 0,
  },
  headerIconCircle: {
    width: 40,
    height: 40,
    borderRadius: 14,
    backgroundColor: PulseColors.cobalt[100],
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCopy: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontFamily: PulseFonts.bold,
    fontSize: 17,
    color: PulseColors.ink[950],
  },
  subtitle: {
    fontFamily: PulseFonts.regular,
    fontSize: 12,
    color: PulseColors.ink[500],
    marginTop: 1,
    fontVariant: ['tabular-nums'],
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
  scrollBody: {
    flexGrow: 0,
  },
  scrollContent: {
    gap: 14,
    paddingBottom: 12,
  },
  caughtUpCard: {
    backgroundColor: PulseColors.surface.subtle,
    borderRadius: 18,
    padding: 20,
    alignItems: 'center',
    gap: 6,
  },
  caughtUpIcon: {
    width: 42,
    height: 42,
    borderRadius: PulseRadius.full,
    backgroundColor: PulseColors.semantic.emerald50,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  caughtUpTitle: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 15,
    color: PulseColors.ink[950],
  },
  caughtUpSub: {
    fontFamily: PulseFonts.regular,
    fontSize: 12.5,
    color: PulseColors.ink[600],
    textAlign: 'center',
    lineHeight: 18,
  },
  section: {
    gap: 8,
  },
  sectionLabel: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 11.5,
    color: PulseColors.ink[500],
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  listCard: {
    backgroundColor: PulseColors.surface.subtle,
    borderRadius: 18,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  rowDivider: {
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  rowPressed: {
    opacity: 0.78,
  },
  billRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingVertical: 10,
  },
  billMainPress: {
    flex: 1,
    minHeight: 48,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  billIconBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: PulseColors.cobalt[100],
    alignItems: 'center',
    justifyContent: 'center',
  },
  billIconDue: {
    backgroundColor: PulseColors.cobalt[100],
  },
  billIconOverdue: {
    backgroundColor: '#FFF1F2',
  },
  billCopy: {
    flex: 1,
    minWidth: 0,
  },
  billTitle: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 14,
    color: PulseColors.ink[950],
  },
  billSub: {
    fontFamily: PulseFonts.medium,
    fontSize: 12,
    color: PulseColors.ink[600],
    marginTop: 1,
  },
  billSubOverdue: {
    color: PulseColors.semantic.rose700,
  },
  billAmount: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 13.5,
    color: PulseColors.ink[950],
    fontVariant: ['tabular-nums'],
  },
  payBtn: {
    minHeight: 44,
    minWidth: 74,
    paddingHorizontal: 12,
    borderRadius: PulseRadius.full,
    backgroundColor: PulseColors.surface.white,
    borderWidth: 1,
    borderColor: 'rgba(53, 106, 244, 0.25)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  payBtnPressed: {
    backgroundColor: PulseColors.cobalt[100],
  },
  payBtnText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 11.5,
    color: PulseColors.cobalt[600],
  },
  planRow: {
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 10,
  },
  planLeft: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  footer: {
    paddingTop: 10,
  },
  footerBtn: {
    minHeight: 46,
    borderRadius: PulseRadius.input,
    backgroundColor: PulseColors.ink[950],
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  footerBtnPressed: {
    backgroundColor: '#1E293B',
  },
  footerBtnText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 14,
    color: PulseColors.surface.white,
  },
});

