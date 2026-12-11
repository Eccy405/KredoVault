import { useMemo, useState, type FormEvent, type KeyboardEvent } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Banknote,
  CalendarClock,
  CalendarSync,
  CheckCircle2,
  Clock,
  CreditCard,
  Home,
  PiggyBank,
  SlidersHorizontal,
  Tag,
  TrendingUp,
  Wallet,
  Wifi,
} from 'lucide-react';
import {
  formatCOP,
  formatMonthLabel,
  formatShortDate,
  getDaysUntilBillingDay,
  parseCOPInput,
} from '../lib/format';
import { getNextUpcomingSalaryPayment } from '../lib/salary';
import {
  getBillingCycleLabel,
  getEffectiveSubscriptionAmount,
  getNextSubscriptionBillingInfo,
  getPaymentsPerMonth,
  getReferenceDateForMonth,
  getSubscriptionGroup,
  getSubscriptionGroupLabel,
  getSubscriptionPromoStatus,
  isDebtInGracePeriod,
  isMultiPaymentCycle,
} from '../lib/subscriptions';
import { getSubscriptionPaymentDescription } from '../hooks/useKredoData';
import type {
  ActiveTab,
  KvDebt,
  KvSalaryConfig,
  KvSavingsGoal,
  KvSubscription,
  KvTransaction,
  MonthlyCashflowMetrics,
  NavigateOptions,
  SubscriptionGroup,
} from '../types/database';

interface DashboardViewProps {
  metrics: MonthlyCashflowMetrics;
  debts: KvDebt[];
  subscriptions: KvSubscription[];
  transactions: KvTransaction[];
  savingsGoals: KvSavingsGoal[];
  salaryConfig: KvSalaryConfig | null;
  onNavigate: (tab: ActiveTab, options?: NavigateOptions) => void;
  onUpdateInitialBalance: (newInitialBalance: number) => Promise<unknown>;
  onQuickPayDebt: (debt: KvDebt) => Promise<void>;
  onQuickPaySubscription: (sub: KvSubscription) => Promise<void>;
}

type ClosestPaymentCandidate =
  | {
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
      kind: 'debt';
      id: string;
      name: string;
      subtitle: string;
      amount: number;
      dayOfMonth: number;
      daysUntil: number;
      debt: KvDebt;
    };

function handleCardKeyDown(e: KeyboardEvent, action: () => void) {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    action();
  }
}

export function DashboardView({
  metrics,
  debts,
  subscriptions,
  transactions,
  savingsGoals,
  salaryConfig,
  onNavigate,
  onUpdateInitialBalance,
  onQuickPayDebt,
  onQuickPaySubscription,
}: DashboardViewProps) {
  const [editingBalance, setEditingBalance] = useState(false);
  const [initialBalanceInput, setInitialBalanceInput] = useState('');
  const [savingBalance, setSavingBalance] = useState(false);
  const [payingClosest, setPayingClosest] = useState(false);

  const paidDebtIdsThisMonth = useMemo(
    () =>
      new Set(
        transactions
          .filter((tx) => tx.date.startsWith(metrics.monthKey) && tx.debt_id)
          .map((tx) => tx.debt_id as string)
      ),
    [transactions, metrics.monthKey]
  );

  const paidSubCountThisMonth = useMemo(() => {
    const counts = new Map<string, number>();
    for (const tx of transactions) {
      if (tx.type !== 'expense' || !tx.date.startsWith(metrics.monthKey)) continue;
      const key = (tx.description ?? '').trim().toLowerCase();
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return counts;
  }, [transactions, metrics.monthKey]);

  const monthRefDate = useMemo(
    () => getReferenceDateForMonth(metrics.monthKey),
    [metrics.monthKey]
  );

  // Deudas activas que SÍ se cobran en el periodo seleccionado (excluye las en periodo de gracia)
  const activeDebts = useMemo(
    () =>
      debts.filter(
        (d) =>
          d.status === 'active' &&
          d.remaining_amount > 0 &&
          !isDebtInGracePeriod(d, metrics.monthKey)
      ),
    [debts, metrics.monthKey]
  );
  const activeHouseCommitments = useMemo(
    () => subscriptions.filter((s) => s.is_active && getSubscriptionGroup(s.category) === 'casa'),
    [subscriptions]
  );
  const activeConnectivityPlans = useMemo(
    () =>
      subscriptions.filter(
        (s) => s.is_active && getSubscriptionGroup(s.category) === 'conectividad'
      ),
    [subscriptions]
  );
  const activeDiscretionarySubs = useMemo(
    () =>
      subscriptions.filter(
        (s) => s.is_active && getSubscriptionGroup(s.category) === 'suscripciones'
      ),
    [subscriptions]
  );

  // Compromiso pendiente más cercano a vencer (Casa + Conectividad + Suscripciones + Deudas activas)
  const closestPayment: ClosestPaymentCandidate | null = useMemo(() => {
    const candidates: ClosestPaymentCandidate[] = [];

    for (const sub of [
      ...activeHouseCommitments,
      ...activeConnectivityPlans,
      ...activeDiscretionarySubs,
    ]) {
      const paidCount =
        paidSubCountThisMonth.get(getSubscriptionPaymentDescription(sub.name).toLowerCase()) ?? 0;
      const expectedPayments = getPaymentsPerMonth(sub.billing_cycle, salaryConfig);
      if (paidCount >= expectedPayments) continue;
      const billingInfo = getNextSubscriptionBillingInfo(sub, salaryConfig);
      const effectiveAmount = getEffectiveSubscriptionAmount(sub, monthRefDate);
      candidates.push({
        kind: getSubscriptionGroup(sub.category),
        id: sub.id,
        name: sub.name,
        subtitle: `${sub.category} · ${getBillingCycleLabel(sub.billing_cycle)}`,
        amount: effectiveAmount,
        dayOfMonth: billingInfo.dayOfMonth,
        daysUntil: billingInfo.daysUntil,
        subscription: sub,
      });
    }

    for (const debt of activeDebts) {
      if (paidDebtIdsThisMonth.has(debt.id)) continue;
      const dueAmount = Math.min(debt.monthly_payment, debt.remaining_amount);
      if (dueAmount <= 0) continue;
      candidates.push({
        kind: 'debt',
        id: debt.id,
        name: debt.name,
        subtitle: debt.creditor,
        amount: dueAmount,
        dayOfMonth: debt.due_day,
        daysUntil: getDaysUntilBillingDay(debt.due_day),
        debt,
      });
    }

    if (candidates.length === 0) return null;

    candidates.sort((a, b) => {
      if (a.daysUntil !== b.daysUntil) return a.daysUntil - b.daysUntil;
      return b.amount - a.amount;
    });

    return candidates[0];
  }, [
    activeHouseCommitments,
    activeConnectivityPlans,
    activeDiscretionarySubs,
    activeDebts,
    paidSubCountThisMonth,
    paidDebtIdsThisMonth,
    salaryConfig,
    monthRefDate,
  ]);

  const nextSalary = getNextUpcomingSalaryPayment(salaryConfig);

  const totalGoalsTarget = savingsGoals.reduce((acc, g) => acc + g.target_amount, 0);
  const totalGoalsSaved = savingsGoals.reduce((acc, g) => acc + g.current_amount, 0);
  const goalsProgress =
    totalGoalsTarget > 0
      ? Math.min(100, Math.round((totalGoalsSaved / totalGoalsTarget) * 100))
      : 0;

  const isCurrentPositive = metrics.currentBalance >= 0;
  const isProjectedPositive = metrics.projectedAfterCommitments >= 0;

  const interactiveCardClass =
    'cursor-pointer transition-colors hover:border-purple-500/60 focus:outline-none focus:ring-2 focus:ring-purple-500/50';

  const openBalanceEditor = () => {
    setInitialBalanceInput(
      metrics.initialBalance !== 0 ? String(Math.round(metrics.initialBalance)) : ''
    );
    setEditingBalance(true);
  };

  const handleSaveInitialBalance = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = initialBalanceInput.trim();
    const isNeg = cleaned.startsWith('-');
    const numeric = parseCOPInput(cleaned);
    const signedValue = isNeg ? -numeric : numeric;

    setSavingBalance(true);
    try {
      await onUpdateInitialBalance(signedValue);
      setEditingBalance(false);
    } finally {
      setSavingBalance(false);
    }
  };

  const handlePayClosest = async () => {
    if (!closestPayment) return;
    setPayingClosest(true);
    try {
      if (closestPayment.kind === 'debt') {
        await onQuickPayDebt(closestPayment.debt);
      } else {
        await onQuickPaySubscription(closestPayment.subscription);
      }
    } finally {
      setPayingClosest(false);
    }
  };

  const canCoverClosest = closestPayment
    ? metrics.currentBalance >= closestPayment.amount
    : true;

  const closestTimingLabel = closestPayment
    ? closestPayment.daysUntil === 0
      ? `Hoy · Día ${closestPayment.dayOfMonth}`
      : closestPayment.daysUntil === 1
        ? `Mañana · Día ${closestPayment.dayOfMonth}`
        : `En ${closestPayment.daysUntil} días · Día ${closestPayment.dayOfMonth}`
    : '';

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-purple-400">
            Flujo de Caja Mensual
          </p>
          <h2 className="text-2xl font-bold text-white tracking-tight">
            {formatMonthLabel(metrics.monthKey)}
          </h2>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('transactions', { type: 'all', category: 'all' })}
          className="neon-button self-start sm:self-auto px-4 py-2 rounded-xl text-sm font-semibold text-white cursor-pointer"
        >
          + Registrar movimiento
        </button>
      </div>

      {/* Hero KPI: Saldo Actual (Dinero disponible hoy) */}
      <div
        role="button"
        tabIndex={0}
        onClick={() => {
          if (!editingBalance) {
            onNavigate('transactions', { type: 'all', category: 'all' });
          }
        }}
        onKeyDown={(e) => {
          if (!editingBalance) {
            handleCardKeyDown(e, () =>
              onNavigate('transactions', { type: 'all', category: 'all' })
            );
          }
        }}
        className={`rounded-2xl p-5 sm:p-6 space-y-4 ${interactiveCardClass} ${
          isCurrentPositive
            ? 'vault-card-glow hover:border-purple-400/75'
            : 'bg-rose-950/30 border border-rose-500/40 shadow-[0_0_24px_-10px_rgba(244,63,94,0.45)] hover:border-rose-400/75'
        }`}
      >
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 flex-wrap">
              <div className="w-8 h-8 rounded-xl bg-purple-600/25 border border-purple-400/30 flex items-center justify-center">
                <Wallet className="w-4 h-4 text-purple-300" />
              </div>
              <span className="text-xs font-semibold uppercase tracking-wider text-purple-200">
                Saldo Actual (Disponible Hoy)
              </span>
            </div>

            <p
              className={`text-2xl sm:text-3xl md:text-4xl font-extrabold tracking-tight tabular-nums break-words ${
                isCurrentPositive ? 'text-white' : 'text-rose-300'
              }`}
            >
              {formatCOP(metrics.currentBalance)}
            </p>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-400 pt-0.5">
              <span>
                Saldo base:{' '}
                <strong className="text-zinc-200">{formatCOP(metrics.initialBalance, false)}</strong>
              </span>
              <span>·</span>
              <span>
                Proyectado tras compromisos pendientes:{' '}
                <strong className={isProjectedPositive ? 'text-emerald-400' : 'text-rose-300'}>
                  {formatCOP(metrics.projectedAfterCommitments)}
                </strong>
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (editingBalance) setEditingBalance(false);
                else openBalanceEditor();
              }}
              className="min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold bg-purple-600/25 hover:bg-purple-600/40 border border-purple-400/45 text-purple-100 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              Ajustar saldo base
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onNavigate('debts');
              }}
              className="min-h-[40px] px-3 py-2 rounded-xl text-xs font-semibold bg-[#0b0a12]/80 border border-purple-500/35 hover:border-purple-400 hover:bg-purple-600/20 text-zinc-200 transition-colors cursor-pointer"
            >
              Deudas: {formatCOP(metrics.fixedDebtCommitment, false)}
            </button>
            {metrics.houseMonthlyTotal > 0 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onNavigate('subscriptions', { subscriptionsSubTab: 'casa' });
                }}
                className="min-h-[40px] px-3 py-2 rounded-xl text-xs font-semibold bg-purple-600/15 border border-purple-400/40 hover:border-purple-300 hover:bg-purple-600/25 text-purple-100 transition-colors cursor-pointer"
              >
                Casa y Servicios: {formatCOP(metrics.houseMonthlyTotal, false)}
              </button>
            )}
            {metrics.connectivityMonthlyTotal > 0 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onNavigate('subscriptions', { subscriptionsSubTab: 'conectividad' });
                }}
                className="min-h-[40px] px-3 py-2 rounded-xl text-xs font-semibold bg-sky-500/15 border border-sky-400/40 hover:border-sky-300 hover:bg-sky-500/25 text-sky-100 transition-colors cursor-pointer"
              >
                Telefonía/Internet: {formatCOP(metrics.connectivityMonthlyTotal, false)}
              </button>
            )}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onNavigate('subscriptions', { subscriptionsSubTab: 'suscripciones' });
              }}
              className="min-h-[40px] px-3 py-2 rounded-xl text-xs font-semibold bg-[#0b0a12]/80 border border-fuchsia-500/35 hover:border-fuchsia-400 hover:bg-fuchsia-600/20 text-zinc-200 transition-colors cursor-pointer"
            >
              Suscripciones: {formatCOP(metrics.subscriptionsMonthlyTotal, false)}
            </button>
            {metrics.totalOwedToMe > 0 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onNavigate('debts', { debtsSubTab: 'me-deben' });
                }}
                className="min-h-[40px] px-3 py-2 rounded-xl text-xs font-semibold bg-emerald-500/10 border border-emerald-500/35 hover:border-emerald-400 hover:bg-emerald-500/20 text-emerald-300 transition-colors cursor-pointer tabular-nums"
              >
                Me deben: {formatCOP(metrics.totalOwedToMe)}
              </button>
            )}
          </div>
        </div>

        {/* Inline Initial Balance Editor */}
        {editingBalance && (
          <form
            onSubmit={handleSaveInitialBalance}
            onClick={(e) => e.stopPropagation()}
            className="rounded-xl bg-[#0b0a12]/95 border border-purple-500/35 p-4 space-y-3"
          >
            <div>
              <p className="text-xs font-semibold text-purple-200">
                Configurar Saldo Base / Inicial (COP)
              </p>
              <p className="text-[11px] text-zinc-400 mt-0.5">
                Registra el dinero que ya traes de quincenas o meses anteriores sin crear ingresos
                falsos. Tu Saldo Actual sumará automáticamente tus ingresos y restará tus gastos.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="flex-1">
                <input
                  type="text"
                  inputMode="numeric"
                  autoFocus
                  value={initialBalanceInput}
                  onChange={(e) => setInitialBalanceInput(e.target.value)}
                  placeholder="Ej. 450000"
                  className="vault-input w-full rounded-xl px-3.5 py-2"
                />
                {initialBalanceInput && (
                  <p className="text-[11px] text-purple-300 mt-1">
                    {formatCOP(
                      initialBalanceInput.trim().startsWith('-')
                        ? -parseCOPInput(initialBalanceInput)
                        : parseCOPInput(initialBalanceInput)
                    )}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-2 self-end sm:self-start">
                <button
                  type="button"
                  onClick={() => setEditingBalance(false)}
                  className="min-h-[44px] px-3.5 py-2 rounded-xl text-xs text-zinc-400 hover:text-white cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingBalance}
                  className="neon-button px-4 py-2 rounded-xl text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
                >
                  {savingBalance ? 'Guardando...' : 'Guardar saldo'}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>

      {/* Priority Block: Próximo Pago Más Cercano */}
      {closestPayment ? (
        <section
          role="button"
          tabIndex={0}
          onClick={() =>
            closestPayment.kind === 'debt'
              ? onNavigate('debts')
              : onNavigate('subscriptions', { subscriptionsSubTab: closestPayment.kind })
          }
          onKeyDown={(e) =>
            handleCardKeyDown(e, () =>
              closestPayment.kind === 'debt'
                ? onNavigate('debts')
                : onNavigate('subscriptions', { subscriptionsSubTab: closestPayment.kind })
            )
          }
          className={`vault-card rounded-2xl p-4 sm:p-5 border-amber-500/30 flex flex-col md:flex-row md:items-center justify-between gap-4 ${interactiveCardClass}`}
        >
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-center shrink-0">
              <Clock className="w-5 h-5 text-amber-300" />
            </div>
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                  Próximo Pago Más Cercano
                </span>
                <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-purple-500/15 border border-purple-500/30 text-purple-200">
                  {closestPayment.kind === 'debt'
                    ? 'Deuda'
                    : getSubscriptionGroupLabel(closestPayment.kind)}
                </span>
              </div>

              <p className="text-base font-bold text-white truncate">
                {closestPayment.name}{' '}
                <span className="text-xs font-normal text-zinc-400">
                  · {closestPayment.subtitle}
                </span>
              </p>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                <span className="font-bold text-purple-300 tabular-nums">
                  {formatCOP(closestPayment.amount)}
                </span>
                <span className="text-amber-300 font-semibold">{closestTimingLabel}</span>
                {canCoverClosest ? (
                  <span className="inline-flex items-center gap-1 text-emerald-400 font-medium">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Tu Saldo Actual lo cubre
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-rose-300 font-medium">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    Faltan {formatCOP(closestPayment.amount - metrics.currentBalance, false)} en
                    Saldo Actual
                  </span>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            disabled={payingClosest}
            onClick={(e) => {
              e.stopPropagation();
              void handlePayClosest();
            }}
            className="neon-button self-start md:self-center px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold text-white shrink-0 disabled:opacity-50 cursor-pointer"
          >
            {payingClosest ? 'Registrando...' : 'Pagar ahora'}
          </button>
        </section>
      ) : (
        <div className="vault-card rounded-2xl p-4 flex items-center gap-3 text-xs sm:text-sm text-emerald-300">
          <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
          <span>¡Al día! No tienes mensualidades ni cuotas de deudas pendientes en este mes.</span>
        </div>
      )}

      {/* Next Salary Payday Indicator */}
      <div
        role="button"
        tabIndex={0}
        onClick={() => onNavigate('salary')}
        onKeyDown={(e) => handleCardKeyDown(e, () => onNavigate('salary'))}
        className={`vault-card rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${interactiveCardClass}`}
      >
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center shrink-0">
            <Banknote className="w-5 h-5 text-emerald-400" />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-zinc-400">
              Próximo Día de Pago de Salario
            </p>
            {nextSalary ? (
              <p className="text-sm font-semibold text-white mt-0.5">
                {nextSalary.payment.label}:{' '}
                <span className="text-emerald-400">{formatCOP(nextSalary.payment.amount)}</span> ·{' '}
                <span className="text-purple-300">
                  {formatShortDate(nextSalary.payment.actualDate)}
                </span>{' '}
                <span className="text-xs font-normal text-zinc-400">
                  (
                  {nextSalary.daysUntil === 0
                    ? 'hoy'
                    : nextSalary.daysUntil === 1
                      ? 'mañana'
                      : `en ${nextSalary.daysUntil} días`}
                  )
                </span>
              </p>
            ) : (
              <p className="text-sm text-zinc-300 mt-0.5">
                Configura tu salario quincenal o mensual con cálculo automático de días hábiles.
              </p>
            )}
          </div>
        </div>
        <span className="text-xs font-semibold text-purple-300 self-start sm:self-center shrink-0">
          {nextSalary ? 'Ver calendario Salario →' : 'Configurar Salario →'}
        </span>
      </div>

      {/* Full-width KPI Banner: Total Acumulado de Gastos del Mes */}
      {(() => {
        const paidPercent =
          metrics.totalMonthlyExpenses > 0
            ? Math.min(
                100,
                Math.round((metrics.totalExpensesPaidThisMonth / metrics.totalMonthlyExpenses) * 100)
              )
            : 0;
        return (
          <section
            role="button"
            tabIndex={0}
            onClick={() => onNavigate('transactions', { type: 'expense', category: 'all' })}
            onKeyDown={(e) =>
              handleCardKeyDown(e, () =>
                onNavigate('transactions', { type: 'expense', category: 'all' })
              )
            }
            className={`vault-card rounded-2xl p-4 sm:p-5 border-rose-500/30 hover:border-rose-400/60 flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${interactiveCardClass}`}
          >
            <div className="flex items-start gap-3.5 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-rose-500/15 border border-rose-500/35 flex items-center justify-center shrink-0">
                <ArrowDownRight className="w-5 h-5 text-rose-400" />
              </div>
              <div className="space-y-1 min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-wider text-rose-300">
                  Total Acumulado de Gastos del Mes
                </p>
                <p className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight tabular-nums break-words">
                  {formatCOP(metrics.totalMonthlyExpenses)}
                </p>
                <p className="text-xs text-zinc-400">
                  Suma de gastos variables, cuotas de deudas, casa, conectividad y suscripciones
                </p>
              </div>
            </div>

            <div className="w-full lg:w-80 space-y-2 shrink-0">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                <span className="text-zinc-400">
                  Pagado hasta hoy:{' '}
                  <strong className="text-emerald-400">
                    {formatCOP(metrics.totalExpensesPaidThisMonth, false)}
                  </strong>
                </span>
                <span className="text-zinc-400">
                  Pendiente:{' '}
                  <strong className="text-amber-300">
                    {formatCOP(metrics.totalExpensesPendingThisMonth, false)}
                  </strong>
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-zinc-900 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-rose-500 via-purple-500 to-fuchsia-400"
                  style={{ width: `${paidPercent}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-zinc-400 font-medium">{paidPercent} % pagado del mes</span>
                <span className="text-rose-300 font-semibold">Ver gastos →</span>
              </div>
            </div>
          </section>
        );
      })()}

      {/* 6 Balanced Breakdown KPI Cards (2 filas x 3 columnas en escritorio, 3 x 2 en tablet) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {/* Ingresos del Mes */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => onNavigate('transactions', { type: 'income', category: 'all' })}
          onKeyDown={(e) =>
            handleCardKeyDown(e, () =>
              onNavigate('transactions', { type: 'income', category: 'all' })
            )
          }
          className={`vault-card rounded-2xl p-5 flex flex-col justify-between gap-3 ${interactiveCardClass}`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-zinc-400">
              Ingresos del Mes
            </span>
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/25 flex items-center justify-center">
              <ArrowUpRight className="w-4 h-4 text-emerald-400" />
            </div>
          </div>
          <div>
            <p className="text-xl sm:text-2xl font-bold text-emerald-400 tracking-tight tabular-nums break-words">
              {formatCOP(metrics.monthlyIncome)}
            </p>
            <p className="text-xs text-zinc-500 mt-1">Ver movimientos de ingresos →</p>
          </div>
        </div>

        {/* Gastos Variables */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => onNavigate('transactions', { type: 'expense', category: 'all' })}
          onKeyDown={(e) =>
            handleCardKeyDown(e, () =>
              onNavigate('transactions', { type: 'expense', category: 'all' })
            )
          }
          className={`vault-card rounded-2xl p-5 flex flex-col justify-between gap-3 ${interactiveCardClass}`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-zinc-400">
              Gastos Variables
            </span>
            <div className="w-9 h-9 rounded-xl bg-rose-500/15 border border-rose-500/25 flex items-center justify-center">
              <ArrowDownRight className="w-4 h-4 text-rose-400" />
            </div>
          </div>
          <div>
            <p className="text-xl sm:text-2xl font-bold text-white tracking-tight tabular-nums break-words">
              {formatCOP(metrics.variableExpenses)}
            </p>
            <p className="text-xs text-zinc-500 mt-1">Día a día y gastos registrados</p>
          </div>
        </div>

        {/* Cuotas de Deudas (kv_debts) */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => onNavigate('debts')}
          onKeyDown={(e) => handleCardKeyDown(e, () => onNavigate('debts'))}
          className={`vault-card rounded-2xl p-5 flex flex-col justify-between gap-3 ${interactiveCardClass}`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-zinc-400">
              Deudas · Cuota del Mes
            </span>
            <div className="w-9 h-9 rounded-xl bg-purple-500/15 border border-purple-500/25 flex items-center justify-center">
              <CreditCard className="w-4 h-4 text-purple-400" />
            </div>
          </div>
          <div className="space-y-1.5">
            <p className="text-xl sm:text-2xl font-bold text-purple-300 tracking-tight tabular-nums break-words">
              {formatCOP(metrics.fixedDebtCommitment)}
            </p>
            <p className="text-xs text-zinc-400">
              Pagado mes:{' '}
              <span className="text-emerald-400">{formatCOP(metrics.paidDebtThisMonth, false)}</span>{' '}
              · Pendiente mes:{' '}
              <span className="text-amber-300">
                {formatCOP(metrics.pendingDebtThisMonth, false)}
              </span>
            </p>
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-lg bg-purple-600/20 border border-purple-500/35 text-purple-200 tabular-nums">
              Deuda total: {formatCOP(metrics.totalDebtRemaining)}
            </div>
          </div>
        </div>

        {/* Casa y Servicios Públicos (grupo 'casa') */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => onNavigate('subscriptions', { subscriptionsSubTab: 'casa' })}
          onKeyDown={(e) =>
            handleCardKeyDown(e, () =>
              onNavigate('subscriptions', { subscriptionsSubTab: 'casa' })
            )
          }
          className={`vault-card rounded-2xl p-5 flex flex-col justify-between gap-3 ${interactiveCardClass}`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-zinc-400">
              Casa y Servicios Públicos
            </span>
            <div className="w-9 h-9 rounded-xl bg-purple-600/20 border border-purple-400/35 flex items-center justify-center">
              <Home className="w-4 h-4 text-purple-300" />
            </div>
          </div>
          <div>
            <p className="text-xl sm:text-2xl font-bold text-purple-200 tracking-tight tabular-nums break-words">
              {formatCOP(metrics.houseMonthlyTotal)}
            </p>
            <p className="text-xs text-zinc-400 mt-1">
              Pagado:{' '}
              <span className="text-emerald-400">
                {formatCOP(metrics.housePaidThisMonth, false)}
              </span>{' '}
              · Pendiente:{' '}
              <span className="text-amber-300">
                {formatCOP(metrics.housePendingThisMonth, false)}
              </span>
            </p>
          </div>
        </div>

        {/* Telefonía e Internet (grupo 'conectividad') */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => onNavigate('subscriptions', { subscriptionsSubTab: 'conectividad' })}
          onKeyDown={(e) =>
            handleCardKeyDown(e, () =>
              onNavigate('subscriptions', { subscriptionsSubTab: 'conectividad' })
            )
          }
          className={`vault-card rounded-2xl p-5 flex flex-col justify-between gap-3 ${interactiveCardClass}`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-zinc-400">
              Telefonía e Internet
            </span>
            <div className="w-9 h-9 rounded-xl bg-sky-500/15 border border-sky-400/30 flex items-center justify-center">
              <Wifi className="w-4 h-4 text-sky-300" />
            </div>
          </div>
          <div>
            <p className="text-xl sm:text-2xl font-bold text-sky-300 tracking-tight tabular-nums break-words">
              {formatCOP(metrics.connectivityMonthlyTotal)}
            </p>
            <p className="text-xs text-zinc-400 mt-1">
              Pagado:{' '}
              <span className="text-emerald-400">
                {formatCOP(metrics.connectivityPaidThisMonth, false)}
              </span>{' '}
              · Pendiente:{' '}
              <span className="text-amber-300">
                {formatCOP(metrics.connectivityPendingThisMonth, false)}
              </span>
            </p>
          </div>
        </div>

        {/* Suscripciones Recortables (grupo 'suscripciones') */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => onNavigate('subscriptions', { subscriptionsSubTab: 'suscripciones' })}
          onKeyDown={(e) =>
            handleCardKeyDown(e, () =>
              onNavigate('subscriptions', { subscriptionsSubTab: 'suscripciones' })
            )
          }
          className={`vault-card rounded-2xl p-5 flex flex-col justify-between gap-3 ${interactiveCardClass}`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-zinc-400">
              Suscripciones (Recortables)
            </span>
            <div className="w-9 h-9 rounded-xl bg-fuchsia-500/15 border border-fuchsia-500/25 flex items-center justify-center">
              <CalendarSync className="w-4 h-4 text-fuchsia-400" />
            </div>
          </div>
          <div>
            <p className="text-xl sm:text-2xl font-bold text-fuchsia-300 tracking-tight tabular-nums break-words">
              {formatCOP(metrics.subscriptionsMonthlyTotal)}
            </p>
            <p className="text-xs text-zinc-400 mt-1">
              Pagado:{' '}
              <span className="text-emerald-400">
                {formatCOP(metrics.subscriptionsPaidThisMonth, false)}
              </span>{' '}
              · Pendiente:{' '}
              <span className="text-amber-300">
                {formatCOP(metrics.subscriptionsPendingThisMonth, false)}
              </span>
            </p>
          </div>
        </div>
      </div>

      {/* Dedicated Blocks: Casa y Servicios Públicos + Telefonía e Internet */}
      {(activeHouseCommitments.length > 0 || activeConnectivityPlans.length > 0) && (
        <div
          className={`grid grid-cols-1 gap-5 ${
            activeHouseCommitments.length > 0 && activeConnectivityPlans.length > 0
              ? 'lg:grid-cols-2'
              : ''
          }`}
        >
          {activeHouseCommitments.length > 0 && (
            <section
              role="button"
              tabIndex={0}
              onClick={() => onNavigate('subscriptions', { subscriptionsSubTab: 'casa' })}
              onKeyDown={(e) =>
                handleCardKeyDown(e, () =>
                  onNavigate('subscriptions', { subscriptionsSubTab: 'casa' })
                )
              }
              className={`vault-card rounded-2xl p-5 space-y-4 border-purple-500/30 ${interactiveCardClass}`}
            >
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2 flex-wrap">
                  <Home className="w-4 h-4 text-purple-300 shrink-0" />
                  <h3 className="text-base font-semibold text-white">Casa y Servicios</h3>
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-purple-600/20 border border-purple-400/35 text-purple-200 tabular-nums">
                    {formatCOP(metrics.houseMonthlyTotal)} / mes
                  </span>
                </div>
                <span className="text-xs font-medium text-purple-400 shrink-0">Administrar →</span>
              </div>

              <div className="space-y-3">
                {activeHouseCommitments.map((sub) => {
                  const paidCount =
                    paidSubCountThisMonth.get(
                      getSubscriptionPaymentDescription(sub.name).toLowerCase()
                    ) ?? 0;
                  const expectedPayments = getPaymentsPerMonth(sub.billing_cycle, salaryConfig);
                  const isFullyPaid = paidCount >= expectedPayments;
                  const billingInfo = getNextSubscriptionBillingInfo(sub, salaryConfig);
                  const isMulti = isMultiPaymentCycle(sub.billing_cycle);
                  const effectiveAmount = getEffectiveSubscriptionAmount(sub, monthRefDate);
                  const promoStatus = getSubscriptionPromoStatus(sub, monthRefDate);

                  return (
                    <div
                      key={sub.id}
                      className="rounded-xl bg-[#0b0a12] border border-purple-500/20 hover:border-purple-400/50 p-3.5 flex items-center justify-between gap-3 transition-colors"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-white truncate">
                          {sub.name}{' '}
                          <span className="text-xs font-normal text-zinc-400">
                            · {sub.category}
                          </span>
                        </p>
                        <p className="text-xs text-zinc-400 mt-0.5">
                          Día{' '}
                          <span className="text-zinc-200 font-medium">
                            {billingInfo.dayOfMonth}
                          </span>{' '}
                          ({billingInfo.daysUntil === 0 ? 'hoy' : `en ${billingInfo.daysUntil}d`}) ·{' '}
                          <span className="text-purple-300 font-medium tabular-nums">
                            {formatCOP(effectiveAmount)}
                            {isMulti ? ' / pago' : ''}
                          </span>
                        </p>
                        {promoStatus.isActive && (
                          <p
                            className={`inline-flex items-center gap-1 text-[10px] font-semibold mt-1 ${
                              promoStatus.isEndingSoon ? 'text-amber-300' : 'text-emerald-300'
                            }`}
                          >
                            <Tag className="w-2.5 h-2.5 shrink-0" />
                            Promo hasta {promoStatus.endMonthLabel} · Luego{' '}
                            {formatCOP(sub.monthly_amount, false)}
                          </p>
                        )}
                      </div>
                      {isFullyPaid ? (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-400 bg-emerald-500/10 border border-emerald-500/25 px-2.5 py-1 rounded-lg shrink-0">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Pagado
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void onQuickPaySubscription(sub);
                          }}
                          className="min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-semibold bg-purple-600/25 hover:bg-purple-600/40 text-purple-100 border border-purple-400/45 transition-colors shrink-0 cursor-pointer"
                        >
                          {expectedPayments > 1
                            ? `Pagar (${paidCount}/${expectedPayments})`
                            : 'Pagar mes'}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {activeConnectivityPlans.length > 0 && (
            <section
              role="button"
              tabIndex={0}
              onClick={() => onNavigate('subscriptions', { subscriptionsSubTab: 'conectividad' })}
              onKeyDown={(e) =>
                handleCardKeyDown(e, () =>
                  onNavigate('subscriptions', { subscriptionsSubTab: 'conectividad' })
                )
              }
              className={`vault-card rounded-2xl p-5 space-y-4 border-sky-500/25 ${interactiveCardClass}`}
            >
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2 flex-wrap">
                  <Wifi className="w-4 h-4 text-sky-300 shrink-0" />
                  <h3 className="text-base font-semibold text-white">Telefonía e Internet</h3>
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-sky-500/15 border border-sky-400/35 text-sky-200 tabular-nums">
                    {formatCOP(metrics.connectivityMonthlyTotal)} / mes
                  </span>
                </div>
                <span className="text-xs font-medium text-purple-400 shrink-0">Administrar →</span>
              </div>

              <div className="space-y-3">
                {activeConnectivityPlans.map((sub) => {
                  const paidCount =
                    paidSubCountThisMonth.get(
                      getSubscriptionPaymentDescription(sub.name).toLowerCase()
                    ) ?? 0;
                  const expectedPayments = getPaymentsPerMonth(sub.billing_cycle, salaryConfig);
                  const isFullyPaid = paidCount >= expectedPayments;
                  const billingInfo = getNextSubscriptionBillingInfo(sub, salaryConfig);
                  const isMulti = isMultiPaymentCycle(sub.billing_cycle);
                  const effectiveAmount = getEffectiveSubscriptionAmount(sub, monthRefDate);
                  const promoStatus = getSubscriptionPromoStatus(sub, monthRefDate);

                  return (
                    <div
                      key={sub.id}
                      className="rounded-xl bg-[#0b0a12] border border-sky-500/20 hover:border-sky-400/50 p-3.5 flex items-center justify-between gap-3 transition-colors"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-white truncate">
                          {sub.name}{' '}
                          <span className="text-xs font-normal text-sky-300/80">
                            · {sub.category}
                          </span>
                        </p>
                        <p className="text-xs text-zinc-400 mt-0.5">
                          Día{' '}
                          <span className="text-zinc-200 font-medium">
                            {billingInfo.dayOfMonth}
                          </span>{' '}
                          ({billingInfo.daysUntil === 0 ? 'hoy' : `en ${billingInfo.daysUntil}d`}) ·{' '}
                          <span className="text-sky-300 font-medium tabular-nums">
                            {formatCOP(effectiveAmount)}
                            {isMulti ? ' / pago' : ''}
                          </span>
                        </p>
                        {promoStatus.isActive && (
                          <p
                            className={`inline-flex items-center gap-1 text-[10px] font-semibold mt-1 ${
                              promoStatus.isEndingSoon ? 'text-amber-300' : 'text-emerald-300'
                            }`}
                          >
                            <Tag className="w-2.5 h-2.5 shrink-0" />
                            Promo hasta {promoStatus.endMonthLabel} · Luego{' '}
                            {formatCOP(sub.monthly_amount, false)}
                          </p>
                        )}
                      </div>
                      {isFullyPaid ? (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-400 bg-emerald-500/10 border border-emerald-500/25 px-2.5 py-1 rounded-lg shrink-0">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Pagado
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void onQuickPaySubscription(sub);
                          }}
                          className="min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-semibold bg-sky-500/20 hover:bg-sky-500/35 text-sky-100 border border-sky-400/40 transition-colors shrink-0 cursor-pointer"
                        >
                          {expectedPayments > 1
                            ? `Pagar (${paidCount}/${expectedPayments})`
                            : 'Pagar mes'}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      )}

      {/* Middle grid: Deudas Activas + Mensualidades Activas */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Cuotas de Deudas Activas */}
        <section
          role="button"
          tabIndex={0}
          onClick={() => onNavigate('debts')}
          onKeyDown={(e) => handleCardKeyDown(e, () => onNavigate('debts'))}
          className={`vault-card rounded-2xl p-5 space-y-4 ${interactiveCardClass}`}
        >
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2 flex-wrap">
              <CalendarClock className="w-4 h-4 text-purple-400 shrink-0" />
              <h3 className="text-base font-semibold text-white">Cuotas de Deudas Activas</h3>
              {metrics.totalDebtRemaining > 0 && (
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-purple-600/20 border border-purple-500/35 text-purple-200 tabular-nums">
                  Debes: {formatCOP(metrics.totalDebtRemaining)}
                </span>
              )}
            </div>
            <span className="text-xs font-medium text-purple-400 shrink-0">Ver deudas →</span>
          </div>

          {activeDebts.length === 0 ? (
            <div className="py-8 text-center text-sm text-zinc-500">
              No tienes deudas activas registradas.
            </div>
          ) : (
            <div className="space-y-3">
              {activeDebts.slice(0, 4).map((debt) => {
                const isPaidThisMonth = paidDebtIdsThisMonth.has(debt.id);
                const dueAmount = Math.min(debt.monthly_payment, debt.remaining_amount);
                const paidDebtAmount = Math.max(0, debt.total_amount - debt.remaining_amount);
                const debtProgress =
                  debt.total_amount > 0
                    ? Math.min(100, Math.round((paidDebtAmount / debt.total_amount) * 100))
                    : 0;

                return (
                  <div
                    key={debt.id}
                    className="rounded-xl bg-[#0b0a12] border border-purple-500/15 hover:border-purple-500/45 p-3.5 space-y-2.5 transition-colors"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-white truncate">
                          {debt.name}{' '}
                          <span className="text-xs font-normal text-zinc-400">
                            · {debt.creditor}
                          </span>
                        </p>
                        <p className="text-xs text-zinc-400 mt-0.5">
                          Corte día{' '}
                          <span className="text-zinc-200 font-medium">{debt.due_day}</span> · Cuota{' '}
                          <span className="text-purple-300 font-medium tabular-nums">
                            {formatCOP(dueAmount)}
                          </span>
                        </p>
                      </div>
                      {isPaidThisMonth ? (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-400 bg-emerald-500/10 border border-emerald-500/25 px-2.5 py-1 rounded-lg shrink-0">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Pagada
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void onQuickPayDebt(debt);
                          }}
                          className="min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-semibold bg-purple-600/25 hover:bg-purple-600/40 text-purple-200 border border-purple-500/40 transition-colors shrink-0 cursor-pointer"
                        >
                          Pagar cuota
                        </button>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-400 flex-wrap">
                        <span className="tabular-nums">
                          Debes:{' '}
                          <strong className="text-zinc-100">
                            {formatCOP(debt.remaining_amount)}
                          </strong>
                        </span>
                        <span className="tabular-nums">
                          Cuotas:{' '}
                          <strong className="text-purple-300">
                            {debt.paid_installments} / {debt.total_installments}
                          </strong>{' '}
                          ({debtProgress}%)
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-zinc-900 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-purple-600 to-fuchsia-400"
                          style={{ width: `${debtProgress}%` }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Suscripciones Activas (category !== 'Casa') */}
        <section
          role="button"
          tabIndex={0}
          onClick={() => onNavigate('subscriptions', { subscriptionsSubTab: 'suscripciones' })}
          onKeyDown={(e) =>
            handleCardKeyDown(e, () =>
              onNavigate('subscriptions', { subscriptionsSubTab: 'suscripciones' })
            )
          }
          className={`vault-card rounded-2xl p-5 space-y-4 ${interactiveCardClass}`}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CalendarSync className="w-4 h-4 text-fuchsia-400" />
              <h3 className="text-base font-semibold text-white">Suscripciones Activas</h3>
            </div>
            <span className="text-xs font-medium text-purple-400">Ver todas →</span>
          </div>

          {activeDiscretionarySubs.length === 0 ? (
            <div className="py-8 text-center text-sm text-zinc-500">
              No tienes suscripciones activas registradas.
            </div>
          ) : (
            <div className="space-y-3">
              {activeDiscretionarySubs.slice(0, 4).map((sub) => {
                const paidCount =
                  paidSubCountThisMonth.get(
                    getSubscriptionPaymentDescription(sub.name).toLowerCase()
                  ) ?? 0;
                const expectedPayments = getPaymentsPerMonth(sub.billing_cycle, salaryConfig);
                const isFullyPaid = paidCount >= expectedPayments;
                const billingInfo = getNextSubscriptionBillingInfo(sub, salaryConfig);
                const isMulti = isMultiPaymentCycle(sub.billing_cycle);
                const effectiveAmount = getEffectiveSubscriptionAmount(sub, monthRefDate);
                const promoStatus = getSubscriptionPromoStatus(sub, monthRefDate);

                return (
                  <div
                    key={sub.id}
                    className="rounded-xl bg-[#0b0a12] border border-fuchsia-500/15 hover:border-fuchsia-500/45 p-3.5 flex items-center justify-between gap-3 transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-white truncate">
                        {sub.name}{' '}
                        <span className="text-xs font-normal text-zinc-400">· {sub.category}</span>
                      </p>
                      <p className="text-xs text-zinc-400 mt-0.5">
                        Día{' '}
                        <span className="text-zinc-200 font-medium">{billingInfo.dayOfMonth}</span>{' '}
                        ({billingInfo.daysUntil === 0 ? 'hoy' : `en ${billingInfo.daysUntil}d`}) ·{' '}
                        <span className="text-fuchsia-300 font-medium tabular-nums">
                          {formatCOP(effectiveAmount)}
                          {isMulti ? ' / pago' : ''}
                        </span>
                      </p>
                      {promoStatus.isActive && (
                        <p
                          className={`inline-flex items-center gap-1 text-[10px] font-semibold mt-1 ${
                            promoStatus.isEndingSoon ? 'text-amber-300' : 'text-emerald-300'
                          }`}
                        >
                          <Tag className="w-2.5 h-2.5 shrink-0" />
                          Promo hasta {promoStatus.endMonthLabel} · Luego{' '}
                          {formatCOP(sub.monthly_amount, false)}
                        </p>
                      )}
                    </div>
                    {isFullyPaid ? (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-400 bg-emerald-500/10 border border-emerald-500/25 px-2.5 py-1 rounded-lg shrink-0">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Pagada
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void onQuickPaySubscription(sub);
                        }}
                        className="min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-semibold bg-fuchsia-600/20 hover:bg-fuchsia-600/35 text-fuchsia-200 border border-fuchsia-500/40 transition-colors shrink-0 cursor-pointer"
                      >
                        {expectedPayments > 1 ? `Pagar (${paidCount}/${expectedPayments})` : 'Pagar mes'}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Category Breakdown */}
      <section className="vault-card rounded-2xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-purple-400" />
            <h3 className="text-base font-semibold text-white">Gastos por Categoría</h3>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('transactions', { type: 'expense', category: 'all' })}
            className="text-xs font-medium text-purple-400 hover:text-purple-300 cursor-pointer"
          >
            Ver historial →
          </button>
        </div>

        {metrics.categoryBreakdown.length === 0 ? (
          <div className="py-8 text-center text-sm text-zinc-500">
            Aún no hay egresos registrados en {formatMonthLabel(metrics.monthKey)}.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-2.5">
            {metrics.categoryBreakdown.map((item) => (
              <div
                key={item.category}
                role="button"
                tabIndex={0}
                onClick={() =>
                  onNavigate('transactions', { type: 'expense', category: item.category })
                }
                onKeyDown={(e) =>
                  handleCardKeyDown(e, () =>
                    onNavigate('transactions', { type: 'expense', category: item.category })
                  )
                }
                className="space-y-1.5 rounded-xl p-2 -mx-2 hover:bg-purple-500/10 border border-transparent hover:border-purple-500/35 transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-purple-500/50"
              >
                <div className="flex items-center justify-between text-sm">
                  <span className="font-medium text-zinc-200">{item.category}</span>
                  <span className="text-zinc-300 font-semibold tabular-nums">
                    {formatCOP(item.total)}{' '}
                    <span className="text-xs font-normal text-zinc-500">({item.percentage}%)</span>
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-zinc-900 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-purple-600 to-purple-400"
                    style={{ width: `${Math.max(4, item.percentage)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Ahorros y Metas Summary Banner */}
      <section
        role="button"
        tabIndex={0}
        onClick={() => onNavigate('savings')}
        onKeyDown={(e) => handleCardKeyDown(e, () => onNavigate('savings'))}
        className={`vault-card rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${interactiveCardClass}`}
      >
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-purple-600/20 border border-purple-500/35 flex items-center justify-center shrink-0">
            <PiggyBank className="w-5 h-5 text-purple-400" />
          </div>
          <div className="space-y-1">
            <h3 className="text-base font-semibold text-white">Ahorros y Metas</h3>
            <p className="text-xs text-zinc-300">
              Ahorro General:{' '}
              <strong className="text-emerald-400">{formatCOP(metrics.savingsBalance)}</strong>
              {savingsGoals.length > 0 && (
                <>
                  {' '}
                  · Metas ({savingsGoals.length}):{' '}
                  <strong className="text-purple-300">{formatCOP(totalGoalsSaved, false)}</strong> /{' '}
                  {formatCOP(totalGoalsTarget, false)}
                </>
              )}
            </p>
            {savingsGoals.length > 0 && (
              <div className="w-full sm:w-72 h-2 rounded-full bg-zinc-900 overflow-hidden mt-2">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-purple-600 via-purple-400 to-fuchsia-400"
                  style={{ width: `${goalsProgress}%` }}
                />
              </div>
            )}
          </div>
        </div>
        <span className="px-4 py-2 rounded-xl text-xs font-semibold border border-purple-500/35 bg-purple-500/10 text-purple-200 self-start sm:self-center shrink-0">
          Ver Ahorros y Metas →
        </span>
      </section>
    </div>
  );
}
