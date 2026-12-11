import type {
  KvSalaryConfig,
  SalaryDeduction,
  UpsertKvSalaryConfigInput,
} from '../types/database';
import { getColombiaHolidayName } from './colombiaHolidays';
import { getTodayISO } from './format';

export type SalaryConfigLike = Pick<
  KvSalaryConfig | UpsertKvSalaryConfigInput,
  | 'monthly_amount'
  | 'transport_allowance'
  | 'payment_frequency'
  | 'pay_days'
  | 'exclude_saturdays'
  | 'exclude_sundays'
  | 'non_working_dates'
  | 'shift_rule'
  | 'auto_register'
  | 'deductions'
>;

export interface SalaryDeductionBreakdownItem {
  deduction: SalaryDeduction;
  monthlyAmount: number;
  perPaymentAmount: number;
}

export interface SalaryNetBreakdown {
  baseSalary: number;
  transportAllowance: number;
  grossMonthly: number; // Total Devengado = baseSalary + transportAllowance
  totalDeductions: number;
  netMonthly: number;
  firstPaymentNet: number;
  secondPaymentNet: number;
  items: SalaryDeductionBreakdownItem[];
}

export interface ScheduledSalaryPayment {
  key: string;
  label: string;
  description: string; // Determinista para evitar duplicados en kv_transactions
  amount: number;
  nominalDay: number;
  nominalDate: string; // YYYY-MM-DD
  actualDate: string; // YYYY-MM-DD (día hábil efectivo)
  shifted: boolean;
  shiftNotice: string | null;
}

export interface NextSalaryPaymentInfo {
  payment: ScheduledSalaryPayment;
  daysUntil: number;
}

export const DEFAULT_SALARY_CONFIG: UpsertKvSalaryConfigInput = {
  monthly_amount: 0,
  transport_allowance: 0,
  payment_frequency: 'biweekly',
  pay_days: [15, 31],
  exclude_saturdays: true,
  exclude_sundays: true,
  non_working_dates: [],
  shift_rule: 'previous',
  auto_register: true,
  deductions: [],
};

export function calculateDeductionMonthlyAmount(
  baseSalary: number,
  deduction: SalaryDeduction
): number {
  if (deduction.value <= 0) return 0;
  if (deduction.type === 'percentage') {
    if (baseSalary <= 0) return 0;
    return Math.round((baseSalary * deduction.value) / 100);
  }
  return Math.round(deduction.value);
}

/**
 * Calcula el desglose completo de nómina según normativa laboral colombiana:
 * - Total Devengado = Salario Básico (monthly_amount) + Auxilio de Transporte (transport_allowance)
 * - Descuentos en % (Salud, Pensión, etc.) se calculan EXCLUSIVAMENTE sobre el Salario Básico
 * - Salario Neto Real = max(0, Total Devengado - Total Deducciones)
 */
export function calculateSalaryBreakdown(
  config: Pick<
    SalaryConfigLike,
    'monthly_amount' | 'transport_allowance' | 'payment_frequency' | 'deductions'
  >
): SalaryNetBreakdown {
  const baseSalary = Math.max(0, Math.round(config.monthly_amount));
  const transportAllowance = Math.max(0, Math.round(config.transport_allowance ?? 0));
  const grossMonthly = baseSalary + transportAllowance;
  const list = Array.isArray(config.deductions) ? config.deductions : [];
  const divisor = config.payment_frequency === 'biweekly' ? 2 : 1;

  const items: SalaryDeductionBreakdownItem[] = list.map((deduction) => {
    const monthlyAmount = calculateDeductionMonthlyAmount(baseSalary, deduction);
    return {
      deduction,
      monthlyAmount,
      perPaymentAmount: Math.round(monthlyAmount / divisor),
    };
  });

  const totalDeductions = items.reduce((acc, item) => acc + item.monthlyAmount, 0);
  const netMonthly = Math.max(0, grossMonthly - totalDeductions);

  const firstPaymentNet =
    config.payment_frequency === 'biweekly' ? Math.round(netMonthly / 2) : netMonthly;
  const secondPaymentNet =
    config.payment_frequency === 'biweekly' ? Math.max(0, netMonthly - firstPaymentNet) : 0;

  return {
    baseSalary,
    transportAllowance,
    grossMonthly,
    totalDeductions,
    netMonthly,
    firstPaymentNet,
    secondPaymentNet,
    items,
  };
}

export function toISODate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseLocalDate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function getLastDayOfMonth(year: number, month1Based: number): number {
  return new Date(year, month1Based, 0).getDate();
}

export function isNonWorkingDay(date: Date, config: SalaryConfigLike): boolean {
  const dayOfWeek = date.getDay(); // 0 = Dom, 6 = Sáb
  if (config.exclude_saturdays && dayOfWeek === 6) return true;
  if (config.exclude_sundays && dayOfWeek === 0) return true;
  const iso = toISODate(date);
  if (getColombiaHolidayName(iso) !== null) return true;
  return config.non_working_dates.includes(iso);
}

function getWeekdayNameEs(date: Date): string {
  const names = [
    'domingo',
    'lunes',
    'martes',
    'miércoles',
    'jueves',
    'viernes',
    'sábado',
  ];
  return names[date.getDay()] ?? '';
}

/**
 * Desplaza una fecha al día hábil anterior ('previous') o siguiente ('next')
 * si cae en sábado/domingo excluido o en una fecha marcada en non_working_dates.
 */
export function shiftToWorkingDay(targetDate: Date, config: SalaryConfigLike): Date {
  const current = new Date(
    targetDate.getFullYear(),
    targetDate.getMonth(),
    targetDate.getDate()
  );
  const step = config.shift_rule === 'next' ? 1 : -1;

  for (let i = 0; i < 31; i++) {
    if (!isNonWorkingDay(current, config)) {
      return current;
    }
    current.setDate(current.getDate() + step);
  }
  return current;
}

/**
 * Calcula los pagos de salario programados para un mes específico ('YYYY-MM').
 * Si pay_days incluye 31 (fin de mes), se ajusta automáticamente al último día del mes (28/29/30/31).
 */
export function calculateMonthlySalaryPayments(
  monthKey: string,
  config: SalaryConfigLike
): ScheduledSalaryPayment[] {
  const [yearStr, monthStr] = monthKey.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  if (!year || !month || config.monthly_amount <= 0) return [];

  const lastDay = getLastDayOfMonth(year, month);
  const rawPayDays =
    config.pay_days && config.pay_days.length > 0
      ? [...config.pay_days]
      : config.payment_frequency === 'biweekly'
        ? [15, 31]
        : [30];

  const normalizedDays =
    config.payment_frequency === 'biweekly'
      ? rawPayDays
          .slice(0, 2)
          .concat(rawPayDays.length < 2 ? [31] : [])
          .sort((a, b) => a - b)
      : [rawPayDays[0] ?? 30];

  const payments: ScheduledSalaryPayment[] = normalizedDays.map((rawDay, idx) => {
    const isEndOfMonth = rawDay >= 31;
    const clampedDay = Math.min(Math.max(1, rawDay), lastDay);
    const nominalDateObj = new Date(year, month - 1, clampedDay);
    const actualDateObj = shiftToWorkingDay(nominalDateObj, config);

    const nominalISO = toISODate(nominalDateObj);
    const actualISO = toISODate(actualDateObj);
    const shifted = nominalISO !== actualISO;

    const breakdown = calculateSalaryBreakdown(config);
    const amount =
      config.payment_frequency === 'biweekly'
        ? idx === 0
          ? breakdown.firstPaymentNet
          : breakdown.secondPaymentNet
        : breakdown.netMonthly;

    const label =
      config.payment_frequency === 'biweekly'
        ? idx === 0
          ? 'Quincena 1'
          : 'Quincena 2'
        : 'Salario Mensual';

    const description =
      config.payment_frequency === 'biweekly'
        ? `Salario Quincena ${idx + 1} (${monthKey})`
        : `Salario Mensual (${monthKey})`;

    const nominalDescriptor = isEndOfMonth ? `fin de mes (${clampedDay})` : `día ${clampedDay}`;
    const nominalHolidayName = getColombiaHolidayName(nominalISO);
    const shiftNotice = shifted
      ? nominalHolidayName
        ? `Pago ${nominalDescriptor} movido al ${getWeekdayNameEs(actualDateObj)} ${actualDateObj.getDate()} por festivo: ${nominalHolidayName}`
        : `Pago ${nominalDescriptor} movido al ${getWeekdayNameEs(actualDateObj)} ${actualDateObj.getDate()} por ser día no hábil`
      : null;

    return {
      key: `${monthKey}-${idx + 1}`,
      label,
      description,
      amount,
      nominalDay: clampedDay,
      nominalDate: nominalISO,
      actualDate: actualISO,
      shifted,
      shiftNotice,
    };
  });

  return payments.sort((a, b) => a.actualDate.localeCompare(b.actualDate));
}

export function shiftMonthKey(monthKey: string, deltaMonths: number): string {
  const [y, m] = monthKey.split('-').map(Number);
  const d = new Date(y, (m || 1) - 1 + deltaMonths, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/**
 * Encuentra el próximo pago de salario (>= hoy) consultando el mes actual y el siguiente.
 */
export function getNextUpcomingSalaryPayment(
  config: SalaryConfigLike | null
): NextSalaryPaymentInfo | null {
  if (!config || config.monthly_amount <= 0) return null;

  const todayISO = getTodayISO();
  const todayDate = parseLocalDate(todayISO);
  const currentMonthKey = todayISO.slice(0, 7);
  const nextMonthKey = shiftMonthKey(currentMonthKey, 1);

  const candidates = [
    ...calculateMonthlySalaryPayments(currentMonthKey, config),
    ...calculateMonthlySalaryPayments(nextMonthKey, config),
  ].sort((a, b) => a.actualDate.localeCompare(b.actualDate));

  const nextPayment = candidates.find((p) => p.actualDate >= todayISO);
  if (!nextPayment) return null;

  const targetDate = parseLocalDate(nextPayment.actualDate);
  const daysUntil = Math.max(
    0,
    Math.round((targetDate.getTime() - todayDate.getTime()) / (1000 * 60 * 60 * 24))
  );

  return { payment: nextPayment, daysUntil };
}
