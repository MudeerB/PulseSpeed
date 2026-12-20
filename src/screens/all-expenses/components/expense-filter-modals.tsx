import * as Haptics from 'expo-haptics';
import { useEffect } from 'react';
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
import { CheckMarkIcon } from '@/screens/dashboard/components/dashboard-icons';
import {
  ALL_EXPENSES_SORT_OPTIONS,
  ExpenseSortOption,
} from '@/utils/all-expenses';

const EASE_SHEET = Easing.bezier(0.16, 1, 0.3, 1);

function SheetShell({
  visible,
  title,
  subtitle,
  onClose,
  children,
}: {
  visible: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <Modal
      visible={visible}
      transparent
      statusBarTranslucent
      animationType="none"
      onRequestClose={onClose}
    >
      {visible ? (
        <SheetContent title={title} subtitle={subtitle} onClose={onClose}>
          {children}
        </SheetContent>
      ) : null}
    </Modal>
  );
}

function SheetContent({
  title,
  subtitle,
  onClose,
  children,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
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
          <View style={styles.headerCopy}>
            <Text style={styles.title}>{title}</Text>
            {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
          </View>
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close"
            hitSlop={6}
            style={({ pressed }) => [
              styles.closeBtn,
              pressed && styles.closeBtnPressed,
            ]}
          >
            <CloseIcon size={16} color={PulseColors.ink[600]} />
          </Pressable>
        </View>
        {children}
      </Animated.View>
    </View>
  );
}

export function ExpenseSortModal({
  visible,
  selectedSort,
  onSelect,
  onClose,
}: {
  visible: boolean;
  selectedSort: ExpenseSortOption;
  onSelect: (sort: ExpenseSortOption) => void;
  onClose: () => void;
}) {
  return (
    <SheetShell
      visible={visible}
      title="Sort Transactions"
      subtitle="Choose how settled entries are ordered"
      onClose={onClose}
    >
      <View style={styles.list}>
        {ALL_EXPENSES_SORT_OPTIONS.map((opt) => {
          const active = selectedSort === opt.id;
          return (
            <Pressable
              key={opt.id}
              accessibilityRole="radio"
              accessibilityState={{ checked: active }}
              onPress={() => {
                if (Platform.OS !== 'web') {
                  Haptics.selectionAsync().catch(() => {});
                }
                onSelect(opt.id);
                onClose();
              }}
              style={({ pressed }) => [
                styles.optionRow,
                active && styles.optionRowActive,
                pressed && styles.optionRowPressed,
              ]}
            >
              <View style={styles.optionCopy}>
                <Text style={[styles.optionTitle, active && styles.optionTitleActive]}>
                  {opt.label}
                </Text>
                <Text style={styles.optionDesc}>{opt.description}</Text>
              </View>
              <View style={[styles.radioCircle, active && styles.radioCircleActive]}>
                {active ? <CheckMarkIcon size={12} color="#FFFFFF" /> : null}
              </View>
            </Pressable>
          );
        })}
      </View>
    </SheetShell>
  );
}

export function ExpenseCategoryModal({
  visible,
  selectedCategory,
  categoryNames,
  onSelect,
  onClose,
}: {
  visible: boolean;
  selectedCategory: string;
  categoryNames: string[];
  onSelect: (category: string) => void;
  onClose: () => void;
}) {
  const options = ['all', ...categoryNames];

  return (
    <SheetShell
      visible={visible}
      title="Filter by Category"
      subtitle="Includes custom and imported categories"
      onClose={onClose}
    >
      <ScrollView
        style={styles.catScroll}
        contentContainerStyle={styles.list}
        showsVerticalScrollIndicator={false}
      >
        {options.map((cat) => {
          const active = selectedCategory.toLowerCase() === cat.toLowerCase();
          const label = cat === 'all' ? 'All Categories' : cat;
          return (
            <Pressable
              key={cat}
              accessibilityRole="radio"
              accessibilityState={{ checked: active }}
              onPress={() => {
                if (Platform.OS !== 'web') {
                  Haptics.selectionAsync().catch(() => {});
                }
                onSelect(cat);
                onClose();
              }}
              style={({ pressed }) => [
                styles.optionRow,
                active && styles.optionRowActive,
                pressed && styles.optionRowPressed,
              ]}
            >
              <Text style={[styles.optionTitle, active && styles.optionTitleActive]}>
                {label}
              </Text>
              <View style={[styles.radioCircle, active && styles.radioCircleActive]}>
                {active ? <CheckMarkIcon size={12} color="#FFFFFF" /> : null}
              </View>
            </Pressable>
          );
        })}
      </ScrollView>
    </SheetShell>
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
  headerCopy: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontFamily: PulseFonts.bold,
    fontSize: 18,
    color: PulseColors.ink[950],
  },
  subtitle: {
    fontFamily: PulseFonts.regular,
    fontSize: 12,
    color: PulseColors.ink[600],
    marginTop: 2,
  },
  closeBtn: {
    width: 40,
    height: 40,
    borderRadius: PulseRadius.full,
    backgroundColor: PulseColors.surface.subtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeBtnPressed: {
    backgroundColor: '#E2E8F0',
  },
  catScroll: {
    maxHeight: 360,
  },
  list: {
    gap: 8,
  },
  optionRow: {
    minHeight: 50,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: PulseRadius.input,
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    backgroundColor: PulseColors.surface.white,
  },
  optionRowActive: {
    borderColor: PulseColors.cobalt[600],
    backgroundColor: PulseColors.cobalt[100],
  },
  optionRowPressed: {
    transform: [{ scale: 0.99 }],
  },
  optionCopy: {
    flex: 1,
    gap: 2,
  },
  optionTitle: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 14,
    color: PulseColors.ink[950],
  },
  optionTitleActive: {
    color: PulseColors.cobalt[600],
  },
  optionDesc: {
    fontFamily: PulseFonts.regular,
    fontSize: 12,
    color: PulseColors.ink[600],
  },
  radioCircle: {
    width: 22,
    height: 22,
    borderRadius: PulseRadius.full,
    borderWidth: 2,
    borderColor: '#CBD5E1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioCircleActive: {
    borderColor: PulseColors.cobalt[600],
    backgroundColor: PulseColors.cobalt[600],
  },
});

