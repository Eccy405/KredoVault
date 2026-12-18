export const PRIVACY_BALANCES_STORAGE_KEY = 'eccyplan_privacy_balances';
export const MASKED_COP = '• • • •';

/**
 * Formatea un valor numérico en formato colombiano estándar:
 * Ej: 150000 -> "$ 150.000 COP"
 * Ej: -45000 -> "-$ 45.000 COP"
 */
export function formatCOP(amount: number, includeCurrency = true): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  const isNegative = safe < 0;
  const formatted = Math.abs(safe)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.');

  const sign = isNegative ? '-' : '';
  return includeCurrency ? `${sign}$ ${formatted} COP` : `${sign}$ ${formatted}`;
}

/**
 * Formatea un monto COP respetando el modo privacidad de saldos.
 */
export function formatMoney(
  amount: number,
  hideBalances = false,
  includeCurrency = true
): string {
  if (hideBalances) return MASKED_COP;
  return formatCOP(amount, includeCurrency);
}

export function readPrivacyBalancesPreference(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(PRIVACY_BALANCES_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function savePrivacyBalancesPreference(hidden: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PRIVACY_BALANCES_STORAGE_KEY, hidden ? '1' : '0');
  } catch {
    // noop
  }
}

/**
 * Limpia un string ingresado por el usuario ("150.000", "$ 150,000") a número entero positivo.
 */
export function parseCOPInput(value: string): number {
  const cleaned = value.replace(/[^\d]/g, '');
  if (!cleaned) return 0;
  const parsed = Number.parseInt(cleaned, 10);
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * Retorna la fecha local actual en formato YYYY-MM-DD.
 */
export function getTodayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Retorna la clave de mes actual en formato YYYY-MM.
 */
export function getCurrentMonthKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

/**
 * Convierte "2026-12" en "Diciembre 2026".
 */
export function formatMonthLabel(monthKey: string): string {
  const [yearStr, monthStr] = monthKey.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  if (!year || !month) return monthKey;

  const date = new Date(year, month - 1, 1);
  const label = new Intl.DateTimeFormat('es-CO', {
    month: 'long',
    year: 'numeric',
  }).format(date);

  return label.charAt(0).toUpperCase() + label.slice(1);
}

const SHORT_MONTHS_ES = [
  'ene',
  'feb',
  'mar',
  'abr',
  'may',
  'jun',
  'jul',
  'ago',
  'sep',
  'oct',
  'nov',
  'dic',
] as const;

/**
 * Formatea una fecha YYYY-MM-DD a formato corto limpio en español sin "de":
 * Ej: "2026-10-15" (mismo año) -> "15 oct"
 * Ej: "2027-01-15" (otro año)  -> "15 ene 2027"
 */
export function formatDayMonthShort(isoDate: string, referenceYear?: string): string {
  const [yStr, mStr, dStr] = isoDate.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  if (!y || !m || !d || m < 1 || m > 12) return isoDate;
  const monthShort = SHORT_MONTHS_ES[m - 1];
  if (referenceYear && String(y) !== referenceYear) {
    return `${d} ${monthShort} ${y}`;
  }
  return `${d} ${monthShort}`;
}

/**
 * Formatea una fecha YYYY-MM-DD a "11 dic 2026".
 */
export function formatShortDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d || m < 1 || m > 12) return isoDate;
  return `${d} ${SHORT_MONTHS_ES[m - 1]} ${y}`;
}

/**
 * Calcula cuántos días faltan para el próximo cobro según billing_day (1-31).
 * Retorna 0 si el cobro es hoy.
 */
export function getDaysUntilBillingDay(billingDay: number): number {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const clampedDay = Math.min(31, Math.max(1, Math.round(billingDay)));

  const lastDayCurrentMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
  let target = new Date(
    today.getFullYear(),
    today.getMonth(),
    Math.min(clampedDay, lastDayCurrentMonth)
  );

  if (target < today) {
    const nextMonthYear = today.getMonth() === 11 ? today.getFullYear() + 1 : today.getFullYear();
    const nextMonth = (today.getMonth() + 1) % 12;
    const lastDayNextMonth = new Date(nextMonthYear, nextMonth + 1, 0).getDate();
    target = new Date(nextMonthYear, nextMonth, Math.min(clampedDay, lastDayNextMonth));
  }

  const diffMs = target.getTime() - today.getTime();
  return Math.round(diffMs / (1000 * 60 * 60 * 24));
}
