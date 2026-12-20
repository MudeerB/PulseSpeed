import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import {
  PulseColors,
  PulseFonts,
  PulseRadius,
  PulseShadows,
  PulseSpacing,
} from '@/constants/theme';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { CloseIcon } from '@/screens/auth/components/auth-icons';
import {
  BILL_SORT_OPTIONS,
  BILL_STATUS_OPTIONS,
  BillCategoryFilter,
  BillFilterSheetModal,
  BillSortSheetModal,
  resolveBillDateBounds,
} from '@/screens/dashboard/components/bill-filter-modals';
import {
  CalendarIcon,
  CategoryIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  FilterSlidersIcon,
  PlusIcon,
  SearchIcon,
  SortListIcon,
} from '@/screens/dashboard/components/dashboard-icons';
import { RecurringPlansSection } from '@/screens/dashboard/components/recurring-plans-section';
import { BillService, getTodayIsoDate } from '@/services/bill-service';
import { billToTransaction, formatBillSubtitle } from '@/services/ledger-service';
import {
  BillDatePreset,
  BillSortOption,
  BillsSubTab,
  BillStatusFilter,
  CategoryRecord,
  CurrencySymbol,
  DashboardTransaction,
  PaginatedBillsResult,
  RecurringPlanRecord,
} from '@/types/dashboard';
import { formatDashboardMoney, getMonthDateRange } from '@/utils/dashboard-ledger';

const BILLS_PER_PAGE = 7;

interface BillsViewProps {
  userId: string | null;
  currency: CurrencySymbol;
  hideBalances: boolean;
  subTab: BillsSubTab;
  plans: RecurringPlanRecord[];
  categories?: CategoryRecord[];
  refreshTrigger: DashboardTransaction[];
  onChangeSubTab: (tab: BillsSubTab) => void;
  onSelectBill: (tx: DashboardTransaction) => void;
  onQuickMarkPaid: (tx: DashboardTransaction) => Promise<void>;
  onAddBill: () => void;
  onPlansChanged: () => Promise<void>;
  onShowToast: (message: string) => void;
}

function getVisiblePageNumbers(currentPage: number, totalPages: number): number[] {
  if (totalPages <= 5) {
    return Array.from({ length: totalPages }, (_, idx) => idx + 1);
  }
  const start = Math.max(1, Math.min(currentPage - 2, totalPages - 4));
  return Array.from({ length: 5 }, (_, idx) => start + idx);
}

export function BillsView({
  userId,
  currency,
  hideBalances,
  subTab,
  plans,
  categories = [],
  refreshTrigger,
  onChangeSubTab,
  onSelectBill,
  onQuickMarkPaid,
  onAddBill,
  onPlansChanged,
  onShowToast,
}: BillsViewProps) {
  const now = new Date();
  const initialMonthRange = getMonthDateRange(now.getFullYear(), now.getMonth());

  const [statusFilter, setStatusFilter] = useState<BillStatusFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState<BillCategoryFilter>('all');
  const [sortBy, setSortBy] = useState<BillSortOption>('due_asc');
  const [searchQuery, setSearchQuery] = useState('');
  const debouncedSearchQuery = useDebouncedValue(searchQuery, 250);
  const effectiveSearchQuery =
    searchQuery.trim() === '' ? '' : debouncedSearchQuery;
  const [datePreset, setDatePreset] = useState<BillDatePreset>('all');
  const [customStart, setCustomStart] = useState<string | null>(initialMonthRange.startDate);
  const [customEnd, setCustomEnd] = useState<string | null>(initialMonthRange.endDate);
  const [page, setPage] = useState(1);

  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [sortSheetOpen, setSortSheetOpen] = useState(false);
  const [busyBillId, setBusyBillId] = useState<string | null>(null);
  const [result, setResult] = useState<PaginatedBillsResult | null>(null);
  const [planEditorVisible, setPlanEditorVisible] = useState(false);
  const [editingPlan, setEditingPlan] = useState<RecurringPlanRecord | null>(null);

  const todayIso = getTodayIsoDate();
  const dateBounds = resolveBillDateBounds(datePreset, customStart, customEnd);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;

    const loadBills = async () => {
      try {
        const res = await BillService.queryBillsPaginated(userId, {
          status: statusFilter,
          category: categoryFilter,
          searchQuery: effectiveSearchQuery,
          startDate: dateBounds.startDate,
          endDate: dateBounds.endDate,
          sortBy,
          page,
          pageSize: BILLS_PER_PAGE,
        });
        if (!cancelled) {
          setResult(res);
        }
      } catch (err) {
        console.warn('Failed to query paginated bills', err);
      }
    };

    void loadBills();
    return () => {
      cancelled = true;
    };
  }, [
    userId,
    statusFilter,
    categoryFilter,
    effectiveSearchQuery,
    dateBounds.startDate,
    dateBounds.endDate,
    sortBy,
    page,
    refreshTrigger,
  ]);

  const activeResult = userId ? result : null;
  const bills = activeResult?.items ?? [];
  const totalCount = activeResult?.totalCount ?? 0;
  const totalPages = activeResult?.totalPages ?? 1;
  const currentPage = activeResult?.page ?? 1;
  const dueCount = activeResult?.dueCount ?? 0;
  const dueAmount = (activeResult?.dueAmountCents ?? 0) / 100;
  const startItemNum = totalCount === 0 ? 0 : (currentPage - 1) * BILLS_PER_PAGE + 1;
  const endItemNum = totalCount === 0 ? 0 : startItemNum + bills.length - 1;
  const pageNumbers = getVisiblePageNumbers(currentPage, totalPages);

  const sheetFilterCount =
    (categoryFilter !== 'all' ? 1 : 0) + (datePreset !== 'all' ? 1 : 0);
  const activeSortMeta = BILL_SORT_OPTIONS.find((s) => s.id === sortBy);
  const isCustomSort = sortBy !== 'due_asc';

  const hasAppliedDismissibleChips =
    categoryFilter !== 'all' || datePreset !== 'all' || isCustomSort;
  const hasAnyActiveFilter =
    statusFilter !== 'all' ||
    categoryFilter !== 'all' ||
    datePreset !== 'all' ||
    isCustomSort ||
    searchQuery.trim().length > 0;

  const resetAllFilters = () => {
    setStatusFilter('all');
    setCategoryFilter('all');
    setSortBy('due_asc');
    setDatePreset('all');
    setSearchQuery('');
    setPage(1);
  };

  const activePlans = plans.filter((p) => p.status === 'active');
  const activeSubCount = activePlans.filter((p) => p.planType === 'subscription').length;
  const activeEmiCount = activePlans.filter((p) => p.planType === 'emi').length;
  const activeMonthlyTotal = activePlans.reduce(
    (sum, p) => sum + p.amountCents / 100,
    0
  );

  const isPlansTab = subTab === 'plans';

  return (
    <View style={styles.root}>
      {/* Hero Header */}
      <View style={styles.heroRow}>
        <View style={styles.heroCopy}>
          <Text style={styles.heroLabel}>
            {isPlansTab ? 'Subscriptions & EMI' : 'Bills & Schedule'}
          </Text>
          <Text style={styles.heroAmount}>
            {formatDashboardMoney(
              isPlansTab ? activeMonthlyTotal : dueAmount,
              currency,
              hideBalances
            )}
            {isPlansTab ? <Text style={styles.heroPerMo}> / mo</Text> : null}
          </Text>
          <Text style={styles.heroSub}>
            {isPlansTab
              ? `${activeSubCount} active ${
                  activeSubCount === 1 ? 'subscription' : 'subscriptions'
                } · ${activeEmiCount} active ${activeEmiCount === 1 ? 'EMI' : 'EMIs'}`
              : `${dueCount} due · ${totalCount} ${totalCount === 1 ? 'bill' : 'bills'} matching`}
          </Text>
        </View>

        <Pressable
          onPress={() => {
            if (Platform.OS !== 'web') {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
            }
            if (isPlansTab) {
              setEditingPlan(null);
              setPlanEditorVisible(true);
            } else {
              onAddBill();
            }
          }}
          accessibilityRole="button"
          accessibilityLabel={isPlansTab ? 'Add new subscription or EMI' : 'Add new bill'}
          style={({ pressed }) => [styles.addBillBtn, pressed && styles.addBillBtnPressed]}
        >
          <PlusIcon size={15} color={PulseColors.ink[950]} />
          <Text style={styles.addBillText}>{isPlansTab ? 'Add Plan' : 'Add Bill'}</Text>
        </Pressable>
      </View>

      {/* Unified Recurring Switcher: Due & Bills | Subs & EMI */}
      <View accessibilityRole="tablist" style={styles.subTabTrack}>
        {(
          [
            {
              id: 'bills',
              label: 'Due & Bills',
              badgeCount: dueCount,
            },
            {
              id: 'plans',
              label: 'Subs & EMI',
              badgeCount: activePlans.length,
            },
          ] as { id: BillsSubTab; label: string; badgeCount: number }[]
        ).map((tab) => {
          const active = subTab === tab.id;
          return (
            <Pressable
              key={tab.id}
              onPress={() => {
                if (tab.id !== subTab && Platform.OS !== 'web') {
                  Haptics.selectionAsync().catch(() => {});
                }
                onChangeSubTab(tab.id);
              }}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              style={[styles.subTabBtn, active && styles.subTabBtnActive]}
            >
              <Text style={[styles.subTabText, active && styles.subTabTextActive]}>
                {tab.label}
              </Text>
              {tab.badgeCount > 0 ? (
                <View
                  style={[
                    styles.subTabBadge,
                    active ? styles.subTabBadgeActive : styles.subTabBadgeIdle,
                  ]}
                >
                  <Text
                    style={[
                      styles.subTabBadgeText,
                      active ? styles.subTabBadgeTextActive : styles.subTabBadgeTextIdle,
                    ]}
                  >
                    {tab.badgeCount}
                  </Text>
                </View>
              ) : null}
            </Pressable>
          );
        })}
      </View>

      {isPlansTab ? (
        <RecurringPlansSection
          userId={userId}
          currency={currency}
          hideBalances={hideBalances}
          plans={plans}
          editorVisible={planEditorVisible}
          editingPlan={editingPlan}
          onOpenCreate={() => {
            setEditingPlan(null);
            setPlanEditorVisible(true);
          }}
          onOpenEdit={(plan) => {
            setEditingPlan(plan);
            setPlanEditorVisible(true);
          }}
          onCloseEditor={() => setPlanEditorVisible(false)}
          onPlansChanged={onPlansChanged}
          onShowToast={onShowToast}
        />
      ) : (
        <>
          {/* Compact Mobile Toolbar (Search + Distinct Filter & Sort Entry Points + Status Strip) */}
      <View style={styles.toolbarCard}>
        {/* Row 1: Search + Filter Button + Sort Button */}
        <View style={styles.controlRow}>
          <View style={styles.searchWrap}>
            <View style={styles.searchIconLeft}>
              <SearchIcon size={15} color={PulseColors.ink[600]} />
            </View>
            <TextInput
              value={searchQuery}
              onChangeText={(txt) => {
                setSearchQuery(txt);
                setPage(1);
              }}
              placeholder="Search bills..."
              placeholderTextColor={PulseColors.ink[600]}
              style={styles.searchInput}
              returnKeyType="search"
            />
            {searchQuery.length > 0 ? (
              <Pressable
                onPress={() => {
                  setSearchQuery('');
                  setPage(1);
                }}
                accessibilityRole="button"
                accessibilityLabel="Clear bill search"
                style={styles.searchClearBtn}
              >
                <CloseIcon size={14} color={PulseColors.ink[600]} />
              </Pressable>
            ) : null}
          </View>

          <Pressable
            onPress={() => setFilterSheetOpen(true)}
            accessibilityRole="button"
            accessibilityLabel="Open bill filters"
            style={({ pressed }) => [
              styles.toolBtn,
              sheetFilterCount > 0 && styles.toolBtnActive,
              pressed && styles.toolBtnPressed,
            ]}
          >
            <FilterSlidersIcon
              size={15}
              color={
                sheetFilterCount > 0 ? PulseColors.cobalt[600] : PulseColors.ink[900]
              }
            />
            <Text
              style={[
                styles.toolBtnText,
                sheetFilterCount > 0 && styles.toolBtnTextActive,
              ]}
            >
              Filter
            </Text>
            {sheetFilterCount > 0 ? (
              <View style={styles.countBadge}>
                <Text style={styles.countBadgeText}>{sheetFilterCount}</Text>
              </View>
            ) : null}
          </Pressable>

          <Pressable
            onPress={() => setSortSheetOpen(true)}
            accessibilityRole="button"
            accessibilityLabel="Open bill sort options"
            style={({ pressed }) => [
              styles.toolBtn,
              isCustomSort && styles.toolBtnActive,
              pressed && styles.toolBtnPressed,
            ]}
          >
            <SortListIcon
              size={15}
              color={isCustomSort ? PulseColors.cobalt[600] : PulseColors.ink[900]}
            />
            <Text
              style={[
                styles.toolBtnText,
                isCustomSort && styles.toolBtnTextActive,
              ]}
            >
              Sort
            </Text>
          </Pressable>
        </View>

        {/* Row 2: High-Frequency 1-Tap Status Chips */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.statusStrip}
        >
          {BILL_STATUS_OPTIONS.map((opt) => {
            const active = statusFilter === opt.id;
            return (
              <Pressable
                key={opt.id}
                onPress={() => {
                  if (Platform.OS !== 'web') {
                    Haptics.selectionAsync().catch(() => {});
                  }
                  setStatusFilter(opt.id);
                  setPage(1);
                }}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                style={[styles.statusChip, active && styles.statusChipActive]}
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
        </ScrollView>

        {/* Row 3 (Conditional): Dismissible Active Filter & Sort Summary Chips */}
        {hasAppliedDismissibleChips ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.appliedStrip}
          >
            {categoryFilter !== 'all' ? (
              <Pressable
                onPress={() => {
                  setCategoryFilter('all');
                  setPage(1);
                }}
                accessibilityRole="button"
                accessibilityLabel={`Remove category filter ${categoryFilter}`}
                style={styles.appliedChip}
              >
                <Text style={styles.appliedChipText}>{categoryFilter}</Text>
                <CloseIcon size={12} color={PulseColors.cobalt[600]} />
              </Pressable>
            ) : null}

            {datePreset !== 'all' ? (
              <Pressable
                onPress={() => {
                  setDatePreset('all');
                  setPage(1);
                }}
                accessibilityRole="button"
                accessibilityLabel={`Remove date range filter ${dateBounds.chipLabel}`}
                style={styles.appliedChip}
              >
                <CalendarIcon size={12} color={PulseColors.cobalt[600]} />
                <Text style={styles.appliedChipText}>{dateBounds.chipLabel}</Text>
                <CloseIcon size={12} color={PulseColors.cobalt[600]} />
              </Pressable>
            ) : null}

            {isCustomSort && activeSortMeta ? (
              <Pressable
                onPress={() => {
                  setSortBy('due_asc');
                  setPage(1);
                }}
                accessibilityRole="button"
                accessibilityLabel={`Reset sort ${activeSortMeta.shortLabel}`}
                style={styles.appliedChip}
              >
                <Text style={styles.appliedChipText}>
                  Sort: {activeSortMeta.shortLabel}
                </Text>
                <CloseIcon size={12} color={PulseColors.cobalt[600]} />
              </Pressable>
            ) : null}

            <Pressable
              onPress={resetAllFilters}
              accessibilityRole="button"
              accessibilityLabel="Clear all filters"
              style={styles.clearAllInlineBtn}
            >
              <Text style={styles.clearAllInlineText}>Clear all</Text>
            </Pressable>
          </ScrollView>
        ) : null}
      </View>

      {/* Paginated Bills List Card (Immediately visible above the fold) */}
      <View style={styles.card}>
        <View style={styles.listHeader}>
          <View>
            <Text style={styles.cardTitle}>All Bills</Text>
            <Text style={styles.listSub}>
              {totalCount === 0
                ? 'No bills match your current view'
                : `Showing ${startItemNum}–${endItemNum} of ${totalCount} ${
                    totalCount === 1 ? 'bill' : 'bills'
                  } · Max 7 / page`}
            </Text>
          </View>
          <View style={styles.pagePill}>
            <Text style={styles.pagePillText}>
              {currentPage} / {totalPages}
            </Text>
          </View>
        </View>

        {bills.length === 0 ? (
          <View style={styles.emptyState}>
            <Text style={styles.emptyTitle}>No matching bills</Text>
            <Text style={styles.emptyBody}>
              {hasAnyActiveFilter
                ? 'No bills match the active filters or date range.'
                : 'Tap Add Bill above to schedule your first utility, rent, or subscription bill.'}
            </Text>
            {hasAnyActiveFilter ? (
              <Pressable
                onPress={resetAllFilters}
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.emptyClearBtn,
                  pressed && styles.emptyClearBtnPressed,
                ]}
              >
                <Text style={styles.emptyClearBtnText}>Clear All Filters</Text>
              </Pressable>
            ) : null}
          </View>
        ) : (
          <View>
            {bills.map((bill, idx) => {
              const tx = billToTransaction(bill);
              const isOverdue = !bill.isPaid && bill.dueDate < todayIso;
              const isLast = idx === bills.length - 1;
              const isBusy = busyBillId === bill.id;

              return (
                <View
                  key={bill.id}
                  style={[styles.billRow, !isLast && styles.billRowDivider]}
                >
                  <Pressable
                    onPress={() => onSelectBill(tx)}
                    accessibilityRole="button"
                    accessibilityLabel={`${bill.title}, ${formatDashboardMoney(
                      tx.amount,
                      currency,
                      hideBalances
                    )}`}
                    style={({ pressed }) => [
                      styles.billMainPress,
                      pressed && styles.billRowPressed,
                    ]}
                  >
                    <View style={styles.billLeft}>
                      <View
                        style={[
                          styles.billIconBox,
                          bill.isPaid
                            ? styles.billIconPaid
                            : isOverdue
                              ? styles.billIconOverdue
                              : styles.billIconDue,
                        ]}
                      >
                        <CategoryIcon
                          iconKey={bill.icon}
                          size={18}
                          color={
                            bill.isPaid
                              ? PulseColors.semantic.emerald600
                              : isOverdue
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
                          {formatBillSubtitle(bill)}
                        </Text>
                        <Text style={styles.billDateMeta}>
                          Due {bill.dueDate} · {bill.category}
                        </Text>
                      </View>
                    </View>

                    <Text style={styles.billAmount}>
                      {formatDashboardMoney(tx.amount, currency, hideBalances)}
                    </Text>
                  </Pressable>

                  {bill.isPaid ? (
                    <View style={styles.paidBadge}>
                      <Text style={styles.paidBadgeText}>Paid</Text>
                    </View>
                  ) : (
                    <Pressable
                      disabled={isBusy}
                      onPress={async () => {
                        if (busyBillId) return;
                        setBusyBillId(bill.id);
                        try {
                          await onQuickMarkPaid(tx);
                        } finally {
                          setBusyBillId(null);
                        }
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={`Mark ${bill.title} as paid`}
                      style={({ pressed }) => [
                        styles.payQuickBtn,
                        pressed && styles.payQuickBtnPressed,
                      ]}
                    >
                      <Text style={styles.payQuickText}>
                        {isBusy ? 'Saving...' : 'Mark Paid'}
                      </Text>
                    </Pressable>
                  )}
                </View>
              );
            })}
          </View>
        )}

        {/* Pagination Controls */}
        {totalCount > 0 ? (
          <View style={styles.paginationBar}>
            <Pressable
              onPress={() => setPage((p) => Math.max(1, p - 1))}
              disabled={currentPage <= 1}
              accessibilityRole="button"
              accessibilityLabel="Previous bills page"
              style={[
                styles.pageNavBtn,
                currentPage <= 1 && styles.pageNavBtnDisabled,
              ]}
            >
              <ChevronLeftIcon
                size={14}
                color={currentPage <= 1 ? PulseColors.ink[600] : PulseColors.ink[950]}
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
                    onPress={() => setPage(num)}
                    accessibilityRole="button"
                    accessibilityLabel={`Go to page ${num}`}
                    style={[styles.pageNumBtn, active && styles.pageNumBtnActive]}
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
              onPress={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={currentPage >= totalPages}
              accessibilityRole="button"
              accessibilityLabel="Next bills page"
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

      {/* Focused Bottom Sheets for Sort & Multi-Facet Filter */}
      <BillSortSheetModal
        visible={sortSheetOpen}
        sortBy={sortBy}
        onSelectSort={(nextSort) => {
          setSortBy(nextSort);
          setPage(1);
        }}
        onClose={() => setSortSheetOpen(false)}
      />

      <BillFilterSheetModal
        visible={filterSheetOpen}
        userId={userId}
        categories={categories}
        statusFilter={statusFilter}
        searchQuery={searchQuery}
        sortBy={sortBy}
        categoryFilter={categoryFilter}
        datePreset={datePreset}
        customStart={customStart}
        customEnd={customEnd}
        onApply={(next) => {
          setStatusFilter(next.statusFilter);
          setCategoryFilter(next.categoryFilter);
          setDatePreset(next.datePreset);
          setCustomStart(next.customStart);
          setCustomEnd(next.customEnd);
          setPage(1);
        }}
        onClose={() => setFilterSheetOpen(false)}
      />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    paddingHorizontal: PulseSpacing.base,
    gap: PulseSpacing.base,
  },
  heroRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 2,
  },
  heroCopy: {
    flex: 1,
  },
  heroLabel: {
    fontFamily: PulseFonts.medium,
    fontSize: 13,
    color: 'rgba(255,255,255,0.82)',
    marginBottom: 4,
  },
  heroAmount: {
    fontFamily: PulseFonts.bold,
    fontSize: 34,
    color: PulseColors.surface.white,
    letterSpacing: -0.9,
    fontVariant: ['tabular-nums'],
  },
  heroPerMo: {
    fontFamily: PulseFonts.medium,
    fontSize: 16,
    color: 'rgba(255,255,255,0.82)',
  },
  heroSub: {
    fontFamily: PulseFonts.medium,
    fontSize: 12.5,
    color: PulseColors.glass.textSubtle,
    marginTop: 4,
    fontVariant: ['tabular-nums'],
  },
  addBillBtn: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: PulseColors.surface.white,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: PulseRadius.full,
    boxShadow: PulseShadows.segmentThumb,
  },
  addBillBtnPressed: {
    opacity: 0.9,
    transform: [{ scale: 0.97 }],
  },
  addBillText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 13,
    color: PulseColors.ink[950],
  },
  subTabTrack: {
    flexDirection: 'row',
    gap: 6,
    padding: 4,
    borderRadius: 16,
    backgroundColor: PulseColors.glass.surface,
    borderWidth: 1,
    borderColor: PulseColors.glass.borderSoft,
  },
  subTabBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 10,
  },
  subTabBtnActive: {
    backgroundColor: PulseColors.surface.white,
    boxShadow: PulseShadows.segmentThumb,
  },
  subTabText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 13,
    color: PulseColors.surface.white,
  },
  subTabTextActive: {
    color: PulseColors.ink[950],
  },
  subTabBadge: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  subTabBadgeActive: {
    backgroundColor: PulseColors.cobalt[100],
  },
  subTabBadgeIdle: {
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
  },
  subTabBadgeText: {
    fontFamily: PulseFonts.bold,
    fontSize: 11,
    fontVariant: ['tabular-nums'],
  },
  subTabBadgeTextActive: {
    color: PulseColors.cobalt[600],
  },
  subTabBadgeTextIdle: {
    color: PulseColors.surface.white,
  },
  toolbarCard: {
    backgroundColor: PulseColors.surface.white,
    borderRadius: 20,
    padding: 12,
    gap: 10,
    borderWidth: 1,
    borderColor: '#F1F5F9',
    boxShadow: PulseShadows.heroCard,
    elevation: 4,
  },
  controlRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  searchWrap: {
    flex: 1,
    minWidth: 0,
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
  },
  searchIconLeft: {
    position: 'absolute',
    left: 12,
    zIndex: 1,
    pointerEvents: 'none',
  },
  searchInput: {
    flex: 1,
    minHeight: 44,
    paddingLeft: 34,
    paddingRight: 44,
    borderRadius: 13,
    backgroundColor: PulseColors.surface.subtle,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    fontFamily: PulseFonts.regular,
    fontSize: 13,
    color: PulseColors.ink[950],
  },
  searchClearBtn: {
    position: 'absolute',
    right: 0,
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toolBtn: {
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: 13,
    backgroundColor: PulseColors.surface.subtle,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  toolBtnActive: {
    backgroundColor: PulseColors.cobalt[100],
    borderColor: PulseColors.cobalt[500],
  },
  toolBtnPressed: {
    opacity: 0.85,
  },
  toolBtnText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 12.5,
    color: PulseColors.ink[900],
  },
  toolBtnTextActive: {
    color: PulseColors.cobalt[600],
  },
  countBadge: {
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    backgroundColor: PulseColors.cobalt[600],
    alignItems: 'center',
    justifyContent: 'center',
  },
  countBadgeText: {
    fontFamily: PulseFonts.bold,
    fontSize: 10.5,
    color: PulseColors.surface.white,
    fontVariant: ['tabular-nums'],
  },
  statusStrip: {
    flexDirection: 'row',
    gap: 8,
  },
  statusChip: {
    minHeight: 44,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: PulseRadius.full,
    backgroundColor: PulseColors.surface.subtle,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    justifyContent: 'center',
  },
  statusChipActive: {
    backgroundColor: PulseColors.ink[950],
    borderColor: PulseColors.ink[950],
  },
  statusChipText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 12,
    color: PulseColors.ink[600],
  },
  statusChipTextActive: {
    color: PulseColors.surface.white,
  },
  appliedStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingTop: 2,
  },
  appliedChip: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: PulseRadius.full,
    backgroundColor: PulseColors.cobalt[100],
    borderWidth: 1,
    borderColor: 'rgba(53, 106, 244, 0.25)',
  },
  appliedChipText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 11.5,
    color: PulseColors.cobalt[600],
    fontVariant: ['tabular-nums'],
  },
  clearAllInlineBtn: {
    minHeight: 44,
    paddingHorizontal: 10,
    paddingVertical: 8,
    justifyContent: 'center',
  },
  clearAllInlineText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 12,
    color: PulseColors.semantic.rose600,
  },
  card: {
    backgroundColor: PulseColors.surface.white,
    borderRadius: 22,
    padding: PulseSpacing.lg,
    borderWidth: 1,
    borderColor: '#F1F5F9',
    boxShadow: PulseShadows.heroCard,
    elevation: 5,
  },
  cardTitle: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 16,
    color: PulseColors.ink[950],
  },
  listHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 10,
  },
  listSub: {
    fontFamily: PulseFonts.regular,
    fontSize: 12,
    color: PulseColors.ink[500],
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  pagePill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: PulseRadius.full,
    backgroundColor: PulseColors.surface.subtle,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  pagePillText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 11.5,
    color: PulseColors.ink[950],
    fontVariant: ['tabular-nums'],
  },
  emptyState: {
    alignItems: 'center',
    paddingVertical: 26,
    gap: 8,
  },
  emptyTitle: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 15,
    color: PulseColors.ink[950],
  },
  emptyBody: {
    fontFamily: PulseFonts.regular,
    fontSize: 13,
    color: PulseColors.ink[500],
    textAlign: 'center',
    lineHeight: 19,
  },
  emptyClearBtn: {
    minHeight: 44,
    marginTop: 6,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: PulseRadius.full,
    backgroundColor: PulseColors.cobalt[100],
    justifyContent: 'center',
  },
  emptyClearBtnPressed: {
    backgroundColor: '#DBEAFE',
  },
  emptyClearBtnText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 12.5,
    color: PulseColors.cobalt[600],
  },
  billRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 10,
  },
  billMainPress: {
    flex: 1,
    minHeight: 48,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  billRowDivider: {
    borderBottomWidth: 1,
    borderBottomColor: PulseColors.surface.divider,
  },
  billRowPressed: {
    opacity: 0.78,
  },
  billLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minWidth: 0,
  },
  billIconBox: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  billIconDue: {
    backgroundColor: PulseColors.cobalt[100],
  },
  billIconOverdue: {
    backgroundColor: '#FFF1F2',
  },
  billIconPaid: {
    backgroundColor: PulseColors.semantic.emerald50,
  },
  billCopy: {
    flex: 1,
    minWidth: 0,
  },
  billTitle: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 14.5,
    color: PulseColors.ink[950],
  },
  billSub: {
    fontFamily: PulseFonts.medium,
    fontSize: 12,
    color: PulseColors.ink[500],
    marginTop: 2,
  },
  billSubOverdue: {
    color: PulseColors.semantic.rose600,
  },
  billDateMeta: {
    fontFamily: PulseFonts.regular,
    fontSize: 11,
    color: PulseColors.ink[500],
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  billAmount: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 14.5,
    color: PulseColors.ink[950],
    fontVariant: ['tabular-nums'],
  },
  paidBadge: {
    minHeight: 44,
    paddingHorizontal: 11,
    borderRadius: PulseRadius.full,
    backgroundColor: PulseColors.semantic.emerald50,
    alignItems: 'center',
    justifyContent: 'center',
  },
  paidBadgeText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 11,
    color: PulseColors.semantic.emerald600,
  },
  payQuickBtn: {
    minHeight: 44,
    minWidth: 74,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: PulseRadius.full,
    backgroundColor: PulseColors.cobalt[100],
    borderWidth: 1,
    borderColor: 'rgba(53, 106, 244, 0.25)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  payQuickBtnPressed: {
    opacity: 0.8,
  },
  payQuickText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 11,
    color: PulseColors.cobalt[600],
  },
  paginationBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 14,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: PulseColors.surface.divider,
  },
  pageNavBtn: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: PulseColors.surface.subtle,
    borderWidth: 1,
    borderColor: '#E2E8F0',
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
    borderRadius: 10,
    backgroundColor: PulseColors.surface.subtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pageNumBtnActive: {
    backgroundColor: PulseColors.cobalt[600],
  },
  pageNumText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 12.5,
    color: PulseColors.ink[600],
    fontVariant: ['tabular-nums'],
  },
  pageNumTextActive: {
    color: PulseColors.surface.white,
  },
});
