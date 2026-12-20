import { ComponentRef, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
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
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { CloseIcon } from '@/screens/auth/components/auth-icons';
import {
  CategoryIcon,
  SearchIcon,
} from '@/screens/dashboard/components/dashboard-icons';
import { LedgerService } from '@/services/ledger-service';
import {
  CurrencySymbol,
  DashboardTransaction,
  UnifiedSearchResult,
} from '@/types/dashboard';
import { formatDashboardMoney } from '@/utils/dashboard-ledger';

type SearchScope = 'all' | 'expense' | 'bill' | 'income';

interface UnifiedSearchModalProps {
  visible: boolean;
  userId: string | null;
  currency: CurrencySymbol;
  hideBalances: boolean;
  onClose: () => void;
  onSelectResult: (tx: DashboardTransaction) => void;
}

const EASE_SHEET = Easing.bezier(0.16, 1, 0.3, 1);

function UnifiedSearchSheet({
  userId,
  currency,
  hideBalances,
  onClose,
  onSelectResult,
}: Omit<UnifiedSearchModalProps, 'visible'>) {
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);

  const [query, setQuery] = useState('');
  const debouncedQuery = useDebouncedValue(query, 220);
  const effectiveQuery = query.trim() === '' ? '' : debouncedQuery;
  const [scope, setScope] = useState<SearchScope>('all');
  const [results, setResults] = useState<UnifiedSearchResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);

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
    const timer = setTimeout(() => inputRef.current?.focus(), 100);
    return () => clearTimeout(timer);
  }, [backdropOpacity, panelOpacity, panelTranslateY, reducedMotion]);

  const handleQueryChange = (nextQuery: string) => {
    setQuery(nextQuery);
    if (!nextQuery.trim()) {
      setResults([]);
      setIsSearching(false);
    } else if (userId) {
      setIsSearching(true);
    }
  };

  useEffect(() => {
    if (!userId || !effectiveQuery.trim()) {
      return;
    }

    let cancelled = false;
    void LedgerService.searchAll(userId, effectiveQuery)
      .then((rows) => {
        if (!cancelled) {
          setResults(rows);
        }
      })
      .catch(() => {
        if (!cancelled) setResults([]);
      })
      .finally(() => {
        if (!cancelled) setIsSearching(false);
      });

    return () => {
      cancelled = true;
    };
  }, [effectiveQuery, userId]);

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: backdropOpacity.get(),
  }));

  const panelStyle = useAnimatedStyle(() => ({
    opacity: panelOpacity.get(),
    transform: [{ translateY: panelTranslateY.get() }],
  }));

  const filtered = results.filter((item) => {
    if (scope === 'bill') return item.source === 'bill';
    if (scope === 'income') return item.type === 'income';
    if (scope === 'expense') return item.source === 'expense' && item.type === 'expense';
    return true;
  });

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={styles.root}
    >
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
            <Text style={styles.title}>Search Everything</Text>
            <Text style={styles.subtitle}>
              Find expenses, income, bills, and notes together
            </Text>
          </View>
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close search"
            style={({ pressed }) => [styles.closeBtn, pressed && styles.closeBtnPressed]}
          >
            <CloseIcon size={18} color={PulseColors.ink[500]} />
          </Pressable>
        </View>

        <View style={styles.searchWrap}>
          <View style={styles.searchIconLeft}>
            <SearchIcon size={16} color={PulseColors.ink[600]} />
          </View>
          <TextInput
            ref={inputRef}
            value={query}
            onChangeText={handleQueryChange}
            placeholder="Search merchant, bill, category, or note..."
            placeholderTextColor={PulseColors.ink[600]}
            style={styles.searchInput}
            returnKeyType="search"
          />
          {query.length > 0 ? (
            <Pressable
              onPress={() => handleQueryChange('')}
              accessibilityRole="button"
              accessibilityLabel="Clear search query"
              style={styles.clearBtn}
            >
              <CloseIcon size={15} color={PulseColors.ink[600]} />
            </Pressable>
          ) : null}
        </View>

        <View accessibilityRole="tablist" style={styles.scopeRow}>
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'expense', label: 'Expenses' },
              { id: 'bill', label: 'Bills' },
              { id: 'income', label: 'Income' },
            ] as { id: SearchScope; label: string }[]
          ).map((opt) => {
            const active = scope === opt.id;
            return (
              <Pressable
                key={opt.id}
                onPress={() => setScope(opt.id)}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                style={[styles.scopeChip, active && styles.scopeChipActive]}
              >
                <Text style={[styles.scopeText, active && styles.scopeTextActive]}>
                  {opt.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <ScrollView
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          style={styles.scrollBody}
          contentContainerStyle={styles.scrollContent}
        >
          {!query.trim() ? (
            <Text style={styles.hintText}>
              Type a keyword to search across all bills and expenses.
            </Text>
          ) : isSearching ? (
            <View style={styles.loadingWrap}>
              <ActivityIndicator size="small" color={PulseColors.cobalt[600]} />
              <Text style={styles.hintText}>Searching offline ledger...</Text>
            </View>
          ) : filtered.length === 0 ? (
            <Text style={styles.hintText}>No matching bills or expenses found.</Text>
          ) : (
            filtered.map((item, idx) => {
              const isLast = idx === filtered.length - 1;
              const isIncome = item.type === 'income';
              return (
                <Pressable
                  key={`${item.source}_${item.id}`}
                  onPress={() => {
                    onClose();
                    onSelectResult(item.tx);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`${item.title}, ${formatDashboardMoney(
                    item.amount,
                    currency,
                    hideBalances,
                    true,
                    item.type
                  )}`}
                  style={({ pressed }) => [
                    styles.resultRow,
                    !isLast && styles.rowDivider,
                    pressed && styles.rowPressed,
                  ]}
                >
                  <View style={styles.resultLeft}>
                    <View
                      style={[
                        styles.iconCircle,
                        isIncome ? styles.iconIncome : styles.iconExpense,
                      ]}
                    >
                      <CategoryIcon
                        iconKey={item.icon}
                        size={17}
                        color={
                          isIncome
                            ? PulseColors.semantic.emerald600
                            : PulseColors.cobalt[600]
                        }
                      />
                    </View>
                    <View style={styles.resultCopy}>
                      <View style={styles.titleRow}>
                        <Text style={styles.resultTitle} numberOfLines={1}>
                          {item.title}
                        </Text>
                        <View style={styles.sourceBadge}>
                          <Text style={styles.sourceBadgeText}>
                            {item.source === 'bill' ? 'Bill' : isIncome ? 'Income' : 'Expense'}
                          </Text>
                        </View>
                      </View>
                      <Text style={styles.resultSub} numberOfLines={1}>
                        {item.subtitle}
                      </Text>
                    </View>
                  </View>
                  <Text
                    style={[
                      styles.resultAmount,
                      isIncome ? styles.amountIncome : styles.amountExpense,
                    ]}
                  >
                    {formatDashboardMoney(
                      item.amount,
                      currency,
                      hideBalances,
                      true,
                      item.type
                    )}
                  </Text>
                </Pressable>
              );
            })
          )}
        </ScrollView>
      </Animated.View>
    </KeyboardAvoidingView>
  );
}

export function UnifiedSearchModal(props: UnifiedSearchModalProps) {
  return (
    <Modal
      visible={props.visible}
      transparent
      statusBarTranslucent
      animationType="none"
      onRequestClose={props.onClose}
    >
      {props.visible ? <UnifiedSearchSheet {...props} /> : null}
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
    marginBottom: 12,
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
    color: PulseColors.ink[500],
    marginTop: 2,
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
  searchWrap: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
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
    fontSize: 14,
    color: PulseColors.ink[950],
  },
  clearBtn: {
    position: 'absolute',
    right: 0,
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scopeRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  scopeChip: {
    flex: 1,
    minHeight: 44,
    borderRadius: PulseRadius.full,
    backgroundColor: PulseColors.surface.subtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scopeChipActive: {
    backgroundColor: PulseColors.ink[950],
  },
  scopeText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 12,
    color: PulseColors.ink[600],
  },
  scopeTextActive: {
    color: PulseColors.surface.white,
  },
  scrollBody: {
    flexGrow: 0,
    minHeight: 160,
  },
  scrollContent: {
    paddingBottom: 8,
  },
  loadingWrap: {
    alignItems: 'center',
    paddingVertical: 24,
    gap: 8,
  },
  hintText: {
    fontFamily: PulseFonts.regular,
    fontSize: 13,
    color: PulseColors.ink[500],
    textAlign: 'center',
    paddingVertical: 24,
  },
  resultRow: {
    minHeight: 58,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 10,
  },
  rowDivider: {
    borderBottomWidth: 1,
    borderBottomColor: PulseColors.surface.divider,
  },
  rowPressed: {
    opacity: 0.78,
  },
  resultLeft: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  iconCircle: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconExpense: {
    backgroundColor: PulseColors.cobalt[100],
  },
  iconIncome: {
    backgroundColor: PulseColors.semantic.emerald50,
  },
  resultCopy: {
    flex: 1,
    minWidth: 0,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  resultTitle: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 14,
    color: PulseColors.ink[950],
    flexShrink: 1,
  },
  sourceBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: PulseRadius.full,
    backgroundColor: PulseColors.surface.subtle,
  },
  sourceBadgeText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 10.5,
    color: PulseColors.ink[600],
  },
  resultSub: {
    fontFamily: PulseFonts.regular,
    fontSize: 12,
    color: PulseColors.ink[500],
    marginTop: 2,
  },
  resultAmount: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 14,
    fontVariant: ['tabular-nums'],
  },
  amountExpense: {
    color: PulseColors.ink[950],
  },
  amountIncome: {
    color: PulseColors.semantic.emerald600,
  },
});

