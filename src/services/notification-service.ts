import {
  AndroidImportance,
  cancelScheduledNotificationAsync,
  getAllScheduledNotificationsAsync,
  getNotificationChannelAsync,
  getPermissionsAsync,
  requestPermissionsAsync,
  SchedulableTriggerInputTypes,
  scheduleNotificationAsync,
  setNotificationChannelAsync,
  setNotificationHandler,
} from 'expo-notifications';
import { Platform } from 'react-native';

import { addDaysToIsoDate, BillService } from '@/services/bill-service';
import { PreferencesService } from '@/services/preferences-service';
import { RecurringPlanService } from '@/services/recurring-plan-service';
import { BillReminderMode, CurrencySymbol } from '@/types/dashboard';
import { formatDashboardMoney } from '@/utils/dashboard-ledger';

const BILL_CHANNEL_ID = 'bill-reminders';
const REMINDER_ID_PREFIX = 'bill_due_';
const PLAN_REMINDER_PREFIX = 'plan_due_';
const DEFAULT_REMINDER_HOUR = 9;
const MAX_SCHEDULED_REMINDERS = 30;
const MAX_PLAN_REMINDERS = 20;

if (Platform.OS !== 'web') {
  setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

function buildLocalTriggerDate(isoDate: string, hour: number): Date {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(y || 2026, (m || 1) - 1, d || 1, hour, 0, 0, 0);
}

async function ensureNotificationChannel(): Promise<string | undefined> {
  if (Platform.OS !== 'android') return undefined;
  try {
    const existing = await getNotificationChannelAsync(BILL_CHANNEL_ID);
    if (existing) {
      return BILL_CHANNEL_ID;
    }
    const created = await setNotificationChannelAsync(BILL_CHANNEL_ID, {
      name: 'Bill Due Reminders',
      importance: AndroidImportance.HIGH,
    });
    return created ? BILL_CHANNEL_ID : undefined;
  } catch (err) {
    console.warn('Notification channel fallback to default:', err);
    return undefined;
  }
}

export const NotificationService = {
  async requestReminderPermission(): Promise<boolean> {
    if (Platform.OS === 'web') return false;
    await ensureNotificationChannel();

    const current = await getPermissionsAsync();
    if (current.status === 'granted') {
      return true;
    }
    const requested = await requestPermissionsAsync();
    return requested.status === 'granted';
  },

  async cancelAllBillReminders(): Promise<void> {
    if (Platform.OS === 'web') return;
    const scheduled = await getAllScheduledNotificationsAsync();
    await Promise.all(
      scheduled
        .filter((item) => item.identifier.startsWith(REMINDER_ID_PREFIX))
        .map((item) => cancelScheduledNotificationAsync(item.identifier))
    );
  },

  async cancelAllRecurringPlanReminders(): Promise<void> {
    if (Platform.OS === 'web') return;
    const scheduled = await getAllScheduledNotificationsAsync();
    await Promise.all(
      scheduled
        .filter((item) => item.identifier.startsWith(PLAN_REMINDER_PREFIX))
        .map((item) => cancelScheduledNotificationAsync(item.identifier))
    );
  },

  async cancelAllReminders(): Promise<void> {
    if (Platform.OS === 'web') return;
    const scheduled = await getAllScheduledNotificationsAsync();
    await Promise.all(
      scheduled
        .filter(
          (item) =>
            item.identifier.startsWith(REMINDER_ID_PREFIX) ||
            item.identifier.startsWith(PLAN_REMINDER_PREFIX)
        )
        .map((item) => cancelScheduledNotificationAsync(item.identifier))
    );
  },

  async syncRecurringPlanReminders(userId: string): Promise<{ scheduledCount: number }> {
    if (Platform.OS === 'web') {
      return { scheduledCount: 0 };
    }

    await this.cancelAllRecurringPlanReminders();
    const perms = await getPermissionsAsync();
    if (perms.status !== 'granted') {
      return { scheduledCount: 0 };
    }

    const [prefs, plans] = await Promise.all([
      PreferencesService.getPreferences(userId),
      RecurringPlanService.listPlans(userId),
    ]);

    const activePlans = plans.filter(
      (p) => p.status === 'active' && p.remindersEnabled && p.nextDeductionDate !== null
    );
    if (activePlans.length === 0) {
      return { scheduledCount: 0 };
    }

    const channelId = await ensureNotificationChannel();
    const nowMs = Date.now();
    let scheduledCount = 0;

    for (const plan of activePlans) {
      if (scheduledCount >= MAX_PLAN_REMINDERS) break;
      const nextIso = plan.nextDeductionDate;
      if (!nextIso) continue;

      const amountLabel = formatDashboardMoney(
        plan.amountCents / 100,
        prefs.currency,
        false
      );
      const kindLabel = plan.planType === 'emi' ? 'EMI' : 'Subscription';

      const dayBeforeIso = addDaysToIsoDate(nextIso, -1);
      const dayBeforeDate = buildLocalTriggerDate(dayBeforeIso, DEFAULT_REMINDER_HOUR);
      if (dayBeforeDate.getTime() > nowMs + 5_000) {
        await scheduleNotificationAsync({
          identifier: `${PLAN_REMINDER_PREFIX}${plan.id}_day_before`,
          content: {
            title: `${kindLabel} Deduction Tomorrow: ${plan.title}`,
            body: `${amountLabel} will be auto-deducted tomorrow`,
            data: { planId: plan.id, targetTab: 'bills', targetSubTab: 'plans' },
          },
          trigger: {
            type: SchedulableTriggerInputTypes.DATE,
            date: dayBeforeDate,
            ...(channelId ? { channelId } : {}),
          },
        });
        scheduledCount += 1;
        if (scheduledCount >= MAX_PLAN_REMINDERS) break;
      }

      const sameDayDate = buildLocalTriggerDate(nextIso, DEFAULT_REMINDER_HOUR);
      if (sameDayDate.getTime() > nowMs + 5_000) {
        await scheduleNotificationAsync({
          identifier: `${PLAN_REMINDER_PREFIX}${plan.id}_same_day`,
          content: {
            title: `${kindLabel} Deducted Today: ${plan.title}`,
            body: `${amountLabel} scheduled for auto-deduction today`,
            data: { planId: plan.id, targetTab: 'bills', targetSubTab: 'plans' },
          },
          trigger: {
            type: SchedulableTriggerInputTypes.DATE,
            date: sameDayDate,
            ...(channelId ? { channelId } : {}),
          },
        });
        scheduledCount += 1;
      }
    }

    return { scheduledCount };
  },

  async syncBillReminders(userId: string): Promise<{ scheduledCount: number }> {
    if (Platform.OS === 'web') {
      return { scheduledCount: 0 };
    }

    const prefs = await PreferencesService.getPreferences(userId);
    await this.cancelAllBillReminders();

    if (!prefs.billRemindersEnabled) {
      return { scheduledCount: 0 };
    }

    const perms = await getPermissionsAsync();
    if (perms.status !== 'granted') {
      return { scheduledCount: 0 };
    }

    const channelId = await ensureNotificationChannel();
    const bills = await BillService.listBills(userId);
    const unpaidBills = bills
      .filter((b) => !b.isPaid)
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));

    const nowMs = Date.now();
    const mode: BillReminderMode = prefs.billReminderMode;
    let scheduledCount = 0;

    for (const bill of unpaidBills) {
      if (scheduledCount >= MAX_SCHEDULED_REMINDERS) break;

      const amountLabel = formatDashboardMoney(
        bill.amountCents / 100,
        prefs.currency,
        false
      );

      if (mode === 'day_before' || mode === 'both') {
        const dayBeforeIso = addDaysToIsoDate(bill.dueDate, -1);
        const dayBeforeDate = buildLocalTriggerDate(dayBeforeIso, DEFAULT_REMINDER_HOUR);
        if (dayBeforeDate.getTime() > nowMs + 5_000) {
          await scheduleNotificationAsync({
            identifier: `${REMINDER_ID_PREFIX}${bill.id}_day_before`,
            content: {
              title: `Bill Due Tomorrow: ${bill.title}`,
              body: `${amountLabel} due tomorrow · ${bill.category}`,
              data: { billId: bill.id, targetTab: 'bills' },
            },
            trigger: {
              type: SchedulableTriggerInputTypes.DATE,
              date: dayBeforeDate,
              ...(channelId ? { channelId } : {}),
            },
          });
          scheduledCount += 1;
          if (scheduledCount >= MAX_SCHEDULED_REMINDERS) break;
        }
      }

      if (mode === 'same_day' || mode === 'both') {
        const sameDayDate = buildLocalTriggerDate(bill.dueDate, DEFAULT_REMINDER_HOUR);
        if (sameDayDate.getTime() > nowMs + 5_000) {
          await scheduleNotificationAsync({
            identifier: `${REMINDER_ID_PREFIX}${bill.id}_same_day`,
            content: {
              title: `Bill Due Today: ${bill.title}`,
              body: `${amountLabel} due today · ${bill.category}`,
              data: { billId: bill.id, targetTab: 'bills' },
            },
            trigger: {
              type: SchedulableTriggerInputTypes.DATE,
              date: sameDayDate,
              ...(channelId ? { channelId } : {}),
            },
          });
          scheduledCount += 1;
        }
      }
    }

    return { scheduledCount };
  },

  async sendTestBillReminder(currency: CurrencySymbol): Promise<void> {
    if (Platform.OS === 'web') return;
    const channelId = await ensureNotificationChannel();
    const sampleAmount = formatDashboardMoney(120, currency, false);
    await scheduleNotificationAsync({
      identifier: `${REMINDER_ID_PREFIX}test_${Date.now()}`,
      content: {
        title: 'Bill Due Tomorrow: Sample Utility',
        body: `${sampleAmount} due tomorrow · Tap to open Bills`,
        data: { targetTab: 'bills' },
      },
      trigger: {
        type: SchedulableTriggerInputTypes.TIME_INTERVAL,
        seconds: 3,
        ...(channelId ? { channelId } : {}),
      },
    });
  },
};

