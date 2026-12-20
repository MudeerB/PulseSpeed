import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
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
import {
  ExpenseCategoryModal,
  ExpenseSortModal,
} from '@/screens/all-expenses/components/expense-filter-modals';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { CloseIcon } from '@/screens/auth/components/auth-icons';
import { ToastBanner } from '@/screens/auth/components/toast-banner';
import { CalendarSheetModal } from '@/screens/dashboard/components/calendar-sheet-modal';
import {
  ArrowDownIcon,
  ArrowsUpDownIcon,
  ArrowUpIcon,
  CalendarIcon,
  CategoryIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  SearchIcon,
} from '@/screens/dashboard/components/dashboard-icons';
import { DetailModal } from '@/screens/dashboard/components/detail-modal';
import {
  TransactionModal,
  TransactionPrefill,
  TransactionSavePayload,
} from '@/screens/dashboard/components/transaction-modal';
import { AuthService } from '@/services/auth-service';
import { BillService } from '@/services/bill-service';
import { LedgerService } from '@/services/ledger-service';
import { NotificationService } from '@/services/notification-service';
import {
  CategoryRecord,
  CurrencySymbol,
  DashboardTransaction,
} from '@/types/dashboard';
import {
  ALL_EXPENSES_DATE_PRESETS,
  ALL_EXPENSES_SORT_OPTIONS,
  ALL_EXPENSES_TYPE_OPTIONS,
  AllExpensesFilterState,
  computeAllExpensesKpis,
  createDefaultAllExpensesFilters,
  filterAndSortExpenses,
  hasActiveAllExpensesFilters,
  resolveDatePresetRange,
} from '@/utils/all-expenses';
import {
  formatDashboardMoney,
  inferIconFromCategory,
} from '@/utils/dashboard-ledger';

const PAGE_SIZE = 8;

function getWindowedPageNumbers(currentPage: number, totalPages: number): number[] {
  const maxVisible = 3;
  if (totalPages <= maxVisible) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  let start = Math.max(1, currentPage - 1);
  let end = start + maxVisible - 1;
  if (end > totalPages) {
    end = totalPages;
    start = end - maxVisible + 1;
  }
  const pages: number[] = [];
  for (let p = start; p <= end; p += 1) {
    pages.push(p);
  }
  return pages;
}

export function AllExpensesScreen() {
  const insets = useSafeAreaInsets();
  const listRef = useRef<FlatList<DashboardTransaction>>(null);

  const [userId, setUserId] = useState<string | null>(null);
  const [transactions, setTransactions] = useState<DashboardTransaction[]>([]);
  const [categories, setCategories] = useState<CategoryRecord[]>([]);
  const [currency, setCurrency] = useState<CurrencySymbol>('$');
  const [hideBalances, setHideBalances] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const [filters, setFilters] = useState<AllExpensesFilterState>(
    createDefaultAllExpensesFilters
  );
  const [page, setPage] = useState(1);
  const [searchOpen, setSearchOpen] = useState(false);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [sortModalOpen, setSortModalOpen] = useState(false);
  const [categoryModalOpen, setCategoryModalOpen] = useState(false);

  const [selectedTx, setSelectedTx] = useState<DashboardTransaction | null>(null);
  const [txModalOpen, setTxModalOpen] = useState(false);
  const [txPrefill, setTxPrefill] = useState<TransactionPrefill | null>(null);

  const [toastMessage, setToastMessage] = useState('');
  const [toastVisible, setToastVisible] = useState(false);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((message: string) => {
    setToastMessage(message);
    setToastVisible(true);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setToastVisible(false);
    }, PulseMotion.toastHoldMs);
  }, []);

  const loadSnapshot = useCallback(async (uid: string) => {
    const snap = await LedgerService.getDashboardSnapshot(uid);
    setTransactions(snap.transactions);
    setCategories(snap.categories);
    setCurrency(snap.preferences.currency);
    setHideBalances(snap.preferences.hideBalances);
  }, []);

  const bootstrap = useCallback(async () => {
    try {
      const auth = await AuthService.getOfflineAuthState();
      if (!auth.hasAccount || !auth.user) {
        router.replace('/');
        return;
      }
      setUserId(auth.user.id);
      await loadSnapshot(auth.user.id);
    } catch (err) {
      console.error('[all-expenses] load failed:', err);
      showToast('Unable to load transactions.');
    } finally {
      setIsLoading(false);
    }
  }, [loadSnapshot, showToast]);

  useFocusEffect(
    useCallback(() => {
      void bootstrap();
    }, [bootstrap])
  );

  const handleRefresh = useCallback(async () => {
    if (!userId || isRefreshing) return;
    setIsRefreshing(true);
    try {
      await loadSnapshot(userId);
    } finally {
      setIsRefreshing(false);
    }
  }, [isRefreshing, loadSnapshot, userId]);

  const activeRange = useMemo(
    () =>
      resolveDatePresetRange(
        filters.datePreset,
        filters.customStartDate,
        filters.customEndDate
      ),
    [filters.customEndDate, filters.customStartDate, filters.datePreset]
  );

  const debouncedSearchQuery = useDebouncedValue(filters.searchQuery, 250);
  const effectiveSearchQuery =
    filters.searchQuery.trim() === '' ? '' : debouncedSearchQuery;

  const effectiveFilters = useMemo(
    () =>
      effectiveSearchQuery === filters.searchQuery
        ? filters
        : { ...filters, searchQuery: effectiveSearchQuery },
    [effectiveSearchQuery, filters]
  );

  const filteredList = useMemo(
    () => filterAndSortExpenses(transactions, effectiveFilters),
    [effectiveFilters, transactions]
  );

  const kpis = useMemo(
    () => computeAllExpensesKpis(filteredList),
    [filteredList]
  );

  const totalCount = filteredList.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const startIndex = (currentPage - 1) * PAGE_SIZE;
  const pagedList = useMemo(
    () => filteredList.slice(startIndex, startIndex + PAGE_SIZE),
    [filteredList, startIndex]
  );
  const pageNumbers = useMemo(
    () => getWindowedPageNumbers(currentPage, totalPages),
    [currentPage, totalPages]
  );

  const updateFilters = useCallback(
    (updater: (prev: AllExpensesFilterState) => AllExpensesFilterState) => {
      setFilters(updater);
      setPage(1);
    },
    []
  );

  const goToPage = useCallback(
    (nextPage: number) => {
      const clamped = Math.max(1, Math.min(totalPages, nextPage));
      if (clamped === currentPage) return;
      if (Platform.OS !== 'web') {
        Haptics.selectionAsync().catch(() => {});
      }
      setPage(clamped);
      listRef.current?.scrollToOffset({ offset: 0, animated: true });
    },
    [currentPage, totalPages]
  );

  const categoryNames = useMemo(() => {
    const names = new Set<string>();
    for (const c of categories) {
      if (c.name) names.add(c.name);
    }
    for (const tx of transactions) {
      if (!tx.needAction && tx.category) names.add(tx.category);
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [categories, transactions]);

  const activeSortMeta =
    ALL_EXPENSES_SORT_OPTIONS.find((o) => o.id === filters.sortBy) ??
    ALL_EXPENSES_SORT_OPTIONS[0];

  const filtersDirty = hasActiveAllExpensesFilters(filters);

  const triggerHaptic = () => {
    if (Platform.OS !== 'web') {
      Haptics.selectionAsync().catch(() => {});
    }
  };

  const resetFilters = () => {
    triggerHaptic();
    setFilters(createDefaultAllExpensesFilters());
    setPage(1);
    setSearchOpen(false);
  };

  const handleEditTx = (tx: DashboardTransaction) => {
    setTxPrefill({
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
    setTxModalOpen(true);
  };

  const handlePersistEntry = async (
    payload: TransactionSavePayload
  ): Promise<DashboardTransaction> => {
    if (!userId) throw new Error('No active user.');
    let savedId = '';
    if (payload.editingId && payload.source === 'bill') {
      const updated = await BillService.updateBill(userId, payload.editingId, {
        title: payload.title,
        amountCents: payload.amountCents,
        category: payload.category as never,
        dueDate: payload.dueDate,
        recurrence: payload.recurrence,
        icon: payload.icon,
      });
      savedId = updated.id;
      await NotificationService.syncBillReminders(userId).catch(() => {});
    } else if (payload.editingId) {
      const updated = await LedgerService.updateExpenseOrIncome(userId, payload.editingId, {
        title: payload.title,
        amountCents: payload.amountCents,
        type: payload.type,
        category: payload.category,
        spentAt: payload.spentAt,
        notes: payload.notes,
        icon: payload.icon,
      });
      savedId = updated.id;
    } else {
      const created = await LedgerService.addExpenseOrIncome(userId, {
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

    const snap = await LedgerService.getDashboardSnapshot(userId);
    setTransactions(snap.transactions);
    setCategories(snap.categories);

    const found = snap.transactions.find((t) => t.id === savedId);
    if (found) return found;

    return {
      id: savedId,
      source: payload.isBill ? 'bill' : 'expense',
      title: payload.title,
      subtitle: payload.category,
      amount: payload.amountCents / 100,
      type: payload.type,
      category: payload.category,
      needAction: false,
      icon: inferIconFromCategory(payload.category, payload.type),
    };
  };

  const handleLogAgain = async (tx: DashboardTransaction) => {
    if (!userId) return;
    await LedgerService.addExpenseOrIncome(userId, {
      title: tx.title,
      amountCents: Math.round(tx.amount * 100),
      type: tx.type,
      category: tx.category,
      notes: tx.notes ?? undefined,
      icon: tx.icon,
    });
    await loadSnapshot(userId);
    showToast(`Logged "${tx.title}" again`);
  };

  const handleMarkPaid = async (tx: DashboardTransaction) => {
    if (!userId || tx.source !== 'bill') return;
    await BillService.markBillPaid(userId, tx.id);
    await loadSnapshot(userId);
    await NotificationService.syncBillReminders(userId).catch(() => {});
    showToast(`Marked "${tx.title}" as paid`);
  };

  const handleMarkUnpaid = async (tx: DashboardTransaction) => {
    if (!userId || tx.source !== 'bill') return;
    await BillService.markBillUnpaid(userId, tx.id);
    await loadSnapshot(userId);
    await NotificationService.syncBillReminders(userId).catch(() => {});
    showToast(`Moved "${tx.title}" back to due bills`);
  };

  const handleDeleteTx = async (tx: DashboardTransaction) => {
    if (!userId) return;
    await LedgerService.deleteEntry(userId, tx.id, tx.source);
    await loadSnapshot(userId);
    if (tx.source === 'bill') {
      await NotificationService.syncBillReminders(userId).catch(() => {});
    }
    showToast(`Deleted "${tx.title}"`);
  };

  const renderHeader = () => (
    <View style={styles.headerContainer}>
      {/* Scrolling Hero Gradient Backdrop */}
      <LinearGradient
        colors={[...PulseColors.gradient.heroStops]}
        locations={[...PulseColors.gradient.heroLocations]}
        pointerEvents="none"
        style={styles.heroBackdrop}
      />

      <View style={[styles.topContent, { paddingTop: Math.max(insets.top + 10, 22) }]}>
        {/* Top Bar */}
        <View style={styles.topBar}>
          <Pressable
            onPress={() => router.back()}
            accessibilityRole="button"
            accessibilityLabel="Back to dashboard"
            style={({ pressed }) => [
              styles.headerCircleBtn,
              pressed && styles.headerCircleBtnPressed,
            ]}
          >
            <ChevronLeftIcon size={20} color="#FFFFFF" />
          </Pressable>

          <View style={styles.headerTitleWrap}>
            <Text style={styles.headerTitle}>All Expenses</Text>
            <Text style={styles.headerSub} numberOfLines={1}>
              {activeRange.label} · {filteredList.length}{' '}
              {filteredList.length === 1 ? 'entry' : 'entries'}
            </Text>
          </View>

          <Pressable
            onPress={() => {
              triggerHaptic();
              setSearchOpen((prev) => {
                if (prev && filters.searchQuery) {
                  updateFilters((f) => ({ ...f, searchQuery: '' }));
                }
                return !prev;
              });
            }}
            accessibilityRole="button"
            accessibilityLabel={searchOpen ? 'Close search' : 'Search expenses'}
            style={({ pressed }) => [
              styles.headerCircleBtn,
              pressed && styles.headerCircleBtnPressed,
            ]}
          >
            {searchOpen ? (
              <CloseIcon size={18} color="#FFFFFF" />
            ) : (
              <SearchIcon size={19} color="#FFFFFF" />
            )}
          </Pressable>
        </View>

        {/* Side-by-Side Dynamic KPI Cards */}
        <View style={styles.kpiRow}>
          <View style={styles.kpiCard}>
            <View style={styles.kpiTop}>
              <View style={[styles.kpiIconCircle, { backgroundColor: PulseColors.cobalt[100] }]}>
                <ArrowUpIcon size={17} color={PulseColors.cobalt[600]} />
              </View>
              <Text style={styles.kpiLabel}>Total Spend</Text>
            </View>
            <Text style={styles.kpiValue} numberOfLines={1} adjustsFontSizeToFit>
              {formatDashboardMoney(kpis.totalSpend, currency, hideBalances)}
            </Text>
            <Text style={styles.kpiCount}>
              {kpis.spendCount} {kpis.spendCount === 1 ? 'expense' : 'expenses'}
            </Text>
          </View>

          <View style={styles.kpiCard}>
            <View style={[styles.kpiTop]}>
              <View
                style={[
                  styles.kpiIconCircle,
                  { backgroundColor: PulseColors.semantic.emerald50 },
                ]}
              >
                <ArrowDownIcon size={17} color={PulseColors.semantic.emerald600} />
              </View>
              <Text style={styles.kpiLabel}>Income Received</Text>
            </View>
            <Text
              style={[styles.kpiValue, styles.kpiValueIncome]}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {formatDashboardMoney(kpis.totalIncome, currency, hideBalances)}
            </Text>
            <Text style={styles.kpiCount}>
              {kpis.incomeCount} received
            </Text>
          </View>
        </View>

        {/* Search Input */}
        {searchOpen ? (
          <View style={styles.searchWrap}>
            <SearchIcon size={16} color={PulseColors.ink[600]} />
            <TextInput
              value={filters.searchQuery}
              onChangeText={(text) =>
                updateFilters((f) => ({ ...f, searchQuery: text }))
              }
              placeholder="Search merchant, category, or UTR..."
              placeholderTextColor={PulseColors.ink[500]}
              style={styles.searchInput}
              autoFocus
              returnKeyType="search"
            />
            {filters.searchQuery.length > 0 ? (
              <Pressable
                onPress={() => updateFilters((f) => ({ ...f, searchQuery: '' }))}
                accessibilityRole="button"
                accessibilityLabel="Clear search"
                hitSlop={8}
              >
                <CloseIcon size={16} color={PulseColors.ink[600]} />
              </Pressable>
            ) : null}
          </View>
        ) : null}

        {/* Date Preset Strip + Custom Range Picker */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.dateStrip}
        >
          {ALL_EXPENSES_DATE_PRESETS.map((preset) => {
            const active = filters.datePreset === preset.id;
            return (
              <Pressable
                key={preset.id}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                onPress={() => {
                  triggerHaptic();
                  updateFilters((f) => ({
                    ...f,
                    datePreset: preset.id,
                  }));
                }}
                style={({ pressed }) => [
                  styles.datePill,
                  active ? styles.datePillActive : styles.datePillInactive,
                  pressed && styles.pressScale,
                ]}
              >
                <Text
                  style={[
                    styles.datePillText,
                    active ? styles.datePillTextActive : styles.datePillTextInactive,
                  ]}
                >
                  {preset.label}
                </Text>
              </Pressable>
            );
          })}

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Pick custom date range"
            onPress={() => {
              triggerHaptic();
              setCalendarOpen(true);
            }}
            style={({ pressed }) => [
              styles.datePill,
              styles.calendarPill,
              filters.datePreset === 'custom'
                ? styles.datePillActive
                : styles.datePillInactive,
              pressed && styles.pressScale,
            ]}
          >
            <CalendarIcon
              size={14}
              color={
                filters.datePreset === 'custom'
                  ? '#FFFFFF'
                  : PulseColors.cobalt[600]
              }
            />
            <Text
              style={[
                styles.datePillText,
                filters.datePreset === 'custom'
                  ? styles.datePillTextActive
                  : styles.datePillTextInactive,
              ]}
            >
              {filters.datePreset === 'custom' ? activeRange.label : 'Custom Date'}
            </Text>
          </Pressable>
        </ScrollView>

        {/* Type Filter Strip */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.typeStrip}
        >
          {ALL_EXPENSES_TYPE_OPTIONS.map((opt) => {
            const active = filters.typeFilter === opt.id;
            return (
              <Pressable
                key={opt.id}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                onPress={() => {
                  triggerHaptic();
                  updateFilters((f) => ({ ...f, typeFilter: opt.id }));
                }}
                style={({ pressed }) => [
                  styles.typeChip,
                  active ? styles.typeChipActive : styles.typeChipInactive,
                  pressed && styles.pressScale,
                ]}
              >
                <Text
                  style={[
                    styles.typeChipText,
                    active ? styles.typeChipTextActive : styles.typeChipTextInactive,
                  ]}
                >
                  {opt.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* Category / Sort / Reset Row */}
        <View style={styles.toolbarRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Filter by category"
            onPress={() => {
              triggerHaptic();
              setCategoryModalOpen(true);
            }}
            style={({ pressed }) => [
              styles.toolbarBtn,
              filters.categoryFilter !== 'all' && styles.toolbarBtnActive,
              pressed && styles.pressScale,
            ]}
          >
            <Text
              numberOfLines={1}
              style={[
                styles.toolbarBtnText,
                filters.categoryFilter !== 'all' && styles.toolbarBtnTextActive,
              ]}
            >
              {filters.categoryFilter === 'all'
                ? 'Category: All'
                : filters.categoryFilter}
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Sort transactions"
            onPress={() => {
              triggerHaptic();
              setSortModalOpen(true);
            }}
            style={({ pressed }) => [
              styles.toolbarBtn,
              filters.sortBy !== 'date_desc' && styles.toolbarBtnActive,
              pressed && styles.pressScale,
            ]}
          >
            <ArrowsUpDownIcon
              size={14}
              color={
                filters.sortBy !== 'date_desc'
                  ? PulseColors.cobalt[600]
                  : PulseColors.ink[600]
              }
            />
            <Text
              style={[
                styles.toolbarBtnText,
                filters.sortBy !== 'date_desc' && styles.toolbarBtnTextActive,
              ]}
            >
              {activeSortMeta.shortLabel}
            </Text>
          </Pressable>

          {filtersDirty ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Reset filters"
              onPress={resetFilters}
              style={({ pressed }) => [
                styles.resetBtn,
                pressed && styles.pressScale,
              ]}
            >
              <Text style={styles.resetBtnText}>Reset</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
    </View>
  );

  const renderItem = ({
    item,
    index,
  }: {
    item: DashboardTransaction;
    index: number;
  }) => {
    const isIncome = item.type === 'income';
    const isPaidBill = item.source === 'bill' && !item.needAction;
    const isFirst = index === 0;
    const isLast = index === pagedList.length - 1;

    return (
      <View style={styles.rowPad}>
        <View
          style={[
            styles.rowOuter,
            isFirst && styles.rowOuterFirst,
            isLast && styles.rowOuterLast,
            !isLast && styles.rowDivider,
          ]}
        >
          <Pressable
            onPress={() => setSelectedTx(item)}
            accessibilityRole="button"
            accessibilityHint="Opens transaction details"
            style={({ pressed }) => [styles.txRow, pressed && styles.txRowPressed]}
          >
            <View style={styles.txLeft}>
              <View
                style={[
                  styles.txIconCircle,
                  isIncome ? styles.txIconIncome : styles.txIconExpense,
                ]}
              >
                <CategoryIcon
                  iconKey={item.icon}
                  size={20}
                  color={isIncome ? PulseColors.semantic.emerald500 : '#339AF8'}
                />
              </View>
              <View style={styles.txCopy}>
                <Text style={styles.txTitle} numberOfLines={1}>
                  {item.title}
                </Text>
                <Text style={styles.txSubtitle} numberOfLines={1}>
                  {isPaidBill ? `Paid Bill · ${item.subtitle}` : item.subtitle}
                </Text>
              </View>
            </View>

            <Text
              style={[
                styles.txAmount,
                isIncome ? styles.txAmountIncome : styles.txAmountExpense,
              ]}
            >
              {formatDashboardMoney(item.amount, currency, hideBalances, true, item.type)}
            </Text>
          </Pressable>
        </View>
      </View>
    );
  };

  return (
    <View style={styles.screenRoot}>
      <ToastBanner message={toastMessage} visible={toastVisible} />

      <FlatList
        ref={listRef}
        data={isLoading ? [] : pagedList}
        keyExtractor={(item) => `${item.source}-${item.id}`}
        renderItem={renderItem}
        ListHeaderComponent={renderHeader()}
        ListFooterComponent={
          !isLoading && totalCount > 0 ? (
            <View style={styles.rowPad}>
              <Text style={styles.pageSummaryText}>
                Showing {startIndex + 1}–{Math.min(startIndex + PAGE_SIZE, totalCount)} of{' '}
                {totalCount} · Page {currentPage} of {totalPages}
              </Text>
              {totalPages > 1 ? (
                <View style={styles.paginationBar}>
                  <Pressable
                    onPress={() => goToPage(currentPage - 1)}
                    disabled={currentPage <= 1}
                    accessibilityRole="button"
                    accessibilityLabel="Previous expenses page"
                    style={[
                      styles.pageNavBtn,
                      currentPage <= 1 && styles.pageNavBtnDisabled,
                    ]}
                  >
                    <ChevronLeftIcon
                      size={14}
                      color={
                        currentPage <= 1
                          ? PulseColors.ink[600]
                          : PulseColors.ink[950]
                      }
                    />
                    <Text
                      style={[
                        styles.pageNavText,
                        currentPage <= 1 && styles.pageNavTextDisabled,
                      ]}
                    >
                      Prev
                    </Text>
                  </Pressable>

                  <View style={styles.pageDotsRow}>
                    {pageNumbers.map((num) => {
                      const active = num === currentPage;
                      return (
                        <Pressable
                          key={num}
                          onPress={() => goToPage(num)}
                          accessibilityRole="button"
                          accessibilityState={{ selected: active }}
                          accessibilityLabel={`Go to page ${num}`}
                          style={[
                            styles.pageNumBtn,
                            active && styles.pageNumBtnActive,
                          ]}
                        >
                          <Text
                            style={[
                              styles.pageNumText,
                              active && styles.pageNumTextActive,
                            ]}
                          >
                            {num}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>

                  <Pressable
                    onPress={() => goToPage(currentPage + 1)}
                    disabled={currentPage >= totalPages}
                    accessibilityRole="button"
                    accessibilityLabel="Next expenses page"
                    style={[
                      styles.pageNavBtn,
                      currentPage >= totalPages && styles.pageNavBtnDisabled,
                    ]}
                  >
                    <Text
                      style={[
                        styles.pageNavText,
                        currentPage >= totalPages && styles.pageNavTextDisabled,
                      ]}
                    >
                      Next
                    </Text>
                    <ChevronRightIcon
                      size={14}
                      color={
                        currentPage >= totalPages
                          ? PulseColors.ink[600]
                          : PulseColors.ink[950]
                      }
                    />
                  </Pressable>
                </View>
              ) : null}
            </View>
          ) : undefined
        }
        ListEmptyComponent={
          <View style={styles.rowPad}>
            {isLoading ? (
              <View style={styles.emptyCard}>
                <ActivityIndicator size="small" color={PulseColors.cobalt[600]} />
                <Text style={styles.emptySub}>Loading transactions...</Text>
              </View>
            ) : (
              <View style={styles.emptyCard}>
                <Text style={styles.emptyTitle}>No matching transactions</Text>
                <Text style={styles.emptySub}>
                  Try expanding the date range or resetting your filters.
                </Text>
                {filtersDirty ? (
                  <Pressable
                    onPress={resetFilters}
                    accessibilityRole="button"
                    style={({ pressed }) => [
                      styles.emptyResetBtn,
                      pressed && styles.pressScale,
                    ]}
                  >
                    <Text style={styles.emptyResetText}>Reset Filters</Text>
                  </Pressable>
                ) : null}
              </View>
            )}
          </View>
        }
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={handleRefresh}
            colors={[PulseColors.cobalt[600]]}
            tintColor="#FFFFFF"
            progressBackgroundColor="#FFFFFF"
          />
        }
        showsVerticalScrollIndicator={false}
        initialNumToRender={18}
        windowSize={10}
        contentContainerStyle={{
          paddingBottom: Math.max(insets.bottom + 28, 36),
        }}
      />

      <CalendarSheetModal
        visible={calendarOpen}
        mode="range"
        title="Select Date Range"
        initialStartDate={filters.customStartDate ?? activeRange.startDate}
        initialEndDate={filters.customEndDate ?? activeRange.endDate}
        onConfirmRange={({ startDate, endDate }) => {
          updateFilters((f) => ({
            ...f,
            datePreset: startDate ? 'custom' : 'all',
            customStartDate: startDate,
            customEndDate: endDate ?? startDate,
          }));
        }}
        onClose={() => setCalendarOpen(false)}
      />

      <ExpenseSortModal
        visible={sortModalOpen}
        selectedSort={filters.sortBy}
        onSelect={(sortBy) => updateFilters((f) => ({ ...f, sortBy }))}
        onClose={() => setSortModalOpen(false)}
      />

      <ExpenseCategoryModal
        visible={categoryModalOpen}
        selectedCategory={filters.categoryFilter}
        categoryNames={categoryNames}
        onSelect={(categoryFilter) =>
          updateFilters((f) => ({ ...f, categoryFilter }))
        }
        onClose={() => setCategoryModalOpen(false)}
      />

      <DetailModal
        transaction={selectedTx}
        currency={currency}
        hideBalances={hideBalances}
        onClose={() => setSelectedTx(null)}
        onEdit={handleEditTx}
        onLogAgain={handleLogAgain}
        onMarkPaid={handleMarkPaid}
        onMarkUnpaid={handleMarkUnpaid}
        onDelete={handleDeleteTx}
      />

      <TransactionModal
        visible={txModalOpen}
        prefill={txPrefill}
        categories={categories}
        onClose={() => setTxModalOpen(false)}
        onPersistEntry={handlePersistEntry}
        onSaved={() => showToast('Entry updated')}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screenRoot: {
    flex: 1,
    backgroundColor: PulseColors.surface.subtle,
  },
  headerContainer: {
    position: 'relative',
  },
  heroBackdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 290,
  },
  topContent: {
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
    paddingHorizontal: PulseSpacing.base,
    paddingBottom: 12,
    gap: 12,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  headerCircleBtn: {
    width: 44,
    height: 44,
    borderRadius: PulseRadius.full,
    backgroundColor: PulseColors.glass.surface,
    borderWidth: 1,
    borderColor: PulseColors.glass.borderSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCircleBtnPressed: {
    backgroundColor: PulseColors.glass.surfacePressed,
  },
  headerTitleWrap: {
    flex: 1,
    minWidth: 0,
  },
  headerTitle: {
    fontFamily: PulseFonts.bold,
    fontSize: 22,
    color: PulseColors.surface.white,
    letterSpacing: -0.4,
  },
  headerSub: {
    fontFamily: PulseFonts.medium,
    fontSize: 12,
    color: PulseColors.glass.textSubtle,
    marginTop: 1,
  },
  kpiRow: {
    flexDirection: 'row',
    gap: 10,
  },
  kpiCard: {
    flex: 1,
    backgroundColor: PulseColors.surface.white,
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: '#F1F5F9',
    boxShadow: PulseShadows.heroCard,
    elevation: 4,
    gap: 6,
  },
  kpiTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  kpiIconCircle: {
    width: 28,
    height: 28,
    borderRadius: PulseRadius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  kpiLabel: {
    flex: 1,
    fontFamily: PulseFonts.semiBold,
    fontSize: 12,
    color: PulseColors.ink[600],
  },
  kpiValue: {
    fontFamily: PulseFonts.bold,
    fontSize: 20,
    color: PulseColors.ink[950],
    letterSpacing: -0.4,
    fontVariant: ['tabular-nums'],
  },
  kpiValueIncome: {
    color: PulseColors.semantic.emerald600,
  },
  kpiCount: {
    fontFamily: PulseFonts.regular,
    fontSize: 11.5,
    color: PulseColors.ink[600],
  },
  searchWrap: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: PulseColors.surface.white,
    borderRadius: PulseRadius.input,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 12,
  },
  searchInput: {
    flex: 1,
    fontFamily: PulseFonts.regular,
    fontSize: 14,
    color: PulseColors.ink[950],
    paddingVertical: 10,
  },
  dateStrip: {
    gap: 8,
    paddingVertical: 2,
  },
  datePill: {
    minHeight: 38,
    paddingHorizontal: 13,
    borderRadius: PulseRadius.full,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  calendarPill: {
    flexDirection: 'row',
    gap: 6,
  },
  datePillActive: {
    backgroundColor: PulseColors.cobalt[600],
    borderColor: PulseColors.cobalt[600],
  },
  datePillInactive: {
    backgroundColor: PulseColors.surface.white,
    borderColor: '#E2E8F0',
  },
  datePillText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 12.5,
  },
  datePillTextActive: {
    color: '#FFFFFF',
  },
  datePillTextInactive: {
    color: PulseColors.ink[900],
  },
  typeStrip: {
    gap: 7,
    paddingVertical: 1,
  },
  typeChip: {
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: PulseRadius.full,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  typeChipActive: {
    backgroundColor: PulseColors.ink[950],
    borderColor: PulseColors.ink[950],
  },
  typeChipInactive: {
    backgroundColor: PulseColors.surface.white,
    borderColor: '#E2E8F0',
  },
  typeChipText: {
    fontFamily: PulseFonts.medium,
    fontSize: 12,
  },
  typeChipTextActive: {
    color: '#FFFFFF',
  },
  typeChipTextInactive: {
    color: PulseColors.ink[600],
  },
  toolbarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  toolbarBtn: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    borderRadius: PulseRadius.input,
    backgroundColor: PulseColors.surface.white,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    flexShrink: 1,
  },
  toolbarBtnActive: {
    backgroundColor: PulseColors.cobalt[100],
    borderColor: '#BFDBFE',
  },
  toolbarBtnText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 12.5,
    color: PulseColors.ink[900],
  },
  toolbarBtnTextActive: {
    color: PulseColors.cobalt[600],
  },
  resetBtn: {
    minHeight: 40,
    marginLeft: 'auto',
    paddingHorizontal: 12,
    justifyContent: 'center',
    borderRadius: PulseRadius.input,
  },
  resetBtnText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 12.5,
    color: PulseColors.semantic.rose600,
  },
  pressScale: {
    transform: [{ scale: 0.98 }],
  },
  rowPad: {
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
    paddingHorizontal: PulseSpacing.base,
  },
  rowOuter: {
    width: '100%',
    backgroundColor: PulseColors.surface.white,
  },
  rowOuterFirst: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
  },
  rowOuterLast: {
    borderBottomLeftRadius: 20,
    borderBottomRightRadius: 20,
  },
  rowDivider: {
    borderBottomWidth: 1,
    borderBottomColor: PulseColors.surface.divider,
  },
  txRow: {
    minHeight: 64,
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  txRowPressed: {
    backgroundColor: '#F8FAFC',
  },
  txLeft: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  txIconCircle: {
    width: 40,
    height: 40,
    borderRadius: PulseRadius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  txIconExpense: {
    backgroundColor: PulseColors.cobalt[100],
  },
  txIconIncome: {
    backgroundColor: PulseColors.semantic.emerald50,
  },
  txCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  txTitle: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 14.5,
    color: PulseColors.ink[950],
  },
  txSubtitle: {
    fontFamily: PulseFonts.regular,
    fontSize: 12,
    color: PulseColors.ink[600],
  },
  txAmount: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 14.5,
    fontVariant: ['tabular-nums'],
  },
  txAmountExpense: {
    color: PulseColors.ink[950],
  },
  txAmountIncome: {
    color: PulseColors.semantic.emerald600,
  },
  emptyCard: {
    width: '100%',
    backgroundColor: PulseColors.surface.white,
    borderRadius: 20,
    padding: 28,
    alignItems: 'center',
    gap: 8,
    marginTop: 6,
  },
  emptyTitle: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 15,
    color: PulseColors.ink[950],
  },
  emptySub: {
    fontFamily: PulseFonts.regular,
    fontSize: 13,
    color: PulseColors.ink[600],
    textAlign: 'center',
  },
  emptyResetBtn: {
    marginTop: 8,
    minHeight: 44,
    paddingHorizontal: 18,
    borderRadius: PulseRadius.full,
    backgroundColor: PulseColors.cobalt[100],
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyResetText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 13,
    color: PulseColors.cobalt[600],
  },
  pageSummaryText: {
    fontFamily: PulseFonts.medium,
    fontSize: 12,
    color: PulseColors.ink[600],
    textAlign: 'center',
    marginTop: 14,
    marginBottom: 8,
    fontVariant: ['tabular-nums'],
  },
  paginationBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    backgroundColor: PulseColors.surface.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#F1F5F9',
    boxShadow: PulseShadows.segmentThumb,
    elevation: 2,
  },
  pageNavBtn: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    borderRadius: PulseRadius.input,
    backgroundColor: PulseColors.surface.subtle,
  },
  pageNavBtnDisabled: {
    opacity: 0.45,
  },
  pageNavText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 12.5,
    color: PulseColors.ink[950],
  },
  pageNavTextDisabled: {
    color: PulseColors.ink[600],
  },
  pageDotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  pageNumBtn: {
    minWidth: 44,
    height: 44,
    paddingHorizontal: 8,
    borderRadius: PulseRadius.input,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pageNumBtnActive: {
    backgroundColor: PulseColors.cobalt[600],
  },
  pageNumText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 13,
    color: PulseColors.ink[900],
    fontVariant: ['tabular-nums'],
  },
  pageNumTextActive: {
    color: PulseColors.surface.white,
  },
});
