import {
  ArrowDownRight,
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  Cpu,
  CreditCard,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { formatCOP, formatMonthLabel } from '../lib/format';
import type {
  ActiveTab,
  KvDebt,
  KvSavingsGoal,
  KvTransaction,
  MonthlyCashflowMetrics,
} from '../types/database';

interface DashboardViewProps {
  metrics: MonthlyCashflowMetrics;
  debts: KvDebt[];
  transactions: KvTransaction[];
  savingsGoals: KvSavingsGoal[];
  onNavigate: (tab: ActiveTab) => void;
  onQuickPayDebt: (debt: KvDebt) => Promise<void>;
}

export function DashboardView({
  metrics,
  debts,
  transactions,
  savingsGoals,
  onNavigate,
  onQuickPayDebt,
}: DashboardViewProps) {
  const paidDebtIdsThisMonth = new Set(
    transactions
      .filter((tx) => tx.date.startsWith(metrics.monthKey) && tx.debt_id)
      .map((tx) => tx.debt_id as string)
  );

  const activeDebts = debts.filter((d) => d.status === 'active' && d.remaining_amount > 0);

  const totalHardwareTarget = savingsGoals.reduce((acc, g) => acc + g.target_amount, 0);
  const totalHardwareSaved = savingsGoals.reduce((acc, g) => acc + g.current_amount, 0);
  const hardwareProgress =
    totalHardwareTarget > 0
      ? Math.min(100, Math.round((totalHardwareSaved / totalHardwareTarget) * 100))
      : 0;

  const isFreePositive = metrics.realFreeBalance >= 0;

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
          onClick={() => onNavigate('transactions')}
          className="neon-button self-start sm:self-auto px-4 py-2 rounded-xl text-sm font-semibold text-white"
        >
          + Registrar movimiento
        </button>
      </div>

      {/* 4 Main KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* Saldo Real Libre */}
        <div
          className={`rounded-2xl p-5 flex flex-col justify-between gap-3 ${
            isFreePositive
              ? 'vault-card-glow'
              : 'bg-rose-950/30 border border-rose-500/40 shadow-[0_0_24px_-10px_rgba(244,63,94,0.45)]'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-purple-200">
              Saldo Real Libre
            </span>
            <div className="w-9 h-9 rounded-xl bg-purple-600/25 border border-purple-400/30 flex items-center justify-center">
              <Wallet className="w-4 h-4 text-purple-300" />
            </div>
          </div>
          <div>
            <p
              className={`text-2xl font-extrabold tracking-tight ${
                isFreePositive ? 'text-white' : 'text-rose-300'
              }`}
            >
              {formatCOP(metrics.realFreeBalance)}
            </p>
            <p className="text-xs text-zinc-400 mt-1">
              Disponible tras descontar gastos y cuotas del mes
            </p>
          </div>
        </div>

        {/* Ingresos del Mes */}
        <div className="vault-card rounded-2xl p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-zinc-400">
              Ingresos del Mes
            </span>
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/25 flex items-center justify-center">
              <ArrowUpRight className="w-4 h-4 text-emerald-400" />
            </div>
          </div>
          <div>
            <p className="text-2xl font-bold text-emerald-400 tracking-tight">
              {formatCOP(metrics.monthlyIncome)}
            </p>
            <p className="text-xs text-zinc-500 mt-1">Entradas registradas en el periodo</p>
          </div>
        </div>

        {/* Gastos Variables */}
        <div className="vault-card rounded-2xl p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-zinc-400">
              Gastos Variables
            </span>
            <div className="w-9 h-9 rounded-xl bg-rose-500/15 border border-rose-500/25 flex items-center justify-center">
              <ArrowDownRight className="w-4 h-4 text-rose-400" />
            </div>
          </div>
          <div>
            <p className="text-2xl font-bold text-white tracking-tight">
              {formatCOP(metrics.variableExpenses)}
            </p>
            <p className="text-xs text-zinc-500 mt-1">
              Día a día (incluye {formatCOP(metrics.hardwareSavedThisMonth, false)} ahorro PC)
            </p>
          </div>
        </div>

        {/* Compromiso Fijo en Deudas/Cuotas */}
        <div className="vault-card rounded-2xl p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-zinc-400">
              Compromiso en Deudas
            </span>
            <div className="w-9 h-9 rounded-xl bg-purple-500/15 border border-purple-500/25 flex items-center justify-center">
              <CreditCard className="w-4 h-4 text-purple-400" />
            </div>
          </div>
          <div>
            <p className="text-2xl font-bold text-purple-300 tracking-tight">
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
      </div>

      {/* Middle grid: Category Breakdown + Upcoming Debt Payments */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Desglose por categoría */}
        <section className="vault-card rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-purple-400" />
              <h3 className="text-base font-semibold text-white">Gastos por Categoría</h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('transactions')}
              className="text-xs font-medium text-purple-400 hover:text-purple-300"
            >
              Ver historial →
            </button>
          </div>

          {metrics.categoryBreakdown.length === 0 ? (
            <div className="py-10 text-center text-sm text-zinc-500">
              Aún no hay egresos registrados en {formatMonthLabel(metrics.monthKey)}.
            </div>
          ) : (
            <div className="space-y-3.5">
              {metrics.categoryBreakdown.map((item) => (
                <div key={item.category} className="space-y-1.5">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium text-zinc-200">{item.category}</span>
                    <span className="text-zinc-300 font-semibold">
                      {formatCOP(item.total)}{' '}
                      <span className="text-xs font-normal text-zinc-500">({item.percentage}%)</span>
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-zinc-900 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-purple-600 to-purple-400 transition-all duration-300"
                      style={{ width: `${Math.max(4, item.percentage)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Compromisos y Cuotas del Mes */}
        <section className="vault-card rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CalendarClock className="w-4 h-4 text-purple-400" />
              <h3 className="text-base font-semibold text-white">Cuotas y Deudas Activas</h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('debts')}
              className="text-xs font-medium text-purple-400 hover:text-purple-300"
            >
              Administrar →
            </button>
          </div>

          {activeDebts.length === 0 ? (
            <div className="py-10 text-center text-sm text-zinc-500">
              No tienes deudas activas registradas.
            </div>
          ) : (
            <div className="space-y-3">
              {activeDebts.slice(0, 5).map((debt) => {
                const isPaidThisMonth = paidDebtIdsThisMonth.has(debt.id);
                const dueAmount = Math.min(debt.monthly_payment, debt.remaining_amount);

                return (
                  <div
                    key={debt.id}
                    className="rounded-xl bg-[#0b0a12] border border-purple-500/15 p-3.5 flex items-center justify-between gap-3"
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
                        onClick={() => void onQuickPayDebt(debt)}
                        className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-purple-600/25 hover:bg-purple-600/40 text-purple-200 border border-purple-500/40 transition-colors shrink-0"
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
      </div>

      {/* Hardware Vault Summary Banner */}
      <section className="vault-card rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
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
        <button
          type="button"
          onClick={() => onNavigate('hardware')}
          className="px-4 py-2 rounded-xl text-xs font-semibold border border-purple-500/35 bg-purple-500/10 hover:bg-purple-500/20 text-purple-200 transition-colors self-start sm:self-center shrink-0"
        >
          Ir a Alcancía ({hardwareProgress}%) →
        </button>
      </section>
    </div>
  );
}
