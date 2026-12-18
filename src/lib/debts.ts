import {
  calculateMonthlySalaryPayments,
  DEFAULT_SALARY_CONFIG,
  getLastDayOfMonth,
  shiftMonthKey,
  toISODate,
} from './salary';
import type { DebtPaymentSchedule, KvDebt, KvSalaryConfig } from '../types/database';

export interface DebtScheduleOption {
  value: DebtPaymentSchedule;
  label: string;
  shortLabel: string;
  description: string;
}

export const DEBT_SCHEDULE_OPTIONS: DebtScheduleOption[] = [
  {
    value: 'fixed',
    label: 'Día fijo del mes',
    shortLabel: 'Día fijo',
    description: 'Un único día específico cada mes (1 al 31).',
  },
  {
    value: 'payday',
    label: 'Cada vez que me pagan',
    shortLabel: 'Cada día de pago',
    description:
      'Sincronizado automáticamente con tu calendario de Salario (respeta fines de semana y festivos de Colombia).',
  },
  {
    value: 'biweekly',
    label: 'Quincenal (cada 15 días)',
    shortLabel: 'Quincenal',
    description: 'Dos pagos fijos al mes (por defecto día 15 y fin de mes / 31).',
  },
  {
    value: 'custom',
    label: 'Días personalizados (calendario)',
    shortLabel: 'Días personalizados',
    description: 'Elige 1 o varios días exactos del mes en el mini calendario.',
  },
];

export interface ScheduledDebtDate {
  dateISO: string;
  dayOfMonth: number;
  label: string;
}

export interface NextDebtPaymentInfo {
  daysUntil: number;
  dayOfMonth: number;
  nextDateISO: string;
  scheduleLabel: string;
}

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function diffDays(from: Date, to: Date): number {
  const ms = startOfDay(to).getTime() - startOfDay(from).getTime();
  return Math.round(ms / (1000 * 60 * 60 * 24));
}

function parseISODate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function sanitizePaymentDays(days: unknown, fallbackDay: number): number[] {
  const safeFallback = Math.min(31, Math.max(1, Math.round(fallbackDay) || 15));
  if (!Array.isArray(days) || days.length === 0) {
    return [safeFallback];
  }
  const unique = new Set<number>();
  for (const item of days) {
    const num = Math.round(Number(item));
    if (Number.isFinite(num) && num >= 1 && num <= 31) {
      unique.add(num);
    }
  }
  const sorted = Array.from(unique).sort((a, b) => a - b);
  return sorted.length > 0 ? sorted : [safeFallback];
}

export function normalizeDebtSchedule(
  rawSchedule: unknown,
  rawDays: unknown,
  fallbackDueDay: number
): { payment_schedule: DebtPaymentSchedule; payment_days: number[] } {
  const validSchedules: DebtPaymentSchedule[] = ['fixed', 'payday', 'biweekly', 'custom'];
  const payment_schedule: DebtPaymentSchedule = validSchedules.includes(
    rawSchedule as DebtPaymentSchedule
  )
    ? (rawSchedule as DebtPaymentSchedule)
    : 'fixed';

  const safeDueDay = Math.min(31, Math.max(1, Math.round(fallbackDueDay) || 15));

  if (payment_schedule === 'biweekly') {
    const parsed = Array.isArray(rawDays)
      ? sanitizePaymentDays(rawDays, 15)
      : [15, 31];
    return {
      payment_schedule,
      payment_days: parsed.length >= 2 ? parsed.slice(0, 2) : [15, 31],
    };
  }

  if (payment_schedule === 'payday') {
    return {
      payment_schedule,
      payment_days: [],
    };
  }

  if (payment_schedule === 'custom') {
    return {
      payment_schedule,
      payment_days: sanitizePaymentDays(rawDays, safeDueDay),
    };
  }

  return {
    payment_schedule: 'fixed',
    payment_days: [safeDueDay],
  };
}

export interface DebtProgressMetrics {
  isPaidOff: boolean;
  paidInstallments: number;
  totalInstallments: number;
  paidAmount: number;
  totalAmount: number;
  percentage: number; // 0..100
}

/**
 * Fuente única de verdad para el progreso de una deuda.
 * Prioriza las cuotas reales (`paid_installments / total_installments`) y suma
 * fracción proporcional si existe un abono parcial adelantado hacia la siguiente cuota.
 */
export function computeDebtProgress(
  debt: Pick<
    KvDebt,
    | 'total_amount'
    | 'remaining_amount'
    | 'monthly_payment'
    | 'total_installments'
    | 'paid_installments'
    | 'status'
  >
): DebtProgressMetrics {
  const totalAmount = Math.max(0, debt.total_amount);
  const remaining = Math.max(0, debt.remaining_amount);
  const totalInstallments = Math.max(1, debt.total_installments);
  const isPaidOff = debt.status === 'paid' || remaining <= 0;
  const paidInstallments = isPaidOff
    ? totalInstallments
    : Math.min(totalInstallments, Math.max(0, debt.paid_installments));
  const paidAmount = Math.max(0, Math.min(totalAmount, totalAmount - remaining));

  let percentage: number;
  if (isPaidOff) {
    percentage = 100;
  } else if (debt.total_installments > 0) {
    let effectiveInstallments = paidInstallments;
    if (debt.monthly_payment > 0) {
      const expectedPaidForInstallments = paidInstallments * debt.monthly_payment;
      if (paidAmount > expectedPaidForInstallments) {
        const partialFraction = Math.min(
          0.99,
          (paidAmount - expectedPaidForInstallments) / debt.monthly_payment
        );
        effectiveInstallments = Math.min(totalInstallments, paidInstallments + partialFraction);
      }
    }
    percentage = Math.round((effectiveInstallments / totalInstallments) * 100);
  } else {
    percentage = totalAmount > 0 ? Math.round((paidAmount / totalAmount) * 100) : 0;
  }

  return {
    isPaidOff,
    paidInstallments,
    totalInstallments,
    paidAmount,
    totalAmount,
    percentage: Math.min(100, Math.max(0, percentage)),
  };
}

export function getDebtPaymentsPerMonth(
  schedule: DebtPaymentSchedule,
  paymentDays: number[],
  salaryConfig: KvSalaryConfig | null
): number {
  if (schedule === 'payday') {
    const effective = salaryConfig ?? DEFAULT_SALARY_CONFIG;
    return effective.payment_frequency === 'biweekly' ? 2 : 1;
  }
  if (schedule === 'biweekly') {
    return paymentDays.length >= 2 ? 2 : 2;
  }
  if (schedule === 'custom') {
    return Math.max(1, paymentDays.length);
  }
  return 1;
}

export function formatDayShort(day: number): string {
  return day >= 31 ? 'Fin de mes' : `Día ${day}`;
}

export function getDebtScheduleLabel(
  debt: Pick<KvDebt, 'due_day' | 'payment_schedule' | 'payment_days'>,
  salaryConfig: KvSalaryConfig | null
): string {
  const schedule = debt.payment_schedule ?? 'fixed';
  if (schedule === 'payday') {
    const freq = (salaryConfig ?? DEFAULT_SALARY_CONFIG).payment_frequency;
    return freq === 'biweekly' ? 'Cada día de pago (2x/mes)' : 'Cada día de pago (mensual)';
  }
  if (schedule === 'biweekly') {
    const days = debt.payment_days.length >= 2 ? debt.payment_days.slice(0, 2) : [15, 31];
    const formatted = days.map((d) => (d >= 31 ? 'fin de mes' : String(d))).join(' y ');
    return `Quincenal (${formatted})`;
  }
  if (schedule === 'custom') {
    const days = sanitizePaymentDays(debt.payment_days, debt.due_day);
    if (days.length === 1) {
      return `Día ${days[0] === 31 ? 'fin de mes' : days[0]}`;
    }
    const formatted = days.map((d) => (d >= 31 ? 'fin de mes' : String(d))).join(', ');
    return `Días ${formatted}`;
  }
  return `Día ${debt.due_day >= 31 ? 'fin de mes (31)' : debt.due_day}`;
}

/**
 * Devuelve las fechas exactas programadas de pago para una deuda dentro de un mes ('YYYY-MM').
 */
export function getDebtScheduledDatesForMonth(
  schedule: DebtPaymentSchedule,
  paymentDays: number[],
  dueDay: number,
  monthKey: string,
  salaryConfig: KvSalaryConfig | null
): ScheduledDebtDate[] {
  const [yearStr, monthStr] = monthKey.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  if (!year || !month) return [];

  if (schedule === 'payday') {
    const effective = salaryConfig ?? DEFAULT_SALARY_CONFIG;
    const salaryPayments = calculateMonthlySalaryPayments(monthKey, effective);
    return salaryPayments.map((p) => ({
      dateISO: p.actualDate,
      dayOfMonth: Number(p.actualDate.slice(8, 10)),
      label: p.label,
    }));
  }

  const lastDay = getLastDayOfMonth(year, month);
  let targetDays: number[];

  if (schedule === 'biweekly') {
    targetDays = paymentDays.length >= 2 ? paymentDays.slice(0, 2) : [15, 31];
  } else if (schedule === 'custom') {
    targetDays = sanitizePaymentDays(paymentDays, dueDay);
  } else {
    targetDays = [Math.min(31, Math.max(1, dueDay || 15))];
  }

  const uniqueClamped = Array.from(
    new Set(targetDays.map((d) => Math.min(d, lastDay)))
  ).sort((a, b) => a - b);

  return uniqueClamped.map((clampedDay, index) => {
    const dateObj = new Date(year, month - 1, clampedDay);
    return {
      dateISO: toISODate(dateObj),
      dayOfMonth: clampedDay,
      label: uniqueClamped.length > 1 ? `Pago ${index + 1}` : 'Cuota',
    };
  });
}

/**
 * Calcula la próxima fecha de pago para una deuda considerando su programación.
 */
export function getNextDebtPaymentInfo(
  debt: Pick<KvDebt, 'due_day' | 'payment_schedule' | 'payment_days'>,
  salaryConfig: KvSalaryConfig | null,
  referenceDate: Date = new Date()
): NextDebtPaymentInfo {
  const today = startOfDay(referenceDate);
  const todayISO = toISODate(today);
  const currentMonthKey = todayISO.slice(0, 7);
  const nextMonthKey = shiftMonthKey(currentMonthKey, 1);

  const schedule = debt.payment_schedule ?? 'fixed';
  const days = debt.payment_days ?? [debt.due_day];
  const scheduleLabel = getDebtScheduleLabel(debt, salaryConfig);

  const candidates = [
    ...getDebtScheduledDatesForMonth(schedule, days, debt.due_day, currentMonthKey, salaryConfig),
    ...getDebtScheduledDatesForMonth(schedule, days, debt.due_day, nextMonthKey, salaryConfig),
  ].sort((a, b) => a.dateISO.localeCompare(b.dateISO));

  const next = candidates.find((c) => c.dateISO >= todayISO) ?? candidates[0];
  if (!next) {
    return {
      daysUntil: 0,
      dayOfMonth: debt.due_day,
      nextDateISO: todayISO,
      scheduleLabel,
    };
  }

  const nextDateObj = parseISODate(next.dateISO);
  return {
    daysUntil: Math.max(0, diffDays(today, nextDateObj)),
    dayOfMonth: next.dayOfMonth,
    nextDateISO: next.dateISO,
    scheduleLabel,
  };
}

/**
 * Genera el cronograma completo de `totalInstallments` fechas ('YYYY-MM-DD') anclado
 * exactamente en `debt.first_payment_date`, avanzando según la frecuencia de la deuda:
 * - 'payday': fechas hábiles de Salario + 18 festivos oficiales de Colombia (`salary.ts`)
 * - 'biweekly': día 15 y último día del mes
 * - 'fixed' / 'custom': días seleccionados mes a mes
 *
 * Retorna `null` si la deuda no tiene `first_payment_date` configurada.
 */
export function generateDebtInstallmentSchedule(
  debt: Pick<KvDebt, 'due_day' | 'payment_schedule' | 'payment_days' | 'first_payment_date'>,
  salaryConfig: KvSalaryConfig | null,
  totalInstallments: number
): string[] | null {
  const anchorISO = debt.first_payment_date?.trim() || null;
  if (!anchorISO || totalInstallments <= 0) return null;

  const schedule = debt.payment_schedule ?? 'fixed';
  const days = debt.payment_days ?? [debt.due_day];
  const dates: string[] = [];
  let monthCursor = anchorISO.slice(0, 7);

  // Límite de seguridad de 240 meses (20 años)
  for (let iter = 0; iter < 240 && dates.length < totalInstallments; iter++) {
    if (schedule === 'payday') {
      const salaryPayments = calculateMonthlySalaryPayments(
        monthCursor,
        salaryConfig ?? DEFAULT_SALARY_CONFIG
      );
      for (const p of salaryPayments) {
        if (p.actualDate < anchorISO && p.nominalDate < anchorISO) continue;
        dates.push(p.actualDate);
        if (dates.length >= totalInstallments) break;
      }
    } else {
      const monthDates = getDebtScheduledDatesForMonth(
        schedule,
        days,
        debt.due_day,
        monthCursor,
        salaryConfig
      );

      for (const item of monthDates) {
        if (item.dateISO < anchorISO) continue;
        dates.push(item.dateISO);
        if (dates.length >= totalInstallments) break;
      }
    }

    monthCursor = shiftMonthKey(monthCursor, 1);
  }

  return dates;
}

/**
 * Genera una lista de fechas estimadas ('YYYY-MM-DD') para las próximas `count` cuotas pendientes
 * cuando la deuda NO tiene `first_payment_date` anclada.
 */
export function getUpcomingDebtInstallmentDates(
  debt: Pick<KvDebt, 'due_day' | 'payment_schedule' | 'payment_days' | 'first_payment_date'>,
  salaryConfig: KvSalaryConfig | null,
  count: number,
  skipCurrentMonthPaidCount: number = 0,
  referenceDate: Date = new Date()
): string[] {
  if (count <= 0) return [];

  const todayISO = toISODate(startOfDay(referenceDate));
  const currentMonthKey = todayISO.slice(0, 7);
  const graceDate = debt.first_payment_date?.trim() || null;
  const startMonthKey =
    graceDate && graceDate > todayISO ? graceDate.slice(0, 7) : currentMonthKey;

  const schedule = debt.payment_schedule ?? 'fixed';
  const days = debt.payment_days ?? [debt.due_day];

  const dates: string[] = [];
  let monthCursor = startMonthKey;
  let remainingToSkip = startMonthKey === currentMonthKey ? skipCurrentMonthPaidCount : 0;

  // Límite de seguridad de 120 meses (10 años)
  for (let iter = 0; iter < 120 && dates.length < count; iter++) {
    const monthDates = getDebtScheduledDatesForMonth(
      schedule,
      days,
      debt.due_day,
      monthCursor,
      salaryConfig
    );

    for (const item of monthDates) {
      if (graceDate && item.dateISO < graceDate) continue;
      if (remainingToSkip > 0) {
        remainingToSkip -= 1;
        continue;
      }
      dates.push(item.dateISO);
      if (dates.length >= count) break;
    }

    monthCursor = shiftMonthKey(monthCursor, 1);
  }

  return dates;
}

