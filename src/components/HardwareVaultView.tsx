import { useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Cpu,
  ExternalLink,
  PiggyBank,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { formatCOP, parseCOPInput } from '../lib/format';
import type { KvSavingsGoal, NewKvSavingsGoalInput } from '../types/database';

interface HardwareVaultViewProps {
  goals: KvSavingsGoal[];
  onAddGoal: (input: NewKvSavingsGoalInput) => Promise<unknown>;
  onContribute: (goal: KvSavingsGoal, amount: number, registerExpense: boolean) => Promise<unknown>;
  onDeleteGoal: (id: string) => Promise<void>;
}

export function HardwareVaultView({
  goals,
  onAddGoal,
  onContribute,
  onDeleteGoal,
}: HardwareVaultViewProps) {
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState('');
  const [targetInput, setTargetInput] = useState('');
  const [currentInput, setCurrentInput] = useState('');
  const [referenceUrl, setReferenceUrl] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Quick contribution state per goal
  const [activeGoalId, setActiveGoalId] = useState<string | null>(null);
  const [contributionInput, setContributionInput] = useState('');
  const [registerAsExpense, setRegisterAsExpense] = useState(true);
  const [contributing, setContributing] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const totalTarget = goals.reduce((acc, g) => acc + g.target_amount, 0);
  const totalSaved = goals.reduce((acc, g) => acc + g.current_amount, 0);
  const totalRemaining = Math.max(0, totalTarget - totalSaved);
  const globalProgress =
    totalTarget > 0 ? Math.min(100, Math.round((totalSaved / totalTarget) * 100)) : 0;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const target = parseCOPInput(targetInput);
    const current = parseCOPInput(currentInput);
    if (!title.trim() || target <= 0) return;

    setSubmitting(true);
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
      setShowForm(false);
      setFeedback('Meta de hardware guardada en Supabase (kv_savings_goals).');
      setTimeout(() => setFeedback(null), 3500);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo guardar la meta.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleContribute = async (goal: KvSavingsGoal) => {
    const amount = parseCOPInput(contributionInput);
    if (amount <= 0) return;

    setErrorMsg(null);
    setContributing(true);
    try {
      await onContribute(goal, amount, registerAsExpense);
      setContributionInput('');
      setActiveGoalId(null);
      setFeedback(
        `Abono de ${formatCOP(amount)} sumado a ${goal.title}${
          registerAsExpense ? ' y registrado en Ahorro Hardware.' : '.'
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
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-purple-400">
            Meta Hardware COP
          </p>
          <h2 className="text-2xl font-bold text-white tracking-tight">Alcancía Hardware PC</h2>
        </div>
        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          className="neon-button self-start sm:self-auto px-4 py-2 rounded-xl text-sm font-semibold text-white inline-flex items-center gap-1.5"
        >
          <Plus className="w-4 h-4" />
          {showForm ? 'Cerrar formulario' : 'Nueva meta PC'}
        </button>
      </div>

      {/* Global Hardware Progress Card */}
      <div className="vault-card-glow rounded-2xl p-5 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <p className="text-xs text-purple-200 uppercase font-semibold">Total Ahorrado</p>
            <p className="text-xl sm:text-2xl font-extrabold text-white mt-1 tabular-nums break-words">
              {formatCOP(totalSaved)}
            </p>
          </div>
          <div>
            <p className="text-xs text-zinc-400 uppercase font-semibold">Precio Meta Total</p>
            <p className="text-xl sm:text-2xl font-bold text-purple-300 mt-1 tabular-nums break-words">
              {formatCOP(totalTarget)}
            </p>
          </div>
          <div>
            <p className="text-xs text-zinc-400 uppercase font-semibold">Saldo Faltante</p>
            <p className="text-xl sm:text-2xl font-bold text-amber-300 mt-1 tabular-nums break-words">
              {formatCOP(totalRemaining)}
            </p>
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-zinc-300 font-medium">Progreso total del build</span>
            <span className="font-bold text-purple-300">{globalProgress}%</span>
          </div>
          <div className="h-3 w-full rounded-full bg-zinc-950/90 border border-purple-500/20 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-purple-600 via-purple-400 to-fuchsia-400 transition-all duration-500"
              style={{ width: `${globalProgress}%` }}
            />
          </div>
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

      {/* New Goal Form */}
      {showForm && (
        <form onSubmit={handleSubmit} className="vault-card rounded-2xl p-5 space-y-4">
          <h3 className="text-base font-semibold text-white">Agregar Componente Meta</h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-300">Componente / Meta *</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ej. NVIDIA RTX 4070 Super, Ryzen 7 7800X3D"
                className="vault-input w-full rounded-xl px-3.5 py-2.5 text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-300">Precio Meta (COP) *</label>
              <input
                type="text"
                inputMode="numeric"
                required
                value={targetInput}
                onChange={(e) => setTargetInput(e.target.value)}
                placeholder="Ej. 2950000"
                className="vault-input w-full rounded-xl px-3.5 py-2.5 text-sm"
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
                className="vault-input w-full rounded-xl px-3.5 py-2.5 text-sm"
              />
              {currentInput && (
                <p className="text-[11px] text-purple-300">
                  {formatCOP(parseCOPInput(currentInput))}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-300">
                URL de referencia / tienda (opcional)
              </label>
              <input
                type="url"
                value={referenceUrl}
                onChange={(e) => setReferenceUrl(e.target.value)}
                placeholder="https://..."
                className="vault-input w-full rounded-xl px-3.5 py-2.5 text-sm"
              />
            </div>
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
              {submitting ? 'Guardando...' : 'Guardar Meta'}
            </button>
          </div>
        </form>
      )}

      {/* Goals Grid */}
      {goals.length === 0 ? (
        <div className="vault-card rounded-2xl p-10 text-center space-y-2">
          <Cpu className="w-8 h-8 text-purple-400 mx-auto opacity-80" />
          <p className="text-base font-semibold text-white">Tu Alcancía Hardware está vacía</p>
          <p className="text-sm text-zinc-400">
            Agrega tu próxima GPU, procesador o monitor y controla cuánto te falta en COP.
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
                        <h3 className="text-base font-bold text-white">{goal.title}</h3>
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
                      className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 transition-colors shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Numbers */}
                  <div className="grid grid-cols-3 gap-2 rounded-xl bg-[#0b0a12] border border-purple-500/15 p-3">
                    <div>
                      <p className="text-[11px] text-zinc-500">Abonado</p>
                      <p className="text-xs sm:text-sm font-bold text-emerald-400">
                        {formatCOP(goal.current_amount, false)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-zinc-500">Precio Meta</p>
                      <p className="text-xs sm:text-sm font-bold text-white">
                        {formatCOP(goal.target_amount, false)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-zinc-500">Faltante</p>
                      <p className="text-xs sm:text-sm font-bold text-amber-300">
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
                        className="h-full rounded-full bg-gradient-to-r from-purple-600 via-purple-400 to-fuchsia-400 transition-all duration-300"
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
                        className="vault-input w-full rounded-lg px-3 py-2 text-sm"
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
                        checked={registerAsExpense}
                        onChange={(e) => setRegisterAsExpense(e.target.checked)}
                        className="w-3.5 h-3.5 accent-purple-600"
                      />
                      Registrar también como egreso en &ldquo;Ahorro Hardware&rdquo;
                    </label>

                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setActiveGoalId(null);
                          setContributionInput('');
                        }}
                        className="px-3 py-1.5 rounded-lg text-xs text-zinc-400 hover:text-white"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        disabled={contributing || parseCOPInput(contributionInput) <= 0}
                        onClick={() => void handleContribute(goal)}
                        className="neon-button px-4 py-1.5 rounded-lg text-xs font-semibold text-white disabled:opacity-45"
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
                    className="w-full py-2.5 rounded-xl text-sm font-semibold border border-purple-500/40 bg-purple-600/20 hover:bg-purple-600/35 text-purple-100 transition-colors inline-flex items-center justify-center gap-2 disabled:opacity-45 disabled:cursor-not-allowed"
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
    </div>
  );
}
