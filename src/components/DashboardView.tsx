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
  Eye,
  EyeOff,
  Home,
  PiggyBank,
  RotateCcw,
  SlidersHorizontal,
  Tag,
  TrendingUp,
  Wallet,
  Wifi,
} from 'lucide-react';
import {
  formatCOP,
  formatMoney,
  formatMonthLabel,
  formatShortDate,
} from '../lib/format';
import { computeDebtProgress } from '../lib/debts';
import type { DebtPaymentOptions } from '../lib/debtInterest';
import { getNextUpcomingSalaryPayment } from '../lib/salary';
import { DebtPaymentConfirmModal } from './DebtPaymentConfirmModal';
import {
  getSubscriptionGroup,
  getSubscriptionGroupLabel,
  isDebtInGracePeriod,
  isMultiPaymentCycle,
} from '../lib/subscriptions';
import type {
  ActiveTab,
  KvDebt,
  KvSalaryConfig,
  KvSavingsGoal,
  KvSubscription,
  KvTransaction,
  MonthlyCashflowMetrics,
  NavigateOptions,
  PeriodPaymentSummary,
} from '../types/database';

interface DashboardViewProps {
  metrics: MonthlyCashflowMetrics;
  periodPaymentSummary: PeriodPaymentSummary;
  payingKeys: Record<string, boolean>;
  debts: KvDebt[];
  transactions: KvTransaction[];
  subscriptions: KvSubscription[];
  savingsGoals: KvSavingsGoal[];
  salaryConfig: KvSalaryConfig | null;
  hideBalances?: boolean;
  onToggleHideBalances?: () => void;
  onNavigate: (tab: ActiveTab, options?: NavigateOptions) => void;
  onUpdateInitialBalance: (newInitialBalance: number) => Promise<unknown>;
  onQuickPayDebt: (
    debt: KvDebt,
    customAmount?: number,
    customDate?: string,
    customDescription?: string,
    extraOptions?: Pick<DebtPaymentOptions, 'isCapitalAbono' | 'applyInterestToAbono'>
  ) => Promise<unknown>;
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
  periodPaymentSummary,
  payingKeys,
  debts,
  transactions,
  subscriptions,
  savingsGoals,
  salaryConfig,
  hideBalances = false,
  onToggleHideBalances,
  onNavigate,
  onUpdateInitialBalance,
  onQuickPayDebt,
  onQuickPaySubscription,
}: DashboardViewProps) {
  const [editingBalance, setEditingBalance] = useState(false);
  const [balanceEditMode, setBalanceEditMode] = useState<'exact_current' | 'edit_base'>(
    'exact_current'
  );
  const [initialBalanceInput, setInitialBalanceInput] = useState('');
  const [savingBalance, setSavingBalance] = useState(false);
  const [confirmDebtModal, setConfirmDebtModal] = useState<KvDebt | null>(null);

  const {
    debtStatusById,
    subscriptionStatusById,
    closestPendingPayment: closestPayment,
  } = periodPaymentSummary;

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

  const nextSalary = useMemo(
    () => getNextUpcomingSalaryPayment(salaryConfig),
    [salaryConfig]
  );

  const totalGoalsTarget = savingsGoals.reduce((acc, g) => acc + g.target_amount, 0);
  const totalGoalsSaved = savingsGoals.reduce((acc, g) => acc + g.current_amount, 0);
  const goalsProgress =
    totalGoalsTarget > 0
      ? Math.min(100, Math.round((totalGoalsSaved / totalGoalsTarget) * 100))
      : 0;

  const isCurrentPositive = metrics.currentBalance >= 0;
  const isProjectedPositive = metrics.projectedAfterCommitments >= 0;
  const isProjectedWithSalaryPositive = metrics.projectedAfterCommitmentsWithSalary >= 0;

  const interactiveCardClass =
    'cursor-pointer transition-colors hover:border-purple-500/60 focus:outline-none focus:ring-2 focus:ring-purple-500/50';

  const historyNet = metrics.totalAllTimeIncome - metrics.totalAllTimeExpenses;

  const parseSignedCOPStrict = (raw: string): number | null => {
    const cleaned = raw.trim();
    if (!cleaned || !/\d/.test(cleaned)) return null;
    const isNeg = cleaned.startsWith('-');
    const digitsOnly = cleaned.replace(/[^\d]/g, '');
    if (!digitsOnly) return null;
    const numeric = Number.parseInt(digitsOnly, 10);
    if (!Number.isFinite(numeric)) return null;
    return isNeg && numeric !== 0 ? -numeric : numeric;
  };

  const openBalanceEditor = () => {
    setBalanceEditMode('exact_current');
    setInitialBalanceInput(String(Math.round(metrics.currentBalance)));
    setEditingBalance(true);
  };

  const handleSwitchBalanceMode = (nextMode: 'exact_current' | 'edit_base') => {
    setBalanceEditMode(nextMode);
    if (nextMode === 'exact_current') {
      setInitialBalanceInput(String(Math.round(metrics.currentBalance)));
    } else {
      setInitialBalanceInput(String(Math.round(metrics.initialBalance)));
    }
  };

  const handleResetBaseToZero = () => {
    setBalanceEditMode('edit_base');
    setInitialBalanceInput('0');
  };

  const parsedBalanceInput = parseSignedCOPStrict(initialBalanceInput);
  const isBalanceInputValid =
    parsedBalanceInput !== null && Number.isFinite(parsedBalanceInput);
  const previewInitialBalance = isBalanceInputValid
    ? balanceEditMode === 'exact_current'
      ? parsedBalanceInput - historyNet
      : parsedBalanceInput
    : metrics.initialBalance;
  const previewResultingCurrent = isBalanceInputValid
    ? balanceEditMode === 'exact_current'
      ? parsedBalanceInput
      : parsedBalanceInput + historyNet
    : metrics.currentBalance;
  const previewDelta = previewResultingCurrent - metrics.currentBalance;

  const handleSaveInitialBalance = async (e: FormEvent) => {
    e.preventDefault();
    if (!isBalanceInputValid || !Number.isFinite(previewInitialBalance)) return;
    setSavingBalance(true);
    try {
      await onUpdateInitialBalance(previewInitialBalance);
      setEditingBalance(false);
    } finally {
      setSavingBalance(false);
    }
  };

  const handlePayClosest = async () => {
    if (!closestPayment) return;
    if (payingKeys[closestPayment.itemKey]) return;
    if (closestPayment.kind === 'debt') {
      setConfirmDebtModal(closestPayment.debt);
    } else {
      await onQuickPaySubscription(closestPayment.subscription);
    }
  };

  const isPayingClosest = closestPayment ? Boolean(payingKeys[closestPayment.itemKey]) : false;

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
          <div className="space-y-1.5 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <div className="w-8 h-8 rounded-xl bg-purple-600/25 border border-purple-400/30 flex items-center justify-center">
                <Wallet className="w-4 h-4 text-purple-300" />
              </div>
              <span className="text-xs font-semibold uppercase tracking-wider text-purple-200">
                Saldo Actual (Disponible Hoy)
              </span>
              {onToggleHideBalances && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleHideBalances();
                  }}
                  title={hideBalances ? 'Mostrar saldos' : 'Ocultar saldos'}
                  aria-label={hideBalances ? 'Mostrar saldos' : 'Ocultar saldos'}
                  aria-pressed={hideBalances}
                  className="min-h-[44px] min-w-[44px] px-2.5 rounded-xl bg-[#0b0a12]/80 border border-purple-500/30 hover:border-purple-400 text-purple-200 inline-flex items-center justify-center gap-1.5 text-[11px] font-semibold transition-colors cursor-pointer"
                >
                  {hideBalances ? (
                    <>
                      <EyeOff className="w-4 h-4 text-purple-300 shrink-0" />
                      <span className="hidden sm:inline">Ocultos</span>
                    </>
                  ) : (
                    <>
                      <Eye className="w-4 h-4 text-purple-300 shrink-0" />
                      <span className="hidden sm:inline">Ocultar</span>
                    </>
                  )}
                </button>
              )}
            </div>

            <p
              className={`text-2xl sm:text-3xl md:text-4xl font-extrabold tracking-tight tabular-nums break-words ${
                isCurrentPositive ? 'text-white' : 'text-rose-300'
              }`}
            >
              {formatMoney(metrics.currentBalance, hideBalances)}
            </p>

            <div className="space-y-1 pt-0.5 text-xs text-zinc-400">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span>
                  Saldo base:{' '}
                  <strong
                    className={metrics.initialBalance < 0 ? 'text-amber-300' : 'text-zinc-200'}
                  >
                    {formatMoney(metrics.initialBalance, hideBalances, false)}
                  </strong>
                </span>
                <span>·</span>
                <span>
                  Proyectado tras compromisos pendientes:{' '}
                  <strong className={isProjectedPositive ? 'text-emerald-400' : 'text-rose-300'}>
                    {formatMoney(metrics.projectedAfterCommitments, hideBalances)}
                  </strong>
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span>
                  Con próximo salario del mes:{' '}
                  <strong
                    className={
                      isProjectedWithSalaryPositive ? 'text-emerald-400' : 'text-rose-300'
                    }
                  >
                    {formatMoney(metrics.projectedAfterCommitmentsWithSalary, hideBalances)}
                  </strong>
                </span>
                {metrics.pendingSalaryThisMonth > 0 ? (
                  <span className="text-[11px] text-zinc-400 tabular-nums">
                    (+{formatMoney(metrics.pendingSalaryThisMonth, hideBalances, false)} por cobrar)
                  </span>
                ) : salaryConfig && salaryConfig.monthly_amount > 0 ? (
                  <span className="text-[11px] text-zinc-500">
                    (salario del mes ya registrado)
                  </span>
                ) : null}
                <span
                  className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                    isProjectedWithSalaryPositive
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                      : 'bg-rose-500/10 border-rose-500/35 text-rose-300'
                  }`}
                >
                  {isProjectedWithSalaryPositive ? 'Cierre positivo' : 'Déficit real'}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 max-w-full min-w-0">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (editingBalance) setEditingBalance(false);
                else openBalanceEditor();
              }}
              className="min-h-[44px] max-w-full px-3 py-2 rounded-xl text-xs font-semibold bg-purple-600/25 hover:bg-purple-600/40 border border-purple-400/45 text-purple-100 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Ajustar saldo base</span>
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onNavigate('debts');
              }}
              className="min-h-[44px] max-w-full px-3 py-2 rounded-xl text-xs font-semibold bg-[#0b0a12]/80 border border-purple-500/35 hover:border-purple-400 hover:bg-purple-600/20 text-zinc-200 transition-colors cursor-pointer tabular-nums truncate"
            >
              Deudas: {formatMoney(metrics.fixedDebtCommitment, hideBalances, false)}
            </button>
            {metrics.houseMonthlyTotal > 0 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onNavigate('subscriptions', { subscriptionsSubTab: 'casa' });
                }}
                className="min-h-[44px] max-w-full px-3 py-2 rounded-xl text-xs font-semibold bg-purple-600/15 border border-purple-400/40 hover:border-purple-300 hover:bg-purple-600/25 text-purple-100 transition-colors cursor-pointer tabular-nums truncate"
              >
                Casa y Servicios: {formatMoney(metrics.houseMonthlyTotal, hideBalances, false)}
              </button>
            )}
            {metrics.connectivityMonthlyTotal > 0 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onNavigate('subscriptions', { subscriptionsSubTab: 'conectividad' });
                }}
                className="min-h-[44px] max-w-full px-3 py-2 rounded-xl text-xs font-semibold bg-sky-500/15 border border-sky-400/40 hover:border-sky-300 hover:bg-sky-500/25 text-sky-100 transition-colors cursor-pointer tabular-nums truncate"
              >
                Telefonía/Internet: {formatMoney(metrics.connectivityMonthlyTotal, hideBalances, false)}
              </button>
            )}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onNavigate('subscriptions', { subscriptionsSubTab: 'suscripciones' });
              }}
              className="min-h-[44px] max-w-full px-3 py-2 rounded-xl text-xs font-semibold bg-[#0b0a12]/80 border border-fuchsia-500/35 hover:border-fuchsia-400 hover:bg-fuchsia-600/20 text-zinc-200 transition-colors cursor-pointer tabular-nums truncate"
            >
              Suscripciones: {formatMoney(metrics.subscriptionsMonthlyTotal, hideBalances, false)}
            </button>
            {metrics.totalOwedToMe > 0 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onNavigate('debts', { debtsSubTab: 'me-deben' });
                }}
                className="min-h-[44px] max-w-full px-3 py-2 rounded-xl text-xs font-semibold bg-emerald-500/10 border border-emerald-500/35 hover:border-emerald-400 hover:bg-emerald-500/20 text-emerald-300 transition-colors cursor-pointer tabular-nums truncate"
              >
                Me deben: {formatMoney(metrics.totalOwedToMe, hideBalances)}
              </button>
            )}
          </div>
        </div>

        {/* Inline Initial Balance / Exact Current Balance Editor */}
        {editingBalance && (
          <form
            onSubmit={handleSaveInitialBalance}
            onClick={(e) => e.stopPropagation()}
            className="rounded-xl bg-[#0b0a12]/95 border border-purple-500/40 p-4 space-y-4"
          >
            <div className="space-y-1">
              <p className="text-sm font-bold text-white">Ajustar Saldo Disponible</p>
              <p className="text-[11px] text-zinc-400">
                Elige cómo quieres cuadrar tu dinero hoy sin crear ingresos ni gastos falsos y sin
                tocar tu Fondo de Ahorros General.
              </p>
            </div>

            {/* Selector de 2 modos explícitos */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => handleSwitchBalanceMode('exact_current')}
                className={`min-h-[44px] px-3 py-2 rounded-xl text-left border transition-colors cursor-pointer ${
                  balanceEditMode === 'exact_current'
                    ? 'bg-purple-600/30 border-purple-400 text-white'
                    : 'bg-[#12101c] border-zinc-800 text-zinc-400 hover:border-purple-500/40'
                }`}
              >
                <p className="text-xs font-semibold">Fijar Saldo Actual exacto hoy</p>
                <p className="text-[10px] opacity-80 mt-0.5">
                  Escribe cuánto tienes realmente hoy; ajustamos el saldo base automáticamente.
                </p>
              </button>

              <button
                type="button"
                onClick={() => handleSwitchBalanceMode('edit_base')}
                className={`min-h-[44px] px-3 py-2 rounded-xl text-left border transition-colors cursor-pointer ${
                  balanceEditMode === 'edit_base'
                    ? 'bg-purple-600/30 border-purple-400 text-white'
                    : 'bg-[#12101c] border-zinc-800 text-zinc-400 hover:border-purple-500/40'
                }`}
              >
                <p className="text-xs font-semibold">Editar saldo base (initial_balance)</p>
                <p className="text-[10px] opacity-80 mt-0.5">
                  Modifica solo el colchón inicial previo a tus movimientos registrados.
                </p>
              </button>
            </div>

            {/* Campo numérico + botón rápido Resetear a $ 0 */}
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-300 block">
                {balanceEditMode === 'exact_current'
                  ? '¿Cuánto dinero real tienes disponible hoy? (COP)'
                  : 'Saldo base / inicial (COP · admite negativos)'}
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  inputMode="numeric"
                  autoFocus
                  value={initialBalanceInput}
                  onChange={(e) => setInitialBalanceInput(e.target.value)}
                  placeholder="Ej. 450000"
                  aria-invalid={!isBalanceInputValid}
                  className={`vault-input flex-1 min-h-[44px] rounded-xl px-3.5 py-2.5 ${
                    !isBalanceInputValid ? 'border-rose-500/70 focus:border-rose-400' : ''
                  }`}
                />
                <button
                  type="button"
                  onClick={handleResetBaseToZero}
                  title="Limpia el saldo base (initial_balance) a $ 0"
                  className="min-h-[44px] shrink-0 px-3.5 py-2 rounded-xl text-xs font-semibold bg-purple-600/20 hover:bg-purple-600/35 border border-purple-400/45 text-purple-100 inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                  <span>Resetear a $ 0</span>
                </button>
              </div>
              {!isBalanceInputValid && (
                <p className="text-[11px] text-rose-300">
                  Ingresa un valor numérico válido (no vacío) para poder guardar.
                </p>
              )}
            </div>

            {/* Vista previa en vivo de los 3 componentes + resultado */}
            <div className="rounded-xl bg-[#12101c] border border-purple-500/25 p-3.5 space-y-2 text-xs">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-purple-300">
                Vista previa en vivo antes de guardar
              </p>

              <div className="space-y-1.5 tabular-nums">
                <div className="flex items-center justify-between gap-2 text-zinc-300">
                  <span>Saldo base (initial_balance):</span>
                  <strong
                    className={previewInitialBalance < 0 ? 'text-amber-300' : 'text-white'}
                  >
                    {formatCOP(previewInitialBalance)}
                  </strong>
                </div>
                <div className="flex items-center justify-between gap-2 text-zinc-400">
                  <span>+ Total ingresos del historial:</span>
                  <strong className="text-emerald-400">
                    +{formatCOP(metrics.totalAllTimeIncome, false)}
                  </strong>
                </div>
                <div className="flex items-center justify-between gap-2 text-zinc-400">
                  <span>− Total gastos del historial:</span>
                  <strong className="text-rose-400">
                    −{formatCOP(metrics.totalAllTimeExpenses, false)}
                  </strong>
                </div>
              </div>

              <div className="pt-2 border-t border-zinc-800 space-y-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div>
                    <p className="text-[11px] text-zinc-400">Saldo Actual resultante:</p>
                    <p
                      className={`text-lg sm:text-xl font-extrabold tabular-nums ${
                        previewResultingCurrent >= 0 ? 'text-white' : 'text-rose-300'
                      }`}
                    >
                      {formatCOP(previewResultingCurrent)}
                    </p>
                  </div>
                  <span
                    className={`text-[11px] font-semibold px-2.5 py-1 rounded-lg border tabular-nums ${
                      !isBalanceInputValid
                        ? 'bg-rose-500/15 border-rose-500/35 text-rose-300'
                        : previewDelta > 0
                          ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                          : previewDelta < 0
                            ? 'bg-amber-500/15 border-amber-500/35 text-amber-200'
                            : 'bg-zinc-900 border-zinc-800 text-zinc-400'
                    }`}
                  >
                    {!isBalanceInputValid
                      ? 'Valor inválido'
                      : previewDelta > 0
                        ? `Subirá +${formatCOP(previewDelta, false)}`
                        : previewDelta < 0
                          ? `Bajará ${formatCOP(previewDelta, false)}`
                          : 'Sin cambio'}
                  </span>
                </div>

                <div className="rounded-lg bg-[#09090b]/80 border border-zinc-800/90 px-3 py-2 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-[11px] tabular-nums">
                  <span className="text-zinc-400">Delta Saldo Actual:</span>
                  <span className="font-semibold text-zinc-200 inline-flex items-center gap-1.5 flex-wrap">
                    <span className={isCurrentPositive ? 'text-zinc-300' : 'text-rose-300'}>
                      {formatCOP(metrics.currentBalance)}
                    </span>
                    <span className="text-purple-400">→</span>
                    <span
                      className={previewResultingCurrent >= 0 ? 'text-white' : 'text-rose-300'}
                    >
                      {formatCOP(previewResultingCurrent)}
                    </span>
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingBalance(false)}
                className="min-h-[44px] px-4 py-2 rounded-xl text-xs text-zinc-400 hover:text-white cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingBalance || !isBalanceInputValid}
                className="neon-button min-h-[44px] px-5 py-2 rounded-xl text-xs font-semibold text-white disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                {savingBalance ? 'Guardando...' : 'Guardar saldo'}
              </button>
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
                  {formatMoney(closestPayment.amount, hideBalances)}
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
                    Faltan {formatMoney(closestPayment.amount - metrics.currentBalance, hideBalances, false)} en
                    Saldo Actual
                  </span>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            disabled={isPayingClosest}
            onClick={(e) => {
              e.stopPropagation();
              void handlePayClosest();
            }}
            className="neon-button self-start md:self-center px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold text-white shrink-0 disabled:opacity-50 cursor-pointer"
          >
            {isPayingClosest ? 'Registrando...' : 'Pagar ahora'}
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
                <span className="text-emerald-400">
                  {formatMoney(nextSalary.payment.amount, hideBalances)}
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
                  {formatMoney(metrics.totalMonthlyExpenses, hideBalances)}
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
                    {formatMoney(metrics.totalExpensesPaidThisMonth, hideBalances, false)}
                  </strong>
                </span>
                <span className="text-zinc-400">
                  Pendiente:{' '}
                  <strong className="text-amber-300">
                    {formatMoney(metrics.totalExpensesPendingThisMonth, hideBalances, false)}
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
              {formatMoney(metrics.monthlyIncome, hideBalances)}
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
              {formatMoney(metrics.variableExpenses, hideBalances)}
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
              {formatMoney(metrics.fixedDebtCommitment, hideBalances)}
            </p>
            <p className="text-xs text-zinc-400">
              Pagado mes:{' '}
              <span className="text-emerald-400">
                {formatMoney(metrics.paidDebtThisMonth, hideBalances, false)}
              </span>{' '}
              · Pendiente mes:{' '}
              <span className="text-amber-300">
                {formatMoney(metrics.pendingDebtThisMonth, hideBalances, false)}
              </span>
            </p>
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-lg bg-purple-600/20 border border-purple-500/35 text-purple-200 tabular-nums">
              Deuda total: {formatMoney(metrics.totalDebtRemaining, hideBalances)}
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
              {formatMoney(metrics.houseMonthlyTotal, hideBalances)}
            </p>
            <p className="text-xs text-zinc-400 mt-1">
              Pagado:{' '}
              <span className="text-emerald-400">
                {formatMoney(metrics.housePaidThisMonth, hideBalances, false)}
              </span>{' '}
              · Pendiente:{' '}
              <span className="text-amber-300">
                {formatMoney(metrics.housePendingThisMonth, hideBalances, false)}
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
              {formatMoney(metrics.connectivityMonthlyTotal, hideBalances)}
            </p>
            <p className="text-xs text-zinc-400 mt-1">
              Pagado:{' '}
              <span className="text-emerald-400">
                {formatMoney(metrics.connectivityPaidThisMonth, hideBalances, false)}
              </span>{' '}
              · Pendiente:{' '}
              <span className="text-amber-300">
                {formatMoney(metrics.connectivityPendingThisMonth, hideBalances, false)}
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
              {formatMoney(metrics.subscriptionsMonthlyTotal, hideBalances)}
            </p>
            <p className="text-xs text-zinc-400 mt-1">
              Pagado:{' '}
              <span className="text-emerald-400">
                {formatMoney(metrics.subscriptionsPaidThisMonth, hideBalances, false)}
              </span>{' '}
              · Pendiente:{' '}
              <span className="text-amber-300">
                {formatMoney(metrics.subscriptionsPendingThisMonth, hideBalances, false)}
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
                    {formatMoney(metrics.houseMonthlyTotal, hideBalances)} / mes
                  </span>
                </div>
                <span className="text-xs font-medium text-purple-400 shrink-0">Administrar →</span>
              </div>

              <div className="space-y-3">
                {activeHouseCommitments.map((sub) => {
                  const status = subscriptionStatusById.get(sub.id);
                  if (!status) return null;
                  const isMulti = isMultiPaymentCycle(sub.billing_cycle);
                  const lockKey = `casa:${sub.id}`;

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
                          <span className="text-zinc-200 font-medium">{status.dayOfMonth}</span> (
                          {status.daysUntil === 0 ? 'hoy' : `en ${status.daysUntil}d`}) ·{' '}
                          <span className="text-purple-300 font-medium tabular-nums">
                            {formatMoney(status.effectiveAmount, hideBalances)}
                            {isMulti ? ' / pago' : ''}
                          </span>
                        </p>
                        {status.promoActive && (
                          <p
                            className={`inline-flex items-center gap-1 text-[10px] font-semibold mt-1 ${
                              status.promoEndingSoon ? 'text-amber-300' : 'text-emerald-300'
                            }`}
                          >
                            <Tag className="w-2.5 h-2.5 shrink-0" />
                            Promo hasta {status.promoEndMonthLabel} · Luego{' '}
                            {formatMoney(sub.monthly_amount, hideBalances, false)}
                          </p>
                        )}
                      </div>
                      {status.isFullyPaid ? (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-400 bg-emerald-500/10 border border-emerald-500/25 px-2.5 py-1 rounded-lg shrink-0">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Pagado
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={Boolean(payingKeys[lockKey])}
                          onClick={(e) => {
                            e.stopPropagation();
                            void onQuickPaySubscription(sub);
                          }}
                          className="min-h-[44px] px-3 py-1.5 rounded-lg text-xs font-semibold bg-purple-600/25 hover:bg-purple-600/40 text-purple-100 border border-purple-400/45 transition-colors shrink-0 disabled:opacity-45 cursor-pointer"
                        >
                          {payingKeys[lockKey]
                            ? 'Pagando...'
                            : status.expectedPayments > 1
                              ? `Pagar (${status.paidCount}/${status.expectedPayments})`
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
                    {formatMoney(metrics.connectivityMonthlyTotal, hideBalances)} / mes
                  </span>
                </div>
                <span className="text-xs font-medium text-purple-400 shrink-0">Administrar →</span>
              </div>

              <div className="space-y-3">
                {activeConnectivityPlans.map((sub) => {
                  const status = subscriptionStatusById.get(sub.id);
                  if (!status) return null;
                  const isMulti = isMultiPaymentCycle(sub.billing_cycle);
                  const lockKey = `conectividad:${sub.id}`;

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
                          <span className="text-zinc-200 font-medium">{status.dayOfMonth}</span> (
                          {status.daysUntil === 0 ? 'hoy' : `en ${status.daysUntil}d`}) ·{' '}
                          <span className="text-sky-300 font-medium tabular-nums">
                            {formatMoney(status.effectiveAmount, hideBalances)}
                            {isMulti ? ' / pago' : ''}
                          </span>
                        </p>
                        {status.promoActive && (
                          <p
                            className={`inline-flex items-center gap-1 text-[10px] font-semibold mt-1 ${
                              status.promoEndingSoon ? 'text-amber-300' : 'text-emerald-300'
                            }`}
                          >
                            <Tag className="w-2.5 h-2.5 shrink-0" />
                            Promo hasta {status.promoEndMonthLabel} · Luego{' '}
                            {formatMoney(sub.monthly_amount, hideBalances, false)}
                          </p>
                        )}
                      </div>
                      {status.isFullyPaid ? (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-400 bg-emerald-500/10 border border-emerald-500/25 px-2.5 py-1 rounded-lg shrink-0">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Pagado
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={Boolean(payingKeys[lockKey])}
                          onClick={(e) => {
                            e.stopPropagation();
                            void onQuickPaySubscription(sub);
                          }}
                          className="min-h-[44px] px-3 py-1.5 rounded-lg text-xs font-semibold bg-sky-500/20 hover:bg-sky-500/35 text-sky-100 border border-sky-400/40 transition-colors shrink-0 disabled:opacity-45 cursor-pointer"
                        >
                          {payingKeys[lockKey]
                            ? 'Pagando...'
                            : status.expectedPayments > 1
                              ? `Pagar (${status.paidCount}/${status.expectedPayments})`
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
                  Debes: {formatMoney(metrics.totalDebtRemaining, hideBalances)}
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
                const debtStatus = debtStatusById.get(debt.id);
                const isPaidThisMonth = debtStatus?.isFullyPaid ?? false;
                const expectedPayments = debtStatus?.expectedPayments ?? 1;
                const paidCount = debtStatus?.paidCount ?? 0;
                const scheduleLabel = debtStatus?.scheduleLabel ?? `Día ${debt.due_day}`;
                const lockKey = `debt:${debt.id}`;
                const dueAmount =
                  debtStatus?.perPaymentAmount ??
                  Math.min(debt.monthly_payment, debt.remaining_amount);
                const debtProgressMetrics = computeDebtProgress(debt);
                const debtProgress = debtProgressMetrics.percentage;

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
                          <span className="text-zinc-200 font-medium">{scheduleLabel}</span> ·{' '}
                          {expectedPayments > 1 ? 'Pago' : 'Cuota'}{' '}
                          <span className="text-purple-300 font-medium tabular-nums">
                            {formatMoney(dueAmount, hideBalances)}
                          </span>
                        </p>
                      </div>
                      {isPaidThisMonth ? (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-400 bg-emerald-500/10 border border-emerald-500/25 px-2.5 py-1 rounded-lg shrink-0">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {expectedPayments > 1
                            ? `Pagado ${paidCount}/${expectedPayments}`
                            : 'Pagada'}
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={Boolean(payingKeys[lockKey])}
                          onClick={(e) => {
                            e.stopPropagation();
                            setConfirmDebtModal(debt);
                          }}
                          className="min-h-[44px] px-3 py-1.5 rounded-lg text-xs font-semibold bg-purple-600/25 hover:bg-purple-600/40 text-purple-200 border border-purple-500/40 transition-colors shrink-0 disabled:opacity-45 cursor-pointer"
                        >
                          {payingKeys[lockKey]
                            ? 'Pagando...'
                            : expectedPayments > 1
                              ? `Pagar (${paidCount}/${expectedPayments})`
                              : 'Pagar cuota'}
                        </button>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-400 flex-wrap">
                        <span className="tabular-nums">
                          Debes:{' '}
                          <strong className="text-zinc-100">
                            {formatMoney(debt.remaining_amount, hideBalances)}
                          </strong>
                        </span>
                        <span className="tabular-nums">
                          Cuotas:{' '}
                          <strong className="text-purple-300">
                            {debtProgressMetrics.paidInstallments} /{' '}
                            {debtProgressMetrics.totalInstallments}
                          </strong>{' '}
                          ({debtProgress}%)
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-zinc-900 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-purple-600 to-fuchsia-400 transition-[width] duration-300 ease-out"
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
                const status = subscriptionStatusById.get(sub.id);
                if (!status) return null;
                const isMulti = isMultiPaymentCycle(sub.billing_cycle);
                const lockKey = `suscripciones:${sub.id}`;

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
                        Día <span className="text-zinc-200 font-medium">{status.dayOfMonth}</span> (
                        {status.daysUntil === 0 ? 'hoy' : `en ${status.daysUntil}d`}) ·{' '}
                        <span className="text-fuchsia-300 font-medium tabular-nums">
                          {formatMoney(status.effectiveAmount, hideBalances)}
                          {isMulti ? ' / pago' : ''}
                        </span>
                      </p>
                      {status.promoActive && (
                        <p
                          className={`inline-flex items-center gap-1 text-[10px] font-semibold mt-1 ${
                            status.promoEndingSoon ? 'text-amber-300' : 'text-emerald-300'
                          }`}
                        >
                          <Tag className="w-2.5 h-2.5 shrink-0" />
                          Promo hasta {status.promoEndMonthLabel} · Luego{' '}
                          {formatMoney(sub.monthly_amount, hideBalances, false)}
                        </p>
                      )}
                    </div>
                    {status.isFullyPaid ? (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-400 bg-emerald-500/10 border border-emerald-500/25 px-2.5 py-1 rounded-lg shrink-0">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Pagada
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={Boolean(payingKeys[lockKey])}
                        onClick={(e) => {
                          e.stopPropagation();
                          void onQuickPaySubscription(sub);
                        }}
                        className="min-h-[44px] px-3 py-1.5 rounded-lg text-xs font-semibold bg-fuchsia-600/20 hover:bg-fuchsia-600/35 text-fuchsia-200 border border-fuchsia-500/40 transition-colors shrink-0 disabled:opacity-45 cursor-pointer"
                      >
                        {payingKeys[lockKey]
                          ? 'Pagando...'
                          : status.expectedPayments > 1
                            ? `Pagar (${status.paidCount}/${status.expectedPayments})`
                            : 'Pagar mes'}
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
                    {formatMoney(item.total, hideBalances)}{' '}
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
              <strong className="text-emerald-400">
                {formatMoney(metrics.savingsBalance, hideBalances)}
              </strong>
              {savingsGoals.length > 0 && (
                <>
                  {' '}
                  · Metas ({savingsGoals.length}):{' '}
                  <strong className="text-purple-300">
                    {formatMoney(totalGoalsSaved, hideBalances, false)}
                  </strong>{' '}
                  / {formatMoney(totalGoalsTarget, hideBalances, false)}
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
      {/* Modal de confirmación de monto al pagar deuda */}
      <DebtPaymentConfirmModal
        debt={confirmDebtModal}
        transactions={transactions}
        isSubmitting={Boolean(confirmDebtModal && payingKeys[`debt:${confirmDebtModal.id}`])}
        onClose={() => setConfirmDebtModal(null)}
        onConfirm={onQuickPayDebt}
      />
    </div>
  );
}
