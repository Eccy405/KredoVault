import { useMemo, useState, type FormEvent } from 'react';
import {
  Calendar,
  CalendarSync,
  CheckCircle2,
  Clock,
  PauseCircle,
  Pencil,
  PlayCircle,
  Plus,
  Trash2,
} from 'lucide-react';
import { formatCOP, getDaysUntilBillingDay, parseCOPInput } from '../lib/format';
import { getSubscriptionPaymentDescription } from '../hooks/useKredoData';
import {
  SUBSCRIPTION_CATEGORIES,
  type BillingCycle,
  type KvSubscription,
  type KvTransaction,
  type NewKvSubscriptionInput,
  type SubscriptionCategory,
} from '../types/database';

interface SubscriptionsViewProps {
  subscriptions: KvSubscription[];
  transactions: KvTransaction[];
  selectedMonth: string;
  onAddSubscription: (input: NewKvSubscriptionInput) => Promise<unknown>;
  onEditSubscription: (
    id: string,
    patch: Partial<
      Pick<
        KvSubscription,
        'name' | 'category' | 'monthly_amount' | 'billing_day' | 'billing_cycle' | 'is_active'
      >
    >
  ) => Promise<unknown>;
  onToggleActive: (sub: KvSubscription) => Promise<unknown>;
  onPaySubscription: (sub: KvSubscription) => Promise<unknown>;
  onDeleteSubscription: (id: string) => Promise<void>;
}

export function SubscriptionsView({
  subscriptions,
  transactions,
  selectedMonth,
  onAddSubscription,
  onEditSubscription,
  onToggleActive,
  onPaySubscription,
  onDeleteSubscription,
}: SubscriptionsViewProps) {
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [category, setCategory] = useState<SubscriptionCategory>('Suscripciones');
  const [monthlyAmountInput, setMonthlyAmountInput] = useState('');
  const [billingDay, setBillingDay] = useState('1');
  const [billingCycle, setBillingCycle] = useState<BillingCycle>('monthly');
  const [submitting, setSubmitting] = useState(false);
  const [payingId, setPayingId] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const activeSubscriptions = useMemo(
    () => subscriptions.filter((s) => s.is_active),
    [subscriptions]
  );

  const totalMonthlyActive = useMemo(
    () => activeSubscriptions.reduce((acc, s) => acc + s.monthly_amount, 0),
    [activeSubscriptions]
  );

  const yearlyProjection = totalMonthlyActive * 12;

  const paidDescriptionsThisMonth = useMemo(
    () =>
      new Set(
        transactions
          .filter((tx) => tx.type === 'expense' && tx.date.startsWith(selectedMonth))
          .map((tx) => (tx.description ?? '').trim().toLowerCase())
      ),
    [transactions, selectedMonth]
  );

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setCategory('Suscripciones');
    setMonthlyAmountInput('');
    setBillingDay('1');
    setBillingCycle('monthly');
    setShowForm(false);
  };

  const openCreateForm = () => {
    resetForm();
    setShowForm(true);
  };

  const openEditForm = (sub: KvSubscription) => {
    setEditingId(sub.id);
    setName(sub.name);
    setCategory(sub.category);
    setMonthlyAmountInput(String(Math.round(sub.monthly_amount)));
    setBillingDay(String(sub.billing_day));
    setBillingCycle(sub.billing_cycle);
    setErrorMsg(null);
    setShowForm(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const amount = parseCOPInput(monthlyAmountInput);
    const day = Math.min(31, Math.max(1, Number(billingDay) || 1));

    if (!name.trim() || amount <= 0) {
      setErrorMsg('Ingresa un nombre y un monto mensual válido en COP.');
      return;
    }

    setSubmitting(true);
    try {
      if (editingId) {
        await onEditSubscription(editingId, {
          name: name.trim(),
          category,
          monthly_amount: amount,
          billing_day: day,
          billing_cycle: billingCycle,
        });
        setFeedback(`Mensualidad "${name.trim()}" actualizada.`);
      } else {
        await onAddSubscription({
          name: name.trim(),
          category,
          monthly_amount: amount,
          billing_day: day,
          billing_cycle: billingCycle,
          is_active: true,
        });
        setFeedback(`Mensualidad "${name.trim()}" agregada a kv_subscriptions.`);
      }
      resetForm();
      setTimeout(() => setFeedback(null), 3500);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo guardar la mensualidad.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggle = async (sub: KvSubscription) => {
    setErrorMsg(null);
    setTogglingId(sub.id);
    try {
      await onToggleActive(sub);
      setFeedback(
        sub.is_active
          ? `"${sub.name}" pausada (ya no descuenta del Saldo Real Libre).`
          : `"${sub.name}" reactivada.`
      );
      setTimeout(() => setFeedback(null), 3500);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo cambiar el estado.');
    } finally {
      setTogglingId(null);
    }
  };

  const handlePay = async (sub: KvSubscription) => {
    setErrorMsg(null);
    setPayingId(sub.id);
    try {
      await onPaySubscription(sub);
      setFeedback(
        `Pago de ${sub.name} (${formatCOP(sub.monthly_amount)}) registrado en Movimientos bajo "${sub.category}".`
      );
      setTimeout(() => setFeedback(null), 4500);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo registrar el pago del mes.');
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
            Cobros Recurrentes
          </p>
          <h2 className="text-2xl font-bold text-white tracking-tight">
            Mensualidades y Suscripciones
          </h2>
        </div>
        <button
          type="button"
          onClick={() => (showForm ? resetForm() : openCreateForm())}
          className="neon-button self-start sm:self-auto px-4 py-2 rounded-xl text-sm font-semibold text-white inline-flex items-center gap-1.5"
        >
          <Plus className="w-4 h-4" />
          {showForm ? 'Cerrar formulario' : 'Nueva mensualidad'}
        </button>
      </div>

      {/* Top 3 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="vault-card-glow rounded-2xl p-4">
          <p className="text-xs text-purple-200 uppercase font-semibold">
            Total Mensualidades Activas
          </p>
          <p className="text-xl font-extrabold text-white mt-1">
            {formatCOP(totalMonthlyActive)}{' '}
            <span className="text-xs font-medium text-purple-300">/ mes</span>
          </p>
        </div>

        <div className="vault-card rounded-2xl p-4">
          <p className="text-xs text-zinc-400 uppercase font-semibold">Proyección Anual</p>
          <p className="text-xl font-bold text-purple-300 mt-1">{formatCOP(yearlyProjection)}</p>
        </div>

        <div className="vault-card rounded-2xl p-4">
          <p className="text-xs text-zinc-400 uppercase font-semibold">Cantidad Activa</p>
          <p className="text-xl font-bold text-white mt-1">
            {activeSubscriptions.length} de {subscriptions.length}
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

      {/* Create / Edit Form */}
      {showForm && (
        <form onSubmit={handleSubmit} className="vault-card rounded-2xl p-5 space-y-4">
          <h3 className="text-base font-semibold text-white">
            {editingId ? 'Editar Mensualidad' : 'Registrar Mensualidad o Suscripción'}
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-300">Nombre *</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ej. YouTube Premium, Plan Móvil, Fibra"
                className="vault-input w-full rounded-xl px-3.5 py-2.5 text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-300">Categoría</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as SubscriptionCategory)}
                className="vault-input w-full rounded-xl px-3.5 py-2.5 text-sm"
              >
                {SUBSCRIPTION_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-300">
                Monto Mensual (COP) *
              </label>
              <input
                type="text"
                inputMode="numeric"
                required
                value={monthlyAmountInput}
                onChange={(e) => setMonthlyAmountInput(e.target.value)}
                placeholder="Ej. 24900"
                className="vault-input w-full rounded-xl px-3.5 py-2.5 text-sm"
              />
              {monthlyAmountInput && (
                <p className="text-[11px] text-purple-300">
                  {formatCOP(parseCOPInput(monthlyAmountInput))} / mes
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-300">Día de cobro (1-31)</label>
              <input
                type="number"
                inputMode="numeric"
                min={1}
                max={31}
                required
                value={billingDay}
                onChange={(e) => setBillingDay(e.target.value)}
                className="vault-input w-full rounded-xl px-3.5 py-2.5"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-300">Ciclo de facturación</label>
              <select
                value={billingCycle}
                onChange={(e) => setBillingCycle(e.target.value as BillingCycle)}
                className="vault-input w-full rounded-xl px-3.5 py-2.5 text-sm"
              >
                <option value="monthly">Mensual</option>
                <option value="yearly">Anual (prorrateado mensual)</option>
              </select>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={resetForm}
              className="px-4 py-2 rounded-xl text-sm text-zinc-400 hover:text-white transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="neon-button px-5 py-2 rounded-xl text-sm font-semibold text-white disabled:opacity-50"
            >
              {submitting
                ? 'Guardando...'
                : editingId
                  ? 'Guardar Cambios'
                  : 'Guardar Mensualidad'}
            </button>
          </div>
        </form>
      )}

      {/* Subscriptions Grid */}
      {subscriptions.length === 0 ? (
        <div className="vault-card rounded-2xl p-10 text-center space-y-2">
          <CalendarSync className="w-8 h-8 text-purple-400 mx-auto opacity-80" />
          <p className="text-base font-semibold text-white">Sin mensualidades registradas</p>
          <p className="text-sm text-zinc-400">
            Agrega tus suscripciones, internet, plan móvil o servicios para separar tus gastos fijos
            de tus deudas.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {subscriptions.map((sub) => {
            const daysLeft = getDaysUntilBillingDay(sub.billing_day);
            const isPaidThisMonth = paidDescriptionsThisMonth.has(
              getSubscriptionPaymentDescription(sub.name).toLowerCase()
            );

            const countdownLabel =
              daysLeft === 0
                ? 'Cobra hoy'
                : daysLeft === 1
                  ? 'Cobra mañana'
                  : `Faltan ${daysLeft} días`;

            const countdownUrgent = sub.is_active && daysLeft <= 5;

            return (
              <article
                key={sub.id}
                className={`vault-card rounded-2xl p-5 flex flex-col justify-between gap-4 transition-opacity ${
                  sub.is_active ? 'opacity-100' : 'opacity-65'
                }`}
              >
                <div className="space-y-3">
                  {/* Top Row */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-base font-bold text-white truncate">{sub.name}</h3>
                        {sub.is_active ? (
                          <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-purple-500/15 text-purple-300 border border-purple-500/30">
                            Activa
                          </span>
                        ) : (
                          <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-zinc-800 text-zinc-400 border border-zinc-700">
                            Pausada
                          </span>
                        )}
                        {sub.is_active && isPaidThisMonth && (
                          <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                            Pagada este mes
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2 flex-wrap text-xs">
                        <span className="px-2 py-0.5 rounded-md bg-zinc-900 border border-zinc-800 text-zinc-300">
                          {sub.category}
                        </span>
                        <span className="text-zinc-500">
                          Ciclo: {sub.billing_cycle === 'yearly' ? 'Anual' : 'Mensual'}
                        </span>
                      </div>
                    </div>

                    {/* Action Icons */}
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditForm(sub)}
                        title="Editar mensualidad"
                        className="p-1.5 rounded-lg text-zinc-400 hover:text-purple-300 hover:bg-purple-500/10 transition-colors"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        disabled={togglingId === sub.id}
                        onClick={() => void handleToggle(sub)}
                        title={sub.is_active ? 'Pausar mensualidad' : 'Reactivar mensualidad'}
                        className="p-1.5 rounded-lg text-zinc-400 hover:text-amber-300 hover:bg-amber-500/10 transition-colors disabled:opacity-40"
                      >
                        {sub.is_active ? (
                          <PauseCircle className="w-4 h-4" />
                        ) : (
                          <PlayCircle className="w-4 h-4 text-emerald-400" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => void onDeleteSubscription(sub.id)}
                        title="Eliminar mensualidad"
                        className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Amount + Billing Countdown */}
                  <div className="grid grid-cols-2 gap-3 rounded-xl bg-[#0b0a12] border border-purple-500/15 p-3">
                    <div>
                      <p className="text-[11px] text-zinc-500">Cobro Mensual</p>
                      <p className="text-sm font-bold text-purple-300">
                        {formatCOP(sub.monthly_amount)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-zinc-500">Próximo Cobro</p>
                      <p
                        className={`text-xs sm:text-sm font-semibold inline-flex items-center gap-1 mt-0.5 ${
                          !sub.is_active
                            ? 'text-zinc-500'
                            : countdownUrgent
                              ? 'text-amber-300'
                              : 'text-zinc-200'
                        }`}
                      >
                        <Clock className="w-3.5 h-3.5 shrink-0" />
                        {sub.is_active ? countdownLabel : 'En pausa'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-xs text-zinc-400">
                    <span className="inline-flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-purple-400" />
                      Día de facturación:{' '}
                      <strong className="text-zinc-200">día {sub.billing_day}</strong>
                    </span>
                    <span>
                      Al año:{' '}
                      <strong className="text-zinc-300">
                        {formatCOP(sub.monthly_amount * 12, false)}
                      </strong>
                    </span>
                  </div>
                </div>

                {/* Action Button */}
                {sub.is_active ? (
                  <button
                    type="button"
                    disabled={payingId === sub.id}
                    onClick={() => void handlePay(sub)}
                    className="neon-button w-full py-2.5 rounded-xl text-sm font-semibold text-white disabled:opacity-45"
                  >
                    {payingId === sub.id ? 'Registrando pago...' : 'Registrar Pago del Mes'}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={togglingId === sub.id}
                    onClick={() => void handleToggle(sub)}
                    className="w-full py-2.5 rounded-xl text-sm font-semibold border border-purple-500/35 bg-purple-500/10 hover:bg-purple-500/20 text-purple-200 transition-colors"
                  >
                    Reactivar Mensualidad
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
