import type {
  BillingCycle,
  KvDebt,
  KvSalaryConfig,
  KvSubscription,
  SubscriptionGroup,
} from '../types/database';
import { getCurrentMonthKey, getDaysUntilBillingDay, getTodayISO } from './format';
import {
  calculateMonthlySalaryPayments,
  DEFAULT_SALARY_CONFIG,
  getLastDayOfMonth,
  parseLocalDate,
  shiftMonthKey,
  toISODate,
} from './salary';

const CASA_CATEGORY_SET = new Set<string>(['Casa', 'Servicios Públicos', 'Servicios']);
const CONNECTIVITY_CATEGORY_SET = new Set<string>([
  'Plan Celular',
  'Internet / TV Hogar',
  'Combo Celular + Internet/TV',
  'Telefonía/Internet',
]);

/**
 * Clasifica cualquier categoría de kv_subscriptions en uno de los 3 grupos financieros:
 * - 'casa': Casa y Servicios Públicos (incluye valor antiguo 'Servicios')
 * - 'conectividad': Telefonía, Internet y Planes (incluye valor antiguo 'Telefonía/Internet')
 * - 'suscripciones': Suscripciones y Membresías recortables
 */
export function getSubscriptionGroup(category: string): SubscriptionGroup {
  if (CASA_CATEGORY_SET.has(category)) return 'casa';
  if (CONNECTIVITY_CATEGORY_SET.has(category)) return 'conectividad';
  return 'suscripciones';
}

export function getSubscriptionGroupLabel(group: SubscriptionGroup): string {
  switch (group) {
    case 'casa':
      return 'Casa y Servicios';
    case 'conectividad':
      return 'Telefonía / Internet';
    case 'suscripciones':
      return 'Suscripción';
  }
}

export interface SubscriptionBillingInfo {
  daysUntil: number;
  dayOfMonth: number;
  nextDateISO: string;
  scheduleLabel: string;
}

export function isMultiPaymentCycle(cycle: BillingCycle): boolean {
  return cycle === 'biweekly' || cycle === 'payday';
}

export function getBillingCycleLabel(cycle: BillingCycle): string {
  switch (cycle) {
    case 'monthly':
      return 'Mensual';
    case 'yearly':
      return 'Anual';
    case 'biweekly':
      return 'Quincenal';
    case 'payday':
      return 'Cada día de pago';
    default:
      return 'Mensual';
  }
}

/**
 * Cantidad de cobros al mes según el ciclo:
 * - 'monthly' / 'yearly': 1
 * - 'biweekly': 2 (15 y 30/fin de mes)
 * - 'payday': 2 por defecto (o 1 si el usuario configuró salario mensual)
 */
export function getPaymentsPerMonth(
  cycle: BillingCycle,
  salaryConfig?: KvSalaryConfig | null
): number {
  if (cycle === 'biweekly') return 2;
  if (cycle === 'payday') {
    return salaryConfig?.payment_frequency === 'monthly' ? 1 : 2;
  }
  return 1;
}

export interface SubscriptionPromoStatus {
  isActive: boolean;
  daysRemaining: number;
  isEndingSoon: boolean;
  endMonthLabel: string;
}

/**
 * Determina si una deuda activa está en periodo de gracia para el mes seleccionado ('YYYY-MM').
 */
export function isDebtInGracePeriod(
  debt: Pick<KvDebt, 'first_payment_date'>,
  monthKey: string
): boolean {
  if (!debt.first_payment_date) return false;
  return debt.first_payment_date.slice(0, 7) > monthKey;
}

/**
 * Retorna la fecha de referencia ('YYYY-MM-DD') para evaluar promociones en un mes dado:
 * - Si es el mes actual, usa la fecha de hoy.
 * - Si es otro mes (pasado o futuro), usa el primer día de ese mes.
 */
export function getReferenceDateForMonth(monthKey: string): string {
  return monthKey === getCurrentMonthKey() ? getTodayISO() : `${monthKey}-01`;
}

/**
 * Helper central de precio efectivo de suscripción:
 * Devuelve promo_amount si la promoción está vigente en referenceDate (referenceDate <= promo_end_date),
 * de lo contrario devuelve automáticamente monthly_amount (precio normal completo).
 */
export function getEffectiveSubscriptionAmount(
  sub: Pick<KvSubscription, 'monthly_amount' | 'promo_amount' | 'promo_end_date'>,
  referenceDate: string = getTodayISO()
): number {
  if (
    sub.promo_amount != null &&
    sub.promo_amount > 0 &&
    sub.promo_end_date &&
    referenceDate <= sub.promo_end_date
  ) {
    return sub.promo_amount;
  }
  return sub.monthly_amount;
}

export function getSubscriptionPromoStatus(
  sub: Pick<KvSubscription, 'promo_amount' | 'promo_end_date'>,
  referenceDate: string = getTodayISO()
): SubscriptionPromoStatus {
  if (!sub.promo_amount || sub.promo_amount <= 0 || !sub.promo_end_date) {
    return { isActive: false, daysRemaining: 0, isEndingSoon: false, endMonthLabel: '' };
  }

  const isActive = referenceDate <= sub.promo_end_date;
  const refDateObj = parseLocalDate(referenceDate);
  const endDateObj = parseLocalDate(sub.promo_end_date);
  const daysRemaining = Math.max(
    0,
    Math.round((endDateObj.getTime() - refDateObj.getTime()) / (1000 * 60 * 60 * 24))
  );

  const rawLabel = new Intl.DateTimeFormat('es-CO', {
    month: 'short',
    year: 'numeric',
  }).format(endDateObj);

  return {
    isActive,
    daysRemaining,
    isEndingSoon: isActive && daysRemaining <= 30,
    endMonthLabel: rawLabel,
  };
}

export function addMonthsToTodayISO(monthsToAdd: number): string {
  const now = new Date();
  const target = new Date(now.getFullYear(), now.getMonth() + monthsToAdd, now.getDate());
  return toISODate(target);
}

export function getSubscriptionMonthlyTotal(
  sub: Pick<KvSubscription, 'monthly_amount' | 'billing_cycle' | 'promo_amount' | 'promo_end_date'>,
  salaryConfig?: KvSalaryConfig | null,
  referenceDate: string = getTodayISO()
): number {
  const effective = getEffectiveSubscriptionAmount(sub, referenceDate);
  return effective * getPaymentsPerMonth(sub.billing_cycle, salaryConfig);
}

export function getSubscriptionAnnualTotal(
  sub: Pick<KvSubscription, 'monthly_amount' | 'billing_cycle' | 'promo_amount' | 'promo_end_date'>,
  salaryConfig?: KvSalaryConfig | null,
  referenceDate: string = getTodayISO()
): number {
  return getSubscriptionMonthlyTotal(sub, salaryConfig, referenceDate) * 12;
}

/**
 * Calcula la próxima fecha de cobro y días restantes para cualquier ciclo:
 * - 'monthly' / 'yearly': basado en billing_day
 * - 'biweekly': días fijos 15 y 30 (o último día en febrero)
 * - 'payday': sincronizado con los días hábiles del módulo Salario
 */
export function getNextSubscriptionBillingInfo(
  sub: Pick<KvSubscription, 'billing_day' | 'billing_cycle'>,
  salaryConfig?: KvSalaryConfig | null
): SubscriptionBillingInfo {
  const todayISO = getTodayISO();
  const todayDate = parseLocalDate(todayISO);
  const currentMonthKey = todayISO.slice(0, 7);
  const nextMonthKey = shiftMonthKey(currentMonthKey, 1);

  if (sub.billing_cycle === 'biweekly') {
    const candidateDates: string[] = [];
    for (const monthKey of [currentMonthKey, nextMonthKey]) {
      const [y, m] = monthKey.split('-').map(Number);
      const lastDay = getLastDayOfMonth(y, m);
      const day1 = Math.min(15, lastDay);
      const day2 = Math.min(30, lastDay);
      candidateDates.push(toISODate(new Date(y, m - 1, day1)));
      candidateDates.push(toISODate(new Date(y, m - 1, day2)));
    }
    candidateDates.sort();
    const nextISO = candidateDates.find((d) => d >= todayISO) ?? candidateDates[0];
    const nextDate = parseLocalDate(nextISO);
    const daysUntil = Math.max(
      0,
      Math.round((nextDate.getTime() - todayDate.getTime()) / (1000 * 60 * 60 * 24))
    );
    return {
      daysUntil,
      dayOfMonth: nextDate.getDate(),
      nextDateISO: nextISO,
      scheduleLabel: 'Días 15 y 30 / fin de mes',
    };
  }

  if (sub.billing_cycle === 'payday') {
    // Usamos la config real de Salario; si no tiene monto aún, usamos 1 para calcular las fechas hábiles
    const effectiveConfig = salaryConfig
      ? { ...salaryConfig, monthly_amount: Math.max(1, salaryConfig.monthly_amount) }
      : { ...DEFAULT_SALARY_CONFIG, monthly_amount: 1 };

    const payments = [
      ...calculateMonthlySalaryPayments(currentMonthKey, effectiveConfig),
      ...calculateMonthlySalaryPayments(nextMonthKey, effectiveConfig),
    ].sort((a, b) => a.actualDate.localeCompare(b.actualDate));

    const nextPayment = payments.find((p) => p.actualDate >= todayISO);
    if (nextPayment) {
      const nextDate = parseLocalDate(nextPayment.actualDate);
      const daysUntil = Math.max(
        0,
        Math.round((nextDate.getTime() - todayDate.getTime()) / (1000 * 60 * 60 * 24))
      );
      return {
        daysUntil,
        dayOfMonth: nextDate.getDate(),
        nextDateISO: nextPayment.actualDate,
        scheduleLabel: 'Sincronizado con días hábiles de Salario',
      };
    }
  }

  // Mensual / Anual (billing_day fijo)
  const daysUntil = getDaysUntilBillingDay(sub.billing_day);
  const nextDate = new Date(todayDate.getFullYear(), todayDate.getMonth(), todayDate.getDate() + daysUntil);
  return {
    daysUntil,
    dayOfMonth: sub.billing_day,
    nextDateISO: toISODate(nextDate),
    scheduleLabel: `Día ${sub.billing_day} de cada mes`,
  };
}

export function getSubscriptionPaymentDescription(subscriptionName: string): string {
  return `Mensualidad: ${subscriptionName}`;
}

