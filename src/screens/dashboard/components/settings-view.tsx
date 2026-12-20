import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';

import {
  PulseColors,
  PulseFonts,
  PulseRadius,
  PulseShadows,
  PulseSpacing,
} from '@/constants/theme';
import {
  FingerprintIcon,
  LockIcon,
  UserAvatarSvg,
} from '@/screens/auth/components/auth-icons';
import {
  BellIcon,
  CurrencyIcon,
  DocumentIcon,
  DownloadIcon,
  RefreshIcon,
  ShieldIcon,
  TrashIcon,
  UploadIcon,
} from '@/screens/dashboard/components/dashboard-icons';
import {
  AUTO_LOCK_OPTIONS,
  AutoLockModal,
  ChangePinModal,
  CsvExportModal,
  CURRENCY_META,
  CurrencyPickerModal,
  REMINDER_MODES,
  ReminderScheduleModal,
  StartingBalanceModal,
} from '@/screens/dashboard/components/settings-modals';
import {
  SettingsGroup,
  SettingsRow,
} from '@/screens/dashboard/components/settings-primitives';
import { AuthService } from '@/services/auth-service';
import { CsvExportRange } from '@/services/backup-service';
import { OfflineAuthState } from '@/types/auth';
import {
  AutoLockSeconds,
  BillReminderMode,
  CurrencySymbol,
} from '@/types/dashboard';
import { formatDashboardMoney } from '@/utils/dashboard-ledger';
import { confirmAction } from '@/utils/confirm-action';

interface SettingsViewProps {
  currency: CurrencySymbol;
  startingBalance: number;
  hideBalances: boolean;
  billRemindersEnabled: boolean;
  billReminderMode: BillReminderMode;
  autoLockSeconds: AutoLockSeconds;
  authState: OfflineAuthState | null;
  onChangeCurrency: (currency: CurrencySymbol) => Promise<void>;
  onSaveStartingBalance: (balance: number) => Promise<void>;
  onChangeAutoLockSeconds: (seconds: AutoLockSeconds) => Promise<void>;
  onToggleBillReminders: (enabled: boolean) => Promise<void>;
  onChangeBillReminderMode: (mode: BillReminderMode) => Promise<void>;
  onSendTestReminder: () => Promise<void>;
  onExportCsv: (range: CsvExportRange) => Promise<void>;
  onImportCsv: () => Promise<void>;
  onImportExternalCsv: () => void;
  onExportBackup: () => Promise<void>;
  onRestoreBackup: () => Promise<void>;
  onClearLedgerData: () => Promise<void>;
  onRefreshAuthState: () => Promise<void>;
  onLockVault: () => void;
  onResetOfflineProfile: () => Promise<void>;
  onShowToast: (message: string) => void;
}

export function SettingsView({
  currency,
  startingBalance,
  hideBalances,
  billRemindersEnabled,
  billReminderMode,
  autoLockSeconds,
  authState,
  onChangeCurrency,
  onSaveStartingBalance,
  onChangeAutoLockSeconds,
  onToggleBillReminders,
  onChangeBillReminderMode,
  onSendTestReminder,
  onExportCsv,
  onImportCsv,
  onImportExternalCsv,
  onExportBackup,
  onRestoreBackup,
  onClearLedgerData,
  onRefreshAuthState,
  onLockVault,
  onResetOfflineProfile,
  onShowToast,
}: SettingsViewProps) {
  const [currencyModalOpen, setCurrencyModalOpen] = useState(false);
  const [startingBalanceOpen, setStartingBalanceOpen] = useState(false);
  const [autoLockModalOpen, setAutoLockModalOpen] = useState(false);
  const [reminderModalOpen, setReminderModalOpen] = useState(false);
  const [csvModalOpen, setCsvModalOpen] = useState(false);
  const [changePinOpen, setChangePinOpen] = useState(false);
  const [backupBusy, setBackupBusy] = useState<
    'json_export' | 'json_restore' | 'csv_import' | null
  >(null);

  const handleToggleBiometrics = async (enabled: boolean) => {
    const res = await AuthService.setBiometricsEnabled(enabled);
    if (!res.success) {
      onShowToast(res.error ?? 'Unable to update fingerprint setting');
      return;
    }
    await onRefreshAuthState();
    onShowToast(
      enabled
        ? 'Fingerprint quick unlock enabled'
        : 'Fingerprint unlock disabled · PIN required'
    );
  };

  const handleConfirmClearLedger = () => {
    Alert.alert(
      'Clear All Bills & Expenses?',
      'This deletes all bills, recurring plans, and expenses from SQLite so you can start completely fresh.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clear All',
          style: 'destructive',
          onPress: async () => {
            await onClearLedgerData();
          },
        },
      ]
    );
  };

  const handleConfirmResetProfile = () => {
    Alert.alert(
      'Reset Offline Vault?',
      'This removes your local User ID, PIN, and all SQLite bills/expenses so you can run first-time setup again.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Reset',
          style: 'destructive',
          onPress: onResetOfflineProfile,
        },
      ]
    );
  };

  const bioCap = authState?.biometricCapability;
  const security = authState?.security;
  const displayName = authState?.user?.displayName || 'Offline User';
  const userHandle = authState?.user?.id ? `@${authState.user.id}` : 'Local Profile';

  const currentCurrencyMeta =
    CURRENCY_META.find((c) => c.symbol === currency) ?? CURRENCY_META[0];
  const currentReminderMeta =
    REMINDER_MODES.find((r) => r.id === billReminderMode) ?? REMINDER_MODES[0];
  const currentAutoLockMeta =
    AUTO_LOCK_OPTIONS.find((a) => a.value === autoLockSeconds) ?? AUTO_LOCK_OPTIONS[1];

  return (
    <View style={styles.root}>
      {/* Page Title */}
      <View style={styles.hero}>
        <Text style={styles.heroTitle}>Settings</Text>
      </View>

      {/* Profile Header Card */}
      <View style={styles.profileCard}>
        <View style={styles.avatarWrap}>
          <UserAvatarSvg size={42} />
        </View>
        <View style={styles.profileCopy}>
          <Text style={styles.profileName} numberOfLines={1}>
            {displayName}
          </Text>
          <Text style={styles.profileHandle} numberOfLines={1}>
            {userHandle} · Offline
          </Text>
        </View>
      </View>

      {/* Group 1: Ledger */}
      <SettingsGroup title="Ledger" onHero>
        <SettingsRow
          icon={<CurrencyIcon size={18} color={PulseColors.cobalt[600]} />}
          iconBg={PulseColors.cobalt[100]}
          title="Currency"
          rightValue={currentCurrencyMeta.label}
          showChevron
          showDivider
          onPress={() => setCurrencyModalOpen(true)}
        />

        <SettingsRow
          icon={<DocumentIcon size={18} color={PulseColors.cobalt[600]} />}
          iconBg={PulseColors.cobalt[100]}
          title="Starting Balance"
          rightValue={formatDashboardMoney(startingBalance, currency, hideBalances)}
          showChevron
          onPress={() =>
            confirmAction({
              title: 'Edit Starting Balance?',
              message: `Current starting balance is ${formatDashboardMoney(
                startingBalance,
                currency,
                hideBalances
              )}. Do you want to update it?`,
              confirmLabel: 'Yes, Edit',
              onConfirm: () => setStartingBalanceOpen(true),
            })
          }
        />
      </SettingsGroup>

      {/* Group 2: Notifications */}
      <SettingsGroup title="Notifications">
        <SettingsRow
          icon={<BellIcon size={18} color={PulseColors.cobalt[600]} />}
          iconBg={PulseColors.cobalt[100]}
          title="Bill Due Reminders"
          subtitle={billRemindersEnabled ? '9:00 AM local alerts' : undefined}
          showDivider={billRemindersEnabled}
          rightElement={
            <Switch
              value={billRemindersEnabled}
              onValueChange={onToggleBillReminders}
              accessibilityLabel="Bill Due Reminders, offline local alerts at 9:00 AM"
              trackColor={{ false: '#CBD5E1', true: PulseColors.cobalt[500] }}
              thumbColor="#FFFFFF"
            />
          }
        />

        {billRemindersEnabled ? (
          <SettingsRow
            icon={<RefreshIcon size={17} color={PulseColors.cobalt[600]} />}
            iconBg={PulseColors.cobalt[100]}
            title="Reminder Timing"
            rightValue={currentReminderMeta.shortLabel}
            showChevron
            onPress={() => setReminderModalOpen(true)}
          />
        ) : null}
      </SettingsGroup>

      {/* Group 3: Data */}
      <SettingsGroup title="Data">
        <SettingsRow
          icon={<DocumentIcon size={18} color={PulseColors.cobalt[600]} />}
          iconBg={PulseColors.cobalt[100]}
          title="Export CSV"
          showChevron
          showDivider
          onPress={() => setCsvModalOpen(true)}
        />

        <SettingsRow
          icon={<DownloadIcon size={18} color={PulseColors.cobalt[600]} />}
          iconBg={PulseColors.cobalt[100]}
          title="Import CSV"
          subtitle="Pulsespeed backup CSV"
          rightElement={
            backupBusy === 'csv_import' ? (
              <ActivityIndicator size="small" color={PulseColors.cobalt[600]} />
            ) : undefined
          }
          showChevron={backupBusy !== 'csv_import'}
          disabled={backupBusy !== null}
          showDivider
          onPress={async () => {
            if (backupBusy) return;
            setBackupBusy('csv_import');
            try {
              await onImportCsv();
            } finally {
              setBackupBusy(null);
            }
          }}
        />

        <SettingsRow
          icon={<DocumentIcon size={18} color={PulseColors.cobalt[600]} />}
          iconBg={PulseColors.cobalt[100]}
          title="Import External CSV"
          subtitle="PhonePe & other statements"
          showChevron
          disabled={backupBusy !== null}
          showDivider
          onPress={() => {
            if (backupBusy) return;
            if (Platform.OS !== 'web') {
              Haptics.selectionAsync().catch(() => {});
            }
            onImportExternalCsv();
          }}
        />

        <SettingsRow
          icon={<UploadIcon size={18} color={PulseColors.cobalt[600]} />}
          iconBg={PulseColors.cobalt[100]}
          title="Export Backup"
          showChevron
          disabled={backupBusy !== null}
          showDivider
          onPress={() => {
            if (backupBusy) return;
            void onExportBackup();
          }}
        />

        <SettingsRow
          icon={<DownloadIcon size={18} color={PulseColors.cobalt[600]} />}
          iconBg={PulseColors.cobalt[100]}
          title="Restore Backup"
          rightElement={
            backupBusy === 'json_restore' ? (
              <ActivityIndicator size="small" color={PulseColors.cobalt[600]} />
            ) : undefined
          }
          showChevron={backupBusy !== 'json_restore'}
          disabled={backupBusy !== null}
          onPress={async () => {
            if (backupBusy) return;
            setBackupBusy('json_restore');
            try {
              await onRestoreBackup();
            } finally {
              setBackupBusy(null);
            }
          }}
        />
      </SettingsGroup>

      {/* Group 4: Security */}
      <SettingsGroup title="Security">
        <SettingsRow
          icon={
            <FingerprintIcon
              size={18}
              color={bioCap?.isAvailable ? PulseColors.cobalt[600] : PulseColors.ink[400]}
            />
          }
          iconBg={PulseColors.cobalt[100]}
          title="Fingerprint Unlock"
          subtitle={
            !bioCap?.isAvailable
              ? 'No biometric sensor enrolled'
              : security?.biometricsEnabled
                ? 'PIN required every 72h'
                : undefined
          }
          showDivider
          rightElement={
            <Switch
              value={Boolean(security?.biometricsEnabled)}
              onValueChange={handleToggleBiometrics}
              disabled={!bioCap?.isAvailable}
              accessibilityLabel="Fingerprint Unlock"
              trackColor={{ false: '#CBD5E1', true: PulseColors.cobalt[500] }}
              thumbColor="#FFFFFF"
            />
          }
        />

        <SettingsRow
          icon={<LockIcon size={17} color={PulseColors.cobalt[600]} />}
          iconBg={PulseColors.cobalt[100]}
          title="Change PIN"
          showChevron
          showDivider
          onPress={() => setChangePinOpen(true)}
        />

        <SettingsRow
          icon={<ShieldIcon size={18} color={PulseColors.cobalt[600]} />}
          iconBg={PulseColors.cobalt[100]}
          title="Auto-Lock"
          rightValue={currentAutoLockMeta.shortLabel}
          showChevron
          showDivider
          onPress={() => setAutoLockModalOpen(true)}
        />

        <SettingsRow
          icon={<ShieldIcon size={18} color={PulseColors.cobalt[600]} />}
          iconBg={PulseColors.cobalt[100]}
          title="Lock Now"
          showChevron
          onPress={() => {
            if (Platform.OS !== 'web') {
              Haptics.selectionAsync().catch(() => {});
            }
            onLockVault();
          }}
        />
      </SettingsGroup>

      {/* Group 5: Reset */}
      <SettingsGroup title="Reset">
        <SettingsRow
          icon={<TrashIcon size={17} color={PulseColors.semantic.rose600} />}
          iconBg="#FFF1F2"
          title="Clear Ledger Data"
          subtitle="Deletes all bills & expenses"
          destructive
          showChevron
          showDivider
          onPress={handleConfirmClearLedger}
        />

        <SettingsRow
          icon={<TrashIcon size={17} color={PulseColors.semantic.rose600} />}
          iconBg="#FFF1F2"
          title="Reset Vault"
          subtitle="Erases profile, PIN & data"
          destructive
          showChevron
          onPress={handleConfirmResetProfile}
        />
      </SettingsGroup>

      {/* App Footer */}
      <View style={styles.footer}>
        <Text style={styles.footerTitle}>Pulsespeed v1.0.0 · Offline</Text>
      </View>

      {/* Focused Bottom-Sheet Modals */}
      <CurrencyPickerModal
        visible={currencyModalOpen}
        currency={currency}
        onSelect={onChangeCurrency}
        onClose={() => setCurrencyModalOpen(false)}
      />

      <StartingBalanceModal
        visible={startingBalanceOpen}
        currency={currency}
        startingBalance={startingBalance}
        onSave={onSaveStartingBalance}
        onClose={() => setStartingBalanceOpen(false)}
      />

      <AutoLockModal
        visible={autoLockModalOpen}
        autoLockSeconds={autoLockSeconds}
        onSelect={onChangeAutoLockSeconds}
        onClose={() => setAutoLockModalOpen(false)}
      />

      <ReminderScheduleModal
        visible={reminderModalOpen}
        billReminderMode={billReminderMode}
        onSelectMode={onChangeBillReminderMode}
        onSendTest={onSendTestReminder}
        onClose={() => setReminderModalOpen(false)}
      />

      <CsvExportModal
        visible={csvModalOpen}
        onExport={onExportCsv}
        onClose={() => setCsvModalOpen(false)}
      />

      <ChangePinModal
        visible={changePinOpen}
        onClose={() => setChangePinOpen(false)}
        onSuccess={async () => {
          await onRefreshAuthState();
          onShowToast('Vault PIN updated');
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    paddingHorizontal: PulseSpacing.base,
    gap: 18,
  },
  hero: {
    marginBottom: 2,
  },
  heroLabel: {
    fontFamily: PulseFonts.medium,
    fontSize: 13,
    color: 'rgba(255,255,255,0.8)',
    marginBottom: 4,
  },
  heroTitle: {
    fontFamily: PulseFonts.bold,
    fontSize: 32,
    color: PulseColors.surface.white,
    letterSpacing: -0.7,
  },
  profileCard: {
    backgroundColor: PulseColors.surface.white,
    borderRadius: 20,
    padding: 14,
    borderWidth: 1,
    borderColor: '#F1F5F9',
    boxShadow: PulseShadows.heroCard,
    elevation: 5,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  avatarWrap: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: PulseColors.cobalt[100],
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileCopy: {
    flex: 1,
    minWidth: 0,
  },
  profileName: {
    fontFamily: PulseFonts.bold,
    fontSize: 16,
    color: PulseColors.ink[950],
  },
  profileHandle: {
    fontFamily: PulseFonts.medium,
    fontSize: 12.5,
    color: PulseColors.ink[500],
    marginTop: 1,
  },
  vaultBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: PulseRadius.full,
    backgroundColor: PulseColors.semantic.emerald50,
  },
  vaultDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: PulseColors.semantic.emerald500,
  },
  vaultBadgeText: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 11.5,
    color: PulseColors.semantic.emerald600,
  },
  footer: {
    alignItems: 'center',
    paddingVertical: 8,
    gap: 2,
  },
  footerTitle: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 12,
    color: PulseColors.ink[500],
  },
  footerSub: {
    fontFamily: PulseFonts.regular,
    fontSize: 11,
    color: PulseColors.ink[500],
  },
});
