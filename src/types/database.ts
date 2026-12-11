export type TransactionType = 'income' | 'expense';

export const EXPENSE_CATEGORIES = [
  'Transporte',
  'Comida',
  'Mascota',
  'Hogar',
  'Deudas',
  'Ocio',
  'Ahorro Hardware',
] as const;

export const INCOME_CATEGORIES = [
  'Salario',
  'Freelance',
  'Rendimientos',
  'Otros Ingresos',
] as const;

export const HARDWARE_CATEGORIES = [
  'GPU',
  'CPU',
  'RAM',
  'Almacenamiento',
  'Motherboard',
  'Fuente / PSU',
  'Gabinete / Refrigeración',
  'Monitor',
  'Periféricos',
  'Otro',
] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];
export type IncomeCategory = (typeof INCOME_CATEGORIES)[number];
export type HardwarePriority = 'alta' | 'media' | 'baja';

export interface Transaction {
  id: string;
  user_id: string;
  type: TransactionType;
  category: string;
  amount: number;
  description: string;
  date: string; // YYYY-MM-DD
  debt_id: string | null;
  goal_id: string | null;
  created_at: string;
}

export interface NewTransactionInput {
  type: TransactionType;
  category: string;
  amount: number;
  description: string;
  date: string;
  debt_id?: string | null;
  goal_id?: string | null;
}

export interface Debt {
  id: string;
  user_id: string;
  name: string;
  total_amount: number;
  remaining_amount: number;
  monthly_payment: number;
  due_day: number;
  total_installments: number;
  paid_installments: number;
  is_recurring: boolean;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface NewDebtInput {
  name: string;
  total_amount: number;
  remaining_amount: number;
  monthly_payment: number;
  due_day: number;
  total_installments: number;
  paid_installments?: number;
  is_recurring?: boolean;
  notes?: string;
}

export interface SavingsGoal {
  id: string;
  user_id: string;
  component_name: string;
  category: string;
  target_amount: number;
  saved_amount: number;
  priority: HardwarePriority;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface NewSavingsGoalInput {
  component_name: string;
  category: string;
  target_amount: number;
  saved_amount: number;
  priority: HardwarePriority;
  notes?: string;
}

export interface MonthlyCashflowMetrics {
  monthKey: string; // YYYY-MM
  monthlyIncome: number;
  variableExpenses: number;
  fixedDebtCommitment: number;
  paidDebtThisMonth: number;
  pendingDebtThisMonth: number;
  realFreeBalance: number;
  hardwareSavedThisMonth: number;
  categoryBreakdown: Array<{
    category: string;
    total: number;
    percentage: number;
  }>;
}

export type ActiveTab = 'dashboard' | 'debts' | 'transactions' | 'hardware';
