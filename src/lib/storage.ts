import { supabase } from './supabase';
import type {
  KvDebt,
  KvSavingsGoal,
  KvTransaction,
  NewKvDebtInput,
  NewKvSavingsGoalInput,
  NewKvTransactionInput,
} from '../types/database';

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
  savingsGoals: KvSavingsGoal[];
}> {
  const client = requireSupabase();
  const userId = await getAuthenticatedUserId();

  const [txRes, debtRes, goalRes] = await Promise.all([
    client
      .from('kv_transactions')
      .select('id, user_id, type, category, description, amount, date, debt_id, created_at')
      .eq('user_id', userId)
      .order('date', { ascending: false })
      .order('created_at', { ascending: false }),
    client
      .from('kv_debts')
      .select(
        'id, user_id, name, creditor, total_amount, remaining_amount, monthly_payment, total_installments, paid_installments, due_day, status, created_at'
      )
      .eq('user_id', userId)
      .order('due_day', { ascending: true }),
    client
      .from('kv_savings_goals')
      .select('id, user_id, title, target_amount, current_amount, reference_url, created_at')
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
    })) as KvTransaction[],
    debts: (debtRes.data ?? []).map((row) => ({
      ...row,
      total_amount: Number(row.total_amount),
      remaining_amount: Number(row.remaining_amount),
      monthly_payment: Number(row.monthly_payment),
      total_installments: Number(row.total_installments),
      paid_installments: Number(row.paid_installments),
      due_day: Number(row.due_day),
    })) as KvDebt[],
    savingsGoals: (goalRes.data ?? []).map((row) => ({
      ...row,
      target_amount: Number(row.target_amount),
      current_amount: Number(row.current_amount),
    })) as KvSavingsGoal[],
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
    })
    .select(
      'id, user_id, name, creditor, total_amount, remaining_amount, monthly_payment, total_installments, paid_installments, due_day, status, created_at'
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
      'id, user_id, name, creditor, total_amount, remaining_amount, monthly_payment, total_installments, paid_installments, due_day, status, created_at'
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
  patch: Partial<Pick<KvSavingsGoal, 'title' | 'target_amount' | 'current_amount' | 'reference_url'>>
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
