export type TransactionType = 'income' | 'expense';
export type DebtStatus = 'active' | 'paid';
export type DebtPaymentSchedule = 'fixed' | 'payday' | 'biweekly' | 'custom';
export type LoanStatus = 'active' | 'paid';
export type DebtsSubTab = 'debo' | 'me-deben';
export type SubscriptionsSubTab = 'suscripciones' | 'casa' | 'conectividad';
export type SubscriptionGroup = SubscriptionsSubTab;
export type BillingCycle = 'monthly' | 'yearly' | 'biweekly' | 'payday';
export type PaymentFrequency = 'biweekly' | 'monthly';
export type ShiftRule = 'previous' | 'next';
export type DeductionType = 'percentage' | 'fixed';

export interface SalaryDeduction {
  id: string;
  name: string;
  type: DeductionType;
  value: number;
}

export const EXPENSE_CATEGORIES = [
  'Transporte',
  'Comida',
  'Mascota',
  'Hogar',
  'Deudas',
  'Ocio',
  'Ahorro / Metas',
  'Otros',
] as const;

export const INCOME_CATEGORIES = [
  'Salario',
  'Freelance',
  'Rendimientos',
  'Otros Ingresos',
  'Otros',
] as const;

export const SUBSCRIPTION_CATEGORIES = [
  'Casa',
  'Servicios Públicos',
  'Servicios',
  'Combo Celular + Internet/TV',
  'Plan Celular',
  'Internet / TV Hogar',
  'Telefonía/Internet',
  'Suscripciones',
  'Membresías',
  'Otros',
] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];
export type IncomeCategory = (typeof INCOME_CATEGORIES)[number];
export type SubscriptionCategory = (typeof SUBSCRIPTION_CATEGORIES)[number];

/**
 * Tabla: public.kv_transactions
 */
export interface KvTransaction {
  id: string;
  user_id: string;
  type: TransactionType;
  category: string;
  description: string | null;
  amount: number;
  date: string; // YYYY-MM-DD
  debt_id: string | null;
  created_at: string;
}

export interface NewKvTransactionInput {
  type: TransactionType;
  category: string;
  description: string;
  amount: number;
  date: string;
  debt_id?: string | null;
}

/**
 * Tabla: public.kv_debts
 */
export interface KvDebt {
  id: string;
  user_id: string;
  name: string;
  creditor: string;
  total_amount: number;
  remaining_amount: number;
  monthly_payment: number; // Valor por cuota/pago
  total_installments: number;
  paid_installments: number;
  due_day: number; // 1-31 (día principal / respaldo retrocompatible)
  payment_schedule: DebtPaymentSchedule;
  payment_days: number[]; // Días del mes (1-31) para 'fixed', 'biweekly' o 'custom'
  interest_rate?: number; // % mensual opcional (fallback 0)
  abono_applies_interest?: boolean; // Si la entidad cobra interés en abonos extraordinarios (default false)
  status: DebtStatus;
  first_payment_date: string | null; // YYYY-MM-DD (Periodo de gracia opcional)
  created_at: string;
}

export interface NewKvDebtInput {
  name: string;
  creditor: string;
  total_amount: number;
  remaining_amount: number;
  monthly_payment: number;
  total_installments: number;
  paid_installments?: number;
  due_day: number;
  payment_schedule?: DebtPaymentSchedule;
  payment_days?: number[];
  interest_rate?: number;
  abono_applies_interest?: boolean;
  status?: DebtStatus;
  first_payment_date?: string | null;
}

/**
 * Tabla: public.kv_subscriptions
 */
export interface KvSubscription {
  id: string;
  user_id: string;
  name: string;
  category: SubscriptionCategory;
  monthly_amount: number;
  billing_day: number; // 1-31
  billing_cycle: BillingCycle;
  is_active: boolean;
  promo_amount: number | null;
  promo_end_date: string | null; // YYYY-MM-DD
  created_at: string;
}

export interface NewKvSubscriptionInput {
  name: string;
  category: SubscriptionCategory;
  monthly_amount: number;
  billing_day: number;
  billing_cycle: BillingCycle;
  is_active?: boolean;
  promo_amount?: number | null;
  promo_end_date?: string | null;
}

/**
 * Tabla: public.kv_salary_config
 */
export interface KvSalaryConfig {
  id: string;
  user_id: string;
  monthly_amount: number; // Salario Básico Mensual (Base Salarial)
  transport_allowance: number; // Auxilio de Transporte / No salarial
  payment_frequency: PaymentFrequency;
  pay_days: number[];
  exclude_saturdays: boolean;
  exclude_sundays: boolean;
  non_working_dates: string[]; // 'YYYY-MM-DD'[]
  shift_rule: ShiftRule;
  auto_register: boolean;
  deductions: SalaryDeduction[];
  updated_at: string;
}

export interface UpsertKvSalaryConfigInput {
  monthly_amount: number;
  transport_allowance: number;
  payment_frequency: PaymentFrequency;
  pay_days: number[];
  exclude_saturdays: boolean;
  exclude_sundays: boolean;
  non_working_dates: string[];
  shift_rule: ShiftRule;
  auto_register: boolean;
  deductions: SalaryDeduction[];
}

/**
 * Tabla: public.kv_user_balances
 */
export interface KvUserBalances {
  id: string;
  user_id: string;
  initial_balance: number;
  savings_balance: number;
  updated_at: string;
}

export interface UpsertKvUserBalancesInput {
  initial_balance: number;
  savings_balance: number;
}

/**
 * Tabla: public.kv_loans_given (Me deben — Préstamos otorgados)
 */
export interface KvLoanGiven {
  id: string;
  user_id: string;
  borrower_name: string;
  description: string | null;
  total_amount: number;
  remaining_amount: number;
  loan_date: string; // YYYY-MM-DD
  due_date: string | null; // YYYY-MM-DD
  status: LoanStatus;
  created_at: string;
}

export interface NewKvLoanGivenInput {
  borrower_name: string;
  description?: string | null;
  total_amount: number;
  remaining_amount: number;
  loan_date: string;
  due_date?: string | null;
  status?: LoanStatus;
}

/**
 * Tabla: public.kv_savings_goals
 */
export interface KvSavingsGoal {
  id: string;
  user_id: string;
  title: string;
  target_amount: number;
  current_amount: number;
  reference_url: string | null;
  created_at: string;
}

export interface NewKvSavingsGoalInput {
  title: string;
  target_amount: number;
  current_amount: number;
  reference_url?: string | null;
}

export interface TransactionFilterOptions {
  type?: 'all' | TransactionType;
  category?: string;
}

export interface NavigateOptions extends TransactionFilterOptions {
  debtsSubTab?: DebtsSubTab;
  subscriptionsSubTab?: SubscriptionsSubTab;
}

export interface MonthlyCashflowMetrics {
  monthKey: string; // YYYY-MM
  initialBalance: number;
  savingsBalance: number;
  totalAllTimeIncome: number;
  totalAllTimeExpenses: number;
  currentBalance: number; // initial_balance + totalAllTimeIncome - totalAllTimeExpenses
  projectedAfterCommitments: number; // currentBalance - pendingDebtThisMonth - pendingSubscriptionsThisMonth
  pendingSalaryThisMonth: number; // Salarios netos programados aún no registrados en el mes seleccionado
  projectedAfterCommitmentsWithSalary: number; // projectedAfterCommitments + pendingSalaryThisMonth
  monthlyIncome: number;
  variableExpenses: number;
  fixedDebtCommitment: number;
  paidDebtThisMonth: number;
  pendingDebtThisMonth: number;
  totalDebtRemaining: number;
  totalOwedToMe: number; // Suma de remaining_amount en kv_loans_given activos (NO se suma al Saldo Actual)
  houseMonthlyTotal: number; // Grupo 'casa' (Casa y Servicios Públicos)
  housePaidThisMonth: number;
  housePendingThisMonth: number;
  connectivityMonthlyTotal: number; // Grupo 'conectividad' (Telefonía, Internet y Planes)
  connectivityPaidThisMonth: number;
  connectivityPendingThisMonth: number;
  subscriptionsMonthlyTotal: number; // Grupo 'suscripciones' (Recortables)
  subscriptionsPaidThisMonth: number;
  subscriptionsPendingThisMonth: number;
  totalMonthlyExpenses: number; // Suma sin doble conteo de variables + deudas + casa + conectividad + suscripciones
  totalExpensesPaidThisMonth: number;
  totalExpensesPendingThisMonth: number;
  categoryBreakdown: Array<{
    category: string;
    total: number;
    percentage: number;
  }>;
}

export type ActiveTab =
  | 'dashboard'
  | 'debts'
  | 'subscriptions'
  | 'salary'
  | 'transactions'
  | 'savings';

export interface SubscriptionPeriodStatus {
  paidCount: number;
  txPaidCount: number;
  manualPaidCount: number;
  isManuallyMarkedPaid: boolean;
  trackingStartDate: string | null;
  expectedPayments: number;
  isFullyPaid: boolean;
  effectiveAmount: number;
  monthlyEquivalent: number;
  annualEquivalent: number;
  daysUntil: number;
  dayOfMonth: number;
  nextDateISO: string;
  scheduleLabel: string;
  promoActive: boolean;
  promoDaysRemaining: number;
  promoEndingSoon: boolean;
  promoEndMonthLabel: string;
}

export type ClosestPendingPayment =
  | {
      itemKey: string;
      kind: SubscriptionGroup;
      id: string;
      name: string;
      subtitle: string;
      amount: number;
      dayOfMonth: number;
      daysUntil: number;
      subscription: KvSubscription;
    }
  | {
      itemKey: string;
      kind: 'debt';
      id: string;
      name: string;
      subtitle: string;
      amount: number;
      dayOfMonth: number;
      daysUntil: number;
      debt: KvDebt;
    };

export interface DebtPeriodStatus {
  paidCount: number;
  expectedPayments: number;
  isFullyPaid: boolean;
  perPaymentAmount: number;
  monthlyPlannedAmount: number;
  remainingPlannedAmount: number;
  daysUntil: number;
  dayOfMonth: number;
  nextDateISO: string;
  scheduleLabel: string;
  isInGracePeriod: boolean;
}

export interface PeriodPaymentSummary {
  monthKey: string;
  monthRefDate: string;
  paidDebtIds: Set<string>;
  debtStatusById: Map<string, DebtPeriodStatus>;
  subscriptionStatusById: Map<string, SubscriptionPeriodStatus>;
  closestPendingPayment: ClosestPendingPayment | null;
}

export type ToastVariant = 'success' | 'error';

export interface ToastMessage {
  id: number;
  text: string;
  variant: ToastVariant;
}
