import { supabase } from './supabase';
import type {
  KvDebt,
  KvSavingsGoal,
  KvSubscription,
  KvTransaction,
  NewKvDebtInput,
  NewKvSavingsGoalInput,
  NewKvSubscriptionInput,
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
  subscriptions: KvSubscription[];
  savingsGoals: KvSavingsGoal[];
}> {
  const client = requireSupabase();
  const userId = await getAuthenticatedUserId();

  const [txRes, debtRes, subRes, goalRes] = await Promise.all([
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
      .from('kv_subscriptions')
      .select(
        'id, user_id, name, category, monthly_amount, billing_day, billing_cycle, is_active, created_at'
      )
      .eq('user_id', userId)
      .order('billing_day', { ascending: true }),
    client
      .from('kv_savings_goals')
      .select('id, user_id, title, target_amount, current_amount, reference_url, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false }),
  ]);

  if (txRes.error) throw txRes.error;
  if (debtRes.error) throw debtRes.error;
  if (subRes.error) throw subRes.error;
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
    subscriptions: (subRes.data ?? []).map((row) => ({
      ...row,
      monthly_amount: Number(row.monthly_amount),
      billing_day: Number(row.billing_day),
      is_active: Boolean(row.is_active),
    })) as KvSubscription[],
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
    })
    .select(
      'id, user_id, name, category, monthly_amount, billing_day, billing_cycle, is_active, created_at'
    )
    .single();

  if (error) throw error;
  return {
    ...data,
    monthly_amount: Number(data.monthly_amount),
    billing_day: Number(data.billing_day),
    is_active: Boolean(data.is_active),
  } as KvSubscription;
}

export async function updateKvSubscription(
  id: string,
  patch: Partial<
    Pick<
      KvSubscription,
      'name' | 'category' | 'monthly_amount' | 'billing_day' | 'billing_cycle' | 'is_active'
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
      'id, user_id, name, category, monthly_amount, billing_day, billing_cycle, is_active, created_at'
    )
    .single();

  if (error) throw error;
  return {
    ...data,
    monthly_amount: Number(data.monthly_amount),
    billing_day: Number(data.billing_day),
    is_active: Boolean(data.is_active),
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
