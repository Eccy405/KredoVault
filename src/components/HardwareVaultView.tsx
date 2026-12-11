import { useState, type FormEvent } from 'react';
import { CheckCircle2, Cpu, PiggyBank, Plus, Sparkles, Trash2 } from 'lucide-react';
import { formatCOP, parseCOPInput } from '../lib/format';
import {
  HARDWARE_CATEGORIES,
  type HardwarePriority,
  type NewSavingsGoalInput,
  type SavingsGoal,
} from '../types/database';

interface HardwareVaultViewProps {
  goals: SavingsGoal[];
  onAddGoal: (input: NewSavingsGoalInput) => Promise<unknown>;
  onContribute: (goal: SavingsGoal, amount: number, registerExpense: boolean) => Promise<unknown>;
  onDeleteGoal: (id: string) => Promise<void>;
}

const PRIORITY_STYLES: Record<HardwarePriority, string> = {
  alta: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
  media: 'bg-purple-500/15 text-purple-300 border-purple-500/30',
  baja: 'bg-zinc-800 text-zinc-300 border-zinc-700',
};

export function HardwareVaultView({
  goals,
  onAddGoal,
  onContribute,
  onDeleteGoal,
}: HardwareVaultViewProps) {
  const [showForm, setShowForm] = useState(false);
  const [componentName, setComponentName] = useState('');
  const [category, setCategory] = useState<string>(HARDWARE_CATEGORIES[0]);
  const [targetInput, setTargetInput] = useState('');
  const [savedInput, setSavedInput] = useState('');
  const [priority, setPriority] = useState<HardwarePriority>('alta');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Quick contribution state per goal
  const [activeGoalId, setActiveGoalId] = useState<string | null>(null);
  const [contributionInput, setContributionInput] = useState('');
  const [registerAsExpense, setRegisterAsExpense] = useState(true);
  const [contributing, setContributing] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const totalTarget = goals.reduce((acc, g) => acc + g.target_amount, 0);
  const totalSaved = goals.reduce((acc, g) => acc + g.saved_amount, 0);
  const totalRemaining = Math.max(0, totalTarget - totalSaved);
  const globalProgress =
    totalTarget > 0 ? Math.min(100, Math.round((totalSaved / totalTarget) * 100)) : 0;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const target = parseCOPInput(targetInput);
    const saved = parseCOPInput(savedInput);
    if (!componentName.trim() || target <= 0) return;

    setSubmitting(true);
    try {
      await onAddGoal({
        component_name: componentName.trim(),
        category,
        target_amount: target,
        saved_amount: saved,
        priority,
        notes: notes.trim() || undefined,
      });
      setComponentName('');
      setTargetInput('');
      setSavedInput('');
      setNotes('');
      setShowForm(false);
      setFeedback('Meta de hardware agregada a tu Alcancía.');
      setTimeout(() => setFeedback(null), 3500);
    } finally {
      setSubmitting(false);
    }
  };

  const handleContribute = async (goal: SavingsGoal) => {
    const amount = parseCOPInput(contributionInput);
    if (amount <= 0) return;

    setContributing(true);
    try {
      await onContribute(goal, amount, registerAsExpense);
      setContributionInput('');
      setActiveGoalId(null);
      setFeedback(
        `Abono de ${formatCOP(amount)} sumado a ${goal.component_name}${
          registerAsExpense ? ' y registrado en Ahorro Hardware.' : '.'
        }`
      );
      setTimeout(() => setFeedback(null), 4000);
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
            <p className="text-2xl font-extrabold text-white mt-1">{formatCOP(totalSaved)}</p>
          </div>
          <div>
            <p className="text-xs text-zinc-400 uppercase font-semibold">Precio Meta Total</p>
            <p className="text-2xl font-bold text-purple-300 mt-1">{formatCOP(totalTarget)}</p>
          </div>
          <div>
            <p className="text-xs text-zinc-400 uppercase font-semibold">Saldo Faltante</p>
            <p className="text-2xl font-bold text-amber-300 mt-1">{formatCOP(totalRemaining)}</p>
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

      {/* New Goal Form */}
      {showForm && (
        <form onSubmit={handleSubmit} className="vault-card rounded-2xl p-5 space-y-4">
          <h3 className="text-base font-semibold text-white">Agregar Componente Meta</h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-300">Componente *</label>
              <input
                type="text"
                required
                value={componentName}
                onChange={(e) => setComponentName(e.target.value)}
                placeholder="Ej. Ryzen 7 7800X3D, RTX 4070"
                className="vault-input w-full rounded-xl px-3.5 py-2.5 text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-300">Categoría</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="vault-input w-full rounded-xl px-3.5 py-2.5 text-sm"
              >
                {HARDWARE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-300">Prioridad</label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as HardwarePriority)}
                className="vault-input w-full rounded-xl px-3.5 py-2.5 text-sm"
              >
                <option value="alta">Alta</option>
                <option value="media">Media</option>
                <option value="baja">Baja</option>
              </select>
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
                <p className="text-[11px] text-purple-300">{formatCOP(parseCOPInput(targetInput))}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-300">Abono Inicial (COP)</label>
              <input
                type="text"
                inputMode="numeric"
                value={savedInput}
                onChange={(e) => setSavedInput(e.target.value)}
                placeholder="0"
                className="vault-input w-full rounded-xl px-3.5 py-2.5 text-sm"
              />
              {savedInput && (
                <p className="text-[11px] text-purple-300">{formatCOP(parseCOPInput(savedInput))}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-300">Notas / Tienda</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ej. Amazon, Tauret, SpeedLogic"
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
            const remaining = Math.max(0, goal.target_amount - goal.saved_amount);
            const percent =
              goal.target_amount > 0
                ? Math.min(100, Math.round((goal.saved_amount / goal.target_amount) * 100))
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
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-purple-600/20 text-purple-300 border border-purple-500/30">
                          {goal.category}
                        </span>
                        <span
                          className={`text-[11px] font-medium px-2 py-0.5 rounded-md border capitalize ${PRIORITY_STYLES[goal.priority]}`}
                        >
                          Prioridad {goal.priority}
                        </span>
                        {isCompleted && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                            <Sparkles className="w-3 h-3" />
                            Meta alcanzada
                          </span>
                        )}
                      </div>
                      <h3 className="text-base font-bold text-white">{goal.component_name}</h3>
                      {goal.notes && <p className="text-xs text-zinc-400">{goal.notes}</p>}
                    </div>

                    <button
                      type="button"
                      onClick={() => void onDeleteGoal(goal.id)}
                      title="Eliminar meta"
                      className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Numbers */}
                  <div className="grid grid-cols-3 gap-2 rounded-xl bg-[#0b0a12] border border-purple-500/15 p-3">
                    <div>
                      <p className="text-[11px] text-zinc-500">Abonado</p>
                      <p className="text-xs sm:text-sm font-bold text-emerald-400">
                        {formatCOP(goal.saved_amount, false)}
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
