import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  createKvDebt,
  createKvLoanGiven,
  createKvSavingsGoal,
  createKvSubscription,
  createKvTransaction,
  deleteKvDebt,
  deleteKvLoanGiven,
  deleteKvSavingsGoal,
  deleteKvSubscription,
  deleteKvTransaction,
  fetchAllKvData,
  updateKvDebt,
  updateKvLoanGiven,
  updateKvSavingsGoal,
  updateKvSubscription,
  updateKvTransactionCategory,
  upsertKvSalaryConfig,
  upsertKvUserBalances,
} from '../lib/storage';
import { getCurrentMonthKey, getTodayISO } from '../lib/format';
import {
  getDebtPaymentsPerMonth,
  getNextDebtPaymentInfo,
} from '../lib/debts';
import {
  calculateMonthlySalaryPayments,
  type ScheduledSalaryPayment,
} from '../lib/salary';
import {
  getBillingCycleLabel,
  getEffectiveSubscriptionAmount,
  getNextSubscriptionBillingInfo,
  getPaymentsPerMonth,
  getReferenceDateForMonth,
  getSubscriptionAnnualTotal,
  getSubscriptionGroup,
  getSubscriptionMonthlyTotal,
  getSubscriptionPromoStatus,
  isDebtInGracePeriod,
} from '../lib/subscriptions';
import {
  SUBSCRIPTION_CATEGORIES,
  type ClosestPendingPayment,
  type DebtPeriodStatus,
  type KvDebt,
  type KvLoanGiven,
  type KvSalaryConfig,
  type KvSavingsGoal,
  type KvSubscription,
  type KvTransaction,
  type KvUserBalances,
  type MonthlyCashflowMetrics,
  type NewKvDebtInput,
  type NewKvLoanGivenInput,
  type NewKvSavingsGoalInput,
  type NewKvSubscriptionInput,
  type NewKvTransactionInput,
  type PeriodPaymentSummary,
  type SubscriptionPeriodStatus,
  type UpsertKvSalaryConfigInput,
} from '../types/database';

interface UseKredoDataParams {
  userId: string | null;
  selectedMonth: string; // YYYY-MM
}

const STRICT_SUBSCRIPTION_CATEGORY_SET = new Set<string>(
  SUBSCRIPTION_CATEGORIES.filter((c) => c !== 'Otros')
);

export function getSubscriptionPaymentDescription(subscriptionName: string): string {
  return `Mensualidad: ${subscriptionName}`;
}

export function useKredoData({ userId, selectedMonth }: UseKredoDataParams) {
  const [transactions, setTransactions] = useState<KvTransaction[]>([]);
  const [debts, setDebts] = useState<KvDebt[]>([]);
  const [loansGiven, setLoansGiven] = useState<KvLoanGiven[]>([]);
  const [subscriptions, setSubscriptions] = useState<KvSubscription[]>([]);
  const [savingsGoals, setSavingsGoals] = useState<KvSavingsGoal[]>([]);
  const [salaryConfig, setSalaryConfig] = useState<KvSalaryConfig | null>(null);
  const [userBalances, setUserBalances] = useState<KvUserBalances | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [payingKeys, setPayingKeys] = useState<Record<string, boolean>>({});

  const autoRegisteredRef = useRef<Set<string>>(new Set());
  const inFlightKeysRef = useRef<Set<string>>(new Set());

  const refresh = useCallback(async () => {
    if (!userId) {
      setTransactions([]);
      setDebts([]);
      setLoansGiven([]);
      setSubscriptions([]);
      setSavingsGoals([]);
      setSalaryConfig(null);
      setUserBalances(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const data = await fetchAllKvData();
      setTransactions(data.transactions);
      setDebts(data.debts);
      setLoansGiven(data.loansGiven);
      setSubscriptions(data.subscriptions);
      setSavingsGoals(data.savingsGoals);
      setSalaryConfig(data.salaryConfig);
      setUserBalances(data.userBalances);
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

  /**
   * Auto-registro mensual de salario sin duplicados en kv_transactions.
   */
  useEffect(() => {
    if (loading || !userId || !salaryConfig) return;
    if (!salaryConfig.auto_register || salaryConfig.monthly_amount <= 0) return;

    const todayISO = getTodayISO();
    const currentMonthKey = getCurrentMonthKey();
    const scheduledPayments = calculateMonthlySalaryPayments(currentMonthKey, salaryConfig);

    const duePayments = scheduledPayments.filter((p) => p.actualDate <= todayISO);
    if (duePayments.length === 0) return;

    const existingDescriptions = new Set(
      transactions
        .filter((tx) => tx.type === 'income' && tx.category === 'Salario')
        .map((tx) => (tx.description ?? '').trim().toLowerCase())
    );

    const missingPayments = duePayments.filter((p) => {
      const normalized = p.description.trim().toLowerCase();
      return !existingDescriptions.has(normalized) && !autoRegisteredRef.current.has(normalized);
    });

    if (missingPayments.length === 0) return;

    let cancelled = false;

    const runAutoRegister = async () => {
      const createdList: KvTransaction[] = [];
      for (const payment of missingPayments) {
        const normalized = payment.description.trim().toLowerCase();
        autoRegisteredRef.current.add(normalized);
        try {
          const created = await createKvTransaction({
            type: 'income',
            category: 'Salario',
            amount: payment.amount,
            description: payment.description,
            date: payment.actualDate,
            debt_id: null,
          });
          createdList.push(created);
        } catch {
          autoRegisteredRef.current.delete(normalized);
        }
      }

      if (!cancelled && createdList.length > 0) {
        setTransactions((prev) =>
          [...createdList, ...prev].sort((a, b) => b.date.localeCompare(a.date))
        );
      }
    };

    void runAutoRegister();

    return () => {
      cancelled = true;
    };
  }, [loading, userId, salaryConfig, transactions]);

  // --- Balances (public.kv_user_balances) ---

  const updateInitialBalance = useCallback(
    async (nextInitialBalance: number) => {
      if (!userId) return;
      const saved = await upsertKvUserBalances({
        initial_balance: Math.round(nextInitialBalance),
        savings_balance: userBalances?.savings_balance ?? 0,
      });
      setUserBalances(saved);
      return saved;
    },
    [userId, userBalances]
  );

  const adjustGeneralSavings = useCallback(
    async (delta: number, registerMovement: boolean, customNote?: string) => {
      if (!userId || delta === 0) return;
      const currentSavings = userBalances?.savings_balance ?? 0;
      const nextSavings = Math.max(0, currentSavings + delta);
      const effectiveDelta = nextSavings - currentSavings;
      if (effectiveDelta === 0) return;

      const saved = await upsertKvUserBalances({
        initial_balance: userBalances?.initial_balance ?? 0,
        savings_balance: nextSavings,
      });
      setUserBalances(saved);

      if (registerMovement) {
        const isDeposit = effectiveDelta > 0;
        const createdTx = await createKvTransaction({
          type: isDeposit ? 'expense' : 'income',
          category: isDeposit ? 'Ahorro / Metas' : 'Otros Ingresos',
          amount: Math.abs(effectiveDelta),
          description:
            customNote?.trim() ||
            (isDeposit ? 'Abono a Fondo de Ahorro General' : 'Retiro de Fondo de Ahorro General'),
          date: getTodayISO(),
          debt_id: null,
        });
        setTransactions((prev) =>
          [createdTx, ...prev].sort((a, b) => b.date.localeCompare(a.date))
        );
      }

      return saved;
    },
    [userId, userBalances]
  );

  // --- Movimientos (public.kv_transactions) ---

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

  const updateTransactionCategory = useCallback(
    async (id: string, nextCategory: string) => {
      if (!userId || !nextCategory.trim()) return;
      const trimmed = nextCategory.trim();
      const prevTx = transactions.find((t) => t.id === id);
      if (!prevTx || prevTx.category === trimmed) return;

      setTransactions((prev) =>
        prev.map((t) => (t.id === id ? { ...t, category: trimmed } : t))
      );
      try {
        const updated = await updateKvTransactionCategory(id, trimmed);
        setTransactions((prev) => prev.map((t) => (t.id === id ? updated : t)));
        return updated;
      } catch (err) {
        setTransactions((prev) => prev.map((t) => (t.id === id ? prevTx : t)));
        throw err;
      }
    },
    [userId, transactions]
  );

  const removeTransaction = useCallback(
    async (id: string) => {
      if (!userId) return;
      await deleteKvTransaction(id);
      setTransactions((prev) => prev.filter((t) => t.id !== id));
    },
    [userId]
  );

  // --- Deudas (public.kv_debts) ---

  const addDebt = useCallback(
    async (input: NewKvDebtInput) => {
      if (!userId) return;
      const created = await createKvDebt(input);
      setDebts((prev) => [...prev, created].sort((a, b) => a.due_day - b.due_day));
      return created;
    },
    [userId]
  );

  const editDebt = useCallback(
    async (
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
          | 'status'
          | 'first_payment_date'
        >
      >
    ) => {
      if (!userId) return;
      const updated = await updateKvDebt(id, patch);
      setDebts((prev) =>
        prev
          .map((d) => (d.id === id ? updated : d))
          .sort((a, b) => a.due_day - b.due_day)
      );
      return updated;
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

  const payDebtInstallment = useCallback(
    async (debt: KvDebt, customAmount?: number) => {
      if (!userId || debt.status === 'paid' || debt.remaining_amount <= 0) return;

      const lockKey = `debt:${debt.id}`;
      if (inFlightKeysRef.current.has(lockKey)) return;

      const requestedAmount =
        customAmount && customAmount > 0 ? customAmount : debt.monthly_payment;
      const effectiveAmount = Math.min(requestedAmount, debt.remaining_amount);
      if (effectiveAmount <= 0) return;

      const nextRemaining = Math.max(0, debt.remaining_amount - effectiveAmount);
      const nextPaidInstallments = debt.paid_installments + 1;
      const nextStatus: 'active' | 'paid' = nextRemaining <= 0 ? 'paid' : 'active';
      const todayISO = getTodayISO();
      const txDescription = `Cuota #${nextPaidInstallments} - ${debt.name} (${debt.creditor})`;
      const tempTxId = `optimistic-debt-${debt.id}-${Date.now()}`;

      const prevDebtSnapshot = debt;
      const optimisticDebt: KvDebt = {
        ...debt,
        remaining_amount: nextRemaining,
        paid_installments: nextPaidInstallments,
        status: nextStatus,
      };
      const optimisticTx: KvTransaction = {
        id: tempTxId,
        user_id: userId,
        type: 'expense',
        category: 'Deudas',
        amount: effectiveAmount,
        description: txDescription,
        date: todayISO,
        debt_id: debt.id,
        created_at: new Date().toISOString(),
      };

      // Bloqueo por clave kind:id y actualización optimista inmediata
      inFlightKeysRef.current.add(lockKey);
      setPayingKeys((prev) => ({ ...prev, [lockKey]: true }));
      setDebts((prev) => prev.map((d) => (d.id === debt.id ? optimisticDebt : d)));
      setTransactions((prev) =>
        [optimisticTx, ...prev].sort((a, b) => b.date.localeCompare(a.date))
      );

      let debtUpdatedInDb = false;
      try {
        const updatedDebt = await updateKvDebt(debt.id, {
          remaining_amount: nextRemaining,
          paid_installments: nextPaidInstallments,
          status: nextStatus,
        });
        debtUpdatedInDb = true;

        const createdTx = await createKvTransaction({
          type: 'expense',
          category: 'Deudas',
          amount: effectiveAmount,
          description: txDescription,
          date: todayISO,
          debt_id: debt.id,
        });

        setDebts((prev) => prev.map((d) => (d.id === debt.id ? updatedDebt : d)));
        setTransactions((prev) =>
          prev
            .map((t) => (t.id === tempTxId ? createdTx : t))
            .sort((a, b) => b.date.localeCompare(a.date))
        );

        return { updatedDebt, createdTx, amount: effectiveAmount };
      } catch (err) {
        // Reversión completa si falla Supabase (incluyendo rollback en BD si falló el 2º paso)
        if (debtUpdatedInDb) {
          try {
            await updateKvDebt(debt.id, {
              remaining_amount: prevDebtSnapshot.remaining_amount,
              paid_installments: prevDebtSnapshot.paid_installments,
              status: prevDebtSnapshot.status,
            });
          } catch {
            // Si falla el rollback remoto, al menos restauramos estado local y reportamos error
          }
        }
        setDebts((prev) => prev.map((d) => (d.id === debt.id ? prevDebtSnapshot : d)));
        setTransactions((prev) => prev.filter((t) => t.id !== tempTxId));
        throw err;
      } finally {
        inFlightKeysRef.current.delete(lockKey);
        setPayingKeys((prev) => {
          const next = { ...prev };
          delete next[lockKey];
          return next;
        });
      }
    },
    [userId]
  );

  // --- Préstamos otorgados / Me deben (public.kv_loans_given) ---

  const addLoanGiven = useCallback(
    async (input: NewKvLoanGivenInput, deductFromCurrentBalance: boolean) => {
      if (!userId) return;
      const created = await createKvLoanGiven(input);
      setLoansGiven((prev) =>
        [created, ...prev].sort((a, b) => b.loan_date.localeCompare(a.loan_date))
      );

      if (deductFromCurrentBalance && input.total_amount > 0) {
        const createdTx = await createKvTransaction({
          type: 'expense',
          category: 'Préstamo otorgado',
          amount: input.total_amount,
          description: `Préstamo a ${input.borrower_name}`,
          date: input.loan_date,
          debt_id: null,
        });
        setTransactions((prev) =>
          [createdTx, ...prev].sort((a, b) => b.date.localeCompare(a.date))
        );
      }

      return created;
    },
    [userId]
  );

  const recordLoanRepayment = useCallback(
    async (loan: KvLoanGiven, amount: number, addToCurrentBalance = true) => {
      if (!userId || loan.status === 'paid' || loan.remaining_amount <= 0) return;
      const effectiveAmount = Math.min(Math.round(amount), loan.remaining_amount);
      if (effectiveAmount <= 0) return;

      const nextRemaining = Math.max(0, loan.remaining_amount - effectiveAmount);
      const nextStatus = nextRemaining <= 0 ? 'paid' : 'active';

      const updatedLoan = await updateKvLoanGiven(loan.id, {
        remaining_amount: nextRemaining,
        status: nextStatus,
      });
      setLoansGiven((prev) => prev.map((l) => (l.id === loan.id ? updatedLoan : l)));

      if (addToCurrentBalance) {
        const createdTx = await createKvTransaction({
          type: 'income',
          category: 'Préstamo cobrado',
          amount: effectiveAmount,
          description: `Abono de ${loan.borrower_name}`,
          date: getTodayISO(),
          debt_id: null,
        });
        setTransactions((prev) =>
          [createdTx, ...prev].sort((a, b) => b.date.localeCompare(a.date))
        );
      }

      return updatedLoan;
    },
    [userId]
  );

  const removeLoanGiven = useCallback(
    async (id: string) => {
      if (!userId) return;
      await deleteKvLoanGiven(id);
      setLoansGiven((prev) => prev.filter((l) => l.id !== id));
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

  const paySubscription = useCallback(
    async (subscription: KvSubscription) => {
      if (!userId || !subscription.is_active) return;

      const group = getSubscriptionGroup(subscription.category);
      const lockKey = `${group}:${subscription.id}`;
      if (inFlightKeysRef.current.has(lockKey)) return;

      const todayISO = getTodayISO();
      const effectiveAmount = getEffectiveSubscriptionAmount(subscription, todayISO);
      const txDescription = getSubscriptionPaymentDescription(subscription.name);
      const tempTxId = `optimistic-sub-${subscription.id}-${Date.now()}`;

      const optimisticTx: KvTransaction = {
        id: tempTxId,
        user_id: userId,
        type: 'expense',
        category: subscription.category,
        amount: effectiveAmount,
        description: txDescription,
        date: todayISO,
        debt_id: null,
        created_at: new Date().toISOString(),
      };

      // Bloqueo por clave kind:id y actualización optimista inmediata
      inFlightKeysRef.current.add(lockKey);
      setPayingKeys((prev) => ({ ...prev, [lockKey]: true }));
      setTransactions((prev) =>
        [optimisticTx, ...prev].sort((a, b) => b.date.localeCompare(a.date))
      );

      try {
        const createdTx = await createKvTransaction({
          type: 'expense',
          category: subscription.category,
          amount: effectiveAmount,
          description: txDescription,
          date: todayISO,
          debt_id: null,
        });

        setTransactions((prev) =>
          prev
            .map((t) => (t.id === tempTxId ? createdTx : t))
            .sort((a, b) => b.date.localeCompare(a.date))
        );

        return { createdTx, amount: effectiveAmount };
      } catch (err) {
        // Reversión optimista si falla Supabase
        setTransactions((prev) => prev.filter((t) => t.id !== tempTxId));
        throw err;
      } finally {
        inFlightKeysRef.current.delete(lockKey);
        setPayingKeys((prev) => {
          const next = { ...prev };
          delete next[lockKey];
          return next;
        });
      }
    },
    [userId]
  );

  // --- Salario (public.kv_salary_config) ---

  const saveSalaryConfig = useCallback(
    async (input: UpsertKvSalaryConfigInput) => {
      if (!userId) return;
      const saved = await upsertKvSalaryConfig(input);
      setSalaryConfig(saved);
      return saved;
    },
    [userId]
  );

  const registerSalaryPayment = useCallback(
    async (payment: ScheduledSalaryPayment) => {
      if (!userId || payment.amount <= 0) return;

      const normalized = payment.description.trim().toLowerCase();
      const alreadyExists = transactions.some(
        (tx) =>
          tx.type === 'income' &&
          tx.category === 'Salario' &&
          (tx.description ?? '').trim().toLowerCase() === normalized
      );
      if (alreadyExists) return;

      autoRegisteredRef.current.add(normalized);
      const created = await createKvTransaction({
        type: 'income',
        category: 'Salario',
        amount: payment.amount,
        description: payment.description,
        date: payment.actualDate,
        debt_id: null,
      });

      setTransactions((prev) =>
        [created, ...prev].sort((a, b) => b.date.localeCompare(a.date))
      );
      return created;
    },
    [userId, transactions]
  );

  // --- Metas Personales (public.kv_savings_goals) ---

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
          category: 'Ahorro / Metas',
          amount,
          description: `Abono meta: ${goal.title}`,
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

  // Fuente única de verdad para pagos del periodo activo (sincroniza Dashboard, Mensualidades y Deudas)
  const periodPaymentSummary: PeriodPaymentSummary = useMemo(() => {
    const monthRefDate = getReferenceDateForMonth(selectedMonth);
    const monthTx = transactions.filter((tx) => tx.date.startsWith(selectedMonth));

    const paidCountByDebtId = new Map<string, number>();
    const paidAmountByDebtId = new Map<string, number>();
    for (const tx of monthTx) {
      if (!tx.debt_id) continue;
      paidCountByDebtId.set(tx.debt_id, (paidCountByDebtId.get(tx.debt_id) ?? 0) + 1);
      paidAmountByDebtId.set(
        tx.debt_id,
        (paidAmountByDebtId.get(tx.debt_id) ?? 0) + tx.amount
      );
    }

    const paidDebtIds = new Set<string>();
    const debtStatusById = new Map<string, DebtPeriodStatus>();

    const paidCountBySubDesc = new Map<string, number>();
    for (const tx of monthTx) {
      if (tx.type !== 'expense') continue;
      const key = (tx.description ?? '').trim().toLowerCase();
      paidCountBySubDesc.set(key, (paidCountBySubDesc.get(key) ?? 0) + 1);
    }

    const subscriptionStatusById = new Map<string, SubscriptionPeriodStatus>();
    const candidates: ClosestPendingPayment[] = [];

    for (const sub of subscriptions) {
      const paidCount =
        paidCountBySubDesc.get(getSubscriptionPaymentDescription(sub.name).toLowerCase()) ?? 0;
      const expectedPayments = getPaymentsPerMonth(sub.billing_cycle, salaryConfig);
      const isFullyPaid = paidCount >= expectedPayments;
      const effectiveAmount = getEffectiveSubscriptionAmount(sub, monthRefDate);
      const monthlyEquivalent = getSubscriptionMonthlyTotal(sub, salaryConfig, monthRefDate);
      const annualEquivalent = getSubscriptionAnnualTotal(sub, salaryConfig, monthRefDate);
      const billingInfo = getNextSubscriptionBillingInfo(sub, salaryConfig);
      const promoStatus = getSubscriptionPromoStatus(sub, monthRefDate);

      subscriptionStatusById.set(sub.id, {
        paidCount,
        expectedPayments,
        isFullyPaid,
        effectiveAmount,
        monthlyEquivalent,
        annualEquivalent,
        daysUntil: billingInfo.daysUntil,
        dayOfMonth: billingInfo.dayOfMonth,
        nextDateISO: billingInfo.nextDateISO,
        scheduleLabel: billingInfo.scheduleLabel,
        promoActive: promoStatus.isActive,
        promoDaysRemaining: promoStatus.daysRemaining,
        promoEndingSoon: promoStatus.isEndingSoon,
        promoEndMonthLabel: promoStatus.endMonthLabel,
      });

      if (sub.is_active && !isFullyPaid) {
        const group = getSubscriptionGroup(sub.category);
        candidates.push({
          itemKey: `${group}:${sub.id}`,
          kind: group,
          id: sub.id,
          name: sub.name,
          subtitle: `${sub.category} · ${getBillingCycleLabel(sub.billing_cycle)}`,
          amount: effectiveAmount,
          dayOfMonth: billingInfo.dayOfMonth,
          daysUntil: billingInfo.daysUntil,
          subscription: sub,
        });
      }
    }

    for (const debt of debts) {
      const inGrace = isDebtInGracePeriod(debt, selectedMonth);
      const paidCount = paidCountByDebtId.get(debt.id) ?? 0;
      const paidAmountThisMonth = paidAmountByDebtId.get(debt.id) ?? 0;
      const expectedPayments = getDebtPaymentsPerMonth(
        debt.payment_schedule,
        debt.payment_days,
        salaryConfig
      );
      const isFullyPaid = paidCount >= expectedPayments;
      if (isFullyPaid) {
        paidDebtIds.add(debt.id);
      }

      const perPaymentAmount = Math.min(debt.monthly_payment, debt.remaining_amount);
      const remainingPaymentsCount = Math.max(0, expectedPayments - paidCount);
      const remainingPlannedAmount =
        debt.status !== 'active' || debt.remaining_amount <= 0 || inGrace || isFullyPaid
          ? 0
          : Math.min(debt.remaining_amount, debt.monthly_payment * remainingPaymentsCount);
      const monthlyPlannedAmount = paidAmountThisMonth + remainingPlannedAmount;

      const nextInfo = getNextDebtPaymentInfo(debt, salaryConfig);

      debtStatusById.set(debt.id, {
        paidCount,
        expectedPayments,
        isFullyPaid,
        perPaymentAmount,
        monthlyPlannedAmount,
        remainingPlannedAmount,
        daysUntil: nextInfo.daysUntil,
        dayOfMonth: nextInfo.dayOfMonth,
        nextDateISO: nextInfo.nextDateISO,
        scheduleLabel: nextInfo.scheduleLabel,
        isInGracePeriod: inGrace,
      });

      if (debt.status !== 'active' || debt.remaining_amount <= 0) continue;
      if (inGrace || isFullyPaid) continue;
      if (perPaymentAmount <= 0) continue;

      candidates.push({
        itemKey: `debt:${debt.id}`,
        kind: 'debt',
        id: debt.id,
        name: debt.name,
        subtitle:
          expectedPayments > 1
            ? `${debt.creditor} · ${nextInfo.scheduleLabel}`
            : debt.creditor,
        amount: perPaymentAmount,
        dayOfMonth: nextInfo.dayOfMonth,
        daysUntil: nextInfo.daysUntil,
        debt,
      });
    }

    candidates.sort((a, b) => {
      if (a.daysUntil !== b.daysUntil) return a.daysUntil - b.daysUntil;
      return b.amount - a.amount;
    });

    return {
      monthKey: selectedMonth,
      monthRefDate,
      paidDebtIds,
      debtStatusById,
      subscriptionStatusById,
      closestPendingPayment: candidates[0] ?? null,
    };
  }, [transactions, debts, subscriptions, salaryConfig, selectedMonth]);

  const metrics: MonthlyCashflowMetrics = useMemo(() => {
    const initialBalance = userBalances?.initial_balance ?? 0;
    const savingsBalance = userBalances?.savings_balance ?? 0;

    // Saldo Actual Real = initial_balance + Total Ingresos registrados - Total Gastos registrados
    let totalAllTimeIncome = 0;
    let totalAllTimeExpenses = 0;
    for (const tx of transactions) {
      if (tx.type === 'income') totalAllTimeIncome += tx.amount;
      else totalAllTimeExpenses += tx.amount;
    }
    const currentBalance = initialBalance + totalAllTimeIncome - totalAllTimeExpenses;

    const monthTx = transactions.filter((tx) => tx.date.startsWith(selectedMonth));

    const monthlyIncome = monthTx
      .filter((tx) => tx.type === 'income')
      .reduce((acc, tx) => acc + tx.amount, 0);

    const isDebtTx = (tx: KvTransaction) =>
      tx.type === 'expense' && (tx.category === 'Deudas' || tx.debt_id !== null);

    const isSubscriptionTx = (tx: KvTransaction) =>
      tx.type === 'expense' &&
      !isDebtTx(tx) &&
      (STRICT_SUBSCRIPTION_CATEGORY_SET.has(tx.category) ||
        (tx.description ?? '').startsWith('Mensualidad:'));

    const variableExpenses = monthTx
      .filter((tx) => tx.type === 'expense' && !isDebtTx(tx) && !isSubscriptionTx(tx))
      .reduce((acc, tx) => acc + tx.amount, 0);

    // 1. Obligación en Deudas (kv_debts) usando el resumen centralizado
    const paidDebtThisMonth = monthTx
      .filter(isDebtTx)
      .reduce((acc, tx) => acc + tx.amount, 0);

    const remainingPlannedDebts = debts.reduce((acc, debt) => {
      const debtStatus = periodPaymentSummary.debtStatusById.get(debt.id);
      return acc + (debtStatus?.remainingPlannedAmount ?? 0);
    }, 0);

    const fixedDebtCommitment = paidDebtThisMonth + remainingPlannedDebts;
    const pendingDebtThisMonth = remainingPlannedDebts;
    const totalDebtRemaining = debts.reduce((acc, debt) => {
      if (debt.status !== 'active' || debt.remaining_amount <= 0) return acc;
      return acc + debt.remaining_amount;
    }, 0);

    // Total que me deben (NO se suma al Saldo Actual ni al Proyectado)
    const totalOwedToMe = loansGiven.reduce((acc, loan) => {
      if (loan.status !== 'active' || loan.remaining_amount <= 0) return acc;
      return acc + loan.remaining_amount;
    }, 0);

    // 2. Separación en 3 grupos sobre kv_subscriptions usando el resumen centralizado
    const monthSubscriptionTxs = monthTx.filter(isSubscriptionTx);

    const computeGroupPending = (group: 'casa' | 'conectividad' | 'suscripciones') =>
      subscriptions
        .filter((sub) => sub.is_active && getSubscriptionGroup(sub.category) === group)
        .reduce((acc, sub) => {
          const status = periodPaymentSummary.subscriptionStatusById.get(sub.id);
          if (!status) return acc;
          const remainingPayments = Math.max(0, status.expectedPayments - status.paidCount);
          return acc + remainingPayments * status.effectiveAmount;
        }, 0);

    const computeGroupPaid = (group: 'casa' | 'conectividad' | 'suscripciones') =>
      monthSubscriptionTxs
        .filter((tx) => getSubscriptionGroup(tx.category) === group)
        .reduce((acc, tx) => acc + tx.amount, 0);

    const housePaidThisMonth = computeGroupPaid('casa');
    const housePendingThisMonth = computeGroupPending('casa');
    const houseMonthlyTotal = housePaidThisMonth + housePendingThisMonth;

    const connectivityPaidThisMonth = computeGroupPaid('conectividad');
    const connectivityPendingThisMonth = computeGroupPending('conectividad');
    const connectivityMonthlyTotal = connectivityPaidThisMonth + connectivityPendingThisMonth;

    const subscriptionsPaidThisMonth = computeGroupPaid('suscripciones');
    const subscriptionsPendingThisMonth = computeGroupPending('suscripciones');
    const subscriptionsMonthlyTotal = subscriptionsPaidThisMonth + subscriptionsPendingThisMonth;

    // Total Acumulado de Gastos del Mes sin doble conteo
    const totalMonthlyExpenses =
      variableExpenses +
      fixedDebtCommitment +
      houseMonthlyTotal +
      connectivityMonthlyTotal +
      subscriptionsMonthlyTotal;

    const totalExpensesPaidThisMonth =
      variableExpenses +
      paidDebtThisMonth +
      housePaidThisMonth +
      connectivityPaidThisMonth +
      subscriptionsPaidThisMonth;

    const totalExpensesPendingThisMonth = Math.max(
      0,
      totalMonthlyExpenses - totalExpensesPaidThisMonth
    );

    // Saldo proyectado tras compromisos pendientes del mes (Deudas + Casa + Conectividad + Suscripciones)
    const projectedAfterCommitments =
      currentBalance -
      pendingDebtThisMonth -
      housePendingThisMonth -
      connectivityPendingThisMonth -
      subscriptionsPendingThisMonth;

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
      initialBalance,
      savingsBalance,
      totalAllTimeIncome,
      totalAllTimeExpenses,
      currentBalance,
      projectedAfterCommitments,
      monthlyIncome,
      variableExpenses,
      fixedDebtCommitment,
      paidDebtThisMonth,
      pendingDebtThisMonth,
      totalDebtRemaining,
      totalOwedToMe,
      houseMonthlyTotal,
      housePaidThisMonth,
      housePendingThisMonth,
      connectivityMonthlyTotal,
      connectivityPaidThisMonth,
      connectivityPendingThisMonth,
      subscriptionsMonthlyTotal,
      subscriptionsPaidThisMonth,
      subscriptionsPendingThisMonth,
      totalMonthlyExpenses,
      totalExpensesPaidThisMonth,
      totalExpensesPendingThisMonth,
      categoryBreakdown,
    };
  }, [
    transactions,
    debts,
    loansGiven,
    subscriptions,
    userBalances,
    periodPaymentSummary,
    selectedMonth,
  ]);

  return {
    transactions,
    debts,
    loansGiven,
    subscriptions,
    savingsGoals,
    salaryConfig,
    userBalances,
    metrics,
    periodPaymentSummary,
    payingKeys,
    loading,
    error,
    refresh,
    updateInitialBalance,
    adjustGeneralSavings,
    addTransaction,
    updateTransactionCategory,
    removeTransaction,
    addDebt,
    editDebt,
    removeDebt,
    payDebtInstallment,
    addLoanGiven,
    recordLoanRepayment,
    removeLoanGiven,
    addSubscription,
    editSubscription,
    toggleSubscriptionActive,
    removeSubscription,
    paySubscription,
    saveSalaryConfig,
    registerSalaryPayment,
    addSavingsGoal,
    removeSavingsGoal,
    contributeToGoal,
  };
}
