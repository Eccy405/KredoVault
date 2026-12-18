import type {
  BillingCycle,
  KvDebt,
  KvSalaryConfig,
  KvSubscription,
  KvTransaction,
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

export const SUBSCRIPTION_TRACKING_STORAGE_KEY = 'eccyplan_subscription_tracking_v1';

export interface SubscriptionManualPaidEntry {
  paidCount: number;
  markedAt: string; // YYYY-MM-DD
  note?: string;
}

export interface SubscriptionTrackingMeta {
  /** Fecha de inicio de seguimiento / corte por mensualidad (YYYY-MM-DD). */
  trackingStartDate?: string | null;
  /** Meses (YYYY-MM) marcados manualmente como pagados sin duplicar kv_transactions. */
  manualPaidByMonth?: Record<string, SubscriptionManualPaidEntry>;
}

export interface SubscriptionTrackingStore {
  /** Fecha global opcional de inicio de seguimiento de la app (YYYY-MM-DD). */
  appTrackingStartDate?: string | null;
  bySubId: Record<string, SubscriptionTrackingMeta>;
}

const EMPTY_TRACKING_STORE: SubscriptionTrackingStore = {
  appTrackingStartDate: null,
  bySubId: {},
};

export function readSubscriptionTrackingStore(): SubscriptionTrackingStore {
  if (typeof window === 'undefined') return EMPTY_TRACKING_STORE;
  try {
    const raw = window.localStorage.getItem(SUBSCRIPTION_TRACKING_STORAGE_KEY);
    if (!raw) return EMPTY_TRACKING_STORE;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return EMPTY_TRACKING_STORE;
    return {
      appTrackingStartDate:
        typeof parsed.appTrackingStartDate === 'string' && parsed.appTrackingStartDate.trim()
          ? parsed.appTrackingStartDate.trim()
          : null,
      bySubId: parsed.bySubId && typeof parsed.bySubId === 'object' ? parsed.bySubId : {},
    };
  } catch {
    return EMPTY_TRACKING_STORE;
  }
}

export function saveSubscriptionTrackingStore(store: SubscriptionTrackingStore): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SUBSCRIPTION_TRACKING_STORAGE_KEY, JSON.stringify(store));
  } catch {
    // noop
  }
}

export function getEffectiveSubscriptionTrackingStartDate(
  sub: Pick<KvSubscription, 'id'>,
  store: SubscriptionTrackingStore
): string | null {
  const subMeta = store.bySubId[sub.id];
  if (subMeta?.trackingStartDate && subMeta.trackingStartDate.trim()) {
    return subMeta.trackingStartDate.trim();
  }
  if (store.appTrackingStartDate && store.appTrackingStartDate.trim()) {
    return store.appTrackingStartDate.trim();
  }
  return null;
}

export function getManualPaidCountForMonth(
  subId: string,
  monthKey: string,
  store: SubscriptionTrackingStore
): number {
  const entry = store.bySubId[subId]?.manualPaidByMonth?.[monthKey];
  if (!entry || !Number.isFinite(entry.paidCount)) return 0;
  return Math.max(0, Math.round(entry.paidCount));
}

function normalizeMatchText(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

const GENERIC_SUB_CATEGORIES = new Set<string>(['Otros', 'Suscripciones', 'Membresías']);

/**
 * Cruza transacciones reales de gasto en kv_transactions con las mensualidades configuradas.
 * Soporta coincidencias por:
 * 1. Campo opcional subscription_id (si existe en metadata/fila)
 * 2. Descripción exacta "Mensualidad: <nombre>" o "<nombre>" (insensible a tildes/mayúsculas)
 * 3. Descripción que contenga el nombre de la mensualidad + misma categoría, mismo grupo o prefijo de pago
 * 4. Categoría específica única (ej. único plan en "Plan Celular" o "Internet / TV Hogar")
 * Independiente de que la fecha del pago difiera del día de cobro configurado.
 */
export function matchTransactionsToSubscriptions(
  subscriptions: KvSubscription[],
  transactions: KvTransaction[]
): Map<string, KvTransaction[]> {
  const result = new Map<string, KvTransaction[]>();
  for (const sub of subscriptions) {
    result.set(sub.id, []);
  }
  if (subscriptions.length === 0 || transactions.length === 0) {
    return result;
  }

  // Contar cuántas mensualidades comparten categoría específica (para fallback por categoría única)
  const subsCountByCategory = new Map<string, number>();
  for (const sub of subscriptions) {
    if (!sub.is_active) continue;
    subsCountByCategory.set(sub.category, (subsCountByCategory.get(sub.category) ?? 0) + 1);
  }

  const normalizedSubs = subscriptions.map((sub) => ({
    sub,
    normName: normalizeMatchText(sub.name),
    normExactDesc: normalizeMatchText(getSubscriptionPaymentDescription(sub.name)),
    group: getSubscriptionGroup(sub.category),
    normCategory: normalizeMatchText(sub.category),
  }));

  for (const tx of transactions) {
    if (tx.type !== 'expense' || tx.debt_id) continue;

    const txSubId = (tx as KvTransaction & { subscription_id?: string | null }).subscription_id;
    const normDesc = normalizeMatchText(tx.description ?? '');
    const normTxCat = normalizeMatchText(tx.category ?? '');
    const txGroup = getSubscriptionGroup(tx.category);

    let bestSubId: string | null = null;
    let bestScore = 0;

    for (const item of normalizedSubs) {
      const { sub, normName, normExactDesc, group, normCategory } = item;
      let score = 0;

      if (txSubId && txSubId === sub.id) {
        score = 1000;
      } else if (normDesc && normDesc === normExactDesc) {
        score = 900;
      } else if (normDesc && normName.length >= 2 && normDesc === normName) {
        score = 800 + (normTxCat === normCategory ? 50 : 0);
      } else if (normDesc && normName.length >= 3 && normDesc.includes(normName)) {
        if (normTxCat === normCategory) {
          score = 700 + Math.min(99, normName.length);
        } else if (
          txGroup === group ||
          normTxCat === 'hogar' ||
          normDesc.startsWith('mensualidad:') ||
          normDesc.startsWith('pago ') ||
          normDesc.includes('factura') ||
          normDesc.includes('suscripcion')
        ) {
          score = 550 + Math.min(99, normName.length);
        }
      } else if (
        sub.is_active &&
        !GENERIC_SUB_CATEGORIES.has(sub.category) &&
        normTxCat === normCategory &&
        (subsCountByCategory.get(sub.category) ?? 0) === 1
      ) {
        // Categoría específica única (ej. único Plan Celular o Internet / TV Hogar)
        score = 400;
      }

      if (score > bestScore) {
        bestScore = score;
        bestSubId = sub.id;
      }
    }

    if (bestSubId) {
      const list = result.get(bestSubId);
      if (list) list.push(tx);
    }
  }

  for (const list of result.values()) {
    list.sort((a, b) => {
      const byDate = a.date.localeCompare(b.date);
      return byDate !== 0 ? byDate : a.created_at.localeCompare(b.created_at);
    });
  }

  return result;
}


