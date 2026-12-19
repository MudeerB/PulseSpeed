import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { ComponentRef, useEffect, useRef, useState } from 'react';
import {
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import Animated, {
  interpolateColor,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { PulseColors, PulseFonts, PulseRadius, PulseShadows, PulseSpacing } from '@/constants/theme';
import {
  formatDashboardMoney,
  formatDashboardMoneyCompact,
  getCurrentMonthFullLabel,
  getRemainingDaysInCurrentMonth,
} from '@/utils/dashboard-ledger';
import { CloseIcon, EyeIcon } from '@/screens/auth/components/auth-icons';
import {
  ArrowsUpDownIcon,
  CalendarIcon,
  CategoryIcon,
  CheckMarkIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  DocumentIcon,
  PlusIcon,
  SearchIcon,
} from '@/screens/dashboard/components/dashboard-icons';
import {
  ComputedMetrics,
  CurrencySymbol,
  DashboardState,
  DashboardTransaction,
  TransactionFilter,
} from '@/types/dashboard';

interface HomeViewProps {
  state: DashboardState;
  metrics: ComputedMetrics;
  searchOpen: boolean;
  recentArrivalTxId: string | null;
  recentArrivalKind: 'expense' | 'income' | 'paid' | null;
  onTogglePrivacy: () => void;
  onOpenAddExpense: () => void;
  onOpenAddIncome: () => void;
  onOpenAnalytics: () => void;
  onOpenBudgets: () => void;
  onEditStartingBalance: () => void;
  onChangeFilter: (filter: TransactionFilter) => void;
  onChangeSearch: (query: string) => void;
  onSelectTransaction: (tx: DashboardTransaction) => void;
  onScrollToExpenses?: (y: number) => void;
}

const FILTER_OPTIONS: { id: TransactionFilter; label: string }[] = [
  { id: 'all', label: 'All Expenses' },
  { id: 'need-action', label: 'Need Actions' },
  { id: 'daily', label: 'Daily Spend' },
  { id: 'income', label: 'Income' },
];

function TransactionRow({
  tx,
  currency,
  hideBalances,
  arrivalKind,
  isLast,
  onPress,
}: {
  tx: DashboardTransaction;
  currency: CurrencySymbol;
  hideBalances: boolean;
  arrivalKind: 'expense' | 'income' | 'paid' | null;
  isLast: boolean;
  onPress: () => void;
}) {
  const reducedMotion = useReducedMotion();
  const highlight = useSharedValue(arrivalKind ? 1 : 0);

  useEffect(() => {
    if (arrivalKind && !reducedMotion) {
      highlight.set(1);
      highlight.set(withTiming(0, { duration: 1050 }));
    } else {
      highlight.set(0);
    }
  }, [arrivalKind, highlight, reducedMotion]);

  const tintColor =
    arrivalKind === 'paid' || arrivalKind === 'income'
      ? 'rgba(16, 185, 129, 0.14)'
      : 'rgba(53, 106, 244, 0.12)';

  const animatedRowStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(highlight.get(), [0, 1], ['transparent', tintColor]),
  }));

  const isIncome = tx.type === 'income';

  return (
    <Animated.View style={[styles.txRowWrap, !isLast && styles.txRowDivider, animatedRowStyle]}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityHint="Opens transaction details"
        accessibilityLabel={`${tx.title}, ${formatDashboardMoney(
          tx.amount,
          currency,
          hideBalances,
          true,
          tx.type
        )}`}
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
              iconKey={tx.icon}
              size={20}
              color={isIncome ? PulseColors.semantic.emerald500 : '#339AF8'}
            />
          </View>
          <View style={styles.txCopy}>
            <View style={styles.txTitleRow}>
              <Text style={styles.txTitle} numberOfLines={1}>
                {tx.title}
              </Text>
              {tx.needAction ? <View style={styles.needActionDot} /> : null}
            </View>
            <Text style={styles.txSubtitle} numberOfLines={1}>
              {tx.subtitle}
            </Text>
          </View>
        </View>

        <Text
          style={[
            styles.txAmount,
            isIncome ? styles.txAmountIncome : styles.txAmountExpense,
          ]}
        >
          {formatDashboardMoney(tx.amount, currency, hideBalances, true, tx.type)}
        </Text>
      </Pressable>
    </Animated.View>
  );
}

export function HomeView({
  state,
  metrics,
  searchOpen,
  recentArrivalTxId,
  recentArrivalKind,
  onTogglePrivacy,
  onOpenAddExpense,
  onOpenAddIncome,
  onOpenAnalytics,
  onOpenBudgets,
  onEditStartingBalance,
  onChangeFilter,
  onChangeSearch,
  onSelectTransaction,
  onScrollToExpenses,
}: HomeViewProps) {
  const { width: windowWidth } = useWindowDimensions();
  const contentWidth = Math.min(440, windowWidth);
  const railCardWidth = Math.round((contentWidth - 32) * 0.86);
  const railGap = 14;

  const railRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const searchInputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const expensesSectionYRef = useRef(0);
  const [activeRailIndex, setActiveRailIndex] = useState(0);
  const [visibleTxCount, setVisibleTxCount] = useState(20);

  useEffect(() => {
    if (searchOpen) {
      const scrollTimer = setTimeout(() => {
        if (expensesSectionYRef.current > 0) {
          onScrollToExpenses?.(Math.max(0, expensesSectionYRef.current - 12));
        }
        searchInputRef.current?.focus();
      }, 120);
      return () => clearTimeout(scrollTimer);
    }
  }, [onScrollToExpenses, searchOpen]);

  const scrollRailToCard = (index: number) => {
    const clamped = Math.max(0, Math.min(1, index));
    railRef.current?.scrollTo({
      x: clamped * (railCardWidth + railGap),
      animated: true,
    });
    setActiveRailIndex(clamped);
  };

  const handleRailScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const x = e.nativeEvent.contentOffset.x;
    const idx = x > (railCardWidth + railGap) / 2 ? 1 : 0;
    if (idx !== activeRailIndex) {
      setActiveRailIndex(idx);
    }
  };

  const { currency, hideBalances } = state;
  const isHighBudget = metrics.rawBudgetPercent >= 95;
  const isTightBudget = metrics.rawBudgetPercent >= 80 && metrics.rawBudgetPercent < 95;

  const remainingDays = getRemainingDaysInCurrentMonth();
  const currentMonthLabel = getCurrentMonthFullLabel();
  const dailySafe = metrics.budgetRemaining / remainingDays;

  const sortedCategories = Object.entries(metrics.categoryTotals).sort(
    (a, b) => b[1] - a[1]
  );
  const topCategory = sortedCategories[0] ?? null;
  const topCategoryName = topCategory?.[0] ?? null;
  const topCategoryAmount = topCategory?.[1] ?? 0;
  const topCategoryShare =
    metrics.totalExpenses > 0 && topCategoryAmount > 0
      ? Math.round((topCategoryAmount / metrics.totalExpenses) * 100)
      : 0;

  const dueCount = metrics.pendingBills.length;
  const nextBill = metrics.pendingBills[0] ?? null;

  const query = state.searchQuery.trim().toLowerCase();
  const filteredTransactions = state.transactions.filter((tx) => {
    const matchesQuery =
      !query ||
      tx.title.toLowerCase().includes(query) ||
      tx.category.toLowerCase().includes(query) ||
      tx.subtitle.toLowerCase().includes(query);

    if (!matchesQuery) return false;
    if (state.activeFilter === 'need-action') return tx.needAction;
    if (state.activeFilter === 'daily') return tx.type === 'expense' && !tx.needAction;
    if (state.activeFilter === 'income') return tx.type === 'income';
    return true;
  });

  const visibleTransactions = filteredTransactions.slice(0, visibleTxCount);
  const remainingTxCount = Math.max(0, filteredTransactions.length - visibleTransactions.length);

  return (
    <View style={styles.root}>
      {/* Hero Balance & Quick Action Duo */}
      <View style={styles.heroSection}>
        <View style={styles.heroTopRow}>
          <Text style={styles.heroLabel}>Total Balance</Text>
          <Pressable
            onPress={() => {
              if (Platform.OS !== 'web') {
                Haptics.selectionAsync().catch(() => {});
              }
              onEditStartingBalance();
            }}
            accessibilityRole="button"
            accessibilityLabel={`Edit starting balance, currently ${formatDashboardMoney(
              state.baseStartingBalance,
              currency,
              hideBalances
            )}`}
            style={({ pressed }) => [styles.basePillBtn, pressed && styles.basePillBtnPressed]}
          >
            <Text style={styles.basePillText}>
              Base {formatDashboardMoney(state.baseStartingBalance, currency, hideBalances)}
            </Text>
          </Pressable>
        </View>

        <View style={styles.balanceRow}>
          <Text style={styles.balanceValue} numberOfLines={1} adjustsFontSizeToFit>
            {formatDashboardMoney(metrics.balance, currency, hideBalances)}
          </Text>
          <Pressable
            onPress={() => {
              if (Platform.OS !== 'web') {
                Haptics.selectionAsync().catch(() => {});
              }
              onTogglePrivacy();
            }}
            accessibilityRole="button"
            accessibilityLabel="Toggle balance visibility"
            style={({ pressed }) => [styles.eyeBtn, pressed && styles.eyeBtnPressed]}
          >
            <EyeIcon size={20} color="rgba(255,255,255,0.85)" visible={hideBalances} />
          </Pressable>
        </View>

        <Text style={styles.heroSubMetric}>
          {hideBalances
            ? 'Privacy mode active · Tap eye to reveal'
            : metrics.balance < 0
              ? `Exceeded balance by ${formatDashboardMoney(
                  Math.abs(metrics.balance),
                  currency,
                  false
                )} · ${formatDashboardMoney(metrics.totalExpenses, currency, false)} spent`
              : `${metrics.rawBudgetPercent}% of monthly budget · ${formatDashboardMoney(
                  metrics.totalExpenses,
                  currency,
                  false
                )} spent`}
        </Text>

        {/* Quick Action Duo */}
        <View style={styles.actionTrio}>
          <Pressable
            onPress={() => {
              if (Platform.OS !== 'web') {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
              }
              onOpenAddExpense();
            }}
            accessibilityRole="button"
            accessibilityLabel="Add Expense"
            style={({ pressed }) => [styles.actionPill, pressed && styles.actionPillPressed]}
          >
            <PlusIcon size={16} color={PulseColors.ink[950]} />
            <Text style={styles.actionPillText}>Expense</Text>
          </Pressable>

          <Pressable
            onPress={() => {
              if (Platform.OS !== 'web') {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
              }
              onOpenAddIncome();
            }}
            accessibilityRole="button"
            accessibilityLabel="Add Income"
            style={({ pressed }) => [styles.actionPill, pressed && styles.actionPillPressed]}
          >
            <ArrowsUpDownIcon size={16} color={PulseColors.ink[950]} />
            <Text style={styles.actionPillText}>Income</Text>
          </Pressable>
        </View>
      </View>

      {/* Swipeable Insight Card Rail */}
      <View style={styles.railSection}>
        <ScrollView
          ref={railRef}
          horizontal
          showsHorizontalScrollIndicator={false}
          decelerationRate="fast"
          snapToInterval={railCardWidth + railGap}
          snapToAlignment="start"
          onScroll={handleRailScroll}
          scrollEventThrottle={16}
          contentContainerStyle={styles.railContent}
        >
          {/* Card 1: Monthly Budget */}
          <View style={[styles.insightCard, { width: railCardWidth }]}>
            <View>
              <View style={styles.cardHeader}>
                <View style={styles.cardHeaderCopy}>
                  <Text style={styles.cardTitle}>Monthly Budget</Text>
                  <Text style={styles.cardSubtitle}>{currentMonthLabel} spending &amp; savings</Text>
                </View>
                <View
                  style={[
                    styles.cardBadge,
                    isHighBudget
                      ? styles.badgeRose
                      : isTightBudget
                        ? styles.badgeAmber
                        : styles.badgeCobalt,
                  ]}
                >
                  <Text
                    style={[
                      styles.cardBadgeText,
                      isHighBudget
                        ? styles.textRose
                        : isTightBudget
                          ? styles.textAmber
                          : styles.textCobalt,
                    ]}
                  >
                    {metrics.rawBudgetPercent}% used
                  </Text>
                </View>
              </View>

              <View style={styles.barsStack}>
                {/* Bar 1: Budget Used */}
                <View>
                  <View style={styles.barLabelRow}>
                    <Text style={styles.barLabel}>Budget Used</Text>
                    <Text style={styles.barValMuted}>
                      <Text style={styles.barValBold}>
                        {formatDashboardMoney(metrics.totalExpenses, currency, hideBalances)}
                      </Text>
                      {' / '}
                      {formatDashboardMoneyCompact(state.monthlyLimit, currency, hideBalances)}
                    </Text>
                  </View>
                  <View style={styles.barTrackRow}>
                    <View style={styles.barTrack}>
                      {isHighBudget || isTightBudget ? (
                        <View
                          style={[
                            styles.barFill,
                            {
                              width: `${Math.max(4, metrics.budgetPercent)}%`,
                              backgroundColor: isHighBudget
                                ? PulseColors.semantic.rose500
                                : PulseColors.semantic.amber500,
                            },
                          ]}
                        />
                      ) : (
                        <LinearGradient
                          colors={['#244CE8', '#4B8AF9']}
                          start={{ x: 0, y: 0 }}
                          end={{ x: 1, y: 0 }}
                          style={[
                            styles.barFill,
                            { width: `${Math.max(4, metrics.budgetPercent)}%` },
                          ]}
                        />
                      )}
                    </View>
                    <Text
                      style={[
                        styles.barPct,
                        isHighBudget
                          ? styles.textRose
                          : isTightBudget
                            ? styles.textAmber
                            : styles.textCobalt,
                      ]}
                    >
                      {metrics.rawBudgetPercent}%
                    </Text>
                  </View>
                </View>

                {/* Bar 2: Top Spending Category */}
                <View>
                  <View style={styles.barLabelRow}>
                    <Text style={styles.barLabel} numberOfLines={1}>
                      {topCategoryName ? `Top · ${topCategoryName}` : 'Top Category'}
                    </Text>
                    {topCategoryName ? (
                      <Text style={styles.barValMuted}>
                        <Text style={[styles.barValBold, styles.textCobalt]}>
                          {formatDashboardMoney(topCategoryAmount, currency, hideBalances)}
                        </Text>
                        {' of '}
                        {formatDashboardMoney(metrics.totalExpenses, currency, hideBalances)}
                      </Text>
                    ) : (
                      <Text style={styles.barValMuted}>No paid spend yet</Text>
                    )}
                  </View>
                  <View style={styles.barTrackRow}>
                    <View style={styles.barTrack}>
                      <View
                        style={[
                          styles.barFill,
                          {
                            width: `${topCategoryShare > 0 ? Math.max(8, topCategoryShare) : 0}%`,
                            backgroundColor: PulseColors.cobalt[400],
                          },
                        ]}
                      />
                    </View>
                    <Text
                      style={[
                        styles.barPct,
                        topCategoryShare > 0 ? styles.textCobalt : { color: PulseColors.ink[500] },
                      ]}
                    >
                      {topCategoryShare}%
                    </Text>
                  </View>
                </View>
              </View>
            </View>

            {/* Footer Pace & Analytics Link */}
            <View style={styles.cardFooter}>
              <View style={styles.paceWrap}>
                <View
                  style={[
                    styles.paceDot,
                    {
                      backgroundColor: hideBalances
                        ? PulseColors.cobalt[500]
                        : metrics.rawBudgetPercent >= 95
                          ? PulseColors.semantic.rose500
                          : metrics.rawBudgetPercent >= 80
                            ? PulseColors.semantic.amber500
                            : PulseColors.semantic.emerald500,
                    },
                  ]}
                />
                <Text style={styles.paceText} numberOfLines={1}>
                  {hideBalances
                    ? 'Hidden in privacy mode'
                    : metrics.rawBudgetPercent >= 100
                      ? 'Over monthly budget'
                      : metrics.rawBudgetPercent >= 95
                        ? `Only ${formatDashboardMoney(metrics.budgetRemaining, currency, false)} left`
                        : metrics.rawBudgetPercent >= 80
                          ? `Only ${formatDashboardMoney(dailySafe, currency, false)}/day left`
                          : `Can spend ${formatDashboardMoney(dailySafe, currency, false)}/day`}
                </Text>
              </View>

              <View style={styles.cardActionsRow}>
                <Pressable
                  onPress={onOpenBudgets}
                  accessibilityRole="button"
                  accessibilityLabel="Adjust budget caps"
                  style={({ pressed }) => [
                    styles.analyticsPill,
                    pressed && styles.analyticsPillPressed,
                  ]}
                >
                  <Text style={styles.analyticsPillText}>Adjust Cap</Text>
                </Pressable>

                <Pressable
                  onPress={onOpenAnalytics}
                  accessibilityRole="button"
                  accessibilityLabel="Open Analytics"
                  style={({ pressed }) => [
                    styles.analyticsPill,
                    pressed && styles.analyticsPillPressed,
                  ]}
                >
                  <Text style={styles.analyticsPillText}>Analytics</Text>
                  <ChevronRightIcon size={13} color={PulseColors.cobalt[600]} />
                </Pressable>
              </View>
            </View>
          </View>

          {/* Card 2: Upcoming Bills */}
          <View style={[styles.insightCard, { width: railCardWidth }]}>
            <View>
              <View style={styles.cardHeader}>
                <View style={styles.cardHeaderCopy}>
                  <Text style={styles.cardTitle}>Upcoming Bills</Text>
                  <Text style={styles.cardSubtitle}>Bills waiting to be paid</Text>
                </View>
                <View
                  style={[
                    styles.cardBadge,
                    dueCount === 0 ? styles.badgeEmerald : styles.badgeCobalt,
                  ]}
                >
                  <Text
                    style={[
                      styles.cardBadgeText,
                      dueCount === 0 ? styles.textEmerald : styles.textCobalt,
                    ]}
                  >
                    {dueCount === 0 ? 'All paid' : `${dueCount} due`}
                  </Text>
                </View>
              </View>

              <Text style={styles.billsTotalValue}>
                {formatDashboardMoney(metrics.pendingBillsTotal, currency, hideBalances)}
              </Text>
              <Text style={styles.billsTotalCaption}>Total pending this month</Text>

              {nextBill ? (
                <View style={styles.nextBillBox}>
                  <View style={styles.nextBillLeft}>
                    <View style={styles.nextBillIcon}>
                      <CategoryIcon iconKey={nextBill.icon} size={18} color="#339AF8" />
                    </View>
                    <View style={styles.nextBillCopy}>
                      <Text style={styles.nextBillTitle} numberOfLines={1}>
                        {nextBill.title}
                      </Text>
                      <Text style={styles.nextBillSub} numberOfLines={1}>
                        {nextBill.subtitle}
                      </Text>
                    </View>
                  </View>
                  <Text style={styles.nextBillAmount}>
                    {formatDashboardMoney(nextBill.amount, currency, hideBalances)}
                  </Text>
                </View>
              ) : (
                <View style={styles.nextBillBox}>
                  <View style={styles.nextBillLeft}>
                    <View style={styles.nextBillPaidIcon}>
                      <CheckMarkIcon size={16} color={PulseColors.semantic.emerald600} />
                    </View>
                    <View style={styles.nextBillCopy}>
                      <Text style={styles.nextBillTitle} numberOfLines={1}>
                        No pending bills
                      </Text>
                      <Text style={styles.nextBillSub} numberOfLines={1}>
                        All due bills are paid
                      </Text>
                    </View>
                  </View>
                </View>
              )}
            </View>

            <Pressable
              onPress={() => {
                onChangeFilter(dueCount > 0 ? 'need-action' : 'all');
              }}
              accessibilityRole="button"
              accessibilityLabel={dueCount > 0 ? 'View Due Bills' : 'View All Expenses'}
              style={({ pressed }) => [styles.darkCta, pressed && styles.darkCtaPressed]}
            >
              <Text style={styles.darkCtaText}>
                {dueCount > 0 ? 'View Due Bills' : 'View All Expenses'}
              </Text>
              <ChevronRightIcon size={14} color="#FFFFFF" />
            </Pressable>
          </View>
        </ScrollView>

        {/* Rail Dots & Nudge Controls */}
        <View style={styles.railControls}>
          <View accessibilityRole="tablist" style={styles.railDots}>
            {[0, 1].map((idx) => {
              const active = activeRailIndex === idx;
              return (
                <Pressable
                  key={idx}
                  onPress={() => scrollRailToCard(idx)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                  accessibilityLabel={
                    idx === 0 ? 'Show Monthly Budget card' : 'Show Upcoming Bills card'
                  }
                  style={styles.railDotTouch}
                >
                  <View
                    style={[
                      styles.railDot,
                      active ? styles.railDotActive : styles.railDotInactive,
                    ]}
                  />
                </Pressable>
              );
            })}
          </View>

          <View style={styles.railArrowsRow}>
            <Text style={styles.swipeHint}>Swipe for more</Text>
            <Pressable
              onPress={() => scrollRailToCard(activeRailIndex - 1)}
              disabled={activeRailIndex === 0}
              accessibilityRole="button"
              accessibilityLabel="Previous insight card"
              style={[
                styles.railArrowBtn,
                activeRailIndex === 0 && styles.railArrowDisabled,
              ]}
            >
              <ChevronLeftIcon size={14} color={PulseColors.ink[900]} />
            </Pressable>
            <Pressable
              onPress={() => scrollRailToCard(activeRailIndex + 1)}
              disabled={activeRailIndex === 1}
              accessibilityRole="button"
              accessibilityLabel="Next insight card"
              style={[
                styles.railArrowBtn,
                activeRailIndex === 1 && styles.railArrowDisabled,
              ]}
            >
              <ChevronRightIcon size={14} color={PulseColors.ink[900]} />
            </Pressable>
          </View>
        </View>
      </View>

      {/* Expenses & Bills Section */}
      <View
        onLayout={(e) => {
          expensesSectionYRef.current = e.nativeEvent.layout.y;
        }}
        style={styles.expensesSection}
      >
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Expenses &amp; Bills</Text>
          <Text style={styles.itemCount}>
            {filteredTransactions.length}{' '}
            {filteredTransactions.length === 1 ? 'item' : 'items'}
          </Text>
        </View>

        {/* Collapsible Live Search Bar */}
        {searchOpen ? (
          <View style={styles.searchWrap}>
            <View style={styles.searchIconLeft}>
              <SearchIcon size={16} color={PulseColors.ink[600]} />
            </View>
            <TextInput
              ref={searchInputRef}
              value={state.searchQuery}
              onChangeText={onChangeSearch}
              onFocus={() => {
                if (expensesSectionYRef.current > 0) {
                  onScrollToExpenses?.(Math.max(0, expensesSectionYRef.current - 12));
                }
              }}
              placeholder="Search merchant, bill, or category..."
              placeholderTextColor={PulseColors.ink[600]}
              style={styles.searchInput}
              returnKeyType="search"
            />
            {state.searchQuery.length > 0 ? (
              <Pressable
                onPress={() => onChangeSearch('')}
                accessibilityRole="button"
                accessibilityLabel="Clear search"
                style={styles.searchClearBtn}
              >
                <CloseIcon size={16} color={PulseColors.ink[600]} />
              </Pressable>
            ) : null}
          </View>
        ) : null}

        {/* Filter Pills */}
        <ScrollView
          horizontal
          accessibilityRole="tablist"
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterStrip}
        >
          {FILTER_OPTIONS.map((opt) => {
            const active = state.activeFilter === opt.id;
            return (
              <Pressable
                key={opt.id}
                onPress={() => {
                  if (Platform.OS !== 'web') {
                    Haptics.selectionAsync().catch(() => {});
                  }
                  onChangeFilter(opt.id);
                }}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                style={[
                  styles.filterPill,
                  active ? styles.filterPillActive : styles.filterPillInactive,
                ]}
              >
                <Text
                  style={[
                    styles.filterPillText,
                    active ? styles.filterTextActive : styles.filterTextInactive,
                  ]}
                >
                  {opt.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* Native Inline Bill Attention Row */}
        {dueCount > 0 ? (
          <View style={styles.nativeBillNotice}>
            <View style={styles.nativeBillLeft}>
              <View style={styles.nativeBillIcon}>
                <CalendarIcon size={16} color={PulseColors.cobalt[600]} />
              </View>
              <View style={styles.nativeBillCopy}>
                <Text style={styles.nativeBillSummary} numberOfLines={1}>
                  {dueCount} {dueCount === 1 ? 'upcoming bill' : 'upcoming bills'} ·{' '}
                  {formatDashboardMoney(metrics.pendingBillsTotal, currency, hideBalances)} due
                  soon
                </Text>
                <Text style={styles.nativeBillSub} numberOfLines={1}>
                  {state.activeFilter === 'need-action'
                    ? 'Showing pending bills — select any row to mark paid'
                    : 'Tap any pending bill below to mark it paid'}
                </Text>
              </View>
            </View>
            <Pressable
              onPress={() =>
                onChangeFilter(state.activeFilter === 'need-action' ? 'all' : 'need-action')
              }
              accessibilityRole="button"
              accessibilityLabel={
                state.activeFilter === 'need-action'
                  ? 'Show all expenses'
                  : 'Filter due bills'
              }
              style={({ pressed }) => [
                styles.nativeBillBtn,
                pressed && styles.nativeBillBtnPressed,
              ]}
            >
              <Text style={styles.nativeBillBtnText}>
                {state.activeFilter === 'need-action' ? 'Show all' : 'Filter due'}
              </Text>
            </Pressable>
          </View>
        ) : null}

        {/* Transaction List */}
        {filteredTransactions.length === 0 ? (
          <View style={styles.emptyState}>
            <View style={styles.emptyIconCircle}>
              <DocumentIcon size={24} color={PulseColors.cobalt[500]} />
            </View>
            <Text style={styles.emptyTitle}>No matching transactions</Text>
            <Text style={styles.emptySubtitle}>
              Try switching filters or add a new expense.
            </Text>
          </View>
        ) : (
          <View style={styles.txList}>
            {visibleTransactions.map((tx, idx) => (
              <TransactionRow
                key={tx.id}
                tx={tx}
                currency={currency}
                hideBalances={hideBalances}
                arrivalKind={tx.id === recentArrivalTxId ? recentArrivalKind : null}
                isLast={idx === visibleTransactions.length - 1 && remainingTxCount === 0}
                onPress={() => onSelectTransaction(tx)}
              />
            ))}
            {remainingTxCount > 0 ? (
              <Pressable
                onPress={() => setVisibleTxCount((c) => c + 20)}
                accessibilityRole="button"
                accessibilityLabel={`Show more transactions, ${remainingTxCount} remaining`}
                style={({ pressed }) => [
                  styles.showMoreBtn,
                  pressed && styles.showMoreBtnPressed,
                ]}
              >
                <Text style={styles.showMoreText}>
                  Show More ({remainingTxCount} remaining)
                </Text>
              </Pressable>
            ) : null}
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    gap: PulseSpacing.lg,
  },
  heroSection: {
    paddingHorizontal: PulseSpacing.base,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 2,
  },
  heroLabel: {
    fontFamily: PulseFonts.medium,
    fontSize: 13,
    color: 'rgba(255,255,255,0.8)',
  },
  basePillBtn: {
    minHeight: 44,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: PulseRadius.full,
    backgroundColor: PulseColors.glass.surface,
    borderWidth: 1,
    borderColor: PulseColors.glass.borderSoft,
    justifyContent: 'center',
  },
  basePillBtnPressed: {
    backgroundColor: PulseColors.glass.surfacePressed,
  },
  basePillText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 11.5,
    color: PulseColors.surface.white,
    fontVariant: ['tabular-nums'],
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
  eyeBtn: {
    width: 44,
    height: 44,
    borderRadius: PulseRadius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  eyeBtnPressed: {
    backgroundColor: 'rgba(255,255,255,0.15)',
  },
  heroSubMetric: {
    fontFamily: PulseFonts.medium,
    fontSize: 12.5,
    color: PulseColors.glass.textSubtle,
    marginTop: 6,
    fontVariant: ['tabular-nums'],
  },
  actionTrio: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 18,
  },
  actionPill: {
    flex: 1,
    minHeight: 48,
    paddingHorizontal: 14,
    borderRadius: PulseRadius.button,
    backgroundColor: PulseColors.surface.white,
    boxShadow: PulseShadows.actionBtn,
    elevation: 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  actionPillPressed: {
    backgroundColor: '#F8FAFC',
    transform: [{ scale: 0.98 }],
  },
  actionPillText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 14,
    color: PulseColors.ink[950],
  },
  railSection: {
    marginTop: 2,
  },
  railContent: {
    paddingHorizontal: PulseSpacing.base,
    paddingTop: 2,
    paddingBottom: 14,
    gap: 14,
  },
  insightCard: {
    backgroundColor: PulseColors.surface.white,
    borderRadius: 22,
    padding: PulseSpacing.lg,
    borderWidth: 1,
    borderColor: PulseColors.surface.cardBorder,
    boxShadow: PulseShadows.heroCard,
    elevation: 6,
    justifyContent: 'space-between',
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 18,
  },
  cardHeaderCopy: {
    flex: 1,
  },
  cardTitle: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 15.5,
    color: PulseColors.ink[950],
    lineHeight: 20,
  },
  cardSubtitle: {
    fontFamily: PulseFonts.regular,
    fontSize: 12,
    color: PulseColors.ink[500],
    marginTop: 2,
  },
  cardBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: PulseRadius.full,
  },
  badgeCobalt: {
    backgroundColor: PulseColors.cobalt[100],
  },
  badgeAmber: {
    backgroundColor: '#FFFBEB',
  },
  badgeRose: {
    backgroundColor: '#FFF1F2',
  },
  badgeEmerald: {
    backgroundColor: PulseColors.semantic.emerald50,
  },
  cardBadgeText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  },
  textCobalt: {
    color: PulseColors.cobalt[600],
  },
  textAmber: {
    color: PulseColors.semantic.amber600,
  },
  textRose: {
    color: PulseColors.semantic.rose600,
  },
  textEmerald: {
    color: PulseColors.semantic.emerald600,
  },
  barsStack: {
    gap: 16,
  },
  barLabelRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 8,
  },
  barLabel: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 13,
    color: PulseColors.ink[950],
  },
  barValMuted: {
    fontFamily: PulseFonts.regular,
    fontSize: 13,
    color: PulseColors.ink[500],
    fontVariant: ['tabular-nums'],
  },
  barValBold: {
    fontFamily: PulseFonts.semiBold,
    color: PulseColors.ink[950],
  },
  barTrackRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  barTrack: {
    flex: 1,
    height: 12,
    borderRadius: PulseRadius.full,
    backgroundColor: PulseColors.surface.subtle,
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
    borderRadius: PulseRadius.full,
  },
  barPct: {
    width: 38,
    textAlign: 'right',
    fontFamily: PulseFonts.bold,
    fontSize: 12.5,
    fontVariant: ['tabular-nums'],
  },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 20,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: PulseColors.surface.divider,
  },
  paceWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minWidth: 0,
  },
  paceDot: {
    width: 8,
    height: 8,
    borderRadius: PulseRadius.full,
  },
  paceText: {
    flex: 1,
    fontFamily: PulseFonts.medium,
    fontSize: 12.5,
    color: PulseColors.ink[500],
    fontVariant: ['tabular-nums'],
  },
  cardActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  analyticsPill: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: PulseRadius.full,
    backgroundColor: PulseColors.surface.subtle,
  },
  analyticsPillPressed: {
    backgroundColor: PulseColors.cobalt[100],
  },
  analyticsPillText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 12,
    color: PulseColors.cobalt[600],
  },
  billsTotalValue: {
    fontFamily: PulseFonts.bold,
    fontSize: 28,
    color: PulseColors.ink[950],
    letterSpacing: -0.6,
    lineHeight: 32,
    fontVariant: ['tabular-nums'],
    marginTop: 2,
  },
  billsTotalCaption: {
    fontFamily: PulseFonts.regular,
    fontSize: 12,
    color: PulseColors.ink[500],
    marginTop: 4,
  },
  nextBillBox: {
    marginTop: 14,
    backgroundColor: PulseColors.surface.subtle,
    borderRadius: 15,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  nextBillLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minWidth: 0,
  },
  nextBillIcon: {
    width: 36,
    height: 36,
    borderRadius: PulseRadius.full,
    backgroundColor: PulseColors.cobalt[100],
    alignItems: 'center',
    justifyContent: 'center',
  },
  nextBillPaidIcon: {
    width: 36,
    height: 36,
    borderRadius: PulseRadius.full,
    backgroundColor: PulseColors.semantic.emerald50,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nextBillCopy: {
    flex: 1,
    minWidth: 0,
  },
  nextBillTitle: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 13,
    color: PulseColors.ink[950],
  },
  nextBillSub: {
    fontFamily: PulseFonts.regular,
    fontSize: 11.5,
    color: PulseColors.ink[600],
    marginTop: 1,
  },
  nextBillAmount: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 13,
    color: PulseColors.ink[950],
    fontVariant: ['tabular-nums'],
  },
  darkCta: {
    marginTop: 14,
    minHeight: 44,
    borderRadius: PulseRadius.input,
    backgroundColor: PulseColors.ink[950],
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  darkCtaPressed: {
    backgroundColor: '#1E293B',
  },
  darkCtaText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 13,
    color: PulseColors.surface.white,
  },
  railControls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: PulseSpacing.base,
  },
  railDots: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  railDotTouch: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  railDot: {
    height: 6,
    borderRadius: PulseRadius.full,
  },
  railDotActive: {
    width: 20,
    backgroundColor: PulseColors.cobalt[600],
  },
  railDotInactive: {
    width: 6,
    backgroundColor: '#CBD5E1',
  },
  railArrowsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  swipeHint: {
    fontFamily: PulseFonts.medium,
    fontSize: 11,
    color: PulseColors.ink[500],
    marginRight: 2,
  },
  railArrowBtn: {
    width: 44,
    height: 44,
    borderRadius: PulseRadius.full,
    backgroundColor: PulseColors.surface.white,
    borderWidth: 1,
    borderColor: 'rgba(226, 232, 240, 0.9)',
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 1,
  },
  railArrowDisabled: {
    opacity: 0.35,
  },
  expensesSection: {
    paddingHorizontal: PulseSpacing.base,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  sectionTitle: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 18,
    color: PulseColors.ink[950],
    letterSpacing: -0.3,
  },
  itemCount: {
    fontFamily: PulseFonts.medium,
    fontSize: 12,
    color: PulseColors.ink[500],
  },
  searchWrap: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  searchIconLeft: {
    position: 'absolute',
    left: 14,
    zIndex: 1,
    pointerEvents: 'none',
  },
  searchInput: {
    flex: 1,
    minHeight: 44,
    paddingLeft: 40,
    paddingRight: 44,
    borderRadius: PulseRadius.input,
    backgroundColor: PulseColors.surface.subtle,
    fontFamily: PulseFonts.regular,
    fontSize: 13.5,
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
  filterStrip: {
    gap: 8,
    paddingBottom: 10,
  },
  filterPill: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: PulseRadius.full,
    minHeight: 44,
    justifyContent: 'center',
  },
  filterPillActive: {
    backgroundColor: PulseColors.ink[950],
  },
  filterPillInactive: {
    backgroundColor: PulseColors.surface.pill,
  },
  filterPillText: {
    fontFamily: PulseFonts.medium,
    fontSize: 13,
  },
  filterTextActive: {
    color: PulseColors.surface.white,
  },
  filterTextInactive: {
    color: '#4B5563',
  },
  nativeBillNotice: {
    marginBottom: 10,
    borderRadius: 16,
    backgroundColor: PulseColors.surface.subtle,
    borderWidth: 1,
    borderColor: 'rgba(226, 232, 240, 0.7)',
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  nativeBillLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minWidth: 0,
  },
  nativeBillIcon: {
    width: 36,
    height: 36,
    borderRadius: PulseRadius.full,
    backgroundColor: PulseColors.cobalt[100],
    alignItems: 'center',
    justifyContent: 'center',
  },
  nativeBillCopy: {
    flex: 1,
    minWidth: 0,
  },
  nativeBillSummary: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 13,
    color: PulseColors.ink[950],
    fontVariant: ['tabular-nums'],
  },
  nativeBillSub: {
    fontFamily: PulseFonts.regular,
    fontSize: 11.5,
    color: PulseColors.ink[500],
    marginTop: 1,
  },
  nativeBillBtn: {
    minHeight: 44,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: PulseRadius.full,
    backgroundColor: PulseColors.surface.white,
    borderWidth: 1,
    borderColor: 'rgba(226, 232, 240, 0.8)',
    justifyContent: 'center',
  },
  nativeBillBtnPressed: {
    backgroundColor: PulseColors.cobalt[100],
  },
  nativeBillBtnText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 12,
    color: PulseColors.cobalt[600],
  },
  txList: {
    marginTop: 2,
  },
  showMoreBtn: {
    minHeight: 44,
    marginTop: 10,
    borderRadius: PulseRadius.input,
    backgroundColor: PulseColors.surface.subtle,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  showMoreBtnPressed: {
    backgroundColor: '#E2E8F0',
  },
  showMoreText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 13,
    color: PulseColors.cobalt[600],
    fontVariant: ['tabular-nums'],
  },
  txRowWrap: {
    borderRadius: 16,
  },
  txRowDivider: {
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(241, 245, 249, 0.8)',
  },
  txRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 13,
    paddingHorizontal: 6,
  },
  txRowPressed: {
    backgroundColor: 'rgba(244, 246, 249, 0.85)',
    borderRadius: 16,
  },
  txLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    minWidth: 0,
  },
  txIconCircle: {
    width: 44,
    height: 44,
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
  },
  txTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  txTitle: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 14.5,
    color: PulseColors.ink[950],
    flexShrink: 1,
  },
  needActionDot: {
    width: 6,
    height: 6,
    borderRadius: PulseRadius.full,
    backgroundColor: PulseColors.cobalt[500],
  },
  txSubtitle: {
    fontFamily: PulseFonts.regular,
    fontSize: 12.5,
    color: PulseColors.ink[500],
    marginTop: 2,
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
  emptyState: {
    paddingVertical: 36,
    alignItems: 'center',
  },
  emptyIconCircle: {
    width: 48,
    height: 48,
    borderRadius: PulseRadius.full,
    backgroundColor: PulseColors.cobalt[100],
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  emptyTitle: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 14,
    color: PulseColors.ink[950],
  },
  emptySubtitle: {
    fontFamily: PulseFonts.regular,
    fontSize: 12.5,
    color: PulseColors.ink[500],
    marginTop: 4,
  },
});
