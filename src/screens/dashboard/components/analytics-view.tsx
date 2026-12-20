import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { PulseColors, PulseFonts, PulseRadius, PulseShadows, PulseSpacing } from '@/constants/theme';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { LedgerService } from '@/services/ledger-service';
import {
  buildAllMonthsSeries,
  buildCurrentWeekAnalytics,
  buildMonthlyTopExpenses,
  buildMonthlyWeeklyBreakdown,
  formatDashboardMoney,
  formatHourWindow,
  getCurrentMonthKey,
  getMonthDateRange,
  getTimeOfDayTag,
  getWeekDateRange,
} from '@/utils/dashboard-ledger';
import {
  ArrowDownIcon,
  ArrowUpIcon,
  CalendarIcon,
  CategoryIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
} from '@/screens/dashboard/components/dashboard-icons';
import { MonthPickerModal } from '@/screens/dashboard/components/month-picker-modal';
import {
  AnalyticsPeriod,
  ComputedMetrics,
  DashboardState,
  HourlySpendSummary,
  TopExpenseItem,
} from '@/types/dashboard';

interface AnalyticsViewProps {
  userId: string | null;
  state: DashboardState;
  metrics: ComputedMetrics;
  embeddedInInsights?: boolean;
  onChangePeriod: (period: AnalyticsPeriod) => void;
  onSelectMonth: (monthKey: string) => void;
}

export function AnalyticsView({
  userId,
  state,
  metrics: _metrics,
  embeddedInInsights = false,
  onChangePeriod,
  onSelectMonth,
}: AnalyticsViewProps) {
  const [monthPickerOpen, setMonthPickerOpen] = useState(false);
  const [selectedWeekIdx, setSelectedWeekIdx] = useState<number | null>(null);
  const [hourlyStats, setHourlyStats] = useState<HourlySpendSummary | null>(null);

  const { currency, hideBalances, analyticsPeriod } = state;
  const period = analyticsPeriod === 'month' ? 'month' : 'week';

  const currentMonthKey = getCurrentMonthKey();
  const allMonths = buildAllMonthsSeries(state.transactions);
  const currentMonthObj =
    allMonths.find((m) => m.key === currentMonthKey) ?? allMonths[allMonths.length - 1];

  let selectedIdx = allMonths.findIndex((m) => m.key === state.selectedMonthKey);
  if (selectedIdx === -1) selectedIdx = allMonths.length - 1;
  const selectedMonth = allMonths[selectedIdx];
  const prevMonth = selectedIdx > 0 ? allMonths[selectedIdx - 1] : null;

  // Weekly real SQLite calculation (last 7 days)
  const weekly = buildCurrentWeekAnalytics(state.transactions);
  const weekExpenses = weekly.totalExpenses;
  const weekIncome = weekly.totalIncome;
  const maxWeekDayAmount = Math.max(1, ...weekly.days.map((d) => d.amount));
  const peakWeekDay = weekly.days.reduce(
    (best, d) => (d.amount > best.amount ? d : best),
    weekly.days[0]
  );
  const weekNet = weekIncome - weekExpenses;

  // Monthly real SQLite calculation
  const monthWeeks = buildMonthlyWeeklyBreakdown(state.transactions, selectedMonth);
  const validWeekIdx =
    selectedWeekIdx !== null && selectedWeekIdx < monthWeeks.length
      ? selectedWeekIdx
      : null;
  const maxWeekVal = Math.max(1, ...monthWeeks.map((w) => w.amount));
  const peakWeek = monthWeeks.reduce(
    (best, w) => (w.amount > best.amount ? w : best),
    monthWeeks[0]
  );
  const focusedWeek = validWeekIdx !== null ? monthWeeks[validWeekIdx] : null;
  const deltaPct =
    prevMonth && prevMonth.amount > 0
      ? Math.round(((selectedMonth.amount - prevMonth.amount) / prevMonth.amount) * 100)
      : 0;
  const deltaLabel = prevMonth
    ? `${deltaPct >= 0 ? '+' : ''}${deltaPct}% vs ${prevMonth.short} ${prevMonth.year}`
    : 'Start of archive';

  const activeRange =
    period === 'week'
      ? getWeekDateRange()
      : getMonthDateRange(selectedMonth.year, selectedMonth.monthIdx);

  const debouncedStartDate = useDebouncedValue(activeRange.startDate, 150);
  const debouncedEndDate = useDebouncedValue(activeRange.endDate, 150);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    const loadHourlySpend = async () => {
      try {
        const summary = await LedgerService.getHourlySpendStats(
          userId,
          debouncedStartDate,
          debouncedEndDate
        );
        if (!cancelled) {
          setHourlyStats(summary);
        }
      } catch (err) {
        console.warn('Failed to load hourly spend analytics', err);
      }
    };
    void loadHourlySpend();
    return () => {
      cancelled = true;
    };
  }, [userId, debouncedStartDate, debouncedEndDate, state.transactions]);

  const activeHourlyStats = userId ? hourlyStats : null;
  const peakHourBucket = activeHourlyStats?.peakHour ?? null;
  const hourlyAllBuckets = activeHourlyStats?.allHours ?? [];
  const maxHourlyAvg = Math.max(
    1,
    ...hourlyAllBuckets.map((bucket) => bucket.dailyAvgAmount)
  );
  const monthNet = selectedMonth.income - selectedMonth.amount;

  const activeTotalSpent = period === 'week' ? weekExpenses : selectedMonth.amount;
  const activeTotalIncome = period === 'week' ? weekIncome : selectedMonth.income;

  const topExpenses: TopExpenseItem[] =
    period === 'week'
      ? weekly.topExpenses
      : buildMonthlyTopExpenses(state.transactions, selectedMonth.key);

  const activeNet = period === 'week' ? weekNet : monthNet;
  const activeExpenseCount = period === 'week' ? weekly.expenseCount : selectedMonth.txCount;

  return (
    <View style={[styles.root, embeddedInInsights && styles.rootEmbedded]}>
      {/* Hero Header + Week/Month Switcher */}
      <View style={styles.heroHeader}>
        {!embeddedInInsights ? (
          <>
            <Text style={styles.heroLabel}>Spending Analytics</Text>
            <Text style={styles.heroSpent}>
              {formatDashboardMoney(activeTotalSpent, currency, hideBalances)}
            </Text>
            <Text style={styles.heroSubtitle}>
              {period === 'week'
                ? 'Total outflow recorded across the last 7 days'
                : `${selectedMonth.label} spending · ${deltaLabel}`}
            </Text>
          </>
        ) : null}

        <View accessibilityRole="tablist" style={styles.periodTrack}>
          {(['week', 'month'] as AnalyticsPeriod[]).map((p) => {
            const active = period === p;
            return (
              <Pressable
                key={p}
                onPress={() => {
                  setSelectedWeekIdx(null);
                  onChangePeriod(p);
                }}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                style={[styles.periodBtn, active && styles.periodBtnActive]}
              >
                <Text style={[styles.periodText, active && styles.periodTextActive]}>
                  {p === 'week' ? 'Week' : 'Month'}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* Month Selector Bar (Visible in Month Mode) */}
      {period === 'month' ? (
        <View style={styles.monthBar}>
          <View style={styles.monthNavLeft}>
            <Pressable
              onPress={() => {
                if (selectedIdx > 0) {
                  setSelectedWeekIdx(null);
                  onSelectMonth(allMonths[selectedIdx - 1].key);
                }
              }}
              disabled={selectedIdx === 0}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel="Previous month"
              style={({ pressed }) => [
                styles.monthArrowBtn,
                pressed && selectedIdx > 0 && styles.monthArrowBtnPressed,
                selectedIdx === 0 && styles.disabledBtn,
              ]}
            >
              <ChevronLeftIcon
                size={16}
                color={selectedIdx === 0 ? PulseColors.ink[400] : PulseColors.cobalt[600]}
              />
            </Pressable>

            <Pressable
              onPress={() => setMonthPickerOpen(true)}
              accessibilityRole="button"
              accessibilityLabel="Select month and year"
              style={styles.monthPickerPill}
            >
              <CalendarIcon size={16} color={PulseColors.cobalt[600]} />
              <Text style={styles.monthPickerLabel}>{selectedMonth.label}</Text>
              <ChevronDownIcon size={14} color={PulseColors.ink[400]} />
            </Pressable>

            <Pressable
              onPress={() => {
                if (selectedIdx < allMonths.length - 1) {
                  setSelectedWeekIdx(null);
                  onSelectMonth(allMonths[selectedIdx + 1].key);
                }
              }}
              disabled={selectedIdx === allMonths.length - 1}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel="Next month"
              style={({ pressed }) => [
                styles.monthArrowBtn,
                pressed && selectedIdx < allMonths.length - 1 && styles.monthArrowBtnPressed,
                selectedIdx === allMonths.length - 1 && styles.disabledBtn,
              ]}
            >
              <ChevronRightIcon
                size={16}
                color={
                  selectedIdx === allMonths.length - 1
                    ? PulseColors.ink[400]
                    : PulseColors.cobalt[600]
                }
              />
            </Pressable>
          </View>

          {selectedMonth.isCurrent ? (
            <View style={styles.livePill}>
              <View style={styles.liveDot} />
              <Text style={styles.livePillText}>Live Month</Text>
            </View>
          ) : (
            <Pressable
              onPress={() => {
                setSelectedWeekIdx(null);
                onSelectMonth(currentMonthKey);
              }}
              accessibilityRole="button"
              accessibilityLabel={`Back to ${currentMonthObj.short} ${currentMonthObj.year}`}
              style={styles.backToCurrentBtn}
            >
              <Text style={styles.backToCurrentText}>
                Back to {currentMonthObj.short} {currentMonthObj.year}
              </Text>
            </Pressable>
          )}
        </View>
      ) : null}

      {/* Side-by-Side 2-Card Summary Grid */}
      <View style={styles.kpiRow}>
        {/* Total Spent */}
        <View style={styles.kpiCard}>
          <View style={styles.kpiIconRow}>
            <View style={[styles.kpiIconCircle, { backgroundColor: PulseColors.cobalt[100] }]}>
              <ArrowUpIcon size={15} color={PulseColors.cobalt[600]} />
            </View>
            <Text style={styles.kpiLabel} numberOfLines={1}>
              Total Spent
            </Text>
          </View>

          <Text style={styles.kpiAmount} numberOfLines={1} adjustsFontSizeToFit>
            {formatDashboardMoney(activeTotalSpent, currency, hideBalances)}
          </Text>
          <Text style={styles.kpiDetail} numberOfLines={1}>
            {activeExpenseCount} {activeExpenseCount === 1 ? 'expense' : 'expenses'}
          </Text>
        </View>

        {/* Total Income */}
        <View style={styles.kpiCard}>
          <View style={styles.kpiIconRow}>
            <View
              style={[
                styles.kpiIconCircle,
                { backgroundColor: PulseColors.semantic.emerald50 },
              ]}
            >
              <ArrowDownIcon size={15} color={PulseColors.semantic.emerald600} />
            </View>
            <Text style={styles.kpiLabel} numberOfLines={1}>
              Total Income
            </Text>
          </View>

          <Text
            style={[styles.kpiAmount, { color: PulseColors.semantic.emerald600 }]}
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            {formatDashboardMoney(activeTotalIncome, currency, hideBalances)}
          </Text>
          <Text style={styles.kpiDetail} numberOfLines={1}>
            Net{' '}
            {hideBalances
              ? '••••'
              : `${activeNet >= 0 ? '+' : '-'}${formatDashboardMoney(
                  Math.abs(activeNet),
                  currency,
                  false
                )}`}
          </Text>
        </View>
      </View>

      {/* Bar Chart Card */}
      <View style={styles.card}>
        <View style={styles.chartHeader}>
          <View style={styles.chartHeaderCopy}>
            <Text style={styles.cardTitle}>
              {period === 'week' ? 'Weekly Spending' : 'Week-by-Week Spending'}
            </Text>
            <Text style={styles.cardSubtitle}>
              {period === 'week'
                ? 'Daily outflow across the last 7 days'
                : focusedWeek
                  ? `${focusedWeek.rangeLabel} · ${formatDashboardMoney(focusedWeek.amount, currency, hideBalances)} (${focusedWeek.share}% of ${selectedMonth.short})`
                  : `${selectedMonth.label} broken down by week · Tap a week`}
            </Text>
          </View>
          <View style={styles.chartBadge}>
            <Text style={styles.chartBadgeText}>
              {period === 'week'
                ? 'This Week'
                : selectedMonth.isCurrent
                  ? `${selectedMonth.short} ${selectedMonth.year} (Live)`
                  : `${selectedMonth.short} ${selectedMonth.year}`}
            </Text>
          </View>
        </View>

        <View style={styles.barsContainer}>
          {period === 'week'
            ? weekly.days.map((dayBucket) => {
                const pct =
                  dayBucket.amount > 0
                    ? Math.max(14, Math.round((dayBucket.amount / maxWeekDayAmount) * 100))
                    : 6;
                const isPeak =
                  peakWeekDay.amount > 0 && dayBucket.isoDate === peakWeekDay.isoDate;
                return (
                  <View key={dayBucket.isoDate} style={styles.barCol}>
                    <Text style={styles.barTopVal}>
                      {hideBalances ? '••' : `${currency}${Math.round(dayBucket.amount)}`}
                    </Text>
                    <View style={styles.barWell}>
                      <View
                        style={[
                          styles.barColumnFill,
                          {
                            height: `${pct}%`,
                            backgroundColor:
                              dayBucket.amount === 0
                                ? '#E2E8F0'
                                : isPeak
                                  ? PulseColors.cobalt[600]
                                  : '#86B6FC',
                          },
                        ]}
                      />
                    </View>
                    <Text style={[styles.barDayLabel, isPeak && styles.barDayActive]}>
                      {dayBucket.dayShort}
                    </Text>
                  </View>
                );
              })
            : monthWeeks.map((w) => {
                const pct =
                  w.amount > 0
                    ? Math.max(14, Math.round((w.amount / maxWeekVal) * 100))
                    : 6;
                const isHighlighted =
                  w.amount > 0 &&
                  (focusedWeek ? w.index === focusedWeek.index : w.index === peakWeek.index);
                return (
                  <Pressable
                    key={w.short}
                    onPress={() =>
                      setSelectedWeekIdx((prev) => (prev === w.index ? null : w.index))
                    }
                    accessibilityRole="button"
                    accessibilityState={{ selected: isHighlighted }}
                    accessibilityLabel={`${w.short} (${w.rangeLabel}): ${formatDashboardMoney(
                      w.amount,
                      currency,
                      hideBalances
                    )}`}
                    style={styles.barCol}
                  >
                    <Text
                      style={[
                        styles.barTopVal,
                        isHighlighted && {
                          color: PulseColors.cobalt[600],
                          fontFamily: PulseFonts.semiBold,
                        },
                      ]}
                    >
                      {hideBalances ? '••' : `${currency}${Math.round(w.amount)}`}
                    </Text>
                    <View
                      style={[
                        styles.barWell,
                        isHighlighted && styles.barWellActive,
                      ]}
                    >
                      <View
                        style={[
                          styles.barColumnFill,
                          {
                            height: `${pct}%`,
                            backgroundColor:
                              w.amount === 0
                                ? '#E2E8F0'
                                : isHighlighted
                                  ? PulseColors.cobalt[600]
                                  : '#86B6FC',
                          },
                        ]}
                      />
                    </View>
                    <Text style={[styles.barDayLabel, isHighlighted && styles.barDayActive]}>
                      {w.short}
                    </Text>
                    <Text style={styles.barRangeLabel}>{w.dayRange}</Text>
                  </Pressable>
                );
              })}
        </View>
      </View>

      {/* Peak Spending Hour Card */}
      <View style={styles.card}>
        <View style={styles.chartHeader}>
          <View style={styles.chartHeaderCopy}>
            <Text style={styles.cardTitle}>Peak Spending Hour</Text>
            <Text style={styles.cardSubtitle}>
              Highest average spend hour for {period === 'week' ? 'this week' : selectedMonth.label}
            </Text>
          </View>
          <View style={styles.hourlyDatePill}>
            <Text style={styles.hourlyDatePillText}>{activeRange.label}</Text>
          </View>
        </View>

        {!peakHourBucket ? (
          <Text style={styles.emptyNote}>
            No paid outflows recorded between {activeRange.label} yet.
          </Text>
        ) : (
          <View>
            <View style={styles.hourlyPeakBanner}>
              <View style={styles.hourlyPeakTagRow}>
                <View style={styles.hourlyPeriodTag}>
                  <Text style={styles.hourlyPeriodTagText}>
                    {getTimeOfDayTag(peakHourBucket.hour)}
                  </Text>
                </View>
                <Text style={styles.hourlyPeakShare}>
                  {peakHourBucket.sharePct}% of period spend
                </Text>
              </View>
              <Text style={styles.hourlyPeakWindow}>
                {formatHourWindow(peakHourBucket.hour)}
              </Text>
              <Text style={styles.hourlyPeakMeta}>
                {peakHourBucket.txCount}{' '}
                {peakHourBucket.txCount === 1 ? 'paid outflow' : 'paid outflows'} recorded in this
                hour
              </Text>
            </View>

            <View style={styles.hourlyChartWrap}>
              <View style={styles.hourlyBarsRow}>
                {hourlyAllBuckets.map((bucket) => {
                  const isPeak = bucket.hour === peakHourBucket.hour;
                  const heightPct =
                    bucket.dailyAvgAmount > 0
                      ? Math.max(12, Math.round((bucket.dailyAvgAmount / maxHourlyAvg) * 100))
                      : 6;
                  return (
                    <View key={bucket.hour} style={styles.hourlyBarCol}>
                      <View
                        style={[
                          styles.hourlyBarFill,
                          {
                            height: `${heightPct}%`,
                            backgroundColor: isPeak
                              ? PulseColors.cobalt[500]
                              : bucket.dailyAvgAmount > 0
                                ? 'rgba(53, 106, 244, 0.32)'
                                : PulseColors.surface.divider,
                          },
                        ]}
                      />
                    </View>
                  );
                })}
              </View>
              <View style={styles.hourlyAxisRow}>
                <Text style={styles.hourlyAxisLabel}>12a</Text>
                <Text style={styles.hourlyAxisLabel}>6a</Text>
                <Text style={styles.hourlyAxisLabel}>12p</Text>
                <Text style={styles.hourlyAxisLabel}>6p</Text>
                <Text style={styles.hourlyAxisLabel}>11p</Text>
              </View>
            </View>
          </View>
        )}
      </View>

      {/* Top Expenses Card */}
      <View style={styles.card}>
        <View style={styles.topExpHeader}>
          <Text style={styles.cardTitle}>Top Expenses</Text>
          <Text style={styles.topExpBadge}>Highest impact</Text>
        </View>
        <Text style={[styles.cardSubtitle, { marginBottom: 10 }]}>
          Largest individual outflows in {period === 'week' ? 'this week' : selectedMonth.label}
        </Text>

        {topExpenses.length === 0 ? (
          <Text style={styles.emptyNote}>No expenses recorded for this period.</Text>
        ) : (
          <View>
            {topExpenses.map((tx, idx) => {
              const share = Math.round((tx.amount / Math.max(1, activeTotalSpent)) * 100);
              return (
                <View
                  key={`${tx.title}-${idx}`}
                  style={[
                    styles.topExpRow,
                    idx < topExpenses.length - 1 && styles.topExpDivider,
                  ]}
                >
                  <View style={styles.topExpLeft}>
                    <View style={styles.topExpIcon}>
                      <CategoryIcon iconKey={tx.icon} size={18} color="#339AF8" />
                    </View>
                    <View style={styles.topExpCopy}>
                      <Text style={styles.topExpTitle} numberOfLines={1}>
                        {tx.title}
                      </Text>
                      <Text style={styles.topExpSub} numberOfLines={1}>
                        {tx.subtitle}
                      </Text>
                    </View>
                  </View>
                  <View style={styles.topExpRight}>
                    <Text style={styles.topExpAmount}>
                      {formatDashboardMoney(tx.amount, currency, hideBalances)}
                    </Text>
                    <Text style={styles.topExpShare}>{share}% of spend</Text>
                  </View>
                </View>
              );
            })}
          </View>
        )}
      </View>

      <MonthPickerModal
        visible={monthPickerOpen}
        allMonths={allMonths}
        selectedMonthKey={selectedMonth.key}
        currency={currency}
        hideBalances={hideBalances}
        onSelectMonth={(key) => {
          setSelectedWeekIdx(null);
          onSelectMonth(key);
        }}
        onClose={() => setMonthPickerOpen(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    paddingHorizontal: PulseSpacing.base,
    gap: PulseSpacing.base,
  },
  rootEmbedded: {
    paddingHorizontal: 0,
  },
  heroHeader: {
    marginBottom: 4,
  },
  heroLabel: {
    fontFamily: PulseFonts.medium,
    fontSize: 13,
    color: 'rgba(255,255,255,0.8)',
    marginBottom: 4,
  },
  heroSpent: {
    fontFamily: PulseFonts.bold,
    fontSize: 34,
    color: PulseColors.surface.white,
    letterSpacing: -0.9,
    fontVariant: ['tabular-nums'],
  },
  heroSubtitle: {
    fontFamily: PulseFonts.medium,
    fontSize: 12.5,
    color: PulseColors.glass.textSubtle,
    marginTop: 4,
  },
  periodTrack: {
    marginTop: 14,
    alignSelf: 'flex-start',
    flexDirection: 'row',
    gap: 4,
    backgroundColor: PulseColors.glass.surface,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.15)',
    borderRadius: PulseRadius.full,
    padding: 4,
  },
  periodBtn: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: PulseRadius.full,
  },
  periodBtnActive: {
    backgroundColor: PulseColors.surface.white,
    boxShadow: PulseShadows.segmentThumb,
  },
  periodText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 13,
    color: 'rgba(255,255,255,0.85)',
  },
  periodTextActive: {
    color: PulseColors.ink[950],
  },
  monthBar: {
    backgroundColor: PulseColors.surface.white,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 18,
    padding: 8,
    gap: 8,
    boxShadow: PulseShadows.heroCard,
    elevation: 4,
  },
  monthNavLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  monthArrowBtn: {
    width: 40,
    height: 40,
    borderRadius: 13,
    backgroundColor: PulseColors.cobalt[100],
    borderWidth: 1,
    borderColor: 'rgba(53, 106, 244, 0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthArrowBtnPressed: {
    backgroundColor: 'rgba(53, 106, 244, 0.18)',
  },
  disabledBtn: {
    backgroundColor: PulseColors.surface.subtle,
    borderColor: '#E2E8F0',
    opacity: 0.45,
  },
  monthPickerPill: {
    flex: 1,
    height: 40,
    paddingHorizontal: 14,
    borderRadius: 13,
    backgroundColor: PulseColors.surface.subtle,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  monthPickerLabel: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 13.5,
    color: PulseColors.ink[950],
  },
  livePill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: PulseRadius.full,
    backgroundColor: PulseColors.semantic.emerald50,
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.25)',
    marginLeft: 2,
  },
  liveDot: {
    width: 7,
    height: 7,
    borderRadius: PulseRadius.full,
    backgroundColor: PulseColors.semantic.emerald500,
  },
  livePillText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 12,
    color: PulseColors.semantic.emerald600,
  },
  backToCurrentBtn: {
    alignSelf: 'flex-start',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: PulseRadius.full,
    backgroundColor: PulseColors.ink[950],
    marginLeft: 4,
  },
  backToCurrentText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 12,
    color: PulseColors.surface.white,
  },
  kpiRow: {
    flexDirection: 'row',
    gap: 10,
  },
  kpiCard: {
    flex: 1,
    minWidth: 0,
    backgroundColor: PulseColors.surface.white,
    borderRadius: 20,
    padding: 14,
    borderWidth: 1,
    borderColor: '#F1F5F9',
    boxShadow: PulseShadows.heroCard,
    elevation: 5,
  },
  kpiIconRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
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
    fontSize: 12.5,
    color: PulseColors.ink[600],
  },
  kpiAmount: {
    fontFamily: PulseFonts.bold,
    fontSize: 21,
    color: PulseColors.ink[950],
    letterSpacing: -0.5,
    fontVariant: ['tabular-nums'],
  },
  kpiDetail: {
    fontFamily: PulseFonts.regular,
    fontSize: 11.5,
    color: PulseColors.ink[500],
    marginTop: 4,
    fontVariant: ['tabular-nums'],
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
  chartHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 18,
  },
  chartHeaderCopy: {
    flex: 1,
  },
  cardTitle: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 16,
    color: PulseColors.ink[950],
  },
  cardSubtitle: {
    fontFamily: PulseFonts.regular,
    fontSize: 12,
    color: PulseColors.ink[500],
    marginTop: 2,
  },
  chartBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: PulseRadius.full,
    backgroundColor: PulseColors.cobalt[100],
  },
  chartBadgeText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 12,
    color: PulseColors.cobalt[600],
  },
  barsContainer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 8,
    height: 176,
    paddingTop: 12,
  },
  barCol: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-end',
    height: '100%',
    gap: 6,
  },
  barTopVal: {
    fontFamily: PulseFonts.medium,
    fontSize: 10.5,
    color: PulseColors.ink[500],
    fontVariant: ['tabular-nums'],
  },
  barWell: {
    width: '100%',
    maxWidth: 38,
    height: 108,
    borderRadius: 12,
    backgroundColor: PulseColors.surface.subtle,
    padding: 4,
    justifyContent: 'flex-end',
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: 'transparent',
  },
  barWellActive: {
    borderColor: 'rgba(53, 106, 244, 0.30)',
  },
  barColumnFill: {
    width: '100%',
    borderRadius: 8,
  },
  barDayLabel: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 11.5,
    color: PulseColors.ink[500],
  },
  barDayActive: {
    color: PulseColors.ink[950],
  },
  barRangeLabel: {
    fontFamily: PulseFonts.regular,
    fontSize: 10,
    color: PulseColors.ink[500],
    fontVariant: ['tabular-nums'],
  },
  topExpHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  topExpBadge: {
    fontFamily: PulseFonts.medium,
    fontSize: 12,
    color: PulseColors.ink[500],
  },
  topExpRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 12,
  },
  topExpDivider: {
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(241, 245, 249, 0.8)',
  },
  topExpLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minWidth: 0,
  },
  topExpIcon: {
    width: 40,
    height: 40,
    borderRadius: PulseRadius.full,
    backgroundColor: PulseColors.cobalt[100],
    alignItems: 'center',
    justifyContent: 'center',
  },
  topExpCopy: {
    flex: 1,
    minWidth: 0,
  },
  topExpTitle: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 14,
    color: PulseColors.ink[950],
  },
  topExpSub: {
    fontFamily: PulseFonts.regular,
    fontSize: 12,
    color: PulseColors.ink[500],
    marginTop: 1,
  },
  topExpRight: {
    alignItems: 'flex-end',
  },
  topExpAmount: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 14,
    color: PulseColors.ink[950],
    fontVariant: ['tabular-nums'],
  },
  topExpShare: {
    fontFamily: PulseFonts.regular,
    fontSize: 11,
    color: PulseColors.ink[500],
    fontVariant: ['tabular-nums'],
    marginTop: 1,
  },
  emptyNote: {
    fontFamily: PulseFonts.regular,
    fontSize: 13,
    color: PulseColors.ink[500],
    textAlign: 'center',
    paddingVertical: 18,
  },
  hourlyDatePill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: PulseRadius.full,
    backgroundColor: PulseColors.surface.subtle,
    borderWidth: 1,
    borderColor: PulseColors.surface.divider,
  },
  hourlyDatePillText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 11.5,
    color: PulseColors.ink[500],
    fontVariant: ['tabular-nums'],
  },
  hourlyPeakBanner: {
    backgroundColor: PulseColors.surface.subtle,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: 'rgba(53, 106, 244, 0.14)',
  },
  hourlyPeakTagRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  hourlyPeriodTag: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: PulseRadius.full,
    backgroundColor: PulseColors.cobalt[100],
  },
  hourlyPeriodTagText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 11,
    color: PulseColors.cobalt[600],
  },
  hourlyPeakShare: {
    fontFamily: PulseFonts.medium,
    fontSize: 12,
    color: PulseColors.ink[500],
    fontVariant: ['tabular-nums'],
  },
  hourlyPeakWindow: {
    fontFamily: PulseFonts.bold,
    fontSize: 22,
    color: PulseColors.ink[950],
    letterSpacing: -0.4,
    fontVariant: ['tabular-nums'],
  },
  hourlyPeakMeta: {
    fontFamily: PulseFonts.regular,
    fontSize: 12,
    color: PulseColors.ink[500],
    marginTop: 4,
  },
  hourlyChartWrap: {
    marginTop: 16,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: PulseColors.surface.divider,
  },
  hourlyBarsRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    height: 64,
    gap: 3,
  },
  hourlyBarCol: {
    flex: 1,
    height: '100%',
    justifyContent: 'flex-end',
  },
  hourlyBarFill: {
    width: '100%',
    borderRadius: 4,
  },
  hourlyAxisRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 6,
  },
  hourlyAxisLabel: {
    fontFamily: PulseFonts.medium,
    fontSize: 10.5,
    color: PulseColors.ink[500],
    fontVariant: ['tabular-nums'],
  },
});
