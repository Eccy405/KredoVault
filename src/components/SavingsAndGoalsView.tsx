import { useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  MinusCircle,
  PiggyBank,
  Plus,
  PlusCircle,
  Sparkles,
  Target,
  Trash2,
} from 'lucide-react';
import { formatCOP, parseCOPInput } from '../lib/format';
import type { KvSavingsGoal, NewKvSavingsGoalInput } from '../types/database';

interface SavingsAndGoalsViewProps {
  savingsBalance: number;
  goals: KvSavingsGoal[];
  onAdjustGeneralSavings: (
    delta: number,
    registerMovement: boolean,
    note?: string
  ) => Promise<unknown>;
  onAddGoal: (input: NewKvSavingsGoalInput) => Promise<unknown>;
  onContributeGoal: (
    goal: KvSavingsGoal,
    amount: number,
    registerExpense: boolean
  ) => Promise<unknown>;
  onDeleteGoal: (id: string) => Promise<void>;
}

export function SavingsAndGoalsView({
  savingsBalance,
  goals,
  onAdjustGeneralSavings,
  onAddGoal,
  onContributeGoal,
  onDeleteGoal,
}: SavingsAndGoalsViewProps) {
  // Section 1: General Savings Form
  const [savingsMode, setSavingsMode] = useState<'add' | 'withdraw' | null>(null);
  const [savingsAmountInput, setSavingsAmountInput] = useState('');
  const [savingsNote, setSavingsNote] = useState('');
  const [registerSavingsTx, setRegisterSavingsTx] = useState(true);
  const [savingGeneral, setSavingGeneral] = useState(false);

  // Section 2: Personal Goals Form
  const [showGoalForm, setShowGoalForm] = useState(false);
  const [title, setTitle] = useState('');
  const [targetInput, setTargetInput] = useState('');
  const [currentInput, setCurrentInput] = useState('');
  const [referenceUrl, setReferenceUrl] = useState('');
  const [submittingGoal, setSubmittingGoal] = useState(false);

  // Quick contribution per goal
  const [activeGoalId, setActiveGoalId] = useState<string | null>(null);
  const [contributionInput, setContributionInput] = useState('');
  const [registerGoalExpense, setRegisterGoalExpense] = useState(true);
  const [contributing, setContributing] = useState(false);

  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const totalGoalsTarget = goals.reduce((acc, g) => acc + g.target_amount, 0);
  const totalGoalsSaved = goals.reduce((acc, g) => acc + g.current_amount, 0);
  const totalGoalsRemaining = Math.max(0, totalGoalsTarget - totalGoalsSaved);
  const globalGoalsProgress =
    totalGoalsTarget > 0
      ? Math.min(100, Math.round((totalGoalsSaved / totalGoalsTarget) * 100))
      : 0;

  const handleGeneralSavingsSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const amount = parseCOPInput(savingsAmountInput);
    if (!savingsMode || amount <= 0) return;

    if (savingsMode === 'withdraw' && amount > savingsBalance) {
      setErrorMsg(
        `No puedes retirar más de tu Ahorro General actual (${formatCOP(savingsBalance)}).`
      );
      return;
    }

    setSavingGeneral(true);
    try {
      const delta = savingsMode === 'add' ? amount : -amount;
      await onAdjustGeneralSavings(delta, registerSavingsTx, savingsNote.trim() || undefined);
      setSavingsAmountInput('');
      setSavingsNote('');
      setSavingsMode(null);
      setFeedback(
        savingsMode === 'add'
          ? `Se sumaron ${formatCOP(amount)} a tu Fondo de Ahorro General.`
          : `Se retiraron ${formatCOP(amount)} de tu Fondo de Ahorro General.`
      );
      setTimeout(() => setFeedback(null), 4000);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo actualizar el ahorro general.');
    } finally {
      setSavingGeneral(false);
    }
  };

  const handleAddGoalSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const target = parseCOPInput(targetInput);
    const current = parseCOPInput(currentInput);
    if (!title.trim() || target <= 0) return;

    setSubmittingGoal(true);
    try {
      await onAddGoal({
        title: title.trim(),
        target_amount: target,
        current_amount: current,
        reference_url: referenceUrl.trim() || null,
      });
      setTitle('');
      setTargetInput('');
      setCurrentInput('');
      setReferenceUrl('');
      setShowGoalForm(false);
      setFeedback('Meta personal guardada correctamente.');
      setTimeout(() => setFeedback(null), 3500);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo guardar la meta.');
    } finally {
      setSubmittingGoal(false);
    }
  };

  const handleContribute = async (goal: KvSavingsGoal) => {
    const amount = parseCOPInput(contributionInput);
    if (amount <= 0) return;

    setErrorMsg(null);
    setContributing(true);
    try {
      await onContributeGoal(goal, amount, registerGoalExpense);
      setContributionInput('');
      setActiveGoalId(null);
      setFeedback(
        `Abono de ${formatCOP(amount)} sumado a "${goal.title}"${
          registerGoalExpense ? ' y registrado en Ahorro / Metas.' : '.'
        }`
      );
      setTimeout(() => setFeedback(null), 4000);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo registrar el abono.');
    } finally {
      setContributing(false);
    }
  };

  return (
    <div className="space-y-7">
      {/* Header */}
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-purple-400">
          Fondo Libre &amp; Objetivos Personales
        </p>
        <h2 className="text-2xl font-bold text-white tracking-tight">Ahorros y Metas</h2>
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

      {/* ==================================================================== */}
      {/* SECCIÓN 1: FONDO DE AHORROS GENERAL (kv_user_balances.savings_balance) */}
      {/* ==================================================================== */}
      <section className="vault-card-glow rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <div className="w-9 h-9 rounded-xl bg-purple-600/25 border border-purple-400/35 flex items-center justify-center">
                <PiggyBank className="w-5 h-5 text-purple-300" />
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-purple-200">
                  Fondo de Ahorros General
                </p>
                <p className="text-[11px] text-zinc-400">
                  Dinero ahorrado libre, sin atar a una meta específica
                </p>
              </div>
            </div>

            <p className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight tabular-nums break-words pt-1">
              {formatCOP(savingsBalance)}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setSavingsMode(savingsMode === 'add' ? null : 'add');
                setSavingsAmountInput('');
                setErrorMsg(null);
              }}
              className="neon-button px-4 py-2 rounded-xl text-sm font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
            >
              <PlusCircle className="w-4 h-4" />
              Sumar a ahorros
            </button>
            <button
              type="button"
              disabled={savingsBalance <= 0}
              onClick={() => {
                setSavingsMode(savingsMode === 'withdraw' ? null : 'withdraw');
                setSavingsAmountInput('');
                setErrorMsg(null);
              }}
              className="min-h-[44px] px-4 py-2 rounded-xl text-sm font-semibold border border-purple-500/35 bg-[#0b0a12]/80 hover:bg-rose-500/15 hover:border-rose-500/40 text-zinc-200 inline-flex items-center gap-1.5 transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              <MinusCircle className="w-4 h-4 text-rose-400" />
              Retirar de ahorros
            </button>
          </div>
        </div>

        {/* Inline Deposit / Withdraw Form */}
        {savingsMode && (
          <form
            onSubmit={handleGeneralSavingsSubmit}
            className="rounded-xl bg-[#0b0a12]/90 border border-purple-500/30 p-4 space-y-4"
          >
            <p className="text-sm font-semibold text-white">
              {savingsMode === 'add'
                ? 'Sumar al Fondo de Ahorros General'
                : 'Retirar del Fondo de Ahorros General'}
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-medium text-zinc-300">Monto (COP) *</label>
                <input
                  type="text"
                  inputMode="numeric"
                  required
                  autoFocus
                  value={savingsAmountInput}
                  onChange={(e) => setSavingsAmountInput(e.target.value)}
                  placeholder="Ej. 200000"
                  className="vault-input w-full rounded-xl px-3.5 py-2"
                />
                {savingsAmountInput && (
                  <p className="text-[11px] text-purple-300">
                    {formatCOP(parseCOPInput(savingsAmountInput))}
                  </p>
                )}
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-zinc-300">Nota (opcional)</label>
                <input
                  type="text"
                  value={savingsNote}
                  onChange={(e) => setSavingsNote(e.target.value)}
                  placeholder={
                    savingsMode === 'add'
                      ? 'Ej. Reserva quincena, bono'
                      : 'Ej. Imprevisto, compra'
                  }
                  className="vault-input w-full rounded-xl px-3.5 py-2"
                />
              </div>
            </div>

            <label className="flex items-center gap-2.5 text-xs text-zinc-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={registerSavingsTx}
                onChange={(e) => setRegisterSavingsTx(e.target.checked)}
                className="w-4 h-4 accent-purple-600"
              />
              {savingsMode === 'add'
                ? 'Registrar también como egreso en Movimientos (descuenta de tu Saldo Actual)'
                : 'Registrar también como ingreso en Movimientos (suma a tu Saldo Actual)'}
            </label>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSavingsMode(null)}
                className="min-h-[44px] px-4 py-2 rounded-xl text-xs text-zinc-400 hover:text-white cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingGeneral || parseCOPInput(savingsAmountInput) <= 0}
                className="neon-button px-5 py-2 rounded-xl text-xs font-semibold text-white disabled:opacity-45 cursor-pointer"
              >
                {savingGeneral
                  ? 'Guardando...'
                  : savingsMode === 'add'
                    ? 'Confirmar abono'
                    : 'Confirmar retiro'}
              </button>
            </div>
          </form>
        )}
      </section>

      {/* ==================================================================== */}
      {/* SECCIÓN 2: METAS PERSONALES (public.kv_savings_goals)                 */}
      {/* ==================================================================== */}
      <section className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Target className="w-5 h-5 text-purple-400" />
            <div>
              <h3 className="text-lg font-bold text-white">Metas Personales</h3>
              <p className="text-xs text-zinc-400">
                Viajes, emergencias, estudios, tecnología, moto o cualquier objetivo
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowGoalForm((v) => !v)}
            className="neon-button self-start sm:self-auto px-4 py-2 rounded-xl text-sm font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            {showGoalForm ? 'Cerrar formulario' : 'Nueva meta'}
          </button>
        </div>

        {/* Goals Overview Bar */}
        {goals.length > 0 && (
          <div className="vault-card rounded-2xl p-4 sm:p-5 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <p className="text-xs text-zinc-400 uppercase font-semibold">Acumulado en Metas</p>
                <p className="text-lg sm:text-xl font-bold text-emerald-400 mt-0.5 tabular-nums break-words">
                  {formatCOP(totalGoalsSaved)}
                </p>
              </div>
              <div>
                <p className="text-xs text-zinc-400 uppercase font-semibold">Objetivo Total</p>
                <p className="text-lg sm:text-xl font-bold text-white mt-0.5 tabular-nums break-words">
                  {formatCOP(totalGoalsTarget)}
                </p>
              </div>
              <div>
                <p className="text-xs text-zinc-400 uppercase font-semibold">Saldo Faltante</p>
                <p className="text-lg sm:text-xl font-bold text-amber-300 mt-0.5 tabular-nums break-words">
                  {formatCOP(totalGoalsRemaining)}
                </p>
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="text-zinc-400">Progreso global de tus metas</span>
                <span className="font-bold text-purple-300">{globalGoalsProgress}%</span>
              </div>
              <div className="h-2.5 w-full rounded-full bg-zinc-950 border border-purple-500/20 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-purple-600 via-purple-400 to-fuchsia-400"
                  style={{ width: `${globalGoalsProgress}%` }}
                />
              </div>
            </div>
          </div>
        )}

        {/* New Goal Form */}
        {showGoalForm && (
          <form onSubmit={handleAddGoalSubmit} className="vault-card rounded-2xl p-5 space-y-4">
            <h4 className="text-base font-semibold text-white">Crear Nueva Meta Personal</h4>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-zinc-300">Nombre de la meta *</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ej. Fondo de emergencias, Viaje, Laptop, Moto"
                  className="vault-input w-full rounded-xl px-3.5 py-2.5"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-zinc-300">Monto Objetivo (COP) *</label>
                <input
                  type="text"
                  inputMode="numeric"
                  required
                  value={targetInput}
                  onChange={(e) => setTargetInput(e.target.value)}
                  placeholder="Ej. 2500000"
                  className="vault-input w-full rounded-xl px-3.5 py-2.5"
                />
                {targetInput && (
                  <p className="text-[11px] text-purple-300">
                    {formatCOP(parseCOPInput(targetInput))}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-zinc-300">Abono Inicial (COP)</label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={currentInput}
                  onChange={(e) => setCurrentInput(e.target.value)}
                  placeholder="0"
                  className="vault-input w-full rounded-xl px-3.5 py-2.5"
                />
                {currentInput && (
                  <p className="text-[11px] text-purple-300">
                    {formatCOP(parseCOPInput(currentInput))}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-zinc-300">
                  Enlace de referencia (opcional)
                </label>
                <input
                  type="url"
                  value={referenceUrl}
                  onChange={(e) => setReferenceUrl(e.target.value)}
                  placeholder="https://..."
                  className="vault-input w-full rounded-xl px-3.5 py-2.5"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowGoalForm(false)}
                className="min-h-[44px] px-4 py-2 rounded-xl text-sm text-zinc-400 hover:text-white cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={submittingGoal}
                className="neon-button px-5 py-2 rounded-xl text-sm font-semibold text-white disabled:opacity-50 cursor-pointer"
              >
                {submittingGoal ? 'Guardando...' : 'Guardar Meta'}
              </button>
            </div>
          </form>
        )}

        {/* Goals Grid */}
        {goals.length === 0 ? (
          <div className="vault-card rounded-2xl p-10 text-center space-y-2">
            <Target className="w-8 h-8 text-purple-400 mx-auto opacity-80" />
            <p className="text-base font-semibold text-white">Aún no tienes metas creadas</p>
            <p className="text-sm text-zinc-400">
              Crea metas para cualquier objetivo (viaje, emergencias, estudio, compras) y lleva su
              progreso en COP.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {goals.map((goal) => {
              const remaining = Math.max(0, goal.target_amount - goal.current_amount);
              const percent =
                goal.target_amount > 0
                  ? Math.min(100, Math.round((goal.current_amount / goal.target_amount) * 100))
                  : 0;
              const isCompleted = remaining === 0;
              const isContributingThis = activeGoalId === goal.id;

              return (
                <article
                  key={goal.id}
                  className="vault-card rounded-2xl p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className="text-base font-bold text-white">{goal.title}</h4>
                          {isCompleted && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                              <Sparkles className="w-3 h-3" />
                              Meta alcanzada
                            </span>
                          )}
                        </div>
                        {goal.reference_url && (
                          <a
                            href={goal.reference_url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-xs text-purple-400 hover:text-purple-300"
                          >
                            Ver referencia
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => void onDeleteGoal(goal.id)}
                        title="Eliminar meta"
                        className="p-2 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 transition-colors shrink-0 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    {/* Numbers */}
                    <div className="grid grid-cols-3 gap-2 rounded-xl bg-[#0b0a12] border border-purple-500/15 p-3">
                      <div>
                        <p className="text-[11px] text-zinc-500">Abonado</p>
                        <p className="text-xs sm:text-sm font-bold text-emerald-400 tabular-nums break-words">
                          {formatCOP(goal.current_amount, false)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-zinc-500">Objetivo</p>
                        <p className="text-xs sm:text-sm font-bold text-white tabular-nums break-words">
                          {formatCOP(goal.target_amount, false)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-zinc-500">Faltante</p>
                        <p className="text-xs sm:text-sm font-bold text-amber-300 tabular-nums break-words">
                          {formatCOP(remaining, false)}
                        </p>
                      </div>
                    </div>

                    {/* Progress bar */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-zinc-400">
                          Te faltan <strong className="text-zinc-200">{formatCOP(remaining)}</strong>
                        </span>
                        <span className="font-bold text-purple-300">{percent}%</span>
                      </div>
                      <div className="h-2.5 w-full rounded-full bg-zinc-900 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-purple-600 via-purple-400 to-fuchsia-400"
                          style={{ width: `${percent}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Contribute action */}
                  {isContributingThis ? (
                    <div className="rounded-xl bg-[#0b0a12] border border-purple-500/30 p-3 space-y-3">
                      <div className="space-y-1">
                        <label className="text-xs font-medium text-zinc-300">
                          Monto a abonar (COP)
                        </label>
                        <input
                          type="text"
                          inputMode="numeric"
                          autoFocus
                          value={contributionInput}
                          onChange={(e) => setContributionInput(e.target.value)}
                          placeholder="Ej. 150000"
                          className="vault-input w-full rounded-lg px-3 py-2"
                        />
                        {contributionInput && (
                          <p className="text-[11px] text-purple-300">
                            {formatCOP(parseCOPInput(contributionInput))}
                          </p>
                        )}
                      </div>

                      <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={registerGoalExpense}
                          onChange={(e) => setRegisterGoalExpense(e.target.checked)}
                          className="w-4 h-4 accent-purple-600"
                        />
                        Registrar también como egreso en &ldquo;Ahorro / Metas&rdquo;
                      </label>

                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveGoalId(null);
                            setContributionInput('');
                          }}
                          className="min-h-[40px] px-3 py-1.5 rounded-lg text-xs text-zinc-400 hover:text-white cursor-pointer"
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          disabled={contributing || parseCOPInput(contributionInput) <= 0}
                          onClick={() => void handleContribute(goal)}
                          className="neon-button px-4 py-1.5 rounded-lg text-xs font-semibold text-white disabled:opacity-45 cursor-pointer"
                        >
                          {contributing ? 'Abonando...' : 'Confirmar abono'}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={isCompleted}
                      onClick={() => {
                        setActiveGoalId(goal.id);
                        setContributionInput('');
                      }}
                      className="min-h-[44px] w-full py-2.5 rounded-xl text-sm font-semibold border border-purple-500/40 bg-purple-600/20 hover:bg-purple-600/35 text-purple-100 transition-colors inline-flex items-center justify-center gap-2 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                    >
                      <PiggyBank className="w-4 h-4 text-purple-300" />
                      {isCompleted ? '¡Meta completada!' : 'Abonar a esta meta'}
                    </button>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
