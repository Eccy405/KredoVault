import { supabase } from './supabase';
import { normalizeDebtSchedule } from './debts';
import type {
  DebtPaymentSchedule,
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

const DEBT_SCHEDULE_FALLBACK_KEY = 'eccyplan_debt_schedules_v1';
const DEBT_LOCAL_SYNC_DONE_KEY = 'eccyplan_debt_local_sync_done_v1';

/** Fecha/hora objetivo local para activar automáticamente la sincronización tras ejecutar el SQL (19 dic 2026, 00:00:00) */
export const AUTO_SYNC_DEBT_MIGRATION_TARGET = {
  year: 2026,
  monthIndex: 11, // Diciembre (0-based)
  day: 19,
  hour: 0,
  minute: 0,
  second: 0,
} as const;

interface CachedDebtSchedule {
  payment_schedule: DebtPaymentSchedule;
  payment_days: number[];
  interest_rate?: number;
  abono_applies_interest?: boolean;
}

function readSyncedLocalDebtIds(): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = window.localStorage.getItem(DEBT_LOCAL_SYNC_DONE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((id): id is string => typeof id === 'string' && id.length > 0));
  } catch {
    return new Set();
  }
}

function writeSyncedLocalDebtIds(ids: Set<string>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(DEBT_LOCAL_SYNC_DONE_KEY, JSON.stringify(Array.from(ids)));
  } catch {
    // noop
  }
}

function markLocalDebtSynced(debtId: string, synced: boolean): void {
  const ids = readSyncedLocalDebtIds();
  if (synced) {
    ids.add(debtId);
  } else {
    ids.delete(debtId);
  }
  writeSyncedLocalDebtIds(ids);
}

export function getPendingLocalDebtSyncCount(): number {
  const localMap = readLocalDebtSchedules();
  const syncedIds = readSyncedLocalDebtIds();
  return Object.keys(localMap).filter((id) => !syncedIds.has(id)).length;
}

function readLocalDebtSchedules(): Record<string, CachedDebtSchedule> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(DEBT_SCHEDULE_FALLBACK_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveLocalDebtSchedule(
  debtId: string,
  schedule: DebtPaymentSchedule,
  days: number[],
  interestRate?: number,
  abonoAppliesInterest?: boolean
): void {
  if (typeof window === 'undefined') return;
  try {
    const map = readLocalDebtSchedules();
    const prev = map[debtId];
    map[debtId] = {
      payment_schedule: schedule,
      payment_days: days,
      interest_rate: interestRate ?? prev?.interest_rate ?? 0,
      abono_applies_interest: abonoAppliesInterest ?? prev?.abono_applies_interest ?? false,
    };
    window.localStorage.setItem(DEBT_SCHEDULE_FALLBACK_KEY, JSON.stringify(map));
  } catch {
    // Ignorar errores de cuota de almacenamiento local
  }
}

function removeLocalDebtSchedule(debtId: string): void {
  if (typeof window === 'undefined') return;
  try {
    const map = readLocalDebtSchedules();
    if (debtId in map) {
      delete map[debtId];
      window.localStorage.setItem(DEBT_SCHEDULE_FALLBACK_KEY, JSON.stringify(map));
    }
  } catch {
    // noop
  }
}

function isMissingDebtScheduleColumnError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const errObj = error as { code?: string; message?: string; details?: string };
  const code = String(errObj.code ?? '');
  const msg = `${errObj.message ?? ''} ${errObj.details ?? ''}`.toLowerCase();
  return (
    code === '42703' ||
    code === 'PGRST204' ||
    msg.includes('payment_schedule') ||
    msg.includes('payment_days') ||
    msg.includes('interest_rate') ||
    msg.includes('abono_applies_interest')
  );
}

function mapDebtRow(
  row: Record<string, unknown>,
  localSchedules: Record<string, CachedDebtSchedule>,
  syncedLocalIds?: Set<string>
): KvDebt {
  const id = String(row.id);
  const dueDay = Number(row.due_day);
  const hasRemoteSchedule =
    typeof row.payment_schedule === 'string' && row.payment_schedule.length > 0;
  const fallback = localSchedules[id];
  const hasPendingLocalOverride = Boolean(fallback && syncedLocalIds && !syncedLocalIds.has(id));

  const useLocalSchedule = hasPendingLocalOverride || !hasRemoteSchedule;
  const normalized = normalizeDebtSchedule(
    useLocalSchedule ? fallback?.payment_schedule : row.payment_schedule,
    useLocalSchedule ? fallback?.payment_days : row.payment_days,
    dueDay
  );

  return {
    id,
    user_id: String(row.user_id),
    name: String(row.name),
    creditor: String(row.creditor),
    total_amount: Number(row.total_amount),
    remaining_amount: Number(row.remaining_amount),
    monthly_payment: Number(row.monthly_payment),
    total_installments: Number(row.total_installments),
    paid_installments: Number(row.paid_installments),
    due_day: dueDay,
    payment_schedule: normalized.payment_schedule,
    payment_days: normalized.payment_days,
    interest_rate:
      hasPendingLocalOverride && fallback?.interest_rate != null
        ? Number(fallback.interest_rate)
        : row.interest_rate != null
          ? Number(row.interest_rate)
          : (fallback?.interest_rate ?? 0),
    abono_applies_interest:
      hasPendingLocalOverride && fallback?.abono_applies_interest != null
        ? Boolean(fallback.abono_applies_interest)
        : row.abono_applies_interest != null
          ? Boolean(row.abono_applies_interest)
          : Boolean(fallback?.abono_applies_interest),
    status: (row.status === 'paid' ? 'paid' : 'active') as KvDebt['status'],
    first_payment_date: row.first_payment_date ? String(row.first_payment_date) : null,
    created_at: String(row.created_at),
  };
}

export interface LocalDebtSyncResult {
  syncedCount: number;
  pendingRemaining: number;
  columnsReady: boolean;
}

/**
 * Sube automáticamente a public.kv_debts todos los campos guardados localmente
 * (payment_schedule, payment_days, interest_rate, abono_applies_interest) en cuanto
 * las columnas existan en Supabase. Si aún no se ejecuta el ALTER TABLE, no lanza error
 * y mantiene los registros pendientes para el próximo intento o las 00:00 del 19.
 */
export async function syncLocalDebtSchedulesToSupabase(): Promise<LocalDebtSyncResult> {
  const localMap = readLocalDebtSchedules();
  const syncedIds = readSyncedLocalDebtIds();
  const pendingEntries = Object.entries(localMap).filter(([id]) => !syncedIds.has(id));

  if (pendingEntries.length === 0) {
    return { syncedCount: 0, pendingRemaining: 0, columnsReady: true };
  }

  if (!supabase) {
    return { syncedCount: 0, pendingRemaining: pendingEntries.length, columnsReady: false };
  }

  const client = requireSupabase();
  let userId: string;
  try {
    userId = await getAuthenticatedUserId();
  } catch {
    return { syncedCount: 0, pendingRemaining: pendingEntries.length, columnsReady: false };
  }

  let syncedCount = 0;

  for (const [debtId, cached] of pendingEntries) {
    const fallbackDay = cached.payment_days?.[0] ?? 15;
    const normalized = normalizeDebtSchedule(
      cached.payment_schedule,
      cached.payment_days,
      fallbackDay
    );

    const { error } = await client
      .from('kv_debts')
      .update({
        payment_schedule: normalized.payment_schedule,
        payment_days: normalized.payment_days,
        interest_rate: Number(cached.interest_rate ?? 0),
        abono_applies_interest: Boolean(cached.abono_applies_interest),
      })
      .eq('id', debtId)
      .eq('user_id', userId);

    if (error) {
      if (isMissingDebtScheduleColumnError(error)) {
        // Las columnas SQL aún no existen en Supabase; reintentar luego sin romper la app
        return {
          syncedCount,
          pendingRemaining: pendingEntries.length - syncedCount,
          columnsReady: false,
        };
      }
      // Error de red/fila eliminada: continuar con el resto sin marcar como sincronizado
      continue;
    }

    syncedIds.add(debtId);
    syncedCount += 1;
  }

  if (syncedCount > 0) {
    writeSyncedLocalDebtIds(syncedIds);
  }

  return {
    syncedCount,
    pendingRemaining: Math.max(0, pendingEntries.length - syncedCount),
    columnsReady: true,
  };
}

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
      .select('*')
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

  const localDebtSchedules = readLocalDebtSchedules();
  const syncedLocalDebtIds = readSyncedLocalDebtIds();

  return {
    transactions: (txRes.data ?? []).map((row) => ({
      ...row,
      amount: Number(row.amount),
    })) as KvTransaction[],
    debts: (debtRes.data ?? []).map((row) =>
      mapDebtRow(row as Record<string, unknown>, localDebtSchedules, syncedLocalDebtIds)
    ),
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

export interface DebtInstallmentOverride {
  customDate?: string | null; // YYYY-MM-DD
  txId?: string | null;
}

const DEBT_INSTALLMENT_OVERRIDES_KEY = 'eccyplan_debt_installment_overrides_v1';

export function readAllDebtInstallmentOverrides(): Record<
  string,
  Record<number, DebtInstallmentOverride>
> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(DEBT_INSTALLMENT_OVERRIDES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveDebtInstallmentOverride(
  debtId: string,
  slotNumber: number,
  override: DebtInstallmentOverride | null
): Record<string, Record<number, DebtInstallmentOverride>> {
  const all = readAllDebtInstallmentOverrides();
  const currentDebtMap = { ...(all[debtId] ?? {}) };
  if (!override || (!override.customDate && !override.txId)) {
    delete currentDebtMap[slotNumber];
  } else {
    currentDebtMap[slotNumber] = override;
  }
  const next = { ...all, [debtId]: currentDebtMap };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(DEBT_INSTALLMENT_OVERRIDES_KEY, JSON.stringify(next));
    } catch {
      // noop
    }
  }
  return next;
}

export async function updateKvTransaction(
  id: string,
  patch: Partial<Pick<KvTransaction, 'category' | 'description' | 'amount' | 'date' | 'debt_id'>>
): Promise<KvTransaction> {
  const client = requireSupabase();
  const userId = await getAuthenticatedUserId();

  const { data, error } = await client
    .from('kv_transactions')
    .update(patch)
    .eq('id', id)
    .eq('user_id', userId)
    .select('id, user_id, type, category, description, amount, date, debt_id, created_at')
    .single();

  if (error) throw error;
  return { ...data, amount: Number(data.amount) } as KvTransaction;
}

export async function updateKvTransactionCategory(
  id: string,
  category: string
): Promise<KvTransaction> {
  return updateKvTransaction(id, { category });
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
  const normalized = normalizeDebtSchedule(
    input.payment_schedule,
    input.payment_days,
    input.due_day
  );

  const basePayload = {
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
  };

  const extendedPayload = {
    ...basePayload,
    payment_schedule: normalized.payment_schedule,
    payment_days: normalized.payment_days,
    interest_rate: Number(input.interest_rate ?? 0),
    abono_applies_interest: Boolean(input.abono_applies_interest),
  };

  let { data, error } = await client
    .from('kv_debts')
    .insert(extendedPayload)
    .select('*')
    .single();

  let usedFallback = false;
  if (error && isMissingDebtScheduleColumnError(error)) {
    usedFallback = true;
    const retry = await client
      .from('kv_debts')
      .insert(basePayload)
      .select('*')
      .single();
    data = retry.data;
    error = retry.error;
  }

  if (error) throw error;

  const createdId = String((data as Record<string, unknown>).id);
  saveLocalDebtSchedule(
    createdId,
    normalized.payment_schedule,
    normalized.payment_days,
    Number(input.interest_rate ?? 0),
    Boolean(input.abono_applies_interest)
  );
  markLocalDebtSynced(createdId, !usedFallback);
  return mapDebtRow(data as Record<string, unknown>, {
    [createdId]: {
      ...normalized,
      interest_rate: Number(input.interest_rate ?? 0),
      abono_applies_interest: Boolean(input.abono_applies_interest),
    },
  });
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
      | 'payment_schedule'
      | 'payment_days'
      | 'interest_rate'
      | 'abono_applies_interest'
      | 'status'
      | 'first_payment_date'
    >
  >
): Promise<KvDebt> {
  const client = requireSupabase();
  const userId = await getAuthenticatedUserId();

  const hasSchedulePatch =
    patch.payment_schedule !== undefined || patch.payment_days !== undefined;
  const normalizedPatch = hasSchedulePatch
    ? normalizeDebtSchedule(patch.payment_schedule, patch.payment_days, patch.due_day ?? 15)
    : null;

  const extendedPatch = normalizedPatch
    ? {
        ...patch,
        payment_schedule: normalizedPatch.payment_schedule,
        payment_days: normalizedPatch.payment_days,
      }
    : patch;

  let { data, error } = await client
    .from('kv_debts')
    .update(extendedPatch)
    .eq('id', id)
    .eq('user_id', userId)
    .select('*')
    .single();

  let usedFallback = false;
  if (error && isMissingDebtScheduleColumnError(error)) {
    usedFallback = true;
    const fallbackPatch = { ...patch };
    delete fallbackPatch.payment_schedule;
    delete fallbackPatch.payment_days;
    delete fallbackPatch.interest_rate;
    delete fallbackPatch.abono_applies_interest;

    if (Object.keys(fallbackPatch).length > 0) {
      const retry = await client
        .from('kv_debts')
        .update(fallbackPatch)
        .eq('id', id)
        .eq('user_id', userId)
        .select('*')
        .single();
      data = retry.data;
      error = retry.error;
    } else {
      const fetchExisting = await client
        .from('kv_debts')
        .select('*')
        .eq('id', id)
        .eq('user_id', userId)
        .single();
      data = fetchExisting.data;
      error = fetchExisting.error;
    }
  }

  if (error) throw error;

  if (
    normalizedPatch ||
    patch.interest_rate !== undefined ||
    patch.abono_applies_interest !== undefined
  ) {
    const existingLocal = readLocalDebtSchedules()[id];
    saveLocalDebtSchedule(
      id,
      normalizedPatch?.payment_schedule ?? existingLocal?.payment_schedule ?? 'fixed',
      normalizedPatch?.payment_days ?? existingLocal?.payment_days ?? [patch.due_day ?? 15],
      patch.interest_rate ?? existingLocal?.interest_rate,
      patch.abono_applies_interest ?? existingLocal?.abono_applies_interest
    );
    markLocalDebtSynced(id, !usedFallback);
  }
  const localMap = readLocalDebtSchedules();
  const syncedLocalIds = readSyncedLocalDebtIds();
  return mapDebtRow(data as Record<string, unknown>, localMap, syncedLocalIds);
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
  removeLocalDebtSchedule(id);
  markLocalDebtSynced(id, false);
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
