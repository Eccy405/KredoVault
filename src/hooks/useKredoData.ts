import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  createKvDebt,
  createKvSavingsGoal,
  createKvSubscription,
  createKvTransaction,
  deleteKvDebt,
  deleteKvSavingsGoal,
  deleteKvSubscription,
  deleteKvTransaction,
  fetchAllKvData,
  updateKvDebt,
  updateKvSavingsGoal,
  updateKvSubscription,
} from '../lib/storage';
import { getTodayISO } from '../lib/format';
import {
  SUBSCRIPTION_CATEGORIES,
  type KvDebt,
  type KvSavingsGoal,
  type KvSubscription,
  type KvTransaction,
  type MonthlyCashflowMetrics,
  type NewKvDebtInput,
  type NewKvSavingsGoalInput,
  type NewKvSubscriptionInput,
  type NewKvTransactionInput,
} from '../types/database';

interface UseKredoDataParams {
  userId: string | null;
  selectedMonth: string; // YYYY-MM
}

const SUBSCRIPTION_CATEGORY_SET = new Set<string>(SUBSCRIPTION_CATEGORIES);

export function getSubscriptionPaymentDescription(subscriptionName: string): string {
  return `Mensualidad: ${subscriptionName}`;
}

export function useKredoData({ userId, selectedMonth }: UseKredoDataParams) {
  const [transactions, setTransactions] = useState<KvTransaction[]>([]);
  const [debts, setDebts] = useState<KvDebt[]>([]);
  const [subscriptions, setSubscriptions] = useState<KvSubscription[]>([]);
  const [savingsGoals, setSavingsGoals] = useState<KvSavingsGoal[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!userId) {
      setTransactions([]);
      setDebts([]);
      setSubscriptions([]);
      setSavingsGoals([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const data = await fetchAllKvData();
      setTransactions(data.transactions);
      setDebts(data.debts);
      setSubscriptions(data.subscriptions);
      setSavingsGoals(data.savingsGoals);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Error cargando los datos desde Supabase';
      setError(message);
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const addTransaction = useCallback(
    async (input: NewKvTransactionInput) => {
      if (!userId) return;
      const created = await createKvTransaction(input);
      setTransactions((prev) =>
        [created, ...prev].sort((a, b) => b.date.localeCompare(a.date))
      );
      return created;
    },
    [userId]
  );

  const removeTransaction = useCallback(
    async (id: string) => {
      if (!userId) return;
      await deleteKvTransaction(id);
      setTransactions((prev) => prev.filter((t) => t.id !== id));
    },
    [userId]
  );

  const addDebt = useCallback(
    async (input: NewKvDebtInput) => {
      if (!userId) return;
      const created = await createKvDebt(input);
      setDebts((prev) => [...prev, created].sort((a, b) => a.due_day - b.due_day));
      return created;
    },
    [userId]
  );

  const removeDebt = useCallback(
    async (id: string) => {
      if (!userId) return;
      await deleteKvDebt(id);
      setDebts((prev) => prev.filter((d) => d.id !== id));
    },
    [userId]
  );

  /**
   * Registra el pago de una cuota en public.kv_debts:
   * 1. Calcula el monto efectivo (min(monthly_payment, remaining_amount)).
   * 2. Actualiza remaining_amount, paid_installments y status ('paid' si remaining_amount <= 0).
   * 3. Inserta automáticamente el movimiento de egreso en public.kv_transactions vinculando debt_id.
   */
  const payDebtInstallment = useCallback(
    async (debt: KvDebt, customAmount?: number) => {
      if (!userId || debt.status === 'paid' || debt.remaining_amount <= 0) return;

      const requestedAmount =
        customAmount && customAmount > 0 ? customAmount : debt.monthly_payment;
      const effectiveAmount = Math.min(requestedAmount, debt.remaining_amount);

      if (effectiveAmount <= 0) return;

      const nextRemaining = Math.max(0, debt.remaining_amount - effectiveAmount);
      const nextPaidInstallments = debt.paid_installments + 1;
      const nextStatus = nextRemaining <= 0 ? 'paid' : 'active';

      const updatedDebt = await updateKvDebt(debt.id, {
        remaining_amount: nextRemaining,
        paid_installments: nextPaidInstallments,
        status: nextStatus,
      });

      const createdTx = await createKvTransaction({
        type: 'expense',
        category: 'Deudas',
        amount: effectiveAmount,
        description: `Cuota #${nextPaidInstallments} - ${debt.name} (${debt.creditor})`,
        date: getTodayISO(),
        debt_id: debt.id,
      });

      setDebts((prev) => prev.map((d) => (d.id === debt.id ? updatedDebt : d)));
      setTransactions((prev) =>
        [createdTx, ...prev].sort((a, b) => b.date.localeCompare(a.date))
      );

      return { updatedDebt, createdTx };
    },
    [userId]
  );

  // --- Mensualidades y Suscripciones (public.kv_subscriptions) ---

  const addSubscription = useCallback(
    async (input: NewKvSubscriptionInput) => {
      if (!userId) return;
      const created = await createKvSubscription(input);
      setSubscriptions((prev) =>
        [...prev, created].sort((a, b) => a.billing_day - b.billing_day)
      );
      return created;
    },
    [userId]
  );

  const editSubscription = useCallback(
    async (
      id: string,
      patch: Partial<
        Pick<
          KvSubscription,
          'name' | 'category' | 'monthly_amount' | 'billing_day' | 'billing_cycle' | 'is_active'
        >
      >
    ) => {
      if (!userId) return;
      const updated = await updateKvSubscription(id, patch);
      setSubscriptions((prev) =>
        prev
          .map((s) => (s.id === id ? updated : s))
          .sort((a, b) => a.billing_day - b.billing_day)
      );
      return updated;
    },
    [userId]
  );

  const toggleSubscriptionActive = useCallback(
    async (subscription: KvSubscription) => {
      return editSubscription(subscription.id, { is_active: !subscription.is_active });
    },
    [editSubscription]
  );

  const removeSubscription = useCallback(
    async (id: string) => {
      if (!userId) return;
      await deleteKvSubscription(id);
      setSubscriptions((prev) => prev.filter((s) => s.id !== id));
    },
    [userId]
  );

  /**
   * Registra el pago mensual de una suscripción activa en public.kv_transactions
   * con la categoría de la suscripción y la fecha actual, sin descontar ningún saldo total.
   */
  const paySubscription = useCallback(
    async (subscription: KvSubscription) => {
      if (!userId || !subscription.is_active) return;

      const createdTx = await createKvTransaction({
        type: 'expense',
        category: subscription.category,
        amount: subscription.monthly_amount,
        description: getSubscriptionPaymentDescription(subscription.name),
        date: getTodayISO(),
        debt_id: null,
      });

      setTransactions((prev) =>
        [createdTx, ...prev].sort((a, b) => b.date.localeCompare(a.date))
      );

      return createdTx;
    },
    [userId]
  );

  // --- Alcancía Hardware (public.kv_savings_goals) ---

  const addSavingsGoal = useCallback(
    async (input: NewKvSavingsGoalInput) => {
      if (!userId) return;
      const created = await createKvSavingsGoal(input);
      setSavingsGoals((prev) => [created, ...prev]);
      return created;
    },
    [userId]
  );

  const removeSavingsGoal = useCallback(
    async (id: string) => {
      if (!userId) return;
      await deleteKvSavingsGoal(id);
      setSavingsGoals((prev) => prev.filter((g) => g.id !== id));
    },
    [userId]
  );

  const contributeToGoal = useCallback(
    async (goal: KvSavingsGoal, amount: number, registerExpense: boolean) => {
      if (!userId || amount <= 0) return;

      const nextCurrent = goal.current_amount + amount;
      const updatedGoal = await updateKvSavingsGoal(goal.id, {
        current_amount: nextCurrent,
      });

      setSavingsGoals((prev) => prev.map((g) => (g.id === goal.id ? updatedGoal : g)));

      if (registerExpense) {
        const createdTx = await createKvTransaction({
          type: 'expense',
          category: 'Ahorro Hardware',
          amount,
          description: `Abono meta PC: ${goal.title}`,
          date: getTodayISO(),
          debt_id: null,
        });
        setTransactions((prev) =>
          [createdTx, ...prev].sort((a, b) => b.date.localeCompare(a.date))
        );
      }

      return updatedGoal;
    },
    [userId]
  );

  const metrics: MonthlyCashflowMetrics = useMemo(() => {
    const monthTx = transactions.filter((tx) => tx.date.startsWith(selectedMonth));

    const monthlyIncome = monthTx
      .filter((tx) => tx.type === 'income')
      .reduce((acc, tx) => acc + tx.amount, 0);

    const isDebtTx = (tx: KvTransaction) =>
      tx.type === 'expense' && (tx.category === 'Deudas' || tx.debt_id !== null);

    const isSubscriptionTx = (tx: KvTransaction) =>
      tx.type === 'expense' &&
      !isDebtTx(tx) &&
      (SUBSCRIPTION_CATEGORY_SET.has(tx.category) ||
        (tx.description ?? '').startsWith('Mensualidad:'));

    const variableExpenses = monthTx
      .filter((tx) => tx.type === 'expense' && !isDebtTx(tx) && !isSubscriptionTx(tx))
      .reduce((acc, tx) => acc + tx.amount, 0);

    // 1. Obligación en Deudas (kv_debts)
    const paidDebtThisMonth = monthTx
      .filter(isDebtTx)
      .reduce((acc, tx) => acc + tx.amount, 0);

    const paidDebtIdsThisMonth = new Set(
      monthTx.filter((tx) => tx.debt_id).map((tx) => tx.debt_id as string)
    );

    const remainingPlannedDebts = debts.reduce((acc, debt) => {
      const isActive = debt.status === 'active' && debt.remaining_amount > 0;
      if (!isActive) return acc;
      if (paidDebtIdsThisMonth.has(debt.id)) return acc;
      return acc + Math.min(debt.monthly_payment, debt.remaining_amount);
    }, 0);

    const fixedDebtCommitment = paidDebtThisMonth + remainingPlannedDebts;
    const pendingDebtThisMonth = remainingPlannedDebts;

    // 2. Obligación en Mensualidades Activas (kv_subscriptions)
    const monthSubscriptionTxs = monthTx.filter(isSubscriptionTx);
    const paidSubscriptionsThisMonth = monthSubscriptionTxs.reduce(
      (acc, tx) => acc + tx.amount,
      0
    );

    const paidSubscriptionDescs = new Set(
      monthSubscriptionTxs.map((tx) => (tx.description ?? '').trim().toLowerCase())
    );

    const remainingPlannedSubscriptions = subscriptions.reduce((acc, sub) => {
      if (!sub.is_active) return acc;
      const expectedDesc = getSubscriptionPaymentDescription(sub.name).toLowerCase();
      if (paidSubscriptionDescs.has(expectedDesc)) return acc;
      return acc + sub.monthly_amount;
    }, 0);

    const activeSubscriptionsCommitment =
      paidSubscriptionsThisMonth + remainingPlannedSubscriptions;
    const pendingSubscriptionsThisMonth = remainingPlannedSubscriptions;

    // Saldo Real Libre = Ingresos - Gastos Variables - Deudas - Mensualidades Activas
    const realFreeBalance =
      monthlyIncome -
      variableExpenses -
      fixedDebtCommitment -
      activeSubscriptionsCommitment;

    const hardwareSavedThisMonth = monthTx
      .filter((tx) => tx.type === 'expense' && tx.category === 'Ahorro Hardware')
      .reduce((acc, tx) => acc + tx.amount, 0);

    const totalsByCategory = new Map<string, number>();
    const allMonthExpenses = monthTx.filter((tx) => tx.type === 'expense');
    const totalExpenses = allMonthExpenses.reduce((acc, tx) => acc + tx.amount, 0);

    for (const tx of allMonthExpenses) {
      totalsByCategory.set(tx.category, (totalsByCategory.get(tx.category) ?? 0) + tx.amount);
    }

    const categoryBreakdown = Array.from(totalsByCategory.entries())
      .map(([category, total]) => ({
        category,
        total,
        percentage: totalExpenses > 0 ? Math.round((total / totalExpenses) * 100) : 0,
      }))
      .sort((a, b) => b.total - a.total);

    return {
      monthKey: selectedMonth,
      monthlyIncome,
      variableExpenses,
      fixedDebtCommitment,
      paidDebtThisMonth,
      pendingDebtThisMonth,
      activeSubscriptionsCommitment,
      paidSubscriptionsThisMonth,
      pendingSubscriptionsThisMonth,
      realFreeBalance,
      hardwareSavedThisMonth,
      categoryBreakdown,
    };
  }, [transactions, debts, subscriptions, selectedMonth]);

  return {
    transactions,
    debts,
    subscriptions,
    savingsGoals,
    metrics,
    loading,
    error,
    refresh,
    addTransaction,
    removeTransaction,
    addDebt,
    removeDebt,
    payDebtInstallment,
    addSubscription,
    editSubscription,
    toggleSubscriptionActive,
    removeSubscription,
    paySubscription,
    addSavingsGoal,
    removeSavingsGoal,
    contributeToGoal,
  };
}
