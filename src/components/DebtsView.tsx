import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Building2,
  Calendar,
  CheckCircle2,
  CreditCard,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { formatCOP, parseCOPInput } from '../lib/format';
import type { KvDebt, KvTransaction, NewKvDebtInput } from '../types/database';

interface DebtsViewProps {
  debts: KvDebt[];
  transactions: KvTransaction[];
  selectedMonth: string;
  onAddDebt: (input: NewKvDebtInput) => Promise<unknown>;
  onPayInstallment: (debt: KvDebt) => Promise<unknown>;
  onDeleteDebt: (id: string) => Promise<void>;
}

export function DebtsView({
  debts,
  transactions,
  selectedMonth,
  onAddDebt,
  onPayInstallment,
  onDeleteDebt,
}: DebtsViewProps) {
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState('');
  const [creditor, setCreditor] = useState('');
  const [totalAmountInput, setTotalAmountInput] = useState('');
  const [remainingAmountInput, setRemainingAmountInput] = useState('');
  const [monthlyPaymentInput, setMonthlyPaymentInput] = useState('');
  const [dueDay, setDueDay] = useState('15');
  const [totalInstallments, setTotalInstallments] = useState('12');
  const [paidInstallments, setPaidInstallments] = useState('0');
  const [totalManualOverride, setTotalManualOverride] = useState(false);
  const [paidManualOverride, setPaidManualOverride] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [payingId, setPayingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Cálculo automático en tiempo real de Total de cuotas y Cuotas ya pagadas
  const autoInstallments = useMemo(() => {
    const montoTotal = parseCOPInput(totalAmountInput);
    const cuotaMensual = parseCOPInput(monthlyPaymentInput);
    if (montoTotal <= 0 || cuotaMensual <= 0) {
      return null;
    }
    const autoTotal = Math.max(1, Math.ceil(montoTotal / cuotaMensual));
    const hasRemaining = remainingAmountInput.trim() !== '';
    const saldoPendiente = hasRemaining ? parseCOPInput(remainingAmountInput) : montoTotal;
    const autoPaid =
      !hasRemaining || saldoPendiente > montoTotal
        ? 0
        : Math.max(0, Math.min(autoTotal, Math.floor((montoTotal - saldoPendiente) / cuotaMensual)));

    return { autoTotal, autoPaid };
  }, [totalAmountInput, remainingAmountInput, monthlyPaymentInput]);

  useEffect(() => {
    if (!autoInstallments) return;
    if (!totalManualOverride) {
      setTotalInstallments(String(autoInstallments.autoTotal));
    }
    if (!paidManualOverride) {
      setPaidInstallments(String(autoInstallments.autoPaid));
    }
  }, [autoInstallments, totalManualOverride, paidManualOverride]);

  const effectiveTotalInstallments = Math.max(0, Number(totalInstallments) || 0);
  const effectivePaidInstallments = Math.max(0, Number(paidInstallments) || 0);
  const remainingInstallmentsCount = Math.max(
    0,
    effectiveTotalInstallments - effectivePaidInstallments
  );

  const paidDebtIdsThisMonth = new Set(
    transactions
      .filter((tx) => tx.date.startsWith(selectedMonth) && tx.debt_id)
      .map((tx) => tx.debt_id as string)
  );

  const activeDebts = debts.filter((d) => d.status === 'active' && d.remaining_amount > 0);

  const totalPendingDebt = activeDebts.reduce((acc, d) => acc + d.remaining_amount, 0);

  const totalMonthlyCommitment = activeDebts.reduce(
    (acc, d) => acc + Math.min(d.monthly_payment, d.remaining_amount),
    0
  );

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const monthly = parseCOPInput(monthlyPaymentInput);
    const total = parseCOPInput(totalAmountInput);
    const remaining = remainingAmountInput.trim()
      ? parseCOPInput(remainingAmountInput)
      : total;

    if (!name.trim() || !creditor.trim() || monthly <= 0 || total <= 0) {
      setErrorMsg('Completa nombre, acreedor, monto total y cuota mensual válidos.');
      return;
    }

    setSubmitting(true);
    try {
      const clampedRemaining = Math.min(remaining, total);
      await onAddDebt({
        name: name.trim(),
        creditor: creditor.trim(),
        total_amount: total,
        remaining_amount: clampedRemaining,
        monthly_payment: monthly,
        total_installments: Math.max(1, Number(totalInstallments) || 1),
        paid_installments: Math.max(0, Number(paidInstallments) || 0),
        due_day: Math.min(31, Math.max(1, Number(dueDay) || 1)),
        status: clampedRemaining <= 0 ? 'paid' : 'active',
      });
      setName('');
      setCreditor('');
      setTotalAmountInput('');
      setRemainingAmountInput('');
      setMonthlyPaymentInput('');
      setDueDay('15');
      setTotalInstallments('12');
      setPaidInstallments('0');
      setTotalManualOverride(false);
      setPaidManualOverride(false);
      setShowForm(false);
      setFeedback('Deuda guardada en Supabase (kv_debts).');
      setTimeout(() => setFeedback(null), 3500);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo guardar la deuda.');
    } finally {
      setSubmitting(false);
    }
  };

  const handlePay = async (debt: KvDebt) => {
    setErrorMsg(null);
    setPayingId(debt.id);
    try {
      await onPayInstallment(debt);
      const amountPaid = Math.min(debt.monthly_payment, debt.remaining_amount);
      setFeedback(
        `Cuota de ${debt.name} (${formatCOP(amountPaid)}) descontada y registrada en Movimientos.`
      );
      setTimeout(() => setFeedback(null), 4500);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo registrar el pago de cuota.');
    } finally {
      setPayingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-purple-400">
            Créditos, Tarjetas y Préstamos (Cuotas Finitas)
          </p>
          <h2 className="text-2xl font-bold text-white tracking-tight">
            Deudas y Cuotas
          </h2>
        </div>
        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          className="neon-button self-start sm:self-auto px-4 py-2 rounded-xl text-sm font-semibold text-white inline-flex items-center gap-1.5"
        >
          <Plus className="w-4 h-4" />
          {showForm ? 'Cerrar formulario' : 'Nueva deuda'}
        </button>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="vault-card rounded-2xl p-4">
          <p className="text-xs text-zinc-400 uppercase font-semibold">Saldo Total Pendiente</p>
          <p className="text-xl font-bold text-white mt-1">{formatCOP(totalPendingDebt)}</p>
        </div>
        <div className="vault-card-glow rounded-2xl p-4">
          <p className="text-xs text-purple-200 uppercase font-semibold">Compromiso Mensual</p>
          <p className="text-xl font-bold text-purple-300 mt-1">
            {formatCOP(totalMonthlyCommitment)}
          </p>
        </div>
        <div className="vault-card rounded-2xl p-4">
          <p className="text-xs text-zinc-400 uppercase font-semibold">Deudas Activas</p>
          <p className="text-xl font-bold text-white mt-1">
            {activeDebts.length} de {debts.length}
          </p>
        </div>
      </div>

      {feedback && (
        <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/35 px-4 py-3 text-sm text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          {feedback}
        </div>
      )}

      {errorMsg && (
        <div className="rounded-xl bg-rose-500/10 border border-rose-500/35 px-4 py-3 text-sm text-rose-300">
          {errorMsg}
        </div>
      )}

      {/* New Debt Form */}
      {showForm && (
        <form onSubmit={handleSubmit} className="vault-card rounded-2xl p-5 space-y-4">
          <h3 className="text-base font-semibold text-white">Registrar Deuda o Compromiso</h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-300">Nombre de la deuda *</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ej. Compra Monitor, Crédito Moto"
                className="vault-input w-full rounded-xl px-3.5 py-2.5 text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-300">Acreedor / Entidad *</label>
              <input
                type="text"
                required
                value={creditor}
                onChange={(e) => setCreditor(e.target.value)}
                placeholder="Ej. Nu Colombia, Bancolombia, Sistecrédito"
                className="vault-input w-full rounded-xl px-3.5 py-2.5 text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-300">Cuota Mensual (COP) *</label>
              <input
                type="text"
                inputMode="numeric"
                required
                value={monthlyPaymentInput}
                onChange={(e) => setMonthlyPaymentInput(e.target.value)}
                placeholder="Ej. 250000"
                className="vault-input w-full rounded-xl px-3.5 py-2.5 text-sm"
              />
              {monthlyPaymentInput && (
                <p className="text-[11px] text-purple-300">
                  {formatCOP(parseCOPInput(monthlyPaymentInput))}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-300">
                Monto Total Inicial (COP) *
              </label>
              <input
                type="text"
                inputMode="numeric"
                required
                value={totalAmountInput}
                onChange={(e) => setTotalAmountInput(e.target.value)}
                placeholder="Ej. 1800000"
                className="vault-input w-full rounded-xl px-3.5 py-2.5 text-sm"
              />
              {totalAmountInput && (
                <p className="text-[11px] text-purple-300">
                  {formatCOP(parseCOPInput(totalAmountInput))}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-300">
                Saldo Pendiente Actual (COP)
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={remainingAmountInput}
                onChange={(e) => setRemainingAmountInput(e.target.value)}
                placeholder="Igual al total si es nueva"
                className="vault-input w-full rounded-xl px-3.5 py-2.5 text-sm"
              />
              {remainingAmountInput && (
                <p className="text-[11px] text-purple-300">
                  {formatCOP(parseCOPInput(remainingAmountInput))}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-300">Día de corte / pago (1-31)</label>
              <input
                type="number"
                inputMode="numeric"
                min={1}
                max={31}
                required
                value={dueDay}
                onChange={(e) => setDueDay(e.target.value)}
                className="vault-input w-full rounded-xl px-3.5 py-2.5"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-medium text-zinc-300">Total de cuotas</label>
                {autoInstallments && !totalManualOverride && (
                  <span className="text-[10px] font-medium text-purple-300">
                    Calculado automáticamente
                  </span>
                )}
                {autoInstallments && totalManualOverride && (
                  <button
                    type="button"
                    onClick={() => {
                      setTotalManualOverride(false);
                      setTotalInstallments(String(autoInstallments.autoTotal));
                    }}
                    className="inline-flex items-center gap-1 text-[10px] font-semibold text-purple-300 hover:text-purple-200 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Recalcular
                  </button>
                )}
              </div>
              <input
                type="number"
                inputMode="numeric"
                min={1}
                max={360}
                required
                value={totalInstallments}
                onChange={(e) => {
                  setTotalManualOverride(true);
                  setTotalInstallments(e.target.value);
                }}
                className="vault-input w-full rounded-xl px-3.5 py-2.5"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-medium text-zinc-300">Cuotas ya pagadas</label>
                {autoInstallments && !paidManualOverride && (
                  <span className="text-[10px] font-medium text-purple-300">
                    Calculado automáticamente
                  </span>
                )}
                {autoInstallments && paidManualOverride && (
                  <button
                    type="button"
                    onClick={() => {
                      setPaidManualOverride(false);
                      setPaidInstallments(String(autoInstallments.autoPaid));
                    }}
                    className="inline-flex items-center gap-1 text-[10px] font-semibold text-purple-300 hover:text-purple-200 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Recalcular
                  </button>
                )}
              </div>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                max={360}
                value={paidInstallments}
                onChange={(e) => {
                  setPaidManualOverride(true);
                  setPaidInstallments(e.target.value);
                }}
                className="vault-input w-full rounded-xl px-3.5 py-2.5"
              />
            </div>
          </div>

          {effectiveTotalInstallments > 0 && (
            <div className="rounded-xl bg-[#0b0a12] border border-purple-500/20 px-3.5 py-2.5 text-xs text-zinc-300 flex flex-wrap items-center justify-between gap-2">
              <span>
                <strong className="text-white">{effectiveTotalInstallments}</strong>{' '}
                {effectiveTotalInstallments === 1 ? 'cuota total' : 'cuotas totales'} ·{' '}
                <strong className="text-emerald-400">{effectivePaidInstallments}</strong>{' '}
                {effectivePaidInstallments === 1 ? 'pagada' : 'pagadas'} ·{' '}
                {remainingInstallmentsCount > 0 ? (
                  <>
                    Te faltan{' '}
                    <strong className="text-purple-300">
                      {remainingInstallmentsCount}{' '}
                      {remainingInstallmentsCount === 1 ? 'cuota' : 'cuotas'}
                    </strong>
                  </>
                ) : (
                  <strong className="text-emerald-400">Cuotas completadas</strong>
                )}
              </span>
              {(totalManualOverride || paidManualOverride) && autoInstallments && (
                <button
                  type="button"
                  onClick={() => {
                    setTotalManualOverride(false);
                    setPaidManualOverride(false);
                    setTotalInstallments(String(autoInstallments.autoTotal));
                    setPaidInstallments(String(autoInstallments.autoPaid));
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-purple-300 hover:text-purple-200 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  Restaurar cálculo automático
                </button>
              )}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="px-4 py-2 rounded-xl text-sm text-zinc-400 hover:text-white transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="neon-button px-5 py-2 rounded-xl text-sm font-semibold text-white disabled:opacity-50"
            >
              {submitting ? 'Guardando...' : 'Guardar Deuda'}
            </button>
          </div>
        </form>
      )}

      {/* Debts List */}
      {debts.length === 0 ? (
        <div className="vault-card rounded-2xl p-10 text-center space-y-2">
          <CreditCard className="w-8 h-8 text-purple-400 mx-auto opacity-80" />
          <p className="text-base font-semibold text-white">Sin deudas registradas</p>
          <p className="text-sm text-zinc-400">
            Registra tus tarjetas, créditos o compromisos mensuales para calcular tu Saldo Real
            Libre.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {debts.map((debt) => {
            const isPaidOff = debt.status === 'paid' || debt.remaining_amount <= 0;
            const paidThisMonth = paidDebtIdsThisMonth.has(debt.id);
            const paidAmount = Math.max(0, debt.total_amount - debt.remaining_amount);
            const progress =
              debt.total_amount > 0
                ? Math.min(100, Math.round((paidAmount / debt.total_amount) * 100))
                : 100;

            return (
              <article
                key={debt.id}
                className="vault-card rounded-2xl p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-base font-bold text-white">{debt.name}</h3>
                        {isPaidOff ? (
                          <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                            Liquidada
                          </span>
                        ) : paidThisMonth ? (
                          <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                            Pagada este mes
                          </span>
                        ) : (
                          <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-purple-500/15 text-purple-300 border border-purple-500/30">
                            Activa
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-zinc-400 mt-1 inline-flex items-center gap-1.5">
                        <Building2 className="w-3.5 h-3.5 text-purple-400" />
                        {debt.creditor}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => void onDeleteDebt(debt.id)}
                      title="Eliminar deuda"
                      className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Numbers */}
                  <div className="grid grid-cols-2 gap-3 rounded-xl bg-[#0b0a12] border border-purple-500/15 p-3">
                    <div>
                      <p className="text-[11px] text-zinc-500">Cuota Mensual</p>
                      <p className="text-sm font-bold text-purple-300">
                        {formatCOP(debt.monthly_payment)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-zinc-500">Saldo Pendiente</p>
                      <p className="text-sm font-bold text-white">
                        {formatCOP(debt.remaining_amount)}
                      </p>
                    </div>
                  </div>

                  {/* Progress */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs text-zinc-400">
                      <span>
                        Pagado: {formatCOP(paidAmount, false)} /{' '}
                        {formatCOP(debt.total_amount, false)}
                      </span>
                      <span className="font-semibold text-purple-300">{progress}%</span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-zinc-900 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-purple-600 to-fuchsia-400 transition-all duration-300"
                        style={{ width: `${progress}%` }}
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-xs text-zinc-400">
                    <span className="inline-flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-purple-400" />
                      Día de corte/pago: <strong className="text-zinc-200">{debt.due_day}</strong>
                    </span>
                    <span>
                      Cuotas:{' '}
                      <strong className="text-zinc-200">
                        {debt.paid_installments} / {debt.total_installments}
                      </strong>
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={isPaidOff || payingId === debt.id}
                  onClick={() => void handlePay(debt)}
                  className="neon-button w-full py-2.5 rounded-xl text-sm font-semibold text-white disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  {isPaidOff
                    ? 'Deuda liquidada'
                    : payingId === debt.id
                      ? 'Registrando pago...'
                      : 'Registrar Pago de Cuota'}
                </button>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
