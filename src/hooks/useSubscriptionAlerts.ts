import { useCallback, useEffect, useMemo, useState } from 'react';
import { formatCOP, getTodayISO } from '../lib/format';
import {
  calculateMonthlySalaryPayments,
  DEFAULT_SALARY_CONFIG,
  getLastDayOfMonth,
  toISODate,
} from '../lib/salary';
import { getSubscriptionGroup, getSubscriptionGroupLabel } from '../lib/subscriptions';
import type {
  KvSalaryConfig,
  KvSubscription,
  SubscriptionGroup,
  SubscriptionPeriodStatus,
} from '../types/database';

export type SubscriptionAlertSeverity = 'overdue' | 'today' | 'tomorrow' | 'upcoming';
export type NotificationPermissionStatus = 'unsupported' | 'default' | 'granted' | 'denied';

export interface SubscriptionAlertItem {
  id: string;
  subscription: KvSubscription;
  group: SubscriptionGroup;
  groupLabel: string;
  severity: SubscriptionAlertSeverity;
  severityLabel: string;
  amount: number;
  daysUntil: number;
  dueDateISO: string;
  paidCount: number;
  expectedPayments: number;
  lockKey: string;
}

const SEVERITY_PRIORITY: Record<SubscriptionAlertSeverity, number> = {
  overdue: 0,
  today: 1,
  tomorrow: 2,
  upcoming: 3,
};

function getSafeNotificationPermission(): NotificationPermissionStatus {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  try {
    const perm = window.Notification.permission;
    if (perm === 'granted' || perm === 'denied' || perm === 'default') {
      return perm;
    }
    return 'unsupported';
  } catch {
    return 'unsupported';
  }
}

function getMonthlyDueDatesForSubscription(
  sub: KvSubscription,
  monthKey: string,
  salaryConfig: KvSalaryConfig | null
): string[] {
  const [yearStr, monthStr] = monthKey.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  if (!year || !month) return [];

  if (sub.billing_cycle === 'payday') {
    const effective = salaryConfig
      ? { ...salaryConfig, monthly_amount: Math.max(1, salaryConfig.monthly_amount) }
      : { ...DEFAULT_SALARY_CONFIG, monthly_amount: 1 };
    return calculateMonthlySalaryPayments(monthKey, effective)
      .map((p) => p.actualDate)
      .sort();
  }

  const lastDay = getLastDayOfMonth(year, month);
  if (sub.billing_cycle === 'biweekly') {
    return [
      toISODate(new Date(year, month - 1, Math.min(15, lastDay))),
      toISODate(new Date(year, month - 1, lastDay)),
    ];
  }

  const clampedDay = Math.min(Math.max(1, sub.billing_day || 1), lastDay);
  return [toISODate(new Date(year, month - 1, clampedDay))];
}

function hasAlertBeenShownToday(todayISO: string, subId: string, severity: string): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return window.localStorage.getItem(`kv_alert_shown_${todayISO}_${subId}_${severity}`) === '1';
  } catch {
    return true;
  }
}

function markAlertShownToday(todayISO: string, subId: string, severity: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`kv_alert_shown_${todayISO}_${subId}_${severity}`, '1');
  } catch {
    // noop
  }
}

async function dispatchLocalPwaNotification(alert: SubscriptionAlertItem): Promise<void> {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (window.Notification.permission !== 'granted') return;

  const title =
    alert.severity === 'overdue'
      ? `Cobro pendiente: ${alert.subscription.name}`
      : alert.severity === 'today'
        ? `Vence hoy: ${alert.subscription.name}`
        : `Vence mañana: ${alert.subscription.name}`;

  const body = `${formatCOP(alert.amount)} · ${alert.groupLabel}`;
  const targetUrl = `/mensualidades?tab=${alert.group}`;
  const tag = `eccyplan-sub-${alert.subscription.id}`;

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.ready;
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, {
          body,
          icon: '/icons/icon-192.png',
          badge: '/icons/icon-192.png',
          tag,
          data: { url: targetUrl },
        });
        return;
      }
    }
  } catch {
    // Fallback al constructor estándar de Notification
  }

  try {
    const notif = new window.Notification(title, {
      body,
      icon: '/icons/icon-192.png',
      tag,
    });
    notif.onclick = () => {
      window.focus();
      window.location.assign(targetUrl);
      notif.close();
    };
  } catch {
    // Silencioso en navegadores móviles que solo permiten SW notifications
  }
}

interface UseSubscriptionAlertsParams {
  subscriptions: KvSubscription[];
  subscriptionStatusById: Map<string, SubscriptionPeriodStatus>;
  salaryConfig: KvSalaryConfig | null;
  selectedMonth: string;
  upcomingWindowDays?: number;
}

export function useSubscriptionAlerts({
  subscriptions,
  subscriptionStatusById,
  salaryConfig,
  selectedMonth,
  upcomingWindowDays = 3,
}: UseSubscriptionAlertsParams) {
  const [notificationStatus, setNotificationStatus] = useState<NotificationPermissionStatus>(() =>
    getSafeNotificationPermission()
  );

  const todayISO = getTodayISO();
  const currentMonthKey = todayISO.slice(0, 7);

  const alerts: SubscriptionAlertItem[] = useMemo(() => {
    const list: SubscriptionAlertItem[] = [];

    for (const sub of subscriptions) {
      if (!sub.is_active) continue;
      const status = subscriptionStatusById.get(sub.id);
      if (!status || status.isFullyPaid) continue;

      const group = getSubscriptionGroup(sub.category);
      const groupLabel = getSubscriptionGroupLabel(group);
      const lockKey = `${group}:${sub.id}`;

      // Verificar si hay alguna fecha programada del mes actual que ya pasó sin pagarse
      let severity: SubscriptionAlertSeverity | null = null;
      let severityLabel = '';
      let dueDateISO = status.nextDateISO;
      let daysUntil = status.daysUntil;

      if (selectedMonth === currentMonthKey) {
        const monthDates = getMonthlyDueDatesForSubscription(sub, currentMonthKey, salaryConfig);
        const cutoffDate = status.trackingStartDate;
        const eligiblePassedDates = monthDates.filter(
          (d) => d < todayISO && (!cutoffDate || d >= cutoffDate)
        );
        if (eligiblePassedDates.length > status.paidCount) {
          const oldestUnpaidPassed =
            eligiblePassedDates[status.paidCount] ?? eligiblePassedDates[0];
          severity = 'overdue';
          severityLabel = 'Vencido / Pendiente';
          dueDateISO = oldestUnpaidPassed;
          daysUntil = -1;
        }
      }

      if (!severity) {
        const cutoffDate = status.trackingStartDate;
        const isBeforeCutoff = Boolean(cutoffDate && status.nextDateISO < cutoffDate);
        if (!isBeforeCutoff) {
          if (status.daysUntil === 0) {
            severity = 'today';
            severityLabel = 'Vence hoy';
          } else if (status.daysUntil === 1) {
            severity = 'tomorrow';
            severityLabel = 'Mañana';
          } else if (status.daysUntil >= 2 && status.daysUntil <= upcomingWindowDays) {
            severity = 'upcoming';
            severityLabel = `En ${status.daysUntil} días`;
          }
        }
      }

      if (!severity) continue;

      list.push({
        id: sub.id,
        subscription: sub,
        group,
        groupLabel,
        severity,
        severityLabel,
        amount: status.effectiveAmount,
        daysUntil,
        dueDateISO,
        paidCount: status.paidCount,
        expectedPayments: status.expectedPayments,
        lockKey,
      });
    }

    list.sort((a, b) => {
      const bySev = SEVERITY_PRIORITY[a.severity] - SEVERITY_PRIORITY[b.severity];
      if (bySev !== 0) return bySev;
      if (a.daysUntil !== b.daysUntil) return a.daysUntil - b.daysUntil;
      return b.amount - a.amount;
    });

    return list;
  }, [subscriptions, subscriptionStatusById, salaryConfig, selectedMonth, currentMonthKey, todayISO, upcomingWindowDays]);

  const urgentCount = useMemo(
    () =>
      alerts.filter(
        (a) => a.severity === 'overdue' || a.severity === 'today' || a.severity === 'tomorrow'
      ).length,
    [alerts]
  );

  const requestNotificationPermission = useCallback(async (): Promise<NotificationPermissionStatus> => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setNotificationStatus('unsupported');
      return 'unsupported';
    }
    try {
      const result = await window.Notification.requestPermission();
      const normalized: NotificationPermissionStatus =
        result === 'granted' || result === 'denied' || result === 'default'
          ? result
          : 'unsupported';
      setNotificationStatus(normalized);
      return normalized;
    } catch {
      const current = getSafeNotificationPermission();
      setNotificationStatus(current);
      return current;
    }
  }, []);

  // Disparo automático anti-spam de notificaciones locales PWA para avisos de hoy / mañana / vencidos
  useEffect(() => {
    if (notificationStatus !== 'granted') return;
    const toNotify = alerts.filter(
      (a) =>
        (a.severity === 'overdue' || a.severity === 'today' || a.severity === 'tomorrow') &&
        !hasAlertBeenShownToday(todayISO, a.subscription.id, a.severity)
    );
    if (toNotify.length === 0) return;

    for (const item of toNotify) {
      markAlertShownToday(todayISO, item.subscription.id, item.severity);
      void dispatchLocalPwaNotification(item);
    }
  }, [alerts, notificationStatus, todayISO]);

  return {
    alerts,
    urgentCount,
    totalAlertsCount: alerts.length,
    notificationStatus,
    requestNotificationPermission,
  };
}
