import { supabase } from './supabase';
import { getTodayISO } from './format';
import type {
  Debt,
  NewDebtInput,
  NewSavingsGoalInput,
  NewTransactionInput,
  SavingsGoal,
  Transaction,
} from '../types/database';

const DEMO_STORAGE_KEY = 'kredovault_demo_state_v1';

interface DemoState {
  transactions: Transaction[];
  debts: Debt[];
  savingsGoals: SavingsGoal[];
}

function createId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `kv-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function createInitialDemoState(userId: string): DemoState {
  const today = getTodayISO();
  const monthPrefix = today.slice(0, 7);
  const nowIso = new Date().toISOString();

  const debtNuId = createId();
  const debtMotoId = createId();
  const goalGpuId = createId();
  const goalRamId = createId();

  return {
    debts: [
      {
        id: debtNuId,
        user_id: userId,
        name: 'Tarjeta Nu Colombia',
        total_amount: 1800000,
        remaining_amount: 1200000,
        monthly_payment: 300000,
        due_day: 15,
        total_installments: 6,
        paid_installments: 2,
        is_recurring: false,
        notes: 'Compra monitor + accesorios',
        created_at: nowIso,
        updated_at: nowIso,
      },
      {
        id: debtMotoId,
        user_id: userId,
        name: 'Plan Internet Fibra + Celular',
        total_amount: 145000,
        remaining_amount: 145000,
        monthly_payment: 145000,
        due_day: 25,
        total_installments: 12,
        paid_installments: 3,
        is_recurring: true,
        notes: 'Compromiso mensual fijo',
        created_at: nowIso,
        updated_at: nowIso,
      },
    ],
    savingsGoals: [
      {
        id: goalGpuId,
        user_id: userId,
        component_name: 'NVIDIA RTX 4070 Super 12GB',
        category: 'GPU',
        target_amount: 2950000,
        saved_amount: 1150000,
        priority: 'alta',
        notes: 'Meta principal para workstation / gaming 1440p',
        created_at: nowIso,
        updated_at: nowIso,
      },
      {
        id: goalRamId,
        user_id: userId,
        component_name: 'Kit RAM 32GB DDR5 6000MHz',
        category: 'RAM',
        target_amount: 540000,
        saved_amount: 320000,
        priority: 'media',
        notes: '2x16GB EXPO CL30',
        created_at: nowIso,
        updated_at: nowIso,
      },
    ],
    transactions: [
      {
        id: createId(),
        user_id: userId,
        type: 'income',
        category: 'Salario',
        amount: 3200000,
        description: 'Nómina mensual',
        date: `${monthPrefix}-01`,
        debt_id: null,
        goal_id: null,
        created_at: nowIso,
      },
      {
        id: createId(),
        user_id: userId,
        type: 'expense',
        category: 'Hogar',
        amount: 850000,
        description: 'Arriendo y servicios',
        date: `${monthPrefix}-03`,
        debt_id: null,
        goal_id: null,
        created_at: nowIso,
      },
      {
        id: createId(),
        user_id: userId,
        type: 'expense',
        category: 'Comida',
        amount: 280000,
        description: 'Mercado quincenal',
        date: `${monthPrefix}-05`,
        debt_id: null,
        goal_id: null,
        created_at: nowIso,
      },
      {
        id: createId(),
        user_id: userId,
        type: 'expense',
        category: 'Transporte',
        amount: 120000,
        description: 'Recarga transporte y gasolina',
        date: `${monthPrefix}-07`,
        debt_id: null,
        goal_id: null,
        created_at: nowIso,
      },
      {
        id: createId(),
        user_id: userId,
        type: 'expense',
        category: 'Ahorro Hardware',
        amount: 250000,
        description: 'Abono meta RTX 4070 Super',
        date: today,
        debt_id: null,
        goal_id: goalGpuId,
        created_at: nowIso,
      },
    ],
  };
}

function readDemoState(userId: string): DemoState {
  try {
    const raw = localStorage.getItem(DEMO_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as DemoState;
      if (parsed && Array.isArray(parsed.transactions) && Array.isArray(parsed.debts) && Array.isArray(parsed.savingsGoals)) {
        return parsed;
      }
    }
  } catch {
    // ignore corrupted localStorage and recreate
  }
  const initial = createInitialDemoState(userId);
  localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(initial));
  return initial;
}

function writeDemoState(state: DemoState): void {
  localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(state));
}

export async function fetchAllData(userId: string, isDemo: boolean): Promise<DemoState> {
  if (isDemo || !supabase) {
    return readDemoState(userId);
  }

  const [txRes, debtRes, goalRes] = await Promise.all([
    supabase
      .from('transactions')
      .select('*')
      .eq('user_id', userId)
      .order('date', { ascending: false })
      .order('created_at', { ascending: false }),
    supabase
      .from('debts')
      .select('*')
      .eq('user_id', userId)
      .order('due_day', { ascending: true }),
    supabase
      .from('savings_goals')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false }),
  ]);

  if (txRes.error) throw txRes.error;
  if (debtRes.error) throw debtRes.error;
  if (goalRes.error) throw goalRes.error;

  return {
    transactions: (txRes.data ?? []).map((row) => ({
      ...row,
      amount: Number(row.amount),
    })) as Transaction[],
    debts: (debtRes.data ?? []).map((row) => ({
      ...row,
      total_amount: Number(row.total_amount),
      remaining_amount: Number(row.remaining_amount),
      monthly_payment: Number(row.monthly_payment),
    })) as Debt[],
    savingsGoals: (goalRes.data ?? []).map((row) => ({
      ...row,
      target_amount: Number(row.target_amount),
      saved_amount: Number(row.saved_amount),
    })) as SavingsGoal[],
  };
}

export async function createTransactionRecord(
  userId: string,
  input: NewTransactionInput,
  isDemo: boolean
): Promise<Transaction> {
  if (isDemo || !supabase) {
    const state = readDemoState(userId);
    const created: Transaction = {
      id: createId(),
      user_id: userId,
      type: input.type,
      category: input.category,
      amount: input.amount,
      description: input.description,
      date: input.date,
      debt_id: input.debt_id ?? null,
      goal_id: input.goal_id ?? null,
      created_at: new Date().toISOString(),
    };
    state.transactions = [created, ...state.transactions];
    writeDemoState(state);
    return created;
  }

  const { data, error } = await supabase
    .from('transactions')
    .insert({
      user_id: userId,
      type: input.type,
      category: input.category,
      amount: input.amount,
      description: input.description,
      date: input.date,
      debt_id: input.debt_id ?? null,
      goal_id: input.goal_id ?? null,
    })
    .select()
    .single();

  if (error) throw error;
  return { ...data, amount: Number(data.amount) } as Transaction;
}

export async function deleteTransactionRecord(
  userId: string,
  id: string,
  isDemo: boolean
): Promise<void> {
  if (isDemo || !supabase) {
    const state = readDemoState(userId);
    state.transactions = state.transactions.filter((t) => t.id !== id);
    writeDemoState(state);
    return;
  }

  const { error } = await supabase
    .from('transactions')
    .delete()
    .eq('id', id)
    .eq('user_id', userId);

  if (error) throw error;
}

export async function createDebtRecord(
  userId: string,
  input: NewDebtInput,
  isDemo: boolean
): Promise<Debt> {
  if (isDemo || !supabase) {
    const state = readDemoState(userId);
    const nowIso = new Date().toISOString();
    const created: Debt = {
      id: createId(),
      user_id: userId,
      name: input.name,
      total_amount: input.total_amount,
      remaining_amount: input.remaining_amount,
      monthly_payment: input.monthly_payment,
      due_day: input.due_day,
      total_installments: input.total_installments,
      paid_installments: input.paid_installments ?? 0,
      is_recurring: input.is_recurring ?? false,
      notes: input.notes ?? null,
      created_at: nowIso,
      updated_at: nowIso,
    };
    state.debts = [...state.debts, created].sort((a, b) => a.due_day - b.due_day);
    writeDemoState(state);
    return created;
  }

  const { data, error } = await supabase
    .from('debts')
    .insert({
      user_id: userId,
      name: input.name,
      total_amount: input.total_amount,
      remaining_amount: input.remaining_amount,
      monthly_payment: input.monthly_payment,
      due_day: input.due_day,
      total_installments: input.total_installments,
      paid_installments: input.paid_installments ?? 0,
      is_recurring: input.is_recurring ?? false,
      notes: input.notes ?? null,
    })
    .select()
    .single();

  if (error) throw error;
  return {
    ...data,
    total_amount: Number(data.total_amount),
    remaining_amount: Number(data.remaining_amount),
    monthly_payment: Number(data.monthly_payment),
  } as Debt;
}

export async function updateDebtRecord(
  userId: string,
  id: string,
  patch: Partial<Pick<Debt, 'remaining_amount' | 'paid_installments' | 'monthly_payment' | 'due_day' | 'name' | 'notes'>>,
  isDemo: boolean
): Promise<Debt> {
  if (isDemo || !supabase) {
    const state = readDemoState(userId);
    let updatedDebt: Debt | null = null;
    state.debts = state.debts.map((debt) => {
      if (debt.id !== id) return debt;
      updatedDebt = {
        ...debt,
        ...patch,
        updated_at: new Date().toISOString(),
      };
      return updatedDebt;
    });
    if (!updatedDebt) throw new Error('Deuda no encontrada');
    writeDemoState(state);
    return updatedDebt;
  }

  const { data, error } = await supabase
    .from('debts')
    .update(patch)
    .eq('id', id)
    .eq('user_id', userId)
    .select()
    .single();

  if (error) throw error;
  return {
    ...data,
    total_amount: Number(data.total_amount),
    remaining_amount: Number(data.remaining_amount),
    monthly_payment: Number(data.monthly_payment),
  } as Debt;
}

export async function deleteDebtRecord(
  userId: string,
  id: string,
  isDemo: boolean
): Promise<void> {
  if (isDemo || !supabase) {
    const state = readDemoState(userId);
    state.debts = state.debts.filter((d) => d.id !== id);
    writeDemoState(state);
    return;
  }

  const { error } = await supabase
    .from('debts')
    .delete()
    .eq('id', id)
    .eq('user_id', userId);

  if (error) throw error;
}

export async function createSavingsGoalRecord(
  userId: string,
  input: NewSavingsGoalInput,
  isDemo: boolean
): Promise<SavingsGoal> {
  if (isDemo || !supabase) {
    const state = readDemoState(userId);
    const nowIso = new Date().toISOString();
    const created: SavingsGoal = {
      id: createId(),
      user_id: userId,
      component_name: input.component_name,
      category: input.category,
      target_amount: input.target_amount,
      saved_amount: input.saved_amount,
      priority: input.priority,
      notes: input.notes ?? null,
      created_at: nowIso,
      updated_at: nowIso,
    };
    state.savingsGoals = [created, ...state.savingsGoals];
    writeDemoState(state);
    return created;
  }

  const { data, error } = await supabase
    .from('savings_goals')
    .insert({
      user_id: userId,
      component_name: input.component_name,
      category: input.category,
      target_amount: input.target_amount,
      saved_amount: input.saved_amount,
      priority: input.priority,
      notes: input.notes ?? null,
    })
    .select()
    .single();

  if (error) throw error;
  return {
    ...data,
    target_amount: Number(data.target_amount),
    saved_amount: Number(data.saved_amount),
  } as SavingsGoal;
}

export async function updateSavingsGoalRecord(
  userId: string,
  id: string,
  patch: Partial<Pick<SavingsGoal, 'saved_amount' | 'target_amount' | 'component_name' | 'priority' | 'notes'>>,
  isDemo: boolean
): Promise<SavingsGoal> {
  if (isDemo || !supabase) {
    const state = readDemoState(userId);
    let updatedGoal: SavingsGoal | null = null;
    state.savingsGoals = state.savingsGoals.map((goal) => {
      if (goal.id !== id) return goal;
      updatedGoal = {
        ...goal,
        ...patch,
        updated_at: new Date().toISOString(),
      };
      return updatedGoal;
    });
    if (!updatedGoal) throw new Error('Meta no encontrada');
    writeDemoState(state);
    return updatedGoal;
  }

  const { data, error } = await supabase
    .from('savings_goals')
    .update(patch)
    .eq('id', id)
    .eq('user_id', userId)
    .select()
    .single();

  if (error) throw error;
  return {
    ...data,
    target_amount: Number(data.target_amount),
    saved_amount: Number(data.saved_amount),
  } as SavingsGoal;
}

export async function deleteSavingsGoalRecord(
  userId: string,
  id: string,
  isDemo: boolean
): Promise<void> {
  if (isDemo || !supabase) {
    const state = readDemoState(userId);
    state.savingsGoals = state.savingsGoals.filter((g) => g.id !== id);
    writeDemoState(state);
    return;
  }

  const { error } = await supabase
    .from('savings_goals')
    .delete()
    .eq('id', id)
    .eq('user_id', userId);

  if (error) throw error;
}
