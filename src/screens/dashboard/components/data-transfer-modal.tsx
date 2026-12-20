import { useEffect } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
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
import { CheckMarkIcon, UploadIcon } from '@/screens/dashboard/components/dashboard-icons';
import { CsvExportRange, ExportedFileArtifact } from '@/services/backup-service';

const EASE_SHEET = Easing.bezier(0.16, 1, 0.3, 1);

export type DataTransferModalState =
  | { kind: 'idle' }
  | { kind: 'exporting' }
  | { kind: 'importing' }
  | { kind: 'export_success'; artifact: ExportedFileArtifact }
  | {
      kind: 'export_error';
      retryKind: 'csv' | 'json';
      csvRange?: CsvExportRange;
      message: string;
    };

interface DataTransferModalProps {
  state: DataTransferModalState;
  isSharing: boolean;
  onContinue: () => void;
  onShareFile: (artifact: ExportedFileArtifact) => Promise<void>;
  onRetryExport: (retryKind: 'csv' | 'json', csvRange?: CsvExportRange) => Promise<void>;
}

export function DataTransferModal({
  state,
  isSharing,
  onContinue,
  onShareFile,
  onRetryExport,
}: DataTransferModalProps) {
  const visible = state.kind !== 'idle';
  const isBusy = state.kind === 'exporting' || state.kind === 'importing';

  return (
    <Modal
      visible={visible}
      transparent
      statusBarTranslucent
      animationType="none"
      onRequestClose={() => {
        if (!isBusy && !isSharing) {
          onContinue();
        }
      }}
    >
      {visible ? (
        <TransferSheetBody
          state={state}
          isSharing={isSharing}
          onContinue={onContinue}
          onShareFile={onShareFile}
          onRetryExport={onRetryExport}
        />
      ) : null}
    </Modal>
  );
}

function TransferSheetBody({
  state,
  isSharing,
  onContinue,
  onShareFile,
  onRetryExport,
}: DataTransferModalProps) {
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

  const isBusy = state.kind === 'exporting' || state.kind === 'importing';

  return (
    <View style={styles.root}>
      <Animated.View style={[styles.backdrop, backdropStyle]}>
        <Pressable
          style={StyleSheet.absoluteFill}
          disabled={isBusy || isSharing}
          onPress={onContinue}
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

        {isBusy ? (
          <View style={styles.centerContent}>
            <View style={styles.spinnerHalo}>
              <ActivityIndicator size="large" color={PulseColors.cobalt[600]} />
            </View>
            <Text style={styles.title}>
              {state.kind === 'exporting'
                ? 'Preparing your data...'
                : 'Importing your data...'}
            </Text>
            <Text style={styles.subtitle}>
              {state.kind === 'exporting'
                ? 'Please keep the app open while your file is generated.'
                : 'Updating your offline vault safely.'}
            </Text>
          </View>
        ) : state.kind === 'export_success' ? (
          <View style={styles.centerContent}>
            <View style={styles.successHalo}>
              <CheckMarkIcon size={26} color={PulseColors.semantic.emerald600} />
            </View>
            <Text style={styles.title}>Export Completed!</Text>
            <Text style={styles.subtitle}>
              Your data has been successfully exported.
            </Text>

            <View style={styles.metaCard}>
              <Text style={styles.metaFileName} numberOfLines={1}>
                {state.artifact.fileName}
              </Text>
              <Text style={styles.metaDetails}>
                {state.artifact.summaryLabel}
                {state.artifact.savedLocally ? ' · Saved locally' : ' · Ready to share'}
              </Text>
            </View>

            <View style={styles.actionsStack}>
              <Pressable
                disabled={isSharing}
                onPress={() => {
                  if (isSharing) return;
                  void onShareFile(state.artifact);
                }}
                accessibilityRole="button"
                accessibilityLabel="Share File"
                style={({ pressed }) => [
                  styles.primaryBtn,
                  pressed && !isSharing && styles.primaryBtnPressed,
                  isSharing && styles.disabledOpacity,
                ]}
              >
                {isSharing ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <UploadIcon size={17} color="#FFFFFF" />
                )}
                <Text style={styles.primaryBtnText}>
                  {isSharing ? 'Opening Share...' : 'Share File'}
                </Text>
              </Pressable>

              <Pressable
                disabled={isSharing}
                onPress={onContinue}
                accessibilityRole="button"
                accessibilityLabel="Continue"
                style={({ pressed }) => [
                  styles.secondaryBtn,
                  pressed && !isSharing && styles.secondaryBtnPressed,
                  isSharing && styles.disabledOpacity,
                ]}
              >
                <Text style={styles.secondaryBtnText}>Continue</Text>
              </Pressable>
            </View>
          </View>
        ) : state.kind === 'export_error' ? (
          <View style={styles.centerContent}>
            <View style={styles.errorHalo}>
              <CloseIcon size={22} color={PulseColors.semantic.rose600} />
            </View>
            <Text style={styles.title}>Export Failed</Text>
            <Text style={styles.subtitle}>{state.message}</Text>

            <View style={styles.actionsStack}>
              <Pressable
                onPress={() => {
                  void onRetryExport(state.retryKind, state.csvRange);
                }}
                accessibilityRole="button"
                accessibilityLabel="Try Again"
                style={({ pressed }) => [
                  styles.primaryBtn,
                  pressed && styles.primaryBtnPressed,
                ]}
              >
                <Text style={styles.primaryBtnText}>Try Again</Text>
              </Pressable>

              <Pressable
                onPress={onContinue}
                accessibilityRole="button"
                accessibilityLabel="Close"
                style={({ pressed }) => [
                  styles.secondaryBtn,
                  pressed && styles.secondaryBtnPressed,
                ]}
              >
                <Text style={styles.secondaryBtnText}>Close</Text>
              </Pressable>
            </View>
          </View>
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
    marginBottom: 16,
  },
  centerContent: {
    alignItems: 'center',
    paddingVertical: PulseSpacing.sm,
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
  successHalo: {
    width: 64,
    height: 64,
    borderRadius: PulseRadius.full,
    backgroundColor: PulseColors.semantic.emerald50,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  errorHalo: {
    width: 64,
    height: 64,
    borderRadius: PulseRadius.full,
    backgroundColor: '#FFF1F2',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  title: {
    fontFamily: PulseFonts.bold,
    fontSize: 19,
    color: PulseColors.ink[950],
    textAlign: 'center',
  },
  subtitle: {
    fontFamily: PulseFonts.regular,
    fontSize: 13.5,
    lineHeight: 20,
    color: PulseColors.ink[600],
    textAlign: 'center',
    marginTop: 6,
    paddingHorizontal: 8,
  },
  metaCard: {
    alignSelf: 'stretch',
    marginTop: 16,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: PulseRadius.input,
    backgroundColor: PulseColors.surface.subtle,
    borderWidth: 1,
    borderColor: PulseColors.surface.divider,
    alignItems: 'center',
    gap: 3,
  },
  metaFileName: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 13,
    color: PulseColors.ink[950],
  },
  metaDetails: {
    fontFamily: PulseFonts.regular,
    fontSize: 12,
    color: PulseColors.ink[600],
  },
  actionsStack: {
    alignSelf: 'stretch',
    gap: 10,
    marginTop: 20,
  },
  primaryBtn: {
    minHeight: 48,
    borderRadius: PulseRadius.button,
    backgroundColor: PulseColors.cobalt[600],
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 16,
  },
  primaryBtnPressed: {
    backgroundColor: '#1E40C8',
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
  },
  secondaryBtnText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 15,
    color: PulseColors.ink[900],
  },
  disabledOpacity: {
    opacity: 0.65,
  },
});

