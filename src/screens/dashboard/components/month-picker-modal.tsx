import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import {
  PulseColors,
  PulseFonts,
  PulseRadius,
  PulseShadows,
  PulseSpacing,
} from '@/constants/theme';
import { CurrencySymbol, MonthSeriesItem } from '@/types/dashboard';

interface MonthPickerModalProps {
  visible: boolean;
  allMonths: MonthSeriesItem[];
  selectedMonthKey: string;
  currency: CurrencySymbol;
  hideBalances: boolean;
  onSelectMonth: (monthKey: string) => void;
  onClose: () => void;
}

export function MonthPickerModal({
  visible,
  allMonths,
  selectedMonthKey,
  currency,
  hideBalances,
  onSelectMonth,
  onClose,
}: MonthPickerModalProps) {
  const currentYear = new Date().getFullYear();
  const availableYears = [currentYear - 1, currentYear];
  const initialYear =
    Number((selectedMonthKey || `${currentYear}-01`).split('-')[0]) || currentYear;
  const [pickerYear, setPickerYear] = useState<number>(initialYear);

  const yearMonths = allMonths.filter((m) => m.year === pickerYear);

  return (
    <Modal
      visible={visible}
      transparent
      statusBarTranslucent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.root}>
        <Pressable
          style={styles.backdrop}
          onPress={onClose}
          accessibilityLabel="Close month picker"
        />

        <View accessibilityViewIsModal style={styles.panel}>
          <View style={styles.header}>
            <Text style={styles.title}>Select Month</Text>

            <View style={styles.yearTabs}>
              {availableYears.map((yr) => {
                const active = yr === pickerYear;
                return (
                  <Pressable
                    key={yr}
                    onPress={() => setPickerYear(yr)}
                    style={[styles.yearBtn, active && styles.yearBtnActive]}
                  >
                    <Text style={[styles.yearText, active && styles.yearTextActive]}>{yr}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={styles.grid}>
            {yearMonths.map((m) => {
              const isSelected = m.key === selectedMonthKey;
              return (
                <Pressable
                  key={m.key}
                  onPress={() => {
                    onSelectMonth(m.key);
                    onClose();
                  }}
                  style={[
                    styles.monthCell,
                    isSelected ? styles.monthCellActive : styles.monthCellIdle,
                  ]}
                >
                  <Text
                    style={[
                      styles.monthShort,
                      isSelected ? styles.monthShortActive : styles.monthShortIdle,
                    ]}
                  >
                    {m.short}
                  </Text>
                  <Text
                    style={[
                      styles.monthAmount,
                      isSelected ? styles.monthAmountActive : styles.monthAmountIdle,
                    ]}
                  >
                    {hideBalances ? '••' : `${currency}${Math.round(m.amount)}`}
                  </Text>
                  {m.isCurrent ? (
                    <View
                      style={[
                        styles.liveDot,
                        {
                          backgroundColor: isSelected
                            ? PulseColors.semantic.emerald400
                            : PulseColors.cobalt[500],
                        },
                      ]}
                    />
                  ) : null}
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: PulseSpacing.base,
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(13, 17, 23, 0.55)',
  },
  panel: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: PulseColors.surface.white,
    borderRadius: 22,
    padding: PulseSpacing.base,
    borderWidth: 1,
    borderColor: '#F1F5F9',
    boxShadow: PulseShadows.modalPanel,
    elevation: 16,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  title: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 13.5,
    color: PulseColors.ink[950],
  },
  yearTabs: {
    flexDirection: 'row',
    gap: 4,
    backgroundColor: PulseColors.surface.subtle,
    padding: 4,
    borderRadius: PulseRadius.full,
  },
  yearBtn: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: PulseRadius.full,
  },
  yearBtnActive: {
    backgroundColor: PulseColors.surface.white,
    boxShadow: PulseShadows.segmentThumb,
  },
  yearText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 12,
    color: PulseColors.ink[500],
  },
  yearTextActive: {
    color: PulseColors.ink[950],
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  monthCell: {
    width: '23%',
    flexGrow: 1,
    paddingVertical: 10,
    paddingHorizontal: 6,
    borderRadius: 13,
    alignItems: 'center',
    position: 'relative',
  },
  monthCellActive: {
    backgroundColor: PulseColors.ink[950],
  },
  monthCellIdle: {
    backgroundColor: PulseColors.surface.subtle,
  },
  monthShort: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 12.5,
  },
  monthShortActive: {
    color: PulseColors.surface.white,
  },
  monthShortIdle: {
    color: PulseColors.ink[950],
  },
  monthAmount: {
    fontFamily: PulseFonts.regular,
    fontSize: 10.5,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  monthAmountActive: {
    color: 'rgba(255,255,255,0.75)',
  },
  monthAmountIdle: {
    color: PulseColors.ink[600],
  },
  liveDot: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 6,
    height: 6,
    borderRadius: PulseRadius.full,
  },
});

