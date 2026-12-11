import type { KeyboardEvent } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Banknote,
  CalendarClock,
  CalendarSync,
  CheckCircle2,
  Cpu,
  CreditCard,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import {
  formatCOP,
  formatMonthLabel,
  formatShortDate,
  getDaysUntilBillingDay,
} from '../lib/format';
import { getNextUpcomingSalaryPayment } from '../lib/salary';
import { getSubscriptionPaymentDescription } from '../hooks/useKredoData';
import type {
  ActiveTab,
  KvDebt,
  KvSalaryConfig,
  KvSavingsGoal,
  KvSubscription,
  KvTransaction,
  MonthlyCashflowMetrics,
  TransactionFilterOptions,
} from '../types/database';

interface DashboardViewProps {
  metrics: MonthlyCashflowMetrics;
  debts: KvDebt[];
  subscriptions: KvSubscription[];
  transactions: KvTransaction[];
  savingsGoals: KvSavingsGoal[];
  salaryConfig: KvSalaryConfig | null;
  onNavigate: (tab: ActiveTab, filter?: TransactionFilterOptions) => void;
  onQuickPayDebt: (debt: KvDebt) => Promise<void>;
  onQuickPaySubscription: (sub: KvSubscription) => Promise<void>;
}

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
  onQuickPayDebt,
  onQuickPaySubscription,
}: DashboardViewProps) {
  const paidDebtIdsThisMonth = new Set(
    transactions
      .filter((tx) => tx.date.startsWith(metrics.monthKey) && tx.debt_id)
      .map((tx) => tx.debt_id as string)
  );

  const paidSubDescsThisMonth = new Set(
    transactions
      .filter((tx) => tx.type === 'expense' && tx.date.startsWith(metrics.monthKey))
      .map((tx) => (tx.description ?? '').trim().toLowerCase())
  );

  const activeDebts = debts.filter((d) => d.status === 'active' && d.remaining_amount > 0);
  const activeSubscriptions = subscriptions.filter((s) => s.is_active);
  const nextSalary = getNextUpcomingSalaryPayment(salaryConfig);

  const totalHardwareTarget = savingsGoals.reduce((acc, g) => acc + g.target_amount, 0);
  const totalHardwareSaved = savingsGoals.reduce((acc, g) => acc + g.current_amount, 0);
  const hardwareProgress =
    totalHardwareTarget > 0
      ? Math.min(100, Math.round((totalHardwareSaved / totalHardwareTarget) * 100))
      : 0;

  const isFreePositive = metrics.realFreeBalance >= 0;

  const interactiveCardClass =
    'cursor-pointer transition-colors hover:border-purple-500/60 focus:outline-none focus:ring-2 focus:ring-purple-500/50';

  return (
    <div className="space-y-6">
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

      {/* Hero KPI: Saldo Real Libre */}
      <div
        role="button"
        tabIndex={0}
        onClick={() => onNavigate('transactions', { type: 'all', category: 'all' })}
        onKeyDown={(e) =>
          handleCardKeyDown(e, () => onNavigate('transactions', { type: 'all', category: 'all' }))
        }
        className={`rounded-2xl p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4 ${interactiveCardClass} ${
          isFreePositive
            ? 'vault-card-glow hover:border-purple-400/75'
            : 'bg-rose-950/30 border border-rose-500/40 shadow-[0_0_24px_-10px_rgba(244,63,94,0.45)] hover:border-rose-400/75'
        }`}
      >
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-purple-600/25 border border-purple-400/30 flex items-center justify-center">
              <Wallet className="w-4 h-4 text-purple-300" />
            </div>
            <span className="text-xs font-semibold uppercase tracking-wider text-purple-200">
              Saldo Real Libre Disponible
            </span>
          </div>
          <p
            className={`text-2xl sm:text-3xl md:text-4xl font-extrabold tracking-tight tabular-nums break-words ${
              isFreePositive ? 'text-white' : 'text-rose-300'
            }`}
          >
            {formatCOP(metrics.realFreeBalance)}
          </p>
          <p className="text-xs text-zinc-400">
            Ingresos ({formatCOP(metrics.monthlyIncome, false)}) − Variables (
            {formatCOP(metrics.variableExpenses, false)}) − Deudas (
            {formatCOP(metrics.fixedDebtCommitment, false)}) − Mensualidades (
            {formatCOP(metrics.activeSubscriptionsCommitment, false)})
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onNavigate('debts');
            }}
            className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-[#0b0a12]/80 border border-purple-500/35 hover:border-purple-400 hover:bg-purple-600/20 text-zinc-200 transition-colors cursor-pointer"
          >
            Deudas: {formatCOP(metrics.fixedDebtCommitment, false)}
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onNavigate('subscriptions');
            }}
            className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-[#0b0a12]/80 border border-fuchsia-500/35 hover:border-fuchsia-400 hover:bg-fuchsia-600/20 text-zinc-200 transition-colors cursor-pointer"
          >
            Mensualidades: {formatCOP(metrics.activeSubscriptionsCommitment, false)}
          </button>
        </div>
      </div>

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
                <span className="text-emerald-400">
                  {formatCOP(nextSalary.payment.amount)}
                </span>{' '}
                ·{' '}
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

      {/* 4 Breakdown KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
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
            <p className="text-xs text-zinc-500 mt-1">
              Día a día (incluye {formatCOP(metrics.hardwareSavedThisMonth, false)} ahorro PC)
            </p>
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
              Cuotas de Deudas
            </span>
            <div className="w-9 h-9 rounded-xl bg-purple-500/15 border border-purple-500/25 flex items-center justify-center">
              <CreditCard className="w-4 h-4 text-purple-400" />
            </div>
          </div>
          <div>
            <p className="text-xl sm:text-2xl font-bold text-purple-300 tracking-tight tabular-nums break-words">
              {formatCOP(metrics.fixedDebtCommitment)}
            </p>
            <p className="text-xs text-zinc-400 mt-1">
              Pagado:{' '}
              <span className="text-emerald-400">{formatCOP(metrics.paidDebtThisMonth, false)}</span>{' '}
              · Pendiente:{' '}
              <span className="text-amber-300">
                {formatCOP(metrics.pendingDebtThisMonth, false)}
              </span>
            </p>
          </div>
        </div>

        {/* Mensualidades Activas (kv_subscriptions) */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => onNavigate('subscriptions')}
          onKeyDown={(e) => handleCardKeyDown(e, () => onNavigate('subscriptions'))}
          className={`vault-card rounded-2xl p-5 flex flex-col justify-between gap-3 ${interactiveCardClass}`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-zinc-400">
              Mensualidades Activas
            </span>
            <div className="w-9 h-9 rounded-xl bg-fuchsia-500/15 border border-fuchsia-500/25 flex items-center justify-center">
              <CalendarSync className="w-4 h-4 text-fuchsia-400" />
            </div>
          </div>
          <div>
            <p className="text-xl sm:text-2xl font-bold text-fuchsia-300 tracking-tight tabular-nums break-words">
              {formatCOP(metrics.activeSubscriptionsCommitment)}
            </p>
            <p className="text-xs text-zinc-400 mt-1">
              Pagado:{' '}
              <span className="text-emerald-400">
                {formatCOP(metrics.paidSubscriptionsThisMonth, false)}
              </span>{' '}
              · Pendiente:{' '}
              <span className="text-amber-300">
                {formatCOP(metrics.pendingSubscriptionsThisMonth, false)}
              </span>
            </p>
          </div>
        </div>
      </div>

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
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CalendarClock className="w-4 h-4 text-purple-400" />
              <h3 className="text-base font-semibold text-white">Cuotas de Deudas Activas</h3>
            </div>
            <span className="text-xs font-medium text-purple-400">Ver deudas →</span>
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

                return (
                  <div
                    key={debt.id}
                    className="rounded-xl bg-[#0b0a12] border border-purple-500/15 hover:border-purple-500/45 p-3.5 flex items-center justify-between gap-3 transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-white truncate">
                        {debt.name}{' '}
                        <span className="text-xs font-normal text-zinc-400">· {debt.creditor}</span>
                      </p>
                      <p className="text-xs text-zinc-400 mt-0.5">
                        Corte día <span className="text-zinc-200 font-medium">{debt.due_day}</span> ·
                        Cuota{' '}
                        <span className="text-purple-300 font-medium">{formatCOP(dueAmount)}</span>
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
                );
              })}
            </div>
          )}
        </section>

        {/* Mensualidades y Suscripciones Activas */}
        <section
          role="button"
          tabIndex={0}
          onClick={() => onNavigate('subscriptions')}
          onKeyDown={(e) => handleCardKeyDown(e, () => onNavigate('subscriptions'))}
          className={`vault-card rounded-2xl p-5 space-y-4 ${interactiveCardClass}`}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CalendarSync className="w-4 h-4 text-fuchsia-400" />
              <h3 className="text-base font-semibold text-white">Mensualidades Activas</h3>
            </div>
            <span className="text-xs font-medium text-purple-400">Ver todas →</span>
          </div>

          {activeSubscriptions.length === 0 ? (
            <div className="py-8 text-center text-sm text-zinc-500">
              No tienes mensualidades o suscripciones activas.
            </div>
          ) : (
            <div className="space-y-3">
              {activeSubscriptions.slice(0, 4).map((sub) => {
                const isPaidThisMonth = paidSubDescsThisMonth.has(
                  getSubscriptionPaymentDescription(sub.name).toLowerCase()
                );
                const daysLeft = getDaysUntilBillingDay(sub.billing_day);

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
                        Día <span className="text-zinc-200 font-medium">{sub.billing_day}</span> (
                        {daysLeft === 0 ? 'hoy' : `en ${daysLeft}d`}) ·{' '}
                        <span className="text-fuchsia-300 font-medium">
                          {formatCOP(sub.monthly_amount)}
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
                          void onQuickPaySubscription(sub);
                        }}
                        className="min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-semibold bg-fuchsia-600/20 hover:bg-fuchsia-600/35 text-fuchsia-200 border border-fuchsia-500/40 transition-colors shrink-0 cursor-pointer"
                      >
                        Pagar mes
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
                  <span className="text-zinc-300 font-semibold">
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

      {/* Hardware Vault Summary Banner */}
      <section
        role="button"
        tabIndex={0}
        onClick={() => onNavigate('hardware')}
        onKeyDown={(e) => handleCardKeyDown(e, () => onNavigate('hardware'))}
        className={`vault-card rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${interactiveCardClass}`}
      >
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-purple-600/20 border border-purple-500/35 flex items-center justify-center shrink-0">
            <Cpu className="w-5 h-5 text-purple-400" />
          </div>
          <div className="space-y-1">
            <h3 className="text-base font-semibold text-white">Alcancía Hardware PC</h3>
            <p className="text-xs text-zinc-400">
              {savingsGoals.length === 0
                ? 'Crea tu primera meta de componente para rastrear tu upgrade.'
                : `Acumulado ${formatCOP(totalHardwareSaved)} de ${formatCOP(totalHardwareTarget)} · Te faltan ${formatCOP(Math.max(0, totalHardwareTarget - totalHardwareSaved))}`}
            </p>
            {savingsGoals.length > 0 && (
              <div className="w-full sm:w-72 h-2 rounded-full bg-zinc-900 overflow-hidden mt-2">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-purple-600 via-purple-400 to-fuchsia-400"
                  style={{ width: `${hardwareProgress}%` }}
                />
              </div>
            )}
          </div>
        </div>
        <span className="px-4 py-2 rounded-xl text-xs font-semibold border border-purple-500/35 bg-purple-500/10 text-purple-200 self-start sm:self-center shrink-0">
          Ir a Alcancía ({hardwareProgress}%) →
        </span>
      </section>
    </div>
  );
}
