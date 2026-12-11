import { useState, type FormEvent } from 'react';
import {
  Calendar,
  CheckCircle2,
  CreditCard,
  Plus,
  Repeat,
  Trash2,
} from 'lucide-react';
import { formatCOP, parseCOPInput } from '../lib/format';
import type { Debt, NewDebtInput, Transaction } from '../types/database';

interface DebtsViewProps {
  debts: Debt[];
  transactions: Transaction[];
  selectedMonth: string;
  onAddDebt: (input: NewDebtInput) => Promise<unknown>;
  onPayInstallment: (debt: Debt) => Promise<unknown>;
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
  const [totalAmountInput, setTotalAmountInput] = useState('');
  const [remainingAmountInput, setRemainingAmountInput] = useState('');
  const [monthlyPaymentInput, setMonthlyPaymentInput] = useState('');
  const [dueDay, setDueDay] = useState('15');
  const [totalInstallments, setTotalInstallments] = useState('12');
  const [isRecurring, setIsRecurring] = useState(false);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [payingId, setPayingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const paidDebtIdsThisMonth = new Set(
    transactions
      .filter((tx) => tx.date.startsWith(selectedMonth) && tx.debt_id)
      .map((tx) => tx.debt_id as string)
  );

  const totalPendingDebt = debts
    .filter((d) => !d.is_recurring)
    .reduce((acc, d) => acc + d.remaining_amount, 0);

  const totalMonthlyCommitment = debts
    .filter((d) => d.is_recurring || d.remaining_amount > 0)
    .reduce(
      (acc, d) =>
        acc + (d.is_recurring ? d.monthly_payment : Math.min(d.monthly_payment, d.remaining_amount)),
      0
    );

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const monthly = parseCOPInput(monthlyPaymentInput);
    const total = isRecurring ? monthly : parseCOPInput(totalAmountInput);
    const remaining = isRecurring
      ? monthly
      : remainingAmountInput.trim()
        ? parseCOPInput(remainingAmountInput)
        : total;

    if (!name.trim() || monthly <= 0 || total <= 0) return;

    setSubmitting(true);
    try {
      await onAddDebt({
        name: name.trim(),
        total_amount: total,
        remaining_amount: Math.min(remaining, total),
        monthly_payment: monthly,
        due_day: Math.min(31, Math.max(1, Number(dueDay) || 1)),
        total_installments: Math.max(1, Number(totalInstallments) || 1),
        paid_installments: 0,
        is_recurring: isRecurring,
        notes: notes.trim() || undefined,
      });
      setName('');
      setTotalAmountInput('');
      setRemainingAmountInput('');
      setMonthlyPaymentInput('');
      setDueDay('15');
      setTotalInstallments('12');
      setIsRecurring(false);
      setNotes('');
      setShowForm(false);
      setFeedback('Deuda registrada correctamente.');
      setTimeout(() => setFeedback(null), 3500);
    } finally {
      setSubmitting(false);
    }
  };

  const handlePay = async (debt: Debt) => {
    setPayingId(debt.id);
    try {
      await onPayInstallment(debt);
      const amountPaid = debt.is_recurring
        ? debt.monthly_payment
        : Math.min(debt.monthly_payment, debt.remaining_amount);
      setFeedback(
        `Cuota de ${debt.name} (${formatCOP(amountPaid)}) descontada y registrada en Movimientos.`
      );
      setTimeout(() => setFeedback(null), 4500);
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
            Obligaciones y Cuotas
          </p>
          <h2 className="text-2xl font-bold text-white tracking-tight">
            Deudas y Pagos Mensuales
          </h2>
        </div>
        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          className="neon-button self-start sm:self-auto px-4 py-2 rounded-xl text-sm font-semibold text-white inline-flex items-center gap-1.5"
        >
          <Plus className="w-4 h-4" />
          {showForm ? 'Cerrar formulario' : 'Nueva deuda / compromiso'}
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
          <p className="text-xs text-zinc-400 uppercase font-semibold">Obligaciones Activas</p>
          <p className="text-xl font-bold text-white mt-1">
            {debts.filter((d) => d.is_recurring || d.remaining_amount > 0).length} de {debts.length}
          </p>
        </div>
      </div>

      {feedback && (
        <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/35 px-4 py-3 text-sm text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          {feedback}
        </div>
      )}

      {/* New Debt Form */}
      {showForm && (
        <form onSubmit={handleSubmit} className="vault-card rounded-2xl p-5 space-y-4">
          <h3 className="text-base font-semibold text-white">Registrar Deuda o Compromiso</h3>

          <label className="flex items-center gap-2.5 text-sm text-zinc-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={isRecurring}
              onChange={(e) => setIsRecurring(e.target.checked)}
              className="w-4 h-4 rounded accent-purple-600"
            />
            Es un compromiso mensual recurrente (ej. plan celular, suscripción, arriendo)
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-300">Nombre / Acreedor *</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ej. Tarjeta Nu, Bancolombia"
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

            {!isRecurring && (
              <>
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
              </>
            )}

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-300">Día de corte / pago (1-31)</label>
              <input
                type="number"
                min={1}
                max={31}
                required
                value={dueDay}
                onChange={(e) => setDueDay(e.target.value)}
                className="vault-input w-full rounded-xl px-3.5 py-2.5 text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-300">Total de cuotas</label>
              <input
                type="number"
                min={1}
                max={360}
                required
                value={totalInstallments}
                onChange={(e) => setTotalInstallments(e.target.value)}
                className="vault-input w-full rounded-xl px-3.5 py-2.5 text-sm"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-zinc-300">Notas (opcional)</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ej. Sin intereses a 6 cuotas"
              className="vault-input w-full rounded-xl px-3.5 py-2.5 text-sm"
            />
          </div>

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
            Registra tus tarjetas, créditos o compromisos mensuales para calcular tu Saldo Real Libre.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {debts.map((debt) => {
            const isPaidOff = !debt.is_recurring && debt.remaining_amount <= 0;
            const paidThisMonth = paidDebtIdsThisMonth.has(debt.id);
            const paidAmount = Math.max(0, debt.total_amount - debt.remaining_amount);
            const progress = debt.is_recurring
              ? 100
              : debt.total_amount > 0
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
                        {debt.is_recurring && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-purple-500/15 text-purple-300 border border-purple-500/30">
                            <Repeat className="w-3 h-3" />
                            Recurrente
                          </span>
                        )}
                        {isPaidOff && (
                          <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                            Liquidada
                          </span>
                        )}
                        {!isPaidOff && paidThisMonth && (
                          <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                            Pagada este mes
                          </span>
                        )}
                      </div>
                      {debt.notes && <p className="text-xs text-zinc-400 mt-1">{debt.notes}</p>}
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
                      <p className="text-[11px] text-zinc-500">
                        {debt.is_recurring ? 'Tipo de pago' : 'Saldo Pendiente'}
                      </p>
                      <p className="text-sm font-bold text-white">
                        {debt.is_recurring ? 'Fijo mensual' : formatCOP(debt.remaining_amount)}
                      </p>
                    </div>
                  </div>

                  {/* Progress */}
                  {!debt.is_recurring && (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs text-zinc-400">
                        <span>
                          Pagado: {formatCOP(paidAmount, false)} / {formatCOP(debt.total_amount, false)}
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
                  )}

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
