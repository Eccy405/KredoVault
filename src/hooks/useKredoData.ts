import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  createDebtRecord,
  createSavingsGoalRecord,
  createTransactionRecord,
  deleteDebtRecord,
  deleteSavingsGoalRecord,
  deleteTransactionRecord,
  fetchAllData,
  updateDebtRecord,
  updateSavingsGoalRecord,
} from '../lib/storage';
import { getTodayISO } from '../lib/format';
import type {
  Debt,
  MonthlyCashflowMetrics,
  NewDebtInput,
  NewSavingsGoalInput,
  NewTransactionInput,
  SavingsGoal,
  Transaction,
} from '../types/database';

interface UseKredoDataParams {
  userId: string | null;
  isDemo: boolean;
  selectedMonth: string; // YYYY-MM
}

export function useKredoData({ userId, isDemo, selectedMonth }: UseKredoDataParams) {
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [debts, setDebts] = useState<Debt[]>([]);
  const [savingsGoals, setSavingsGoals] = useState<SavingsGoal[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!userId) {
      setTransactions([]);
      setDebts([]);
      setSavingsGoals([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const data = await fetchAllData(userId, isDemo);
      setTransactions(data.transactions);
      setDebts(data.debts);
      setSavingsGoals(data.savingsGoals);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Error cargando los datos de KredoVault';
      setError(message);
    } finally {
      setLoading(false);
    }
  }, [userId, isDemo]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const addTransaction = useCallback(
    async (input: NewTransactionInput) => {
      if (!userId) return;
      const created = await createTransactionRecord(userId, input, isDemo);
      setTransactions((prev) =>
        [created, ...prev].sort((a, b) => b.date.localeCompare(a.date))
      );
      return created;
    },
    [userId, isDemo]
  );

  const removeTransaction = useCallback(
    async (id: string) => {
      if (!userId) return;
      await deleteTransactionRecord(userId, id, isDemo);
      setTransactions((prev) => prev.filter((t) => t.id !== id));
    },
    [userId, isDemo]
  );

  const addDebt = useCallback(
    async (input: NewDebtInput) => {
      if (!userId) return;
      const created = await createDebtRecord(userId, input, isDemo);
      setDebts((prev) => [...prev, created].sort((a, b) => a.due_day - b.due_day));
      return created;
    },
    [userId, isDemo]
  );

  const removeDebt = useCallback(
    async (id: string) => {
      if (!userId) return;
      await deleteDebtRecord(userId, id, isDemo);
      setDebts((prev) => prev.filter((d) => d.id !== id));
    },
    [userId, isDemo]
  );

  /**
   * Registra el pago de una cuota de deuda:
   * 1. Descuenta el monto del saldo pendiente (si no es recurrente indefinida).
   * 2. Incrementa paid_installments.
   * 3. Crea automáticamente el movimiento de egreso en categoría 'Deudas'.
   */
  const payDebtInstallment = useCallback(
    async (debt: Debt, customAmount?: number) => {
      if (!userId) return;
      const effectiveAmount = customAmount && customAmount > 0
        ? debt.is_recurring
          ? customAmount
          : Math.min(customAmount, debt.remaining_amount)
        : debt.is_recurring
          ? debt.monthly_payment
          : Math.min(debt.monthly_payment, debt.remaining_amount);

      if (effectiveAmount <= 0) return;

      const nextRemaining = debt.is_recurring
        ? debt.remaining_amount
        : Math.max(0, debt.remaining_amount - effectiveAmount);
      const nextPaidInstallments = debt.paid_installments + 1;

      const updatedDebt = await updateDebtRecord(
        userId,
        debt.id,
        {
          remaining_amount: nextRemaining,
          paid_installments: nextPaidInstallments,
        },
        isDemo
      );

      const createdTx = await createTransactionRecord(
        userId,
        {
          type: 'expense',
          category: 'Deudas',
          amount: effectiveAmount,
          description: `Cuota #${nextPaidInstallments} - ${debt.name}`,
          date: getTodayISO(),
          debt_id: debt.id,
        },
        isDemo
      );

      setDebts((prev) => prev.map((d) => (d.id === debt.id ? updatedDebt : d)));
      setTransactions((prev) =>
        [createdTx, ...prev].sort((a, b) => b.date.localeCompare(a.date))
      );

      return { updatedDebt, createdTx };
    },
    [userId, isDemo]
  );

  const addSavingsGoal = useCallback(
    async (input: NewSavingsGoalInput) => {
      if (!userId) return;
      const created = await createSavingsGoalRecord(userId, input, isDemo);
      setSavingsGoals((prev) => [created, ...prev]);
      return created;
    },
    [userId, isDemo]
  );

  const removeSavingsGoal = useCallback(
    async (id: string) => {
      if (!userId) return;
      await deleteSavingsGoalRecord(userId, id, isDemo);
      setSavingsGoals((prev) => prev.filter((g) => g.id !== id));
    },
    [userId, isDemo]
  );

  const contributeToGoal = useCallback(
    async (goal: SavingsGoal, amount: number, registerExpense: boolean) => {
      if (!userId || amount <= 0) return;
      const nextSaved = goal.saved_amount + amount;
      const updatedGoal = await updateSavingsGoalRecord(
        userId,
        goal.id,
        { saved_amount: nextSaved },
        isDemo
      );

      setSavingsGoals((prev) => prev.map((g) => (g.id === goal.id ? updatedGoal : g)));

      if (registerExpense) {
        const createdTx = await createTransactionRecord(
          userId,
          {
            type: 'expense',
            category: 'Ahorro Hardware',
            amount,
            description: `Abono meta PC: ${goal.component_name}`,
            date: getTodayISO(),
            goal_id: goal.id,
          },
          isDemo
        );
        setTransactions((prev) =>
          [createdTx, ...prev].sort((a, b) => b.date.localeCompare(a.date))
        );
      }

      return updatedGoal;
    },
    [userId, isDemo]
  );

  const metrics: MonthlyCashflowMetrics = useMemo(() => {
    const monthTx = transactions.filter((tx) => tx.date.startsWith(selectedMonth));

    const monthlyIncome = monthTx
      .filter((tx) => tx.type === 'income')
      .reduce((acc, tx) => acc + tx.amount, 0);

    const isDebtTx = (tx: Transaction) =>
      tx.type === 'expense' && (tx.category === 'Deudas' || tx.debt_id !== null);

    const variableExpenses = monthTx
      .filter((tx) => tx.type === 'expense' && !isDebtTx(tx))
      .reduce((acc, tx) => acc + tx.amount, 0);

    const paidDebtThisMonth = monthTx
      .filter(isDebtTx)
      .reduce((acc, tx) => acc + tx.amount, 0);

    const paidDebtIdsThisMonth = new Set(
      monthTx.filter((tx) => tx.debt_id).map((tx) => tx.debt_id as string)
    );

    const remainingPlannedDebts = debts.reduce((acc, debt) => {
      const active = debt.is_recurring || debt.remaining_amount > 0;
      if (!active) return acc;
      if (paidDebtIdsThisMonth.has(debt.id)) return acc;
      const dueAmount = debt.is_recurring
        ? debt.monthly_payment
        : Math.min(debt.monthly_payment, debt.remaining_amount);
      return acc + dueAmount;
    }, 0);

    const fixedDebtCommitment = paidDebtThisMonth + remainingPlannedDebts;
    const pendingDebtThisMonth = remainingPlannedDebts;
    const realFreeBalance = monthlyIncome - variableExpenses - fixedDebtCommitment;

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
      realFreeBalance,
      hardwareSavedThisMonth,
      categoryBreakdown,
    };
  }, [transactions, debts, selectedMonth]);

  return {
    transactions,
    debts,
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
    addSavingsGoal,
    removeSavingsGoal,
    contributeToGoal,
  };
}
