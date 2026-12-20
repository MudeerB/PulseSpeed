import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import * as Notifications from 'expo-notifications';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { ComponentRef, useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  Keyboard,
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
import { UserAvatarSvg } from '@/screens/auth/components/auth-icons';
import { ToastBanner } from '@/screens/auth/components/toast-banner';
import { AnalyticsView } from '@/screens/dashboard/components/analytics-view';
import { BillsView } from '@/screens/dashboard/components/bills-view';
import { BottomNav } from '@/screens/dashboard/components/bottom-nav';
import { BudgetsView } from '@/screens/dashboard/components/budgets-view';
import { CustomCategoryModal } from '@/screens/dashboard/components/custom-category-modal';
import {
  BellIcon,
  RefreshIcon,
  SearchIcon,
} from '@/screens/dashboard/components/dashboard-icons';
import { DetailModal } from '@/screens/dashboard/components/detail-modal';
import { HomeView } from '@/screens/dashboard/components/home-view';
import { NotificationsSheetModal } from '@/screens/dashboard/components/notifications-sheet-modal';
import { StartingBalanceModal } from '@/screens/dashboard/components/settings-modals';
import { SettingsView } from '@/screens/dashboard/components/settings-view';
import {
  TransactionModal,
  TransactionPrefill,
  TransactionSavePayload,
} from '@/screens/dashboard/components/transaction-modal';
import { UnifiedSearchModal } from '@/screens/dashboard/components/unified-search-modal';
import { AuthService } from '@/services/auth-service';
import {
  DataTransferModal,
  DataTransferModalState,
} from '@/screens/dashboard/components/data-transfer-modal';
import { ExternalCsvModal } from '@/screens/dashboard/components/external-csv-modal';
import {
  BackupRestoreMode,
  BackupService,
  CsvExportRange,
  CsvImportPreview,
  ExportedFileArtifact,
  ExternalCsvImportPreview,
  ParsedBackupPayload,
} from '@/services/backup-service';
import { addDaysToIsoDate, BillService, getTodayIsoDate } from '@/services/bill-service';
import { CategoryService } from '@/services/category-service';
import { LedgerService } from '@/services/ledger-service';
import { CsvImportMode } from '@/utils/csv-ledger';
import { ExternalCsvSourceId } from '@/utils/external-csv-parsers';
import { NotificationService } from '@/services/notification-service';
import { PreferencesService } from '@/services/preferences-service';
import { RecurringPlanService } from '@/services/recurring-plan-service';
import { OfflineAuthState } from '@/types/auth';
import {
  AutoLockSeconds,
  BillReminderMode,
  BillsSubTab,
  CategoryIconKey,
  CategoryName,
  CurrencySymbol,
  DashboardState,
  DashboardTab,
  DashboardTransaction,
  RecurringPlanRecord,
} from '@/types/dashboard';
import {
  computeDashboardMetrics,
  formatDashboardMoney,
  getCurrentMonthKey,
  inferIconFromCategory,
} from '@/utils/dashboard-ledger';
import { confirmAction } from '@/utils/confirm-action';

function getTimeGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good Morning 👋';
  if (hour < 17) return 'Good Afternoon 👋';
  return 'Good Evening 👋';
}

const INITIAL_EMPTY_STATE: DashboardState = {
  baseStartingBalance: 0,
  monthlyLimit: 3200,
  currency: '$',
  hideBalances: false,
  billRemindersEnabled: false,
  billReminderMode: 'both',
  autoLockSeconds: 60,
  activeFilter: 'all',
  activeView: 'home',
  analyticsPeriod: 'week',
  selectedMonthKey: getCurrentMonthKey(),
  searchQuery: '',
  transactions: [],
  categories: [],
  budgetEnvelopes: [],
  monthlyLimitsByMonth: {},
  categoryBudgetsByMonth: {},
};

function resolveTabParam(tab?: string): DashboardTab {
  if (
    tab === 'home' ||
    tab === 'bills' ||
    tab === 'insights' ||
    tab === 'budgets' ||
    tab === 'settings'
  ) {
    return tab;
  }
  if (tab === 'analytics') {
    return 'insights';
  }
  return 'home';
}

function resolveBillsSubTabParam(billsTab?: string): BillsSubTab {
  return billsTab === 'plans' ? 'plans' : 'bills';
}

export function DashboardScreen() {
  const insets = useSafeAreaInsets();
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const routeParams = useLocalSearchParams<{ tab?: string; billsTab?: string }>();

  const [state, setState] = useState<DashboardState>(() => ({
    ...INITIAL_EMPTY_STATE,
    activeView: resolveTabParam(routeParams.tab),
  }));
  const [authState, setAuthState] = useState<OfflineAuthState | null>(null);
  const [isLoadingLedger, setIsLoadingLedger] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [notifUnread, setNotifUnread] = useState(true);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [startingBalanceOpen, setStartingBalanceOpen] = useState(false);
  const [unifiedSearchOpen, setUnifiedSearchOpen] = useState(false);
  const [customCategoryOpen, setCustomCategoryOpen] = useState(false);
  const [billsSubTab, setBillsSubTab] = useState<BillsSubTab>(() =>
    resolveBillsSubTabParam(routeParams.billsTab)
  );
  const [plans, setPlans] = useState<RecurringPlanRecord[]>([]);

  const [txModalVisible, setTxModalVisible] = useState(false);
  const [txPrefill, setTxPrefill] = useState<TransactionPrefill | null>(null);
  const [selectedTx, setSelectedTx] = useState<DashboardTransaction | null>(null);

  const [recentArrivalTxId, setRecentArrivalTxId] = useState<string | null>(null);
  const [recentArrivalKind, setRecentArrivalKind] = useState<
    'expense' | 'income' | 'paid' | null
  >(null);

  const [toastMessage, setToastMessage] = useState('');
  const [toastVisible, setToastVisible] = useState(false);

  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const arrivalTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const expensesYRef = useRef(440);
  const backgroundedAtRef = useRef<number | null>(null);
  const suppressAutoLockRef = useRef(false);
  const transferLockRef = useRef(false);
  const shareLockRef = useRef(false);
  const [transferModalState, setTransferModalState] =
    useState<DataTransferModalState>({ kind: 'idle' });
  const [isSharingExport, setIsSharingExport] = useState(false);
  const [externalCsvOpen, setExternalCsvOpen] = useState(false);

  const showToast = useCallback((message: string) => {
    setToastMessage(message);
    setToastVisible(true);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setToastVisible(false);
    }, PulseMotion.toastHoldMs);
  }, []);

  const markArrival = useCallback(
    (txId: string, kind: 'expense' | 'income' | 'paid') => {
      setRecentArrivalTxId(txId);
      setRecentArrivalKind(kind);
      if (arrivalTimerRef.current) clearTimeout(arrivalTimerRef.current);
      arrivalTimerRef.current = setTimeout(() => {
        setRecentArrivalTxId(null);
        setRecentArrivalKind(null);
      }, 1350);
    },
    []
  );

  const reloadLedgerForUser = useCallback(async (userId: string) => {
    const dueRes = await RecurringPlanService.processDueRecurringPlans(userId).catch(
      () => ({ postedCount: 0, postedTitles: [] })
    );
    const [snapshot, allPlans] = await Promise.all([
      LedgerService.getDashboardSnapshot(userId),
      RecurringPlanService.listPlans(userId).catch(() => []),
    ]);
    setPlans(allPlans);
    setState((prev) => ({
      ...prev,
      baseStartingBalance: snapshot.preferences.startingBalanceCents / 100,
      monthlyLimit: snapshot.preferences.monthlyLimitCents / 100,
      currency: snapshot.preferences.currency,
      hideBalances: snapshot.preferences.hideBalances,
      billRemindersEnabled: snapshot.preferences.billRemindersEnabled,
      billReminderMode: snapshot.preferences.billReminderMode,
      autoLockSeconds: snapshot.preferences.autoLockSeconds,
      transactions: snapshot.transactions,
      categories: snapshot.categories,
      budgetEnvelopes: snapshot.budgetEnvelopes,
      monthlyLimitsByMonth: snapshot.monthlyLimitsByMonth,
      categoryBudgetsByMonth: snapshot.categoryBudgetsByMonth,
    }));
    await NotificationService.syncRecurringPlanReminders(userId).catch(() => {});
    return dueRes;
  }, []);

  const refreshAll = useCallback(async () => {
    try {
      const nextAuth = await AuthService.getOfflineAuthState();
      setAuthState(nextAuth);

      if (!nextAuth.hasAccount || !nextAuth.user) {
        setIsLoadingLedger(false);
        router.replace('/');
        return;
      }

      const dueRes = await reloadLedgerForUser(nextAuth.user.id);
      if (dueRes.postedCount > 0) {
        showToast(
          dueRes.postedCount === 1
            ? `Auto-deducted: ${dueRes.postedTitles[0]}`
            : `Auto-deducted ${dueRes.postedCount} recurring plans`
        );
      }
    } finally {
      setIsLoadingLedger(false);
    }
  }, [reloadLedgerForUser, showToast]);

  useFocusEffect(
    useCallback(() => {
      refreshAll();
    }, [refreshAll])
  );

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (arrivalTimerRef.current) clearTimeout(arrivalTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'background') {
        backgroundedAtRef.current = Date.now();
        return;
      }
      if (nextState === 'active') {
        const bgAt = backgroundedAtRef.current;
        backgroundedAtRef.current = null;
        if (suppressAutoLockRef.current) {
          suppressAutoLockRef.current = false;
          void refreshAll();
          return;
        }
        if (
          bgAt !== null &&
          state.autoLockSeconds >= 0 &&
          Date.now() - bgAt >= state.autoLockSeconds * 1000
        ) {
          router.replace('/');
          return;
        }
        void refreshAll();
      }
    });
    return () => appStateSub.remove();
  }, [refreshAll, state.autoLockSeconds]);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
      const data = response.notification.request.content.data;
      if (data?.targetRoute === '/subscriptions' || data?.targetSubTab === 'plans') {
        setState((prev) => ({ ...prev, activeView: 'bills' }));
        setBillsSubTab('plans');
        scrollRef.current?.scrollTo({ y: 0, animated: true });
        return;
      }
      if (data?.targetTab === 'bills') {
        setState((prev) => ({ ...prev, activeView: 'bills' }));
        setBillsSubTab('bills');
        scrollRef.current?.scrollTo({ y: 0, animated: true });
      }
    });
    return () => sub.remove();
  }, []);

  const activeUserId = authState?.user?.id ?? null;
  const metrics = computeDashboardMetrics(state);
  const displayName = authState?.user?.displayName || 'User';
  const showNotifDot = notifUnread && metrics.pendingBills.length > 0;
  const todayIso = getTodayIsoDate();
  const nextWeekIso = addDaysToIsoDate(todayIso, 7);
  const upcomingPlans = plans.filter(
    (p) =>
      p.status === 'active' &&
      p.nextDeductionDate !== null &&
      p.nextDeductionDate >= todayIso &&
      p.nextDeductionDate <= nextWeekIso
  );

  const handleManualRefresh = useCallback(async () => {
    if (isRefreshing) return;
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    setIsRefreshing(true);
    try {
      await refreshAll();
      showToast('Ledger refreshed');
    } finally {
      setIsRefreshing(false);
    }
  }, [isRefreshing, refreshAll, showToast]);

  const scrollToExpenses = useCallback((y: number) => {
    expensesYRef.current = y;
    scrollRef.current?.scrollTo({ y, animated: true });
  }, []);

  useEffect(() => {
    const sub = Keyboard.addListener('keyboardDidShow', () => {
      if (state.activeView === 'home' && searchOpen) {
        setTimeout(() => {
          scrollRef.current?.scrollTo({ y: expensesYRef.current, animated: true });
        }, 60);
      }
    });
    return () => sub.remove();
  }, [searchOpen, state.activeView]);

  const switchTab = (tab: DashboardTab) => {
    Keyboard.dismiss();
    setSearchOpen(false);
    setState((prev) => ({
      ...prev,
      activeView: tab,
      searchQuery: prev.searchQuery ? '' : prev.searchQuery,
    }));
    scrollRef.current?.scrollTo({ y: 0, animated: true });
  };

  const openTransactionModal = (prefill: TransactionPrefill) => {
    setTxPrefill(prefill);
    setTxModalVisible(true);
  };

  const handleNotificationsPress = () => {
    setNotifUnread(false);
    setNotificationsOpen(true);
  };

  const handlePersistEntry = async (
    payload: TransactionSavePayload
  ): Promise<DashboardTransaction> => {
    if (!activeUserId) {
      throw new Error('No active offline user.');
    }

    let savedId = payload.editingId ?? '';
    let billMutated = false;

    if (payload.editingId && payload.source === 'bill') {
      const updatedBill = await BillService.updateBill(activeUserId, payload.editingId, {
        title: payload.title,
        amountCents: payload.amountCents,
        category: (payload.category === 'Income'
          ? 'Utilities'
          : payload.category) as Exclude<CategoryName, 'Income'>,
        dueDate: payload.dueDate,
        recurrence: payload.recurrence,
        icon: payload.icon ?? inferIconFromCategory(payload.category, 'expense'),
      });
      savedId = updatedBill.id;
      billMutated = true;
    } else if (payload.editingId) {
      const updatedEntry = await LedgerService.updateExpenseOrIncome(
        activeUserId,
        payload.editingId,
        {
          title: payload.title,
          amountCents: payload.amountCents,
          type: payload.type,
          category: payload.category,
          spentAt: payload.spentAt,
          notes: payload.notes,
          icon: payload.icon,
        }
      );
      savedId = updatedEntry.id;
    } else if (payload.isBill && payload.category !== 'Income') {
      const bill = await BillService.createBill(activeUserId, {
        title: payload.title,
        amountCents: payload.amountCents,
        category: payload.category,
        dueDate: payload.dueDate,
        recurrence: payload.recurrence,
        icon: payload.icon ?? inferIconFromCategory(payload.category, 'expense'),
      });
      savedId = bill.id;
      billMutated = true;
    } else {
      const created = await LedgerService.addExpenseOrIncome(activeUserId, {
        title: payload.title,
        amountCents: payload.amountCents,
        type: payload.type,
        category: payload.category,
        spentAt: payload.spentAt,
        notes: payload.notes,
        icon: payload.icon,
      });
      savedId = created.id;
    }

    await reloadLedgerForUser(activeUserId);
    if (billMutated) {
      await NotificationService.syncBillReminders(activeUserId).catch(() => {});
    }

    const snapshot = await LedgerService.getDashboardSnapshot(activeUserId);
    const found = snapshot.transactions.find((t) => t.id === savedId);
    if (found) return found;

    return {
      id: savedId,
      source: payload.isBill ? 'bill' : 'expense',
      title: payload.title,
      subtitle: payload.isBill ? 'Due soon' : `Today · ${payload.category}`,
      amount: payload.amountCents / 100,
      type: payload.type,
      category: payload.category,
      needAction: payload.isBill,
      icon: inferIconFromCategory(payload.category, payload.type),
    };
  };

  const handleEntrySaved = (savedTx: DashboardTransaction) => {
    const wasEditing = Boolean(txPrefill?.editingId);
    markArrival(savedTx.id, savedTx.type);
    if (wasEditing) {
      showToast(savedTx.source === 'bill' ? 'Bill updated' : 'Entry updated');
      return;
    }
    if (savedTx.source === 'bill') {
      showToast('Upcoming bill saved');
    } else {
      showToast(
        savedTx.type === 'income' ? 'Income added to balance' : 'Expense logged'
      );
    }
  };

  const handleEditTx = (tx: DashboardTransaction) => {
    openTransactionModal({
      editingId: tx.id,
      source: tx.source,
      mode: tx.type,
      title: tx.title,
      amount: String(tx.amount),
      category: tx.category,
      needAction: tx.source === 'bill' ? tx.needAction : false,
      dueDate: tx.dueDate,
      spentAt: tx.spentAt,
      recurrence: tx.recurrence,
      notes: tx.notes,
    });
  };

  const handleLogAgain = async (tx: DashboardTransaction) => {
    if (!activeUserId) return;
    const rawNote = tx.notes?.trim() ?? '';
    const customNote =
      rawNote && rawNote !== tx.category && rawNote !== 'Deposit'
        ? rawNote
        : undefined;

    const repeated = await LedgerService.addExpenseOrIncome(activeUserId, {
      title: tx.title,
      amountCents: Math.round(tx.amount * 100),
      type: tx.type,
      category: tx.category,
      notes: customNote,
      icon: tx.icon,
    });
    await reloadLedgerForUser(activeUserId);
    markArrival(repeated.id, repeated.type);
    showToast(`Logged "${tx.title}" again for today`);
  };

  const handleMarkPaid = async (tx: DashboardTransaction) => {
    if (!activeUserId || tx.source !== 'bill') return;
    const { nextRecurringBill } = await BillService.markBillPaid(activeUserId, tx.id);
    await reloadLedgerForUser(activeUserId);
    await NotificationService.syncBillReminders(activeUserId).catch(() => {});
    markArrival(tx.id, 'paid');
    showToast(
      nextRecurringBill
        ? `Marked "${tx.title}" paid · Next cycle scheduled`
        : `Marked "${tx.title}" as paid`
    );
  };

  const handleMarkUnpaid = async (tx: DashboardTransaction) => {
    if (!activeUserId || tx.source !== 'bill') return;
    await BillService.markBillUnpaid(activeUserId, tx.id);
    await reloadLedgerForUser(activeUserId);
    await NotificationService.syncBillReminders(activeUserId).catch(() => {});
    markArrival(tx.id, 'expense');
    showToast(`Reopened "${tx.title}" as due`);
  };

  const handleDeleteTx = async (tx: DashboardTransaction) => {
    if (!activeUserId) return;
    await LedgerService.deleteEntry(activeUserId, tx.id, tx.source);
    await reloadLedgerForUser(activeUserId);
    if (tx.source === 'bill') {
      await NotificationService.syncBillReminders(activeUserId).catch(() => {});
    }
    showToast('Entry deleted');
  };

  const handleTogglePrivacy = async () => {
    const nextHide = !state.hideBalances;
    setState((prev) => ({ ...prev, hideBalances: nextHide }));
    if (activeUserId) {
      await PreferencesService.updateHideBalances(activeUserId, nextHide);
    }
  };

  const handleChangeCurrency = async (currency: CurrencySymbol) => {
    setState((prev) => ({ ...prev, currency }));
    if (activeUserId) {
      await PreferencesService.updateCurrency(activeUserId, currency);
    }
    showToast(`Currency switched to ${currency}`);
  };

  const handleSaveStartingBalance = async (balance: number) => {
    setState((prev) => ({ ...prev, baseStartingBalance: balance }));
    if (activeUserId) {
      await PreferencesService.updateStartingBalance(
        activeUserId,
        Math.round(balance * 100)
      );
    }
    showToast('Starting balance updated');
  };

  const handleChangeAutoLockSeconds = async (seconds: AutoLockSeconds) => {
    setState((prev) => ({ ...prev, autoLockSeconds: seconds }));
    if (activeUserId) {
      await PreferencesService.updateAutoLockSeconds(activeUserId, seconds);
    }
    showToast(
      seconds === 0
        ? 'Auto-lock set to Immediate'
        : seconds === -1
          ? 'Auto-lock disabled'
          : `Auto-lock set to ${seconds / 60} min`
    );
  };

  const handleSaveMonthlyLimit = async (limit: number, monthKey = getCurrentMonthKey()) => {
    if (!activeUserId) return;
    await PreferencesService.updateMonthlyLimit(
      activeUserId,
      Math.round(limit * 100),
      monthKey
    );
    await reloadLedgerForUser(activeUserId);
  };

  const handleSaveCategoryLimit = async (
    category: Exclude<CategoryName, 'Income'>,
    limit: number,
    monthKey = getCurrentMonthKey(),
    icon?: CategoryIconKey
  ) => {
    if (!activeUserId) return;
    await PreferencesService.updateCategoryBudgetLimit(
      activeUserId,
      category,
      Math.round(limit * 100),
      monthKey,
      icon
    );
    await reloadLedgerForUser(activeUserId);
  };

  const handleCreateCategory = async (input: {
    name: string;
    icon: CategoryIconKey;
  }) => {
    if (!activeUserId) {
      throw new Error('No active offline user.');
    }
    const created = await CategoryService.createCategory(activeUserId, input);
    await reloadLedgerForUser(activeUserId);
    showToast(`Added "${created.name}" category`);
    return created;
  };

  const handleDeleteCategory = async (categoryId: string) => {
    if (!activeUserId) return;
    await CategoryService.deleteCustomCategory(activeUserId, categoryId);
    await reloadLedgerForUser(activeUserId);
    showToast('Custom category removed');
  };

  const handleClearLedgerData = async () => {
    if (!activeUserId) return;
    await PreferencesService.clearAllLedgerData(activeUserId);
    await reloadLedgerForUser(activeUserId);
    await NotificationService.cancelAllReminders().catch(() => {});
    showToast('All bills & expenses cleared');
  };

  const handleToggleBillReminders = async (enabled: boolean) => {
    if (!activeUserId) return;

    try {
      if (enabled) {
        if (Platform.OS === 'web') {
          showToast('Local notifications run on Android / iOS devices');
          return;
        }
        const granted = await NotificationService.requestReminderPermission();
        if (!granted) {
          showToast('Enable notification permissions in system settings');
          return;
        }
        await PreferencesService.updateBillReminders(
          activeUserId,
          true,
          state.billReminderMode
        );
        setState((prev) => ({ ...prev, billRemindersEnabled: true }));
        const { scheduledCount } = await NotificationService.syncBillReminders(activeUserId);
        showToast(
          scheduledCount > 0
            ? `Bill reminders on · ${scheduledCount} upcoming ${
                scheduledCount === 1 ? 'alert' : 'alerts'
              } scheduled`
            : 'Bill reminders enabled'
        );
        return;
      }

      await PreferencesService.updateBillReminders(
        activeUserId,
        false,
        state.billReminderMode
      );
      setState((prev) => ({ ...prev, billRemindersEnabled: false }));
      await NotificationService.cancelAllBillReminders().catch(() => {});
      showToast('Bill reminders paused');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Unable to update bill reminders'
      );
    }
  };

  const handleChangeBillReminderMode = async (mode: BillReminderMode) => {
    if (!activeUserId) return;
    try {
      await PreferencesService.updateBillReminders(
        activeUserId,
        state.billRemindersEnabled,
        mode
      );
      setState((prev) => ({ ...prev, billReminderMode: mode }));
      if (state.billRemindersEnabled) {
        const { scheduledCount } = await NotificationService.syncBillReminders(activeUserId);
        showToast(
          scheduledCount > 0
            ? `Schedule updated · ${scheduledCount} ${
                scheduledCount === 1 ? 'alert' : 'alerts'
              } queued`
            : 'Reminder timing updated'
        );
      }
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Unable to update reminder timing'
      );
    }
  };

  const handleSendTestReminder = async () => {
    if (Platform.OS === 'web') {
      showToast('Test notifications run on Android / iOS');
      return;
    }
    try {
      const granted = await NotificationService.requestReminderPermission();
      if (!granted) {
        showToast('Notification permission denied');
        return;
      }
      await NotificationService.sendTestBillReminder(state.currency);
      showToast('Test alert arriving in 3 seconds...');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Could not schedule test alert'
      );
    }
  };

  const waitMs = (ms: number) =>
    new Promise<void>((resolve) => {
      setTimeout(resolve, ms);
    });

  const runExport = async (kind: 'csv' | 'json', csvRange?: CsvExportRange) => {
    if (!activeUserId || transferLockRef.current) return;
    transferLockRef.current = true;
    suppressAutoLockRef.current = true;
    setTransferModalState({ kind: 'exporting' });

    try {
      // Begin export immediately and keep the indeterminate spinner visible for >= 1s.
      const [exportOutcome] = await Promise.allSettled([
        kind === 'csv'
          ? BackupService.exportLedgerCsv(activeUserId, csvRange ?? 'all')
          : BackupService.exportJsonBackup(activeUserId),
        waitMs(1000),
      ]);

      if (exportOutcome.status === 'fulfilled') {
        setTransferModalState({
          kind: 'export_success',
          artifact: exportOutcome.value.artifact,
        });
      } else {
        console.error('[export] failed:', exportOutcome.reason);
        setTransferModalState({
          kind: 'export_error',
          retryKind: kind,
          csvRange,
          message: "We couldn't export your data. Please try again.",
        });
      }
    } finally {
      transferLockRef.current = false;
      suppressAutoLockRef.current = false;
    }
  };

  const handleShareExportedFile = async (artifact: ExportedFileArtifact) => {
    if (shareLockRef.current) return;
    shareLockRef.current = true;
    suppressAutoLockRef.current = true;
    setIsSharingExport(true);
    try {
      const result = await BackupService.shareExportedFile(artifact);
      if (!result.shared) {
        const message =
          result.reason === 'missing'
            ? 'The exported file could not be found. Please export again.'
            : Platform.OS === 'web'
              ? 'Your file was already downloaded by your browser.'
              : artifact.savedLocally
                ? 'System sharing is unavailable on this device, but your file is saved locally.'
                : 'System sharing is unavailable on this device.';
        if (Platform.OS === 'web') {
          showToast(message);
        } else {
          Alert.alert('Sharing Unavailable', message, [{ text: 'OK' }]);
        }
      }
    } catch (err) {
      console.error('[share] failed:', err);
      const message =
        err instanceof Error
          ? err.message
          : 'Unable to open the share sheet right now.';
      if (Platform.OS === 'web') {
        showToast(message);
      } else {
        Alert.alert('Share Failed', message, [{ text: 'OK' }]);
      }
    } finally {
      shareLockRef.current = false;
      suppressAutoLockRef.current = false;
      setIsSharingExport(false);
    }
  };

  const applyBackupRestore = async (
    payload: ParsedBackupPayload,
    mode: BackupRestoreMode
  ) => {
    if (!activeUserId || transferLockRef.current) return;
    transferLockRef.current = true;
    setTransferModalState({ kind: 'importing' });
    try {
      const summary = await BackupService.restoreJsonBackup(
        activeUserId,
        payload,
        mode
      );
      await reloadLedgerForUser(activeUserId);
      setTransferModalState({ kind: 'idle' });
      showToast(
        `Restored ${summary.billsRestored} bills & ${summary.expensesRestored} entries`
      );
    } catch (err) {
      console.error('[restore] failed:', err);
      setTransferModalState({ kind: 'idle' });
      const message =
        err instanceof Error ? err.message : 'Unable to restore backup.';
      if (Platform.OS === 'web') {
        showToast(message);
      } else {
        Alert.alert('Import Failed', message, [{ text: 'OK' }]);
      }
    } finally {
      transferLockRef.current = false;
    }
  };

  const handlePickExternalCsv = async (
    sourceId: ExternalCsvSourceId
  ): Promise<ExternalCsvImportPreview | null> => {
    if (!activeUserId) return null;
    suppressAutoLockRef.current = true;
    try {
      return await BackupService.pickAndParseExternalCsv(sourceId, activeUserId);
    } finally {
      suppressAutoLockRef.current = false;
    }
  };

  const applyExternalCsvImport = async (
    preview: ExternalCsvImportPreview,
    mode: CsvImportMode
  ) => {
    if (!activeUserId || transferLockRef.current) return;
    transferLockRef.current = true;
    setTransferModalState({ kind: 'importing' });
    try {
      const summary = await BackupService.importLedgerCsv(
        activeUserId,
        preview,
        mode
      );
      await reloadLedgerForUser(activeUserId);
      setTransferModalState({ kind: 'idle' });
      if (Platform.OS !== 'web') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
          () => {}
        );
      }
      const inserted = summary.billsImported + summary.expensesImported;
      const skipSelfNote =
        preview.externalMeta.selfTransfersSkipped > 0
          ? ` · ${preview.externalMeta.selfTransfersSkipped} self-transfer${
              preview.externalMeta.selfTransfersSkipped === 1 ? '' : 's'
            } skipped`
          : '';
      if (mode === 'merge' && summary.duplicatesUpdated > 0) {
        showToast(
          `Imported ${inserted} new, updated ${summary.duplicatesUpdated}${skipSelfNote}`
        );
      } else if (summary.duplicatesSkipped > 0) {
        showToast(
          `Imported ${inserted} new, skipped ${summary.duplicatesSkipped} duplicates${skipSelfNote}`
        );
      } else {
        showToast(
          `Imported ${inserted} ${preview.externalMeta.sourceLabel} entries${skipSelfNote}`
        );
      }
    } catch (err) {
      console.error('[external-csv-import] failed:', err);
      setTransferModalState({ kind: 'idle' });
      const message =
        err instanceof Error ? err.message : 'External CSV import failed.';
      if (Platform.OS === 'web') {
        showToast(message);
      } else {
        Alert.alert('Import Failed', message, [{ text: 'OK' }]);
      }
    } finally {
      transferLockRef.current = false;
    }
  };

  const handleExportCsv = async (range: CsvExportRange) => {
    await runExport('csv', range);
  };

  const applyCsvImport = async (preview: CsvImportPreview, mode: CsvImportMode) => {
    if (!activeUserId || transferLockRef.current) return;
    transferLockRef.current = true;
    setTransferModalState({ kind: 'importing' });
    try {
      const summary = await BackupService.importLedgerCsv(
        activeUserId,
        preview,
        mode
      );
      await reloadLedgerForUser(activeUserId);
      setTransferModalState({ kind: 'idle' });
      const inserted = summary.billsImported + summary.expensesImported;
      const catNote =
        summary.categoriesCreated > 0
          ? ` · ${summary.categoriesCreated} new ${
              summary.categoriesCreated === 1 ? 'category' : 'categories'
            }`
          : '';
      if (mode === 'merge' && summary.duplicatesUpdated > 0) {
        showToast(
          `Imported ${inserted} new, updated ${summary.duplicatesUpdated}${catNote}`
        );
      } else if (summary.duplicatesSkipped > 0) {
        showToast(
          `Imported ${inserted} new, skipped ${summary.duplicatesSkipped} duplicates${catNote}`
        );
      } else {
        showToast(`Imported ${inserted} records from CSV${catNote}`);
      }
    } catch (err) {
      console.error('[csv-import] failed:', err);
      setTransferModalState({ kind: 'idle' });
      const message =
        err instanceof Error ? err.message : 'CSV import failed.';
      if (Platform.OS === 'web') {
        showToast(message);
      } else {
        Alert.alert('Import Failed', message, [{ text: 'OK' }]);
      }
    } finally {
      transferLockRef.current = false;
    }
  };

  const handleImportCsv = async () => {
    if (!activeUserId) return;
    suppressAutoLockRef.current = true;
    try {
      const preview = await BackupService.pickAndParseCsv(activeUserId);
      if (!preview) return;

      const { payload, duplicateCount, newCount } = preview;
      const summaryLine = `Found ${payload.totalRows} rows (${payload.expenses.length} entries, ${payload.bills.length} bills) for @${payload.userId}.`;

      if (duplicateCount > 0) {
        const dupLine = `${newCount} new · ${duplicateCount} ${
          duplicateCount === 1 ? 'duplicate' : 'duplicates'
        } already in your ledger.`;

        if (Platform.OS === 'web') {
          const shouldMerge =
            typeof window !== 'undefined' &&
            window.confirm(
              `${summaryLine}\n${dupLine}\n\nPress OK to merge & update duplicates, or Cancel to choose Skip / Abort.`
            );
          if (shouldMerge) {
            await applyCsvImport(preview, 'merge');
            return;
          }
          const shouldSkip =
            newCount > 0 &&
            typeof window !== 'undefined' &&
            window.confirm(
              `Import only the ${newCount} new rows and skip ${duplicateCount} duplicates?`
            );
          if (shouldSkip) {
            await applyCsvImport(preview, 'skip_duplicates');
          }
          return;
        }

        Alert.alert(
          'Duplicate Records Found',
          `${summaryLine}\n${dupLine}\n\nChoose Cancel to reject this import, Skip Duplicates to keep existing records unchanged, or Merge & Update to overwrite matching records.`,
          [
            { text: 'Cancel', style: 'cancel' },
            ...(newCount > 0
              ? [
                  {
                    text: 'Skip Duplicates',
                    onPress: () => {
                      void applyCsvImport(preview, 'skip_duplicates');
                    },
                  },
                ]
              : []),
            {
              text: 'Merge & Update',
              onPress: () => {
                void applyCsvImport(preview, 'merge');
              },
            },
          ]
        );
        return;
      }

      if (Platform.OS === 'web') {
        const confirmed =
          typeof window !== 'undefined' &&
          window.confirm(`${summaryLine}\n\nImport all ${payload.totalRows} rows now?`);
        if (confirmed) {
          await applyCsvImport(preview, 'skip_duplicates');
        }
        return;
      }

      Alert.alert(
        'Import CSV Ledger?',
        `${summaryLine}\n\nNo duplicates found. Ready to import?`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: `Import ${payload.totalRows} ${
              payload.totalRows === 1 ? 'Row' : 'Rows'
            }`,
            onPress: () => {
              void applyCsvImport(preview, 'skip_duplicates');
            },
          },
        ]
      );
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to read CSV file.';
      if (Platform.OS === 'web') {
        showToast(message);
      } else {
        Alert.alert('CSV Import Blocked', message, [{ text: 'OK' }]);
      }
    } finally {
      suppressAutoLockRef.current = false;
    }
  };

  const handleExportBackup = async () => {
    await runExport('json');
  };

  const handleRestoreBackup = async () => {
    if (!activeUserId) return;
    suppressAutoLockRef.current = true;
    try {
      const payload = await BackupService.pickAndParseBackup();
      if (!payload) return;

      const dateLabel = payload.exportedAt.slice(0, 10);
      const summaryLine = `Found ${payload.bills.length} bills and ${payload.expenses.length} entries saved on ${dateLabel}.`;

      if (Platform.OS === 'web') {
        const confirmed =
          typeof window !== 'undefined' &&
          window.confirm(`${summaryLine}\n\nReplace your current ledger with this backup?`);
        if (confirmed) {
          await applyBackupRestore(payload, 'replace');
        }
        return;
      }

      Alert.alert(
        'Restore Offline Backup',
        `${summaryLine}\n\nChoose Replace to overwrite your current ledger, or Merge to add only missing entries.`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Merge Missing',
            onPress: () => {
              void applyBackupRestore(payload, 'merge');
            },
          },
          {
            text: 'Replace All',
            style: 'destructive',
            onPress: () => {
              void applyBackupRestore(payload, 'replace');
            },
          },
        ]
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Invalid backup file');
    } finally {
      suppressAutoLockRef.current = false;
    }
  };

  return (
    <View style={styles.root}>
      <ToastBanner message={toastMessage} visible={toastVisible} />

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.flexOne}
      >
        <ScrollView
          ref={scrollRef}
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
              paddingTop: Math.max(insets.top + 12, 24),
              paddingBottom: Math.max(insets.bottom + 92, 108),
            },
          ]}
        >
        {/* Atmospheric Hero Gradient Backdrop (scrolls with the page) */}
        <LinearGradient
          colors={[...PulseColors.gradient.heroStops]}
          locations={[...PulseColors.gradient.heroLocations]}
          pointerEvents="none"
          style={styles.heroBackdrop}
        />

        <View style={styles.container}>
          {/* Home Header (rendered strictly on Home so Search & Greeting never hijack other tabs) */}
          {state.activeView === 'home' ? (
            <View style={styles.header}>
              <View style={styles.profileRow}>
                <View style={styles.avatarRing}>
                  <UserAvatarSvg size={40} />
                </View>
                <View style={styles.greetingCopy}>
                  <Text style={styles.greetingSmall}>{getTimeGreeting()}</Text>
                  <Text style={styles.greetingName} numberOfLines={1}>
                    {displayName}
                  </Text>
                </View>
              </View>

              <View style={styles.headerActions}>
                <Pressable
                  onPress={handleManualRefresh}
                  disabled={isRefreshing}
                  accessibilityRole="button"
                  accessibilityLabel="Refresh ledger"
                  style={({ pressed }) => [
                    styles.headerCircleBtn,
                    pressed && styles.headerCircleBtnPressed,
                    isRefreshing && styles.headerCircleBtnBusy,
                  ]}
                >
                  <RefreshIcon size={18} color="#FFFFFF" />
                </Pressable>

                <Pressable
                  onPress={() => setUnifiedSearchOpen(true)}
                  accessibilityRole="button"
                  accessibilityLabel="Search all bills and expenses"
                  style={({ pressed }) => [
                    styles.headerCircleBtn,
                    pressed && styles.headerCircleBtnPressed,
                  ]}
                >
                  <SearchIcon size={20} color="#FFFFFF" />
                </Pressable>

                <Pressable
                  onPress={handleNotificationsPress}
                  accessibilityRole="button"
                  accessibilityLabel="Upcoming dues and alerts"
                  style={({ pressed }) => [
                    styles.headerCircleBtn,
                    pressed && styles.headerCircleBtnPressed,
                  ]}
                >
                  <BellIcon size={20} color="#FFFFFF" />
                  {showNotifDot ? <View style={styles.notifDot} /> : null}
                </Pressable>
              </View>
            </View>
          ) : null}

          {isLoadingLedger ? (
            <View style={styles.loadingWrap}>
              <View style={styles.loadingCard}>
                <ActivityIndicator size="small" color={PulseColors.cobalt[600]} />
                <Text style={styles.loadingText}>Loading offline ledger...</Text>
              </View>
            </View>
          ) : (
            <>
              {/* Active Tab View */}
              {state.activeView === 'home' ? (
                <HomeView
                  state={state}
                  metrics={metrics}
                  searchOpen={searchOpen}
                  recentArrivalTxId={recentArrivalTxId}
                  recentArrivalKind={recentArrivalKind}
                  onTogglePrivacy={handleTogglePrivacy}
                  onOpenAddExpense={() => openTransactionModal({ mode: 'expense' })}
                  onOpenAddIncome={() => openTransactionModal({ mode: 'income' })}
                  onOpenAnalytics={() => switchTab('insights')}
                  onOpenBudgets={() => switchTab('budgets')}
                  onOpenBills={() => {
                    setBillsSubTab('bills');
                    switchTab('bills');
                  }}
                  onEditStartingBalance={() =>
                    confirmAction({
                      title: 'Edit Starting Balance?',
                      message: `Current starting balance is ${formatDashboardMoney(
                        state.baseStartingBalance,
                        state.currency,
                        state.hideBalances
                      )}. Do you want to update it?`,
                      confirmLabel: 'Yes, Edit',
                      onConfirm: () => setStartingBalanceOpen(true),
                    })
                  }
                  onChangeFilter={(filter) =>
                    setState((prev) => ({ ...prev, activeFilter: filter }))
                  }
                  onChangeSearch={(query) =>
                    setState((prev) => ({ ...prev, searchQuery: query }))
                  }
                  onSelectTransaction={(tx) => setSelectedTx(tx)}
                  onScrollToExpenses={scrollToExpenses}
                />
              ) : null}

              {state.activeView === 'bills' ? (
                <BillsView
                  userId={activeUserId}
                  currency={state.currency}
                  hideBalances={state.hideBalances}
                  subTab={billsSubTab}
                  plans={plans}
                  categories={state.categories}
                  refreshTrigger={state.transactions}
                  onChangeSubTab={setBillsSubTab}
                  onSelectBill={(tx) => setSelectedTx(tx)}
                  onQuickMarkPaid={handleMarkPaid}
                  onAddBill={() =>
                    openTransactionModal({
                      mode: 'expense',
                      category: 'Utilities',
                      needAction: true,
                    })
                  }
                  onPlansChanged={async () => {
                    if (activeUserId) {
                      await reloadLedgerForUser(activeUserId);
                    }
                  }}
                  onShowToast={showToast}
                />
              ) : null}

              {state.activeView === 'insights' ? (
                <AnalyticsView
                  userId={activeUserId}
                  state={state}
                  metrics={metrics}
                  onChangePeriod={(period) =>
                    setState((prev) => ({ ...prev, analyticsPeriod: period }))
                  }
                  onSelectMonth={(monthKey) =>
                    setState((prev) => ({ ...prev, selectedMonthKey: monthKey }))
                  }
                />
              ) : null}

              {state.activeView === 'budgets' ? (
                <BudgetsView
                  state={state}
                  metrics={metrics}
                  onSaveMonthlyLimit={handleSaveMonthlyLimit}
                  onSaveCategoryLimit={handleSaveCategoryLimit}
                  onOpenAddCategory={() => setCustomCategoryOpen(true)}
                  onShowToast={showToast}
                />
              ) : null}

              {state.activeView === 'settings' ? (
                <SettingsView
                  currency={state.currency}
                  startingBalance={state.baseStartingBalance}
                  hideBalances={state.hideBalances}
                  billRemindersEnabled={state.billRemindersEnabled}
                  billReminderMode={state.billReminderMode}
                  autoLockSeconds={state.autoLockSeconds}
                  authState={authState}
                  onChangeCurrency={handleChangeCurrency}
                  onSaveStartingBalance={handleSaveStartingBalance}
                  onChangeAutoLockSeconds={handleChangeAutoLockSeconds}
                  onToggleBillReminders={handleToggleBillReminders}
                  onChangeBillReminderMode={handleChangeBillReminderMode}
                  onSendTestReminder={handleSendTestReminder}
                  onExportCsv={handleExportCsv}
                  onImportCsv={handleImportCsv}
                  onImportExternalCsv={() => setExternalCsvOpen(true)}
                  onExportBackup={handleExportBackup}
                  onRestoreBackup={handleRestoreBackup}
                  onClearLedgerData={handleClearLedgerData}
                  onRefreshAuthState={refreshAll}
                  onLockVault={() => router.replace('/')}
                  onResetOfflineProfile={async () => {
                    await AuthService.resetOfflineAccount();
                    router.replace('/');
                  }}
                  onShowToast={showToast}
                />
              ) : null}
            </>
          )}
        </View>
        </ScrollView>
      </KeyboardAvoidingView>

      <BottomNav activeTab={state.activeView} onSelectTab={switchTab} />

      <TransactionModal
        visible={txModalVisible}
        prefill={txPrefill}
        categories={state.categories}
        onOpenAddCategory={() => setCustomCategoryOpen(true)}
        onClose={() => setTxModalVisible(false)}
        onPersistEntry={handlePersistEntry}
        onSaved={handleEntrySaved}
      />

      <CustomCategoryModal
        visible={customCategoryOpen}
        categories={state.categories}
        onCreateCategory={handleCreateCategory}
        onDeleteCategory={handleDeleteCategory}
        onClose={() => setCustomCategoryOpen(false)}
        onCreated={(created) => {
          setTxPrefill((prev) =>
            prev ? { ...prev, category: created.name } : prev
          );
        }}
      />

      <UnifiedSearchModal
        visible={unifiedSearchOpen}
        userId={activeUserId}
        currency={state.currency}
        hideBalances={state.hideBalances}
        onClose={() => setUnifiedSearchOpen(false)}
        onSelectResult={(tx) => setSelectedTx(tx)}
      />

      <DetailModal
        transaction={selectedTx}
        currency={state.currency}
        hideBalances={state.hideBalances}
        onClose={() => setSelectedTx(null)}
        onEdit={handleEditTx}
        onLogAgain={handleLogAgain}
        onMarkPaid={handleMarkPaid}
        onMarkUnpaid={handleMarkUnpaid}
        onDelete={handleDeleteTx}
      />

      <StartingBalanceModal
        visible={startingBalanceOpen}
        currency={state.currency}
        startingBalance={state.baseStartingBalance}
        onSave={handleSaveStartingBalance}
        onClose={() => setStartingBalanceOpen(false)}
      />

      <NotificationsSheetModal
        visible={notificationsOpen}
        pendingBills={metrics.pendingBills}
        upcomingPlans={upcomingPlans}
        currency={state.currency}
        hideBalances={state.hideBalances}
        onClose={() => setNotificationsOpen(false)}
        onSelectBill={(tx) => setSelectedTx(tx)}
        onQuickMarkPaid={handleMarkPaid}
        onGoToBills={(subTab = 'bills') => {
          setBillsSubTab(subTab);
          switchTab('bills');
        }}
      />

      <DataTransferModal
        state={transferModalState}
        isSharing={isSharingExport}
        onContinue={() => setTransferModalState({ kind: 'idle' })}
        onShareFile={handleShareExportedFile}
        onRetryExport={(retryKind, csvRange) => runExport(retryKind, csvRange)}
      />

      <ExternalCsvModal
        visible={externalCsvOpen}
        appCurrency={state.currency}
        onPickAndParse={handlePickExternalCsv}
        onConfirmImport={applyExternalCsvImport}
        onClose={() => setExternalCsvOpen(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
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
    height: 365,
  },
  scrollContent: {
    flexGrow: 1,
  },
  container: {
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: PulseSpacing.base,
    marginBottom: 22,
  },
  profileRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minWidth: 0,
  },
  avatarRing: {
    width: 44,
    height: 44,
    borderRadius: PulseRadius.full,
    backgroundColor: PulseColors.avatar.outerBg,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.35)',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  greetingCopy: {
    flex: 1,
    minWidth: 0,
  },
  greetingSmall: {
    fontFamily: PulseFonts.medium,
    fontSize: 12,
    color: 'rgba(255,255,255,0.8)',
  },
  greetingName: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 15.5,
    color: PulseColors.surface.white,
    letterSpacing: -0.2,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  headerCircleBtn: {
    width: 44,
    height: 44,
    borderRadius: PulseRadius.full,
    backgroundColor: PulseColors.glass.surface,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  headerCircleBtnPressed: {
    backgroundColor: PulseColors.glass.surfacePressed,
    transform: [{ scale: 0.95 }],
  },
  headerCircleBtnBusy: {
    opacity: 0.6,
  },
  notifDot: {
    position: 'absolute',
    top: 10,
    right: 10,
    width: 10,
    height: 10,
    borderRadius: PulseRadius.full,
    backgroundColor: '#FF5B7D',
    borderWidth: 2,
    borderColor: '#2C5BEF',
  },
  loadingWrap: {
    paddingHorizontal: PulseSpacing.base,
    paddingTop: 24,
  },
  loadingCard: {
    backgroundColor: PulseColors.surface.white,
    borderRadius: 22,
    padding: 32,
    alignItems: 'center',
    gap: 10,
    boxShadow: PulseShadows.heroCard,
    elevation: 6,
  },
  loadingText: {
    fontFamily: PulseFonts.medium,
    fontSize: 13,
    color: PulseColors.ink[500],
  },
});
