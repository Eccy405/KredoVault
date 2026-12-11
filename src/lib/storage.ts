import { supabase } from './supabase';
import type {
  KvDebt,
  KvLoanGiven,
  KvSalaryConfig,
  KvSavingsGoal,
  KvSubscription,
  KvTransaction,
  KvUserBalances,
  NewKvDebtInput,
  NewKvLoanGivenInput,
  NewKvSavingsGoalInput,
  NewKvSubscriptionInput,
  NewKvTransactionInput,
  SalaryDeduction,
  UpsertKvSalaryConfigInput,
  UpsertKvUserBalancesInput,
} from '../types/database';

function normalizeDeductions(raw: unknown): SalaryDeduction[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
    .map((item, idx) => ({
      id: typeof item.id === 'string' && item.id ? item.id : `ded-${idx}`,
      name: typeof item.name === 'string' ? item.name : 'Descuento',
      type: item.type === 'fixed' ? ('fixed' as const) : ('percentage' as const),
      value: Number.isFinite(Number(item.value)) ? Math.max(0, Number(item.value)) : 0,
    }))
    .filter((d) => d.name.trim().length > 0 && d.value > 0);
}

function requireSupabase() {
  if (!supabase) {
    throw new Error(
      'Supabase no está configurado. Define VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY en tu archivo .env.'
    );
  }
  return supabase;
}

async function getAuthenticatedUserId(): Promise<string> {
  const client = requireSupabase();
  const { data, error } = await client.auth.getUser();
  if (error) throw error;
  if (!data.user) {
    throw new Error('No hay una sesión activa en Supabase.');
  }
  return data.user.id;
}

export async function fetchAllKvData(): Promise<{
  transactions: KvTransaction[];
  debts: KvDebt[];
  loansGiven: KvLoanGiven[];
  subscriptions: KvSubscription[];
  savingsGoals: KvSavingsGoal[];
  salaryConfig: KvSalaryConfig | null;
  userBalances: KvUserBalances | null;
}> {
  const client = requireSupabase();
  const userId = await getAuthenticatedUserId();

  const [txRes, debtRes, loansRes, subRes, goalRes, salaryRes, balancesRes] = await Promise.all([
    client
      .from('kv_transactions')
      .select('id, user_id, type, category, description, amount, date, debt_id, created_at')
      .eq('user_id', userId)
      .order('date', { ascending: false })
      .order('created_at', { ascending: false }),
    client
      .from('kv_debts')
      .select(
        'id, user_id, name, creditor, total_amount, remaining_amount, monthly_payment, total_installments, paid_installments, due_day, status, first_payment_date, created_at'
      )
      .eq('user_id', userId)
      .order('due_day', { ascending: true }),
    client
      .from('kv_loans_given')
      .select(
        'id, user_id, borrower_name, description, total_amount, remaining_amount, loan_date, due_date, status, created_at'
      )
      .eq('user_id', userId)
      .order('loan_date', { ascending: false })
      .order('created_at', { ascending: false }),
    client
      .from('kv_subscriptions')
      .select(
        'id, user_id, name, category, monthly_amount, billing_day, billing_cycle, is_active, promo_amount, promo_end_date, created_at'
      )
      .eq('user_id', userId)
      .order('billing_day', { ascending: true }),
    client
      .from('kv_savings_goals')
      .select('id, user_id, title, target_amount, current_amount, reference_url, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false }),
    client
      .from('kv_salary_config')
      .select(
        'id, user_id, monthly_amount, transport_allowance, payment_frequency, pay_days, exclude_saturdays, exclude_sundays, non_working_dates, shift_rule, auto_register, deductions, updated_at'
      )
      .eq('user_id', userId)
      .maybeSingle(),
    client
      .from('kv_user_balances')
      .select('id, user_id, initial_balance, savings_balance, updated_at')
      .eq('user_id', userId)
      .maybeSingle(),
  ]);

  if (txRes.error) throw txRes.error;
  if (debtRes.error) throw debtRes.error;
  if (loansRes.error) throw loansRes.error;
  if (subRes.error) throw subRes.error;
  if (goalRes.error) throw goalRes.error;
  if (salaryRes.error) throw salaryRes.error;
  if (balancesRes.error) throw balancesRes.error;

  const rawSalary = salaryRes.data;
  const salaryConfig: KvSalaryConfig | null = rawSalary
    ? {
        ...rawSalary,
        monthly_amount: Number(rawSalary.monthly_amount),
        transport_allowance: Number(rawSalary.transport_allowance ?? 0),
        pay_days: Array.isArray(rawSalary.pay_days)
          ? rawSalary.pay_days.map((d: unknown) => Number(d))
          : [15, 31],
        exclude_saturdays: Boolean(rawSalary.exclude_saturdays),
        exclude_sundays: Boolean(rawSalary.exclude_sundays),
        non_working_dates: Array.isArray(rawSalary.non_working_dates)
          ? rawSalary.non_working_dates.map(String)
          : [],
        auto_register: Boolean(rawSalary.auto_register),
        deductions: normalizeDeductions(rawSalary.deductions),
      }
    : null;

  const rawBalances = balancesRes.data;
  const userBalances: KvUserBalances | null = rawBalances
    ? {
        ...rawBalances,
        initial_balance: Number(rawBalances.initial_balance),
        savings_balance: Number(rawBalances.savings_balance),
      }
    : null;

  return {
    transactions: (txRes.data ?? []).map((row) => ({
      ...row,
      amount: Number(row.amount),
    })) as KvTransaction[],
    debts: (debtRes.data ?? []).map((row) => ({
      ...row,
      total_amount: Number(row.total_amount),
      remaining_amount: Number(row.remaining_amount),
      monthly_payment: Number(row.monthly_payment),
      total_installments: Number(row.total_installments),
      paid_installments: Number(row.paid_installments),
      due_day: Number(row.due_day),
      first_payment_date: row.first_payment_date ?? null,
    })) as KvDebt[],
    loansGiven: (loansRes.data ?? []).map((row) => ({
      ...row,
      total_amount: Number(row.total_amount),
      remaining_amount: Number(row.remaining_amount),
    })) as KvLoanGiven[],
    subscriptions: (subRes.data ?? []).map((row) => ({
      ...row,
      monthly_amount: Number(row.monthly_amount),
      billing_day: Number(row.billing_day),
      is_active: Boolean(row.is_active),
      promo_amount: row.promo_amount != null ? Number(row.promo_amount) : null,
      promo_end_date: row.promo_end_date ?? null,
    })) as KvSubscription[],
    savingsGoals: (goalRes.data ?? []).map((row) => ({
      ...row,
      target_amount: Number(row.target_amount),
      current_amount: Number(row.current_amount),
    })) as KvSavingsGoal[],
    salaryConfig,
    userBalances,
  };
}

export async function createKvTransaction(
  input: NewKvTransactionInput
): Promise<KvTransaction> {
  const client = requireSupabase();
  const userId = await getAuthenticatedUserId();

  const { data, error } = await client
    .from('kv_transactions')
    .insert({
      user_id: userId,
      type: input.type,
      category: input.category,
      description: input.description,
      amount: input.amount,
      date: input.date,
      debt_id: input.debt_id ?? null,
    })
    .select('id, user_id, type, category, description, amount, date, debt_id, created_at')
    .single();

  if (error) throw error;
  return { ...data, amount: Number(data.amount) } as KvTransaction;
}

export async function deleteKvTransaction(id: string): Promise<void> {
  const client = requireSupabase();
  const userId = await getAuthenticatedUserId();

  const { error } = await client
    .from('kv_transactions')
    .delete()
    .eq('id', id)
    .eq('user_id', userId);

  if (error) throw error;
}

export async function createKvDebt(input: NewKvDebtInput): Promise<KvDebt> {
  const client = requireSupabase();
  const userId = await getAuthenticatedUserId();

  const remaining = Math.max(0, input.remaining_amount);
  const status = input.status ?? (remaining <= 0 ? 'paid' : 'active');

  const { data, error } = await client
    .from('kv_debts')
    .insert({
      user_id: userId,
      name: input.name,
      creditor: input.creditor,
      total_amount: input.total_amount,
      remaining_amount: remaining,
      monthly_payment: input.monthly_payment,
      total_installments: input.total_installments,
      paid_installments: input.paid_installments ?? 0,
      due_day: input.due_day,
      status,
      first_payment_date: input.first_payment_date?.trim() || null,
    })
    .select(
      'id, user_id, name, creditor, total_amount, remaining_amount, monthly_payment, total_installments, paid_installments, due_day, status, first_payment_date, created_at'
    )
    .single();

  if (error) throw error;
  return {
    ...data,
    total_amount: Number(data.total_amount),
    remaining_amount: Number(data.remaining_amount),
    monthly_payment: Number(data.monthly_payment),
    total_installments: Number(data.total_installments),
    paid_installments: Number(data.paid_installments),
    due_day: Number(data.due_day),
    first_payment_date: data.first_payment_date ?? null,
  } as KvDebt;
}

export async function updateKvDebt(
  id: string,
  patch: Partial<
    Pick<
      KvDebt,
      | 'name'
      | 'creditor'
      | 'total_amount'
      | 'remaining_amount'
      | 'monthly_payment'
      | 'total_installments'
      | 'paid_installments'
      | 'due_day'
      | 'status'
      | 'first_payment_date'
    >
  >
): Promise<KvDebt> {
  const client = requireSupabase();
  const userId = await getAuthenticatedUserId();

  const { data, error } = await client
    .from('kv_debts')
    .update(patch)
    .eq('id', id)
    .eq('user_id', userId)
    .select(
      'id, user_id, name, creditor, total_amount, remaining_amount, monthly_payment, total_installments, paid_installments, due_day, status, first_payment_date, created_at'
    )
    .single();

  if (error) throw error;
  return {
    ...data,
    total_amount: Number(data.total_amount),
    remaining_amount: Number(data.remaining_amount),
    monthly_payment: Number(data.monthly_payment),
    total_installments: Number(data.total_installments),
    paid_installments: Number(data.paid_installments),
    due_day: Number(data.due_day),
    first_payment_date: data.first_payment_date ?? null,
  } as KvDebt;
}

export async function deleteKvDebt(id: string): Promise<void> {
  const client = requireSupabase();
  const userId = await getAuthenticatedUserId();

  const { error } = await client
    .from('kv_debts')
    .delete()
    .eq('id', id)
    .eq('user_id', userId);

  if (error) throw error;
}

export async function createKvSubscription(
  input: NewKvSubscriptionInput
): Promise<KvSubscription> {
  const client = requireSupabase();
  const userId = await getAuthenticatedUserId();

  const { data, error } = await client
    .from('kv_subscriptions')
    .insert({
      user_id: userId,
      name: input.name,
      category: input.category,
      monthly_amount: input.monthly_amount,
      billing_day: input.billing_day,
      billing_cycle: input.billing_cycle,
      is_active: input.is_active ?? true,
      promo_amount:
        input.promo_amount != null && input.promo_amount > 0
          ? Math.round(input.promo_amount)
          : null,
      promo_end_date: input.promo_end_date?.trim() || null,
    })
    .select(
      'id, user_id, name, category, monthly_amount, billing_day, billing_cycle, is_active, promo_amount, promo_end_date, created_at'
    )
    .single();

  if (error) throw error;
  return {
    ...data,
    monthly_amount: Number(data.monthly_amount),
    billing_day: Number(data.billing_day),
    is_active: Boolean(data.is_active),
    promo_amount: data.promo_amount != null ? Number(data.promo_amount) : null,
    promo_end_date: data.promo_end_date ?? null,
  } as KvSubscription;
}

export async function updateKvSubscription(
  id: string,
  patch: Partial<
    Pick<
      KvSubscription,
      | 'name'
      | 'category'
      | 'monthly_amount'
      | 'billing_day'
      | 'billing_cycle'
      | 'is_active'
      | 'promo_amount'
      | 'promo_end_date'
    >
  >
): Promise<KvSubscription> {
  const client = requireSupabase();
  const userId = await getAuthenticatedUserId();

  const { data, error } = await client
    .from('kv_subscriptions')
    .update(patch)
    .eq('id', id)
    .eq('user_id', userId)
    .select(
      'id, user_id, name, category, monthly_amount, billing_day, billing_cycle, is_active, promo_amount, promo_end_date, created_at'
    )
    .single();

  if (error) throw error;
  return {
    ...data,
    monthly_amount: Number(data.monthly_amount),
    billing_day: Number(data.billing_day),
    is_active: Boolean(data.is_active),
    promo_amount: data.promo_amount != null ? Number(data.promo_amount) : null,
    promo_end_date: data.promo_end_date ?? null,
  } as KvSubscription;
}

export async function deleteKvSubscription(id: string): Promise<void> {
  const client = requireSupabase();
  const userId = await getAuthenticatedUserId();

  const { error } = await client
    .from('kv_subscriptions')
    .delete()
    .eq('id', id)
    .eq('user_id', userId);

  if (error) throw error;
}

export async function createKvSavingsGoal(
  input: NewKvSavingsGoalInput
): Promise<KvSavingsGoal> {
  const client = requireSupabase();
  const userId = await getAuthenticatedUserId();

  const { data, error } = await client
    .from('kv_savings_goals')
    .insert({
      user_id: userId,
      title: input.title,
      target_amount: input.target_amount,
      current_amount: input.current_amount,
      reference_url: input.reference_url?.trim() || null,
    })
    .select('id, user_id, title, target_amount, current_amount, reference_url, created_at')
    .single();

  if (error) throw error;
  return {
    ...data,
    target_amount: Number(data.target_amount),
    current_amount: Number(data.current_amount),
  } as KvSavingsGoal;
}

export async function updateKvSavingsGoal(
  id: string,
  patch: Partial<
    Pick<KvSavingsGoal, 'title' | 'target_amount' | 'current_amount' | 'reference_url'>
  >
): Promise<KvSavingsGoal> {
  const client = requireSupabase();
  const userId = await getAuthenticatedUserId();

  const { data, error } = await client
    .from('kv_savings_goals')
    .update(patch)
    .eq('id', id)
    .eq('user_id', userId)
    .select('id, user_id, title, target_amount, current_amount, reference_url, created_at')
    .single();

  if (error) throw error;
  return {
    ...data,
    target_amount: Number(data.target_amount),
    current_amount: Number(data.current_amount),
  } as KvSavingsGoal;
}

export async function deleteKvSavingsGoal(id: string): Promise<void> {
  const client = requireSupabase();
  const userId = await getAuthenticatedUserId();

  const { error } = await client
    .from('kv_savings_goals')
    .delete()
    .eq('id', id)
    .eq('user_id', userId);

  if (error) throw error;
}

export async function upsertKvSalaryConfig(
  input: UpsertKvSalaryConfigInput
): Promise<KvSalaryConfig> {
  const client = requireSupabase();
  const userId = await getAuthenticatedUserId();

  const { data, error } = await client
    .from('kv_salary_config')
    .upsert(
      {
        user_id: userId,
        monthly_amount: Math.round(input.monthly_amount),
        transport_allowance: Math.max(0, Math.round(input.transport_allowance ?? 0)),
        payment_frequency: input.payment_frequency,
        pay_days: input.pay_days,
        exclude_saturdays: input.exclude_saturdays,
        exclude_sundays: input.exclude_sundays,
        non_working_dates: input.non_working_dates,
        shift_rule: input.shift_rule,
        auto_register: input.auto_register,
        deductions: input.deductions ?? [],
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id' }
    )
    .select(
      'id, user_id, monthly_amount, transport_allowance, payment_frequency, pay_days, exclude_saturdays, exclude_sundays, non_working_dates, shift_rule, auto_register, deductions, updated_at'
    )
    .single();

  if (error) throw error;
  return {
    ...data,
    monthly_amount: Number(data.monthly_amount),
    transport_allowance: Number(data.transport_allowance ?? 0),
    pay_days: Array.isArray(data.pay_days)
      ? data.pay_days.map((d: unknown) => Number(d))
      : [15, 31],
    exclude_saturdays: Boolean(data.exclude_saturdays),
    exclude_sundays: Boolean(data.exclude_sundays),
    non_working_dates: Array.isArray(data.non_working_dates)
      ? data.non_working_dates.map(String)
      : [],
    auto_register: Boolean(data.auto_register),
    deductions: normalizeDeductions(data.deductions),
  } as KvSalaryConfig;
}

export async function upsertKvUserBalances(
  input: UpsertKvUserBalancesInput
): Promise<KvUserBalances> {
  const client = requireSupabase();
  const userId = await getAuthenticatedUserId();

  const { data, error } = await client
    .from('kv_user_balances')
    .upsert(
      {
        user_id: userId,
        initial_balance: Math.round(input.initial_balance),
        savings_balance: Math.max(0, Math.round(input.savings_balance)),
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id' }
    )
    .select('id, user_id, initial_balance, savings_balance, updated_at')
    .single();

  if (error) throw error;
  return {
    ...data,
    initial_balance: Number(data.initial_balance),
    savings_balance: Number(data.savings_balance),
  } as KvUserBalances;
}

export async function createKvLoanGiven(input: NewKvLoanGivenInput): Promise<KvLoanGiven> {
  const client = requireSupabase();
  const userId = await getAuthenticatedUserId();

  const remaining = Math.max(0, Math.round(input.remaining_amount));
  const status = input.status ?? (remaining <= 0 ? 'paid' : 'active');

  const { data, error } = await client
    .from('kv_loans_given')
    .insert({
      user_id: userId,
      borrower_name: input.borrower_name,
      description: input.description?.trim() || null,
      total_amount: Math.round(input.total_amount),
      remaining_amount: remaining,
      loan_date: input.loan_date,
      due_date: input.due_date?.trim() || null,
      status,
    })
    .select(
      'id, user_id, borrower_name, description, total_amount, remaining_amount, loan_date, due_date, status, created_at'
    )
    .single();

  if (error) throw error;
  return {
    ...data,
    total_amount: Number(data.total_amount),
    remaining_amount: Number(data.remaining_amount),
  } as KvLoanGiven;
}

export async function updateKvLoanGiven(
  id: string,
  patch: Partial<
    Pick<
      KvLoanGiven,
      'borrower_name' | 'description' | 'total_amount' | 'remaining_amount' | 'loan_date' | 'due_date' | 'status'
    >
  >
): Promise<KvLoanGiven> {
  const client = requireSupabase();
  const userId = await getAuthenticatedUserId();

  const { data, error } = await client
    .from('kv_loans_given')
    .update(patch)
    .eq('id', id)
    .eq('user_id', userId)
    .select(
      'id, user_id, borrower_name, description, total_amount, remaining_amount, loan_date, due_date, status, created_at'
    )
    .single();

  if (error) throw error;
  return {
    ...data,
    total_amount: Number(data.total_amount),
    remaining_amount: Number(data.remaining_amount),
  } as KvLoanGiven;
}

export async function deleteKvLoanGiven(id: string): Promise<void> {
  const client = requireSupabase();
  const userId = await getAuthenticatedUserId();

  const { error } = await client
    .from('kv_loans_given')
    .delete()
    .eq('id', id)
    .eq('user_id', userId);

  if (error) throw error;
}
