import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated, {
  Easing,
  FadeIn,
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
import { ModalErrorBanner } from '@/screens/dashboard/components/modal-error-banner';
import { ExternalCsvImportPreview } from '@/services/backup-service';
import { CurrencySymbol } from '@/types/dashboard';
import { CsvImportMode } from '@/utils/csv-ledger';
import {
  EXTERNAL_CSV_PRESETS,
  ExternalCsvSourceId,
} from '@/utils/external-csv-parsers';

const EASE_SHEET = Easing.bezier(0.16, 1, 0.3, 1);

interface ExternalCsvModalProps {
  visible: boolean;
  appCurrency: CurrencySymbol;
  onPickAndParse: (
    sourceId: ExternalCsvSourceId
  ) => Promise<ExternalCsvImportPreview | null>;
  onConfirmImport: (
    preview: ExternalCsvImportPreview,
    mode: CsvImportMode
  ) => Promise<void>;
  onClose: () => void;
}

export function ExternalCsvModal({
  visible,
  appCurrency,
  onPickAndParse,
  onConfirmImport,
  onClose,
}: ExternalCsvModalProps) {
  const [step, setStep] = useState<'select' | 'parsing' | 'review'>('select');

  const handleClose = () => {
    if (step === 'parsing') return;
    setStep('select');
    onClose();
  };

  return (
    <Modal
      visible={visible}
      transparent
      statusBarTranslucent
      animationType="none"
      onRequestClose={handleClose}
    >
      {visible ? (
        <ExternalCsvSheetBody
          appCurrency={appCurrency}
          step={step}
          onChangeStep={setStep}
          onPickAndParse={onPickAndParse}
          onConfirmImport={onConfirmImport}
          onClose={handleClose}
        />
      ) : null}
    </Modal>
  );
}

function ExternalCsvSheetBody({
  appCurrency,
  step,
  onChangeStep,
  onPickAndParse,
  onConfirmImport,
  onClose,
}: {
  appCurrency: CurrencySymbol;
  step: 'select' | 'parsing' | 'review';
  onChangeStep: (next: 'select' | 'parsing' | 'review') => void;
  onPickAndParse: (
    sourceId: ExternalCsvSourceId
  ) => Promise<ExternalCsvImportPreview | null>;
  onConfirmImport: (
    preview: ExternalCsvImportPreview,
    mode: CsvImportMode
  ) => Promise<void>;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();

  const [selectedSource, setSelectedSource] =
    useState<ExternalCsvSourceId>('phonepe');
  const [preview, setPreview] = useState<ExternalCsvImportPreview | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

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

  const triggerSelectionHaptic = () => {
    if (Platform.OS !== 'web') {
      Haptics.selectionAsync().catch(() => {});
    }
  };

  const handleChooseFile = async () => {
    if (step === 'parsing') return;
    triggerSelectionHaptic();
    setErrorMsg('');
    onChangeStep('parsing');
    try {
      const result = await onPickAndParse(selectedSource);
      if (!result) {
        onChangeStep('select');
        return;
      }
      setPreview(result);
      if (Platform.OS !== 'web') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
          () => {}
        );
      }
      onChangeStep('review');
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Unable to parse the selected CSV file.';
      setErrorMsg(msg);
      if (Platform.OS !== 'web') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(
          () => {}
        );
      }
      onChangeStep('select');
    }
  };

  const handleCommit = (mode: CsvImportMode) => {
    if (!preview) return;
    triggerSelectionHaptic();
    const targetPreview = preview;
    onChangeStep('select');
    onClose();
    void onConfirmImport(targetPreview, mode);
  };

  const isParsing = step === 'parsing';
  const showCurrencyNote =
    preview && appCurrency !== preview.externalMeta.currency;

  const headerTitle =
    step === 'review' && preview
      ? `${preview.externalMeta.sourceLabel} Statement Ready`
      : 'Import External CSV';

  const headerSubtitle =
    step === 'review' && preview
      ? preview.externalMeta.durationLabel ?? preview.fileName
      : 'Choose a supported statement format';

  const enterAnim = reducedMotion ? undefined : FadeIn.duration(180);

  return (
    <View style={styles.root}>
      <Animated.View style={[styles.backdrop, backdropStyle]}>
        <Pressable
          style={StyleSheet.absoluteFill}
          disabled={isParsing}
          onPress={onClose}
        />
      </Animated.View>

      <Animated.View
        accessibilityViewIsModal
        accessibilityLiveRegion="polite"
        style={[
          styles.panel,
          { paddingBottom: Math.max(insets.bottom + 20, 24) },
          panelStyle,
        ]}
      >
        <View style={styles.grabHandle} />

        {!isParsing ? (
          <View style={styles.header}>
            <View style={styles.headerCopy}>
              <Text style={styles.title}>{headerTitle}</Text>
              <Text style={styles.subtitle} numberOfLines={1}>
                {headerSubtitle}
              </Text>
            </View>
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Close"
              hitSlop={8}
              style={({ pressed }) => [
                styles.closeBtn,
                pressed && styles.closeBtnPressed,
              ]}
            >
              <CloseIcon size={16} color={PulseColors.ink[600]} />
            </Pressable>
          </View>
        ) : null}

        {step === 'select' ? (
          <Animated.View entering={enterAnim} style={styles.stepBody}>
            {errorMsg ? <ModalErrorBanner message={errorMsg} /> : null}

            <View style={styles.presetList}>
              {EXTERNAL_CSV_PRESETS.map((preset) => {
                const active = selectedSource === preset.id;
                return (
                  <Pressable
                    key={preset.id}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: active }}
                    onPress={() => {
                      triggerSelectionHaptic();
                      setSelectedSource(preset.id);
                      setErrorMsg('');
                    }}
                    style={({ pressed }) => [
                      styles.presetRow,
                      active && styles.presetRowActive,
                      pressed && styles.pressScale,
                    ]}
                  >
                    <View style={styles.presetCopy}>
                      <View style={styles.presetTitleRow}>
                        <Text
                          style={[
                            styles.presetTitle,
                            active && styles.presetTitleActive,
                          ]}
                        >
                          {preset.name}
                        </Text>
                        <View style={styles.currencyBadge}>
                          <Text style={styles.currencyBadgeText}>
                            {preset.badgeText}
                          </Text>
                        </View>
                      </View>
                      <Text style={styles.presetSub}>{preset.subtitle}</Text>
                    </View>
                    <View
                      style={[
                        styles.radioCircle,
                        active && styles.radioCircleActive,
                      ]}
                    >
                      {active ? <CheckMarkIcon size={12} color="#FFFFFF" /> : null}
                    </View>
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.infoNote}>
              <Text style={styles.infoNoteText}>
                Person-to-person &amp; unmatched debits are categorized under{' '}
                <Text style={styles.infoNoteBold}>General</Text>. Self-transfers
                are skipped automatically.
              </Text>
            </View>

            <Pressable
              onPress={() => {
                void handleChooseFile();
              }}
              accessibilityRole="button"
              accessibilityLabel="Choose CSV File"
              style={({ pressed }) => [
                styles.primaryBtn,
                pressed && styles.primaryBtnPressed,
              ]}
            >
              <Text style={styles.primaryBtnText}>Choose CSV File</Text>
            </Pressable>
          </Animated.View>
        ) : step === 'parsing' ? (
          <Animated.View entering={enterAnim} style={styles.centerContent}>
            <View style={styles.spinnerHalo}>
              <ActivityIndicator size="large" color={PulseColors.cobalt[600]} />
            </View>
            <Text style={styles.titleCenter}>Reading your statement...</Text>
            <Text style={styles.subtitleCenter}>
              Detecting transactions &amp; skipping self-transfers
            </Text>
          </Animated.View>
        ) : preview ? (
          <Animated.View entering={enterAnim} style={styles.stepBody}>
            <View style={styles.statsGrid}>
              <View
                style={[
                  styles.statCard,
                  preview.newCount > 0 && styles.statCardNew,
                ]}
              >
                <Text style={styles.statValue}>{preview.newCount}</Text>
                <Text style={styles.statLabel}>New</Text>
              </View>
              <View
                style={[
                  styles.statCard,
                  preview.duplicateCount > 0 && styles.statCardDup,
                ]}
              >
                <Text style={styles.statValue}>{preview.duplicateCount}</Text>
                <Text style={styles.statLabel}>Duplicates</Text>
              </View>
              <View style={styles.statCard}>
                <Text style={styles.statValue}>
                  {preview.externalMeta.selfTransfersSkipped}
                </Text>
                <Text style={styles.statLabel}>Self-transfers skipped</Text>
              </View>
              <View style={styles.statCard}>
                <Text style={styles.statValue}>
                  {preview.externalMeta.creditsCount}
                </Text>
                <Text style={styles.statLabel}>Credits / Refunds</Text>
              </View>
            </View>

            {showCurrencyNote ? (
              <View style={styles.currencyWarnBanner}>
                <Text style={styles.currencyWarnText}>
                  Note: {preview.externalMeta.sourceLabel} amounts are in INR (
                  {preview.externalMeta.currency}). Your display currency stays{' '}
                  {appCurrency}.
                </Text>
              </View>
            ) : null}

            <View style={styles.actionsStack}>
              {preview.duplicateCount > 0 ? (
                <>
                  <Pressable
                    onPress={() => handleCommit('merge')}
                    accessibilityRole="button"
                    accessibilityLabel="Merge and Update"
                    style={({ pressed }) => [
                      styles.primaryBtn,
                      pressed && styles.primaryBtnPressed,
                    ]}
                  >
                    <Text style={styles.primaryBtnText}>Merge &amp; Update</Text>
                  </Pressable>
                  {preview.newCount > 0 ? (
                    <Pressable
                      onPress={() => handleCommit('skip_duplicates')}
                      accessibilityRole="button"
                      accessibilityLabel="Skip Duplicates"
                      style={({ pressed }) => [
                        styles.secondaryBtn,
                        pressed && styles.secondaryBtnPressed,
                      ]}
                    >
                      <Text style={styles.secondaryBtnText}>
                        Skip Duplicates ({preview.newCount} New)
                      </Text>
                    </Pressable>
                  ) : null}
                  <Pressable
                    onPress={onClose}
                    accessibilityRole="button"
                    accessibilityLabel="Cancel"
                    style={({ pressed }) => [
                      styles.ghostBtn,
                      pressed && styles.ghostBtnPressed,
                    ]}
                  >
                    <Text style={styles.ghostBtnText}>Cancel</Text>
                  </Pressable>
                </>
              ) : (
                <>
                  <Pressable
                    onPress={() => handleCommit('skip_duplicates')}
                    accessibilityRole="button"
                    accessibilityLabel={`Import ${preview.payload.totalRows} Transactions`}
                    style={({ pressed }) => [
                      styles.primaryBtn,
                      pressed && styles.primaryBtnPressed,
                    ]}
                  >
                    <Text style={styles.primaryBtnText}>
                      Import {preview.payload.totalRows}{' '}
                      {preview.payload.totalRows === 1
                        ? 'Transaction'
                        : 'Transactions'}
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={onClose}
                    accessibilityRole="button"
                    accessibilityLabel="Cancel"
                    style={({ pressed }) => [
                      styles.secondaryBtn,
                      pressed && styles.secondaryBtnPressed,
                    ]}
                  >
                    <Text style={styles.secondaryBtnText}>Cancel</Text>
                  </Pressable>
                </>
              )}
            </View>
          </Animated.View>
        ) : null}
      </Animated.View>
    </View>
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
    marginBottom: 16,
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
  stepBody: {
    gap: 14,
  },
  presetList: {
    gap: 10,
  },
  presetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    padding: 14,
    borderRadius: PulseRadius.input,
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    backgroundColor: PulseColors.surface.white,
  },
  presetRowActive: {
    borderColor: PulseColors.cobalt[600],
    backgroundColor: PulseColors.cobalt[100],
  },
  pressScale: {
    transform: [{ scale: 0.985 }],
  },
  presetCopy: {
    flex: 1,
    gap: 3,
  },
  presetTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  presetTitle: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 14.5,
    color: PulseColors.ink[950],
  },
  presetTitleActive: {
    color: PulseColors.cobalt[600],
  },
  currencyBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: PulseRadius.full,
    backgroundColor: PulseColors.surface.white,
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  currencyBadgeText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 11,
    color: PulseColors.cobalt[600],
  },
  presetSub: {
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
  infoNote: {
    padding: 12,
    borderRadius: PulseRadius.input,
    backgroundColor: PulseColors.surface.subtle,
    borderWidth: 1,
    borderColor: PulseColors.surface.divider,
  },
  infoNoteText: {
    fontFamily: PulseFonts.regular,
    fontSize: 12,
    lineHeight: 17,
    color: PulseColors.ink[600],
  },
  infoNoteBold: {
    fontFamily: PulseFonts.semiBold,
    color: PulseColors.ink[950],
  },
  centerContent: {
    alignItems: 'center',
    paddingVertical: 18,
  },
  spinnerHalo: {
    width: 68,
    height: 68,
    borderRadius: PulseRadius.full,
    backgroundColor: PulseColors.cobalt[100],
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  titleCenter: {
    fontFamily: PulseFonts.bold,
    fontSize: 19,
    color: PulseColors.ink[950],
    textAlign: 'center',
  },
  subtitleCenter: {
    fontFamily: PulseFonts.regular,
    fontSize: 13.5,
    color: PulseColors.ink[600],
    textAlign: 'center',
    marginTop: 6,
  },
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  statCard: {
    width: '48%',
    flexGrow: 1,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: PulseRadius.input,
    backgroundColor: PulseColors.surface.subtle,
    borderWidth: 1,
    borderColor: PulseColors.surface.divider,
    gap: 2,
  },
  statCardNew: {
    backgroundColor: PulseColors.semantic.emerald50,
    borderColor: 'rgba(16, 185, 129, 0.25)',
  },
  statCardDup: {
    backgroundColor: '#FFFBEB',
    borderColor: '#FDE68A',
  },
  statValue: {
    fontFamily: PulseFonts.bold,
    fontSize: 20,
    color: PulseColors.ink[950],
    fontVariant: ['tabular-nums'],
  },
  statLabel: {
    fontFamily: PulseFonts.medium,
    fontSize: 12,
    color: PulseColors.ink[600],
  },
  currencyWarnBanner: {
    padding: 11,
    borderRadius: PulseRadius.input,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  currencyWarnText: {
    fontFamily: PulseFonts.medium,
    fontSize: 12,
    lineHeight: 17,
    color: '#92400E',
  },
  actionsStack: {
    gap: 10,
    marginTop: 4,
  },
  primaryBtn: {
    minHeight: 48,
    borderRadius: PulseRadius.button,
    backgroundColor: PulseColors.cobalt[600],
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  primaryBtnPressed: {
    backgroundColor: '#1E40C8',
    transform: [{ scale: 0.985 }],
  },
  primaryBtnText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 15,
    color: PulseColors.surface.white,
  },
  secondaryBtn: {
    minHeight: 48,
    borderRadius: PulseRadius.button,
    backgroundColor: PulseColors.surface.subtle,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  secondaryBtnPressed: {
    backgroundColor: '#E2E8F0',
    transform: [{ scale: 0.985 }],
  },
  secondaryBtnText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 15,
    color: PulseColors.ink[900],
  },
  ghostBtn: {
    minHeight: 44,
    borderRadius: PulseRadius.button,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  ghostBtnPressed: {
    backgroundColor: PulseColors.surface.subtle,
  },
  ghostBtnText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 14,
    color: PulseColors.ink[600],
  },
});
