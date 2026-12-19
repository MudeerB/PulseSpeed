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
  ChevronLeftIcon,
  ChevronRightIcon,
} from '@/screens/dashboard/components/dashboard-icons';
import {
  buildMonthCalendarGrid,
  formatShortCalendarDate,
  getTodayIsoDateLocal,
  MONTH_NAMES_FULL,
  normalizeIsoDateRange,
} from '@/utils/dashboard-ledger';

export interface CalendarQuickPreset {
  label: string;
  date?: string;
  range?: { startDate: string; endDate: string };
}

interface CalendarSheetModalProps {
  visible: boolean;
  mode: 'single' | 'range';
  title?: string;
  initialDate?: string | null;
  initialStartDate?: string | null;
  initialEndDate?: string | null;
  quickPresets?: CalendarQuickPreset[];
  onConfirmSingle?: (isoDate: string) => void;
  onConfirmRange?: (range: { startDate: string | null; endDate: string | null }) => void;
  onClose: () => void;
}

const EASE_SHEET = Easing.bezier(0.16, 1, 0.3, 1);
const WEEKDAY_HEADERS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

function parseMonthAnchor(isoDate: string): { year: number; monthIdx: number } {
  const [y, m] = isoDate.split('-').map(Number);
  const now = new Date();
  return {
    year: y && y >= 1970 ? y : now.getFullYear(),
    monthIdx: m && m >= 1 && m <= 12 ? m - 1 : now.getMonth(),
  };
}

function CalendarSheetContent({
  mode,
  title,
  initialDate,
  initialStartDate,
  initialEndDate,
  quickPresets,
  onConfirmSingle,
  onConfirmRange,
  onClose,
}: Omit<CalendarSheetModalProps, 'visible'>) {
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const todayIso = getTodayIsoDateLocal();

  const anchorIso =
    mode === 'single'
      ? initialDate || todayIso
      : initialStartDate || initialEndDate || todayIso;
  const anchor = parseMonthAnchor(anchorIso);

  const [viewYear, setViewYear] = useState(anchor.year);
  const [viewMonthIdx, setViewMonthIdx] = useState(anchor.monthIdx);

  const [selectedSingle, setSelectedSingle] = useState<string>(initialDate || todayIso);
  const [rangeStart, setRangeStart] = useState<string | null>(initialStartDate ?? null);
  const [rangeEnd, setRangeEnd] = useState<string | null>(initialEndDate ?? null);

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

  const stepMonth = (delta: number) => {
    const next = new Date(viewYear, viewMonthIdx + delta, 1);
    setViewYear(next.getFullYear());
    setViewMonthIdx(next.getMonth());
  };

  const jumpToMonthOf = (iso: string) => {
    const parsed = parseMonthAnchor(iso);
    setViewYear(parsed.year);
    setViewMonthIdx(parsed.monthIdx);
  };

  const handleDayPress = (isoDate: string, inCurrentMonth: boolean) => {
    if (!inCurrentMonth) {
      jumpToMonthOf(isoDate);
    }
    if (mode === 'single') {
      setSelectedSingle(isoDate);
      return;
    }

    if (!rangeStart || (rangeStart && rangeEnd)) {
      setRangeStart(isoDate);
      setRangeEnd(null);
      return;
    }

    const normalized = normalizeIsoDateRange(rangeStart, isoDate);
    setRangeStart(normalized.startDate);
    setRangeEnd(normalized.endDate);
  };

  const handleConfirm = () => {
    if (mode === 'single') {
      onConfirmSingle?.(selectedSingle);
    } else {
      onConfirmRange?.({
        startDate: rangeStart,
        endDate: rangeEnd ?? rangeStart,
      });
    }
    onClose();
  };

  const cells = buildMonthCalendarGrid(viewYear, viewMonthIdx);
  const rows: typeof cells[] = [];
  for (let i = 0; i < cells.length; i += 7) {
    rows.push(cells.slice(i, i + 7));
  }

  const normalizedRange =
    rangeStart && rangeEnd ? normalizeIsoDateRange(rangeStart, rangeEnd) : null;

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
        <View style={styles.header}>
          <Text style={styles.title}>
            {title ?? (mode === 'single' ? 'Select Date' : 'Select Date Range')}
          </Text>
          <Pressable
            onPress={onClose}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel="Close calendar"
            style={({ pressed }) => [styles.closeBtn, pressed && styles.closeBtnPressed]}
          >
            <CloseIcon size={18} color={PulseColors.ink[500]} />
          </Pressable>
        </View>

        {/* Active Selection Banner */}
        {mode === 'range' ? (
          <View style={styles.rangeSummaryRow}>
            <View style={styles.rangeSummaryBox}>
              <Text style={styles.rangeSummaryLabel}>From</Text>
              <Text style={styles.rangeSummaryValue}>
                {rangeStart ? formatShortCalendarDate(rangeStart) : 'Pick start'}
              </Text>
            </View>
            <View style={styles.rangeSummaryBox}>
              <Text style={styles.rangeSummaryLabel}>To</Text>
              <Text style={styles.rangeSummaryValue}>
                {rangeEnd
                  ? formatShortCalendarDate(rangeEnd)
                  : rangeStart
                    ? 'Tap end date'
                    : 'Pick end'}
              </Text>
            </View>
            {rangeStart || rangeEnd ? (
              <Pressable
                onPress={() => {
                  setRangeStart(null);
                  setRangeEnd(null);
                }}
                style={styles.clearRangeBtn}
              >
                <Text style={styles.clearRangeText}>Clear</Text>
              </Pressable>
            ) : null}
          </View>
        ) : (
          <View style={styles.singleSummaryPill}>
            <Text style={styles.singleSummaryText}>
              Selected: {formatShortCalendarDate(selectedSingle)}
            </Text>
          </View>
        )}

        {/* Quick Presets */}
        {quickPresets && quickPresets.length > 0 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.presetsStrip}
          >
            {quickPresets.map((preset) => (
              <Pressable
                key={preset.label}
                onPress={() => {
                  if (mode === 'single' && preset.date) {
                    setSelectedSingle(preset.date);
                    jumpToMonthOf(preset.date);
                  } else if (mode === 'range' && preset.range) {
                    setRangeStart(preset.range.startDate);
                    setRangeEnd(preset.range.endDate);
                    jumpToMonthOf(preset.range.startDate);
                  }
                }}
                style={({ pressed }) => [styles.presetChip, pressed && styles.presetChipPressed]}
              >
                <Text style={styles.presetChipText}>{preset.label}</Text>
              </Pressable>
            ))}
          </ScrollView>
        ) : null}

        {/* Month Navigation Header */}
        <View style={styles.monthHeader}>
          <Pressable
            onPress={() => stepMonth(-1)}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel="Previous calendar month"
            style={({ pressed }) => [styles.navArrowBtn, pressed && styles.navArrowPressed]}
          >
            <ChevronLeftIcon size={16} color={PulseColors.cobalt[600]} />
          </Pressable>

          <Text style={styles.monthTitle}>
            {MONTH_NAMES_FULL[viewMonthIdx]} {viewYear}
          </Text>

          <Pressable
            onPress={() => stepMonth(1)}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel="Next calendar month"
            style={({ pressed }) => [styles.navArrowBtn, pressed && styles.navArrowPressed]}
          >
            <ChevronRightIcon size={16} color={PulseColors.cobalt[600]} />
          </Pressable>
        </View>

        {/* Weekday Headers */}
        <View style={styles.weekHeaderRow}>
          {WEEKDAY_HEADERS.map((day) => (
            <Text key={day} style={styles.weekHeaderText}>
              {day}
            </Text>
          ))}
        </View>

        {/* Calendar Matrix */}
        <View style={styles.gridWrap}>
          {rows.map((week, rIdx) => (
            <View key={rIdx} style={styles.gridRow}>
              {week.map((cell) => {
                const isToday = cell.isoDate === todayIso;
                const isSelectedEdge =
                  mode === 'single'
                    ? cell.isoDate === selectedSingle
                    : cell.isoDate === rangeStart || cell.isoDate === rangeEnd;
                const isInRangeMid =
                  mode === 'range' &&
                  normalizedRange !== null &&
                  cell.isoDate > normalizedRange.startDate &&
                  cell.isoDate < normalizedRange.endDate;

                return (
                  <Pressable
                    key={cell.isoDate}
                    onPress={() => handleDayPress(cell.isoDate, cell.inCurrentMonth)}
                    accessibilityRole="button"
                    accessibilityLabel={cell.isoDate}
                    style={[
                      styles.dayCell,
                      isInRangeMid && styles.dayCellInRange,
                      isSelectedEdge && styles.dayCellSelected,
                      !isSelectedEdge && isToday && styles.dayCellToday,
                    ]}
                  >
                    <Text
                      style={[
                        styles.dayText,
                        !cell.inCurrentMonth && styles.dayTextOutside,
                        isInRangeMid && styles.dayTextInRange,
                        isSelectedEdge && styles.dayTextSelected,
                      ]}
                    >
                      {cell.day}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          ))}
        </View>

        {/* Confirm CTA */}
        <Pressable
          onPress={handleConfirm}
          accessibilityRole="button"
          style={({ pressed }) => [styles.confirmBtn, pressed && styles.confirmBtnPressed]}
        >
          <Text style={styles.confirmBtnText}>
            {mode === 'single' ? 'Confirm Date' : 'Apply Date Range'}
          </Text>
        </Pressable>
      </Animated.View>
    </View>
  );
}

export function CalendarSheetModal(props: CalendarSheetModalProps) {
  return (
    <Modal
      visible={props.visible}
      transparent
      statusBarTranslucent
      animationType="none"
      onRequestClose={props.onClose}
    >
      {props.visible ? <CalendarSheetContent {...props} /> : null}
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
    alignSelf: 'center',
    backgroundColor: PulseColors.surface.white,
    borderTopLeftRadius: PulseRadius.sheetTop,
    borderTopRightRadius: PulseRadius.sheetTop,
    paddingHorizontal: PulseSpacing.lg,
    paddingTop: PulseSpacing.lg,
    boxShadow: PulseShadows.modalPanel,
    elevation: 22,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  title: {
    fontFamily: PulseFonts.bold,
    fontSize: 17,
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
  singleSummaryPill: {
    alignSelf: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: PulseRadius.full,
    backgroundColor: PulseColors.cobalt[100],
    marginBottom: 10,
  },
  singleSummaryText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 12.5,
    color: PulseColors.cobalt[600],
    fontVariant: ['tabular-nums'],
  },
  rangeSummaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
  },
  rangeSummaryBox: {
    flex: 1,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 12,
    backgroundColor: PulseColors.surface.subtle,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  rangeSummaryLabel: {
    fontFamily: PulseFonts.medium,
    fontSize: 10.5,
    color: PulseColors.ink[600],
  },
  rangeSummaryValue: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 12.5,
    color: PulseColors.ink[950],
    marginTop: 1,
    fontVariant: ['tabular-nums'],
  },
  clearRangeBtn: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: '#FFF1F2',
  },
  clearRangeText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 12,
    color: PulseColors.semantic.rose600,
  },
  presetsStrip: {
    gap: 8,
    paddingBottom: 12,
  },
  presetChip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: PulseRadius.full,
    backgroundColor: PulseColors.surface.subtle,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  presetChipPressed: {
    backgroundColor: PulseColors.cobalt[100],
  },
  presetChipText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 11.5,
    color: PulseColors.ink[500],
  },
  monthHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  navArrowBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: PulseColors.cobalt[100],
    alignItems: 'center',
    justifyContent: 'center',
  },
  navArrowPressed: {
    backgroundColor: '#DBEAFE',
  },
  monthTitle: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 15,
    color: PulseColors.ink[950],
  },
  weekHeaderRow: {
    flexDirection: 'row',
    marginBottom: 6,
  },
  weekHeaderText: {
    flex: 1,
    textAlign: 'center',
    fontFamily: PulseFonts.semiBold,
    fontSize: 11,
    color: PulseColors.ink[500],
  },
  gridWrap: {
    gap: 4,
    marginBottom: 14,
  },
  gridRow: {
    flexDirection: 'row',
    gap: 4,
  },
  dayCell: {
    flex: 1,
    height: 38,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'transparent',
  },
  dayCellToday: {
    borderColor: PulseColors.cobalt[400],
    backgroundColor: 'rgba(92, 152, 250, 0.08)',
  },
  dayCellInRange: {
    backgroundColor: PulseColors.cobalt[100],
  },
  dayCellSelected: {
    backgroundColor: PulseColors.cobalt[600],
  },
  dayText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 13,
    color: PulseColors.ink[950],
    fontVariant: ['tabular-nums'],
  },
  dayTextOutside: {
    color: '#CBD5E1',
  },
  dayTextInRange: {
    color: PulseColors.cobalt[600],
  },
  dayTextSelected: {
    color: PulseColors.surface.white,
  },
  confirmBtn: {
    minHeight: 46,
    borderRadius: PulseRadius.input,
    backgroundColor: PulseColors.cobalt[600],
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmBtnPressed: {
    backgroundColor: PulseColors.cobalt[500],
  },
  confirmBtnText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 14,
    color: PulseColors.surface.white,
  },
});

