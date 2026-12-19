import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import {
  Modal,
  Platform,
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
import { CalendarSheetModal } from '@/screens/dashboard/components/calendar-sheet-modal';
import {
  CalendarIcon,
  CheckMarkIcon,
} from '@/screens/dashboard/components/dashboard-icons';
import {
  addDaysToIsoDate,
  BillService,
  getTodayIsoDate,
} from '@/services/bill-service';
import {
  BillDatePreset,
  BillSortOption,
  BillStatusFilter,
  CategoryName,
  CategoryRecord,
} from '@/types/dashboard';
import {
  EXPENSE_CATEGORIES,
  formatShortCalendarDate,
  getMonthDateRange,
  getWeekDateRange,
} from '@/utils/dashboard-ledger';

export type BillCategoryFilter = 'all' | Exclude<CategoryName, 'Income'>;

export const BILL_STATUS_OPTIONS: { id: BillStatusFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'due', label: 'Due' },
  { id: 'overdue', label: 'Overdue' },
  { id: 'paid', label: 'Paid' },
];

export const BILL_SORT_OPTIONS: {
  id: BillSortOption;
  label: string;
  shortLabel: string;
  description: string;
}[] = [
  {
    id: 'due_asc',
    label: 'Due Date · Soonest First',
    shortLabel: 'Due Soonest',
    description: 'Overdue and upcoming due bills appear at the top',
  },
  {
    id: 'due_desc',
    label: 'Due Date · Latest First',
    shortLabel: 'Due Latest',
    description: 'Farthest scheduled bills appear first',
  },
  {
    id: 'amount_desc',
    label: 'Amount · Highest to Lowest',
    shortLabel: 'Highest Amount',
    description: 'Largest bills prioritized at the top',
  },
  {
    id: 'amount_asc',
    label: 'Amount · Lowest to Highest',
    shortLabel: 'Lowest Amount',
    description: 'Smallest bills prioritized first',
  },
  {
    id: 'title_asc',
    label: 'Title · A to Z',
    shortLabel: 'Name A–Z',
    description: 'Alphabetical order by bill name',
  },
];

export const BILL_DATE_PRESETS: { id: BillDatePreset; label: string }[] = [
  { id: 'all', label: 'All Dates' },
  { id: 'this_week', label: 'This Week' },
  { id: 'this_month', label: 'This Month' },
  { id: 'next_30', label: 'Next 30 Days' },
  { id: 'custom', label: 'Custom Range' },
];

export function resolveBillDateBounds(
  datePreset: BillDatePreset,
  customStart: string | null,
  customEnd: string | null
): {
  startDate: string | null;
  endDate: string | null;
  label: string;
  chipLabel: string;
} {
  const now = new Date();
  const todayIso = getTodayIsoDate();

  if (datePreset === 'this_week') {
    const wk = getWeekDateRange();
    return {
      startDate: wk.startDate,
      endDate: wk.endDate,
      label: wk.label,
      chipLabel: 'This Week',
    };
  }
  if (datePreset === 'this_month') {
    const mo = getMonthDateRange(now.getFullYear(), now.getMonth());
    return {
      startDate: mo.startDate,
      endDate: mo.endDate,
      label: mo.label,
      chipLabel: 'This Month',
    };
  }
  if (datePreset === 'next_30') {
    return {
      startDate: todayIso,
      endDate: addDaysToIsoDate(todayIso, 30),
      label: 'Next 30 days',
      chipLabel: 'Next 30d',
    };
  }
  if (datePreset === 'custom') {
    const label =
      customStart && customEnd
        ? `${formatShortCalendarDate(customStart)} – ${formatShortCalendarDate(customEnd)}`
        : customStart
          ? `From ${formatShortCalendarDate(customStart)}`
          : customEnd
            ? `Until ${formatShortCalendarDate(customEnd)}`
            : 'Custom Range';
    return {
      startDate: customStart,
      endDate: customEnd,
      label,
      chipLabel: label,
    };
  }
  return {
    startDate: null,
    endDate: null,
    label: 'All scheduled dates',
    chipLabel: 'All Dates',
  };
}

const EASE_SHEET = Easing.bezier(0.16, 1, 0.3, 1);

interface BillSortSheetProps {
  visible: boolean;
  sortBy: BillSortOption;
  onSelectSort: (nextSort: BillSortOption) => void;
  onClose: () => void;
}

function BillSortSheetContent({
  sortBy,
  onSelectSort,
  onClose,
}: Omit<BillSortSheetProps, 'visible'>) {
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
          <View>
            <Text style={styles.title}>Sort Bills</Text>
            <Text style={styles.subtitle}>Choose how your bills are ordered</Text>
          </View>
          <Pressable
            onPress={onClose}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel="Close sort options"
            style={({ pressed }) => [styles.closeBtn, pressed && styles.closeBtnPressed]}
          >
            <CloseIcon size={18} color={PulseColors.ink[500]} />
          </Pressable>
        </View>

        <View style={styles.sortList}>
          {BILL_SORT_OPTIONS.map((opt) => {
            const active = sortBy === opt.id;
            return (
              <Pressable
                key={opt.id}
                onPress={() => {
                  if (Platform.OS !== 'web') {
                    Haptics.selectionAsync().catch(() => {});
                  }
                  onSelectSort(opt.id);
                  onClose();
                }}
                accessibilityRole="radio"
                accessibilityState={{ checked: active }}
                style={({ pressed }) => [
                  styles.sortRow,
                  active && styles.sortRowActive,
                  pressed && styles.sortRowPressed,
                ]}
              >
                <View style={styles.sortCopy}>
                  <Text
                    style={[
                      styles.sortLabel,
                      active && styles.sortLabelActive,
                    ]}
                  >
                    {opt.label}
                  </Text>
                  <Text style={styles.sortDesc}>{opt.description}</Text>
                </View>

                <View style={[styles.radioOuter, active && styles.radioOuterActive]}>
                  {active ? (
                    <CheckMarkIcon size={13} color={PulseColors.surface.white} />
                  ) : null}
                </View>
              </Pressable>
            );
          })}
        </View>
      </Animated.View>
    </View>
  );
}

export function BillSortSheetModal(props: BillSortSheetProps) {
  return (
    <Modal
      visible={props.visible}
      transparent
      statusBarTranslucent
      animationType="none"
      onRequestClose={props.onClose}
    >
      {props.visible ? <BillSortSheetContent {...props} /> : null}
    </Modal>
  );
}

interface BillFilterSheetProps {
  visible: boolean;
  userId: string | null;
  categories?: CategoryRecord[];
  statusFilter: BillStatusFilter;
  searchQuery: string;
  sortBy: BillSortOption;
  categoryFilter: BillCategoryFilter;
  datePreset: BillDatePreset;
  customStart: string | null;
  customEnd: string | null;
  onApply: (next: {
    statusFilter: BillStatusFilter;
    categoryFilter: BillCategoryFilter;
    datePreset: BillDatePreset;
    customStart: string | null;
    customEnd: string | null;
  }) => void;
  onClose: () => void;
}

function BillFilterSheetContent({
  userId,
  categories = [],
  statusFilter,
  searchQuery,
  sortBy,
  categoryFilter,
  datePreset,
  customStart,
  customEnd,
  onApply,
  onClose,
}: Omit<BillFilterSheetProps, 'visible'>) {
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();

  const now = new Date();
  const currentMonthRange = getMonthDateRange(now.getFullYear(), now.getMonth());
  const todayIso = getTodayIsoDate();

  const [draftStatus, setDraftStatus] = useState<BillStatusFilter>(statusFilter);
  const [draftCategory, setDraftCategory] = useState<BillCategoryFilter>(categoryFilter);
  const [draftPreset, setDraftPreset] = useState<BillDatePreset>(datePreset);
  const [draftCustomStart, setDraftCustomStart] = useState<string | null>(
    customStart ?? currentMonthRange.startDate
  );
  const [draftCustomEnd, setDraftCustomEnd] = useState<string | null>(
    customEnd ?? currentMonthRange.endDate
  );
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [previewCount, setPreviewCount] = useState<number | null>(null);

  const backdropOpacity = useSharedValue(0);
  const panelTranslateY = useSharedValue(22);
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

  const draftBounds = resolveBillDateBounds(
    draftPreset,
    draftCustomStart,
    draftCustomEnd
  );

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;

    const loadPreviewCount = async () => {
      try {
        const res = await BillService.queryBillsPaginated(userId, {
          status: draftStatus,
          category: draftCategory,
          searchQuery,
          startDate: draftBounds.startDate,
          endDate: draftBounds.endDate,
          sortBy,
          page: 1,
          pageSize: 7,
        });
        if (!cancelled) {
          setPreviewCount(res.totalCount);
        }
      } catch {
        // Ignore transient preview error
      }
    };

    void loadPreviewCount();
    return () => {
      cancelled = true;
    };
  }, [
    userId,
    draftStatus,
    draftCategory,
    draftBounds.startDate,
    draftBounds.endDate,
    searchQuery,
    sortBy,
  ]);

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: backdropOpacity.get(),
  }));

  const panelStyle = useAnimatedStyle(() => ({
    opacity: panelOpacity.get(),
    transform: [{ translateY: panelTranslateY.get() }],
  }));

  const hasDraftChanges =
    draftStatus !== 'all' || draftCategory !== 'all' || draftPreset !== 'all';

  const handleResetDraft = () => {
    setDraftStatus('all');
    setDraftCategory('all');
    setDraftPreset('all');
  };

  const handleApply = () => {
    if (Platform.OS !== 'web') {
      Haptics.selectionAsync().catch(() => {});
    }
    onApply({
      statusFilter: draftStatus,
      categoryFilter: draftCategory,
      datePreset: draftPreset,
      customStart: draftPreset === 'custom' ? draftCustomStart : customStart,
      customEnd: draftPreset === 'custom' ? draftCustomEnd : customEnd,
    });
    onClose();
  };

  const ctaLabel =
    previewCount === null
      ? 'Apply Filters'
      : previewCount === 0
        ? 'Show 0 Bills'
        : `Show ${previewCount} ${previewCount === 1 ? 'Bill' : 'Bills'}`;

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
          <View>
            <Text style={styles.title}>Filter Bills</Text>
            <Text style={styles.subtitle}>Narrow down by status, category, or due date</Text>
          </View>
          <View style={styles.headerRight}>
            {hasDraftChanges ? (
              <Pressable
                onPress={handleResetDraft}
                hitSlop={8}
                accessibilityRole="button"
                style={styles.resetPill}
              >
                <Text style={styles.resetPillText}>Reset</Text>
              </Pressable>
            ) : null}
            <Pressable
              onPress={onClose}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel="Close filter modal"
              style={({ pressed }) => [styles.closeBtn, pressed && styles.closeBtnPressed]}
            >
              <CloseIcon size={18} color={PulseColors.ink[500]} />
            </Pressable>
          </View>
        </View>

        <ScrollView
          showsVerticalScrollIndicator={false}
          style={styles.scrollBody}
          contentContainerStyle={styles.scrollContent}
        >
          {/* Status */}
          <View style={styles.section}>
            <Text style={styles.sectionLabel}>Status</Text>
            <View style={styles.chipGrid}>
              {BILL_STATUS_OPTIONS.map((opt) => {
                const active = draftStatus === opt.id;
                return (
                  <Pressable
                    key={opt.id}
                    onPress={() => setDraftStatus(opt.id)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    style={[styles.chip, active && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {/* Category */}
          <View style={styles.section}>
            <Text style={styles.sectionLabel}>Category</Text>
            <View style={styles.chipGrid}>
              <Pressable
                onPress={() => setDraftCategory('all')}
                accessibilityRole="button"
                accessibilityState={{ selected: draftCategory === 'all' }}
                style={[styles.chip, draftCategory === 'all' && styles.chipActive]}
              >
                <Text
                  style={[
                    styles.chipText,
                    draftCategory === 'all' && styles.chipTextActive,
                  ]}
                >
                  All Categories
                </Text>
              </Pressable>

              {(categories.length > 0
                ? categories.map((c) => c.name)
                : EXPENSE_CATEGORIES
              ).map((cat) => {
                const active = draftCategory === cat;
                return (
                  <Pressable
                    key={cat}
                    onPress={() => setDraftCategory(cat)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    style={[styles.chip, active && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>
                      {cat}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {/* Due Date Range */}
          <View style={styles.section}>
            <View style={styles.sectionTitleRow}>
              <Text style={styles.sectionLabel}>Due Date Range</Text>
              <Text style={styles.rangeHintText}>{draftBounds.label}</Text>
            </View>
            <View style={styles.chipGrid}>
              {BILL_DATE_PRESETS.map((preset) => {
                const active = draftPreset === preset.id;
                return (
                  <Pressable
                    key={preset.id}
                    onPress={() => {
                      setDraftPreset(preset.id);
                      if (preset.id === 'custom') {
                        setCalendarOpen(true);
                      }
                    }}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    style={[styles.chip, active && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>
                      {preset.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {draftPreset === 'custom' ? (
              <Pressable
                onPress={() => setCalendarOpen(true)}
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.customRangeCard,
                  pressed && styles.customRangeCardPressed,
                ]}
              >
                <View style={styles.customRangeCol}>
                  <Text style={styles.customRangeCaption}>From</Text>
                  <Text style={styles.customRangeValue}>
                    {draftCustomStart
                      ? formatShortCalendarDate(draftCustomStart)
                      : 'Any start'}
                  </Text>
                </View>
                <View style={styles.customRangeCol}>
                  <Text style={styles.customRangeCaption}>To</Text>
                  <Text style={styles.customRangeValue}>
                    {draftCustomEnd ? formatShortCalendarDate(draftCustomEnd) : 'Any end'}
                  </Text>
                </View>
                <View style={styles.pickRangePill}>
                  <CalendarIcon size={13} color={PulseColors.cobalt[600]} />
                  <Text style={styles.pickRangeText}>Change</Text>
                </View>
              </Pressable>
            ) : null}
          </View>
        </ScrollView>

        {/* Sticky Thumb-Zone Footer */}
        <View style={styles.footer}>
          {previewCount === 0 && hasDraftChanges ? (
            <Pressable
              onPress={handleResetDraft}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.secondaryFooterBtn,
                pressed && styles.secondaryFooterBtnPressed,
              ]}
            >
              <Text style={styles.secondaryFooterText}>Clear Filters</Text>
            </Pressable>
          ) : null}

          <Pressable
            onPress={handleApply}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.applyBtn,
              pressed && styles.applyBtnPressed,
            ]}
          >
            <Text style={styles.applyBtnText}>{ctaLabel}</Text>
          </Pressable>
        </View>
      </Animated.View>

      <CalendarSheetModal
        visible={calendarOpen}
        mode="range"
        title="Filter Bills by Due Date"
        initialStartDate={draftCustomStart}
        initialEndDate={draftCustomEnd}
        quickPresets={[
          {
            label: 'This Week',
            range: {
              startDate: getWeekDateRange().startDate,
              endDate: getWeekDateRange().endDate,
            },
          },
          {
            label: 'This Month',
            range: {
              startDate: currentMonthRange.startDate,
              endDate: currentMonthRange.endDate,
            },
          },
          {
            label: 'Next 30d',
            range: {
              startDate: todayIso,
              endDate: addDaysToIsoDate(todayIso, 30),
            },
          },
        ]}
        onConfirmRange={({ startDate, endDate }) => {
          setDraftCustomStart(startDate);
          setDraftCustomEnd(endDate);
        }}
        onClose={() => setCalendarOpen(false)}
      />
    </View>
  );
}

export function BillFilterSheetModal(props: BillFilterSheetProps) {
  return (
    <Modal
      visible={props.visible}
      transparent
      statusBarTranslucent
      animationType="none"
      onRequestClose={props.onClose}
    >
      {props.visible ? <BillFilterSheetContent {...props} /> : null}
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
    maxHeight: '86%',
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
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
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
  resetPill: {
    minHeight: 44,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: PulseRadius.full,
    backgroundColor: '#FFF1F2',
    justifyContent: 'center',
  },
  resetPillText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 12,
    color: PulseColors.semantic.rose600,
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
  sortList: {
    gap: 8,
    paddingBottom: 6,
  },
  sortRow: {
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
  sortRowActive: {
    backgroundColor: PulseColors.cobalt[100],
    borderColor: PulseColors.cobalt[500],
  },
  sortRowPressed: {
    opacity: 0.85,
  },
  sortCopy: {
    flex: 1,
    minWidth: 0,
  },
  sortLabel: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 13.5,
    color: PulseColors.ink[950],
  },
  sortLabelActive: {
    color: PulseColors.cobalt[600],
  },
  sortDesc: {
    fontFamily: PulseFonts.regular,
    fontSize: 11.5,
    color: PulseColors.ink[500],
    marginTop: 2,
  },
  radioOuter: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: '#CBD5E1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioOuterActive: {
    backgroundColor: PulseColors.cobalt[600],
    borderColor: PulseColors.cobalt[600],
  },
  scrollBody: {
    flexGrow: 0,
  },
  scrollContent: {
    gap: 18,
    paddingBottom: 14,
  },
  section: {
    gap: 8,
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  sectionLabel: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 12,
    color: PulseColors.ink[500],
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  rangeHintText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 11.5,
    color: PulseColors.cobalt[600],
    fontVariant: ['tabular-nums'],
  },
  chipGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    minHeight: 44,
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: PulseRadius.full,
    backgroundColor: PulseColors.surface.subtle,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    justifyContent: 'center',
  },
  chipActive: {
    backgroundColor: PulseColors.ink[950],
    borderColor: PulseColors.ink[950],
  },
  chipText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 12.5,
    color: PulseColors.ink[600],
  },
  chipTextActive: {
    color: PulseColors.surface.white,
  },
  customRangeCard: {
    marginTop: 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 14,
    backgroundColor: PulseColors.surface.subtle,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  customRangeCardPressed: {
    backgroundColor: '#E2E8F0',
  },
  customRangeCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  customRangeCaption: {
    fontFamily: PulseFonts.medium,
    fontSize: 10.5,
    color: PulseColors.ink[600],
  },
  customRangeValue: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 12.5,
    color: PulseColors.ink[950],
    fontVariant: ['tabular-nums'],
  },
  pickRangePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: PulseColors.cobalt[100],
  },
  pickRangeText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 12,
    color: PulseColors.cobalt[600],
  },
  footer: {
    flexDirection: 'row',
    gap: 10,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: PulseColors.surface.divider,
  },
  secondaryFooterBtn: {
    minHeight: 46,
    paddingHorizontal: 16,
    borderRadius: PulseRadius.input,
    backgroundColor: PulseColors.surface.subtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryFooterBtnPressed: {
    backgroundColor: '#E2E8F0',
  },
  secondaryFooterText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 13.5,
    color: PulseColors.ink[900],
  },
  applyBtn: {
    flex: 1,
    minHeight: 46,
    borderRadius: PulseRadius.input,
    backgroundColor: PulseColors.cobalt[600],
    alignItems: 'center',
    justifyContent: 'center',
  },
  applyBtnPressed: {
    backgroundColor: PulseColors.cobalt[500],
  },
  applyBtnText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 14,
    color: PulseColors.surface.white,
    fontVariant: ['tabular-nums'],
  },
});

