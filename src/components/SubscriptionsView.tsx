import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  Bell,
  BellOff,
  BellRing,
  Calendar,
  CalendarCheck2,
  CalendarSync,
  CheckCheck,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Eye,
  EyeOff,
  History,
  Home,
  Info,
  PauseCircle,
  Pencil,
  PlayCircle,
  Plus,
  RotateCcw,
  Smartphone,
  Tag,
  Trash2,
  Wifi,
  X,
} from 'lucide-react';
import type { NotificationPermissionStatus } from '../hooks/useSubscriptionAlerts';
import {
  formatCOP,
  formatDayMonthShort,
  formatMoney,
  formatShortDate,
  getCurrentMonthKey,
  getTodayISO,
  parseCOPInput,
} from '../lib/format';
import {
  addMonthsToTodayISO,
  getBillingCycleLabel,
  getPaymentsPerMonth,
  getSubscriptionGroup,
  isMultiPaymentCycle,
  matchTransactionsToSubscriptions,
  type SubscriptionTrackingMeta,
} from '../lib/subscriptions';
import type {
  BillingCycle,
  KvSubscription,
  KvTransaction,
  NewKvSubscriptionInput,
  SubscriptionCategory,
  SubscriptionPeriodStatus,
  SubscriptionsSubTab,
} from '../types/database';

interface SubscriptionsViewProps {
  subscriptions: KvSubscription[];
  transactions: KvTransaction[];
  subscriptionStatusById: Map<string, SubscriptionPeriodStatus>;
  payingKeys: Record<string, boolean>;
  activeSubTab: SubscriptionsSubTab;
  hideBalances?: boolean;
  onToggleHideBalances?: () => void;
  trackingMetaBySubId?: Record<string, SubscriptionTrackingMeta>;
  notificationStatus?: NotificationPermissionStatus;
  onRequestNotificationPermission?: () => Promise<NotificationPermissionStatus>;
  onSubTabChange: (subTab: SubscriptionsSubTab) => void;
  onAddSubscription: (input: NewKvSubscriptionInput) => Promise<KvSubscription | undefined>;
  onEditSubscription: (
    id: string,
    patch: Partial<
      Pick<
        KvSubscription,
        | 'name'
        | 'category'
        | 'monthly_amount'
        | 'billing_day'
        | 'billing_cycle'
        | 'is_active'
        | 'promo_amount'
        | 'promo_end_date'
      >
    >
  ) => Promise<unknown>;
  onToggleActive: (sub: KvSubscription) => Promise<unknown>;
  onPaySubscription: (sub: KvSubscription) => Promise<unknown>;
  onMarkPaidThisMonth?: (sub: KvSubscription) => void;
  onUnmarkPaidThisMonth?: (subId: string) => void;
  onSetTrackingStartDate?: (subId: string, startDate: string | null) => void;
  onDeleteSubscription: (id: string) => Promise<void>;
}

export function SubscriptionsView({
  subscriptions,
  transactions,
  subscriptionStatusById,
  payingKeys,
  activeSubTab,
  hideBalances = false,
  onToggleHideBalances,
  trackingMetaBySubId = {},
  notificationStatus = 'unsupported',
  onRequestNotificationPermission,
  onSubTabChange,
  onAddSubscription,
  onEditSubscription,
  onToggleActive,
  onPaySubscription,
  onMarkPaidThisMonth,
  onUnmarkPaidThisMonth,
  onSetTrackingStartDate,
  onDeleteSubscription,
}: SubscriptionsViewProps) {
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [category, setCategory] = useState<SubscriptionCategory>('Suscripciones');
  const [monthlyAmountInput, setMonthlyAmountInput] = useState('');
  const [billingDay, setBillingDay] = useState('15');
  const [billingCycle, setBillingCycle] = useState<BillingCycle>('monthly');
  const [hasPromo, setHasPromo] = useState(false);
  const [promoAmountInput, setPromoAmountInput] = useState('');
  const [promoEndDate, setPromoEndDate] = useState('');
  const [trackingStartDateInput, setTrackingStartDateInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [expandedSubIds, setExpandedSubIds] = useState<Record<string, boolean>>({});

  const savedScrollYRef = useRef<number>(0);
  const nameInputRef = useRef<HTMLInputElement | null>(null);

  const todayISO = getTodayISO();
  const currentYear = todayISO.slice(0, 4);
  const firstDayOfCurrentMonthISO = `${getCurrentMonthKey()}-01`;

  const toggleExpandSub = (subId: string) => {
    setExpandedSubIds((prev) => ({ ...prev, [subId]: !prev[subId] }));
  };

  // Historial real de pagos por mensualidad desde kv_transactions (cruce inteligente unificado)
  const subTransactionsById = useMemo(
    () => matchTransactionsToSubscriptions(subscriptions, transactions),
    [subscriptions, transactions]
  );

  // Clasificación en los 3 grupos financieros
  const groupedLists = useMemo(() => {
    const casa: KvSubscription[] = [];
    const conectividad: KvSubscription[] = [];
    const suscripciones: KvSubscription[] = [];

    for (const sub of subscriptions) {
      const grp = getSubscriptionGroup(sub.category);
      if (grp === 'casa') casa.push(sub);
      else if (grp === 'conectividad') conectividad.push(sub);
      else suscripciones.push(sub);
    }

    return { casa, conectividad, suscripciones };
  }, [subscriptions]);

  const visibleList = groupedLists[activeSubTab];
  const visibleActive = useMemo(() => visibleList.filter((s) => s.is_active), [visibleList]);

  const activeCounts = useMemo(
    () => ({
      suscripciones: groupedLists.suscripciones.filter((s) => s.is_active).length,
      casa: groupedLists.casa.filter((s) => s.is_active).length,
      conectividad: groupedLists.conectividad.filter((s) => s.is_active).length,
    }),
    [groupedLists]
  );

  const totalMonthlyActive = useMemo(
    () =>
      visibleActive.reduce(
        (acc, s) => acc + (subscriptionStatusById.get(s.id)?.monthlyEquivalent ?? s.monthly_amount),
        0
      ),
    [visibleActive, subscriptionStatusById]
  );

  const yearlyProjection = useMemo(
    () =>
      visibleActive.reduce(
        (acc, s) =>
          acc + (subscriptionStatusById.get(s.id)?.annualEquivalent ?? s.monthly_amount * 12),
        0
      ),
    [visibleActive, subscriptionStatusById]
  );

  const houseMonthPaymentsStats = useMemo(() => {
    let paid = 0;
    let expected = 0;
    for (const sub of groupedLists.casa) {
      if (!sub.is_active) continue;
      const st = subscriptionStatusById.get(sub.id);
      if (!st) continue;
      expected += st.expectedPayments;
      paid += Math.min(st.paidCount, st.expectedPayments);
    }
    return { paid, expected };
  }, [groupedLists.casa, subscriptionStatusById]);

  const isFormMultiPayment = isMultiPaymentCycle(billingCycle);
  const formPaymentsPerMonth = getPaymentsPerMonth(billingCycle);
  const parsedFormAmount = parseCOPInput(monthlyAmountInput);

  const getDefaultsForTab = useCallback(
    (tab: SubscriptionsSubTab): { defaultCat: SubscriptionCategory; defaultCycle: BillingCycle } => {
      if (tab === 'casa') return { defaultCat: 'Casa', defaultCycle: 'payday' };
      if (tab === 'conectividad')
        return { defaultCat: 'Combo Celular + Internet/TV', defaultCycle: 'monthly' };
      return { defaultCat: 'Suscripciones', defaultCycle: 'monthly' };
    },
    []
  );

  const resetForm = useCallback(() => {
    const { defaultCat, defaultCycle } = getDefaultsForTab(activeSubTab);
    const restoreY = savedScrollYRef.current;
    setEditingId(null);
    setName('');
    setCategory(defaultCat);
    setMonthlyAmountInput('');
    setBillingDay('15');
    setBillingCycle(defaultCycle);
    setHasPromo(false);
    setPromoAmountInput('');
    setPromoEndDate('');
    setTrackingStartDateInput('');
    setShowForm(false);
    requestAnimationFrame(() => {
      window.scrollTo(0, restoreY);
    });
  }, [activeSubTab, getDefaultsForTab]);

  useEffect(() => {
    if (!showForm) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const focusTimer = requestAnimationFrame(() => {
      nameInputRef.current?.focus();
    });

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        resetForm();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      cancelAnimationFrame(focusTimer);
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [showForm, resetForm]);

  const openCreateForm = () => {
    savedScrollYRef.current = window.scrollY;
    const { defaultCat, defaultCycle } = getDefaultsForTab(activeSubTab);
    setEditingId(null);
    setName('');
    setCategory(defaultCat);
    setMonthlyAmountInput('');
    setBillingDay('15');
    setBillingCycle(defaultCycle);
    setHasPromo(false);
    setPromoAmountInput('');
    setPromoEndDate('');
    setTrackingStartDateInput(todayISO);
    setErrorMsg(null);
    setShowForm(true);
  };

  const openEditForm = (sub: KvSubscription) => {
    savedScrollYRef.current = window.scrollY;
    setEditingId(sub.id);
    setName(sub.name);
    setCategory(sub.category);
    setMonthlyAmountInput(String(Math.round(sub.monthly_amount)));
    setBillingDay(String(sub.billing_day));
    setBillingCycle(sub.billing_cycle);
    const activePromoConfigured = Boolean(sub.promo_amount && sub.promo_end_date);
    setHasPromo(activePromoConfigured);
    setPromoAmountInput(sub.promo_amount ? String(Math.round(sub.promo_amount)) : '');
    setPromoEndDate(sub.promo_end_date ?? '');
    setTrackingStartDateInput(trackingMetaBySubId[sub.id]?.trackingStartDate ?? '');
    setErrorMsg(null);
    setShowForm(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const amount = parseCOPInput(monthlyAmountInput);
    const day = isFormMultiPayment ? 15 : Math.min(31, Math.max(1, Number(billingDay) || 1));
    const parsedPromo = hasPromo ? parseCOPInput(promoAmountInput) : 0;

    if (!name.trim() || amount <= 0) {
      setErrorMsg('Ingresa un nombre y un monto válido en COP.');
      return;
    }

    if (hasPromo && (parsedPromo <= 0 || !promoEndDate.trim())) {
      setErrorMsg('Completa el precio promocional y la fecha límite de la promoción.');
      return;
    }

    const promoFields = hasPromo
      ? { promo_amount: parsedPromo, promo_end_date: promoEndDate.trim() }
      : { promo_amount: null, promo_end_date: null };

    setSubmitting(true);
    try {
      if (editingId) {
        await onEditSubscription(editingId, {
          name: name.trim(),
          category,
          monthly_amount: amount,
          billing_day: day,
          billing_cycle: billingCycle,
          ...promoFields,
        });
        onSetTrackingStartDate?.(editingId, trackingStartDateInput.trim() || null);
        setFeedback(`"${name.trim()}" actualizado correctamente.`);
      } else {
        const created = await onAddSubscription({
          name: name.trim(),
          category,
          monthly_amount: amount,
          billing_day: day,
          billing_cycle: billingCycle,
          is_active: true,
          ...promoFields,
        });
        if (created?.id) {
          onSetTrackingStartDate?.(created.id, trackingStartDateInput.trim() || null);
        }
        setFeedback(`"${name.trim()}" guardado correctamente.`);
      }

      const targetTab = getSubscriptionGroup(category);
      if (targetTab !== activeSubTab) {
        onSubTabChange(targetTab);
      }

      resetForm();
      setTimeout(() => setFeedback(null), 3500);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo guardar el registro.');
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
          ? `"${sub.name}" pausado (ya no se proyecta en tus compromisos del mes).`
          : `"${sub.name}" reactivado.`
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
    await onPaySubscription(sub);
  };

  const headerMeta = {
    suscripciones: {
      eyebrow: 'Servicios y Membresías Recortables',
      title: 'Suscripciones y Membresías',
      addLabel: 'Nueva suscripción',
      kpiTotalLabel: 'Total Suscripciones / mes',
      kpiThirdLabel: 'Activas',
      emptyTitle: 'Sin suscripciones registradas',
      emptyDesc:
        'Agrega tus suscripciones o membresías para saber exactamente cuánto puedes ahorrar si cancelas alguna.',
    },
    casa: {
      eyebrow: 'Obligaciones Fijas del Hogar',
      title: 'Casa y Servicios Públicos',
      addLabel: 'Nuevo aporte / servicio',
      kpiTotalLabel: 'Total Casa y Servicios / mes',
      kpiThirdLabel: 'Pagos del mes',
      emptyTitle: 'Sin aportes ni servicios del hogar',
      emptyDesc:
        'Registra aquí tu aporte a la casa y servicios públicos (agua, luz, gas, administración).',
    },
    conectividad: {
      eyebrow: 'Plan Celular, Internet y Combos',
      title: 'Telefonía, Internet y Planes',
      addLabel: 'Nuevo plan / servicio',
      kpiTotalLabel: 'Total Conectividad / mes',
      kpiThirdLabel: 'Activos',
      emptyTitle: 'Sin planes de conectividad registrados',
      emptyDesc:
        'Registra tu plan celular, internet/TV hogar o un combo todo incluido en un solo pago mensual.',
    },
  }[activeSubTab];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-purple-400">
            {headerMeta.eyebrow}
          </p>
          <h2 className="text-2xl font-bold text-white tracking-tight">{headerMeta.title}</h2>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          {notificationStatus === 'default' && onRequestNotificationPermission && (
            <button
              type="button"
              onClick={() => void onRequestNotificationPermission()}
              className="min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold bg-[#12101c] border border-purple-500/35 hover:border-purple-400 text-purple-200 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Bell className="w-3.5 h-3.5 text-purple-300 shrink-0" />
              Activar avisos
            </button>
          )}
          {notificationStatus === 'granted' && (
            <span className="min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 inline-flex items-center gap-1.5">
              <BellRing className="w-3.5 h-3.5 shrink-0" />
              Avisos activos
            </span>
          )}
          {notificationStatus === 'denied' && (
            <span
              title="Permiso bloqueado en la configuración del navegador"
              className="min-h-[44px] px-3 py-2 rounded-xl text-xs font-medium bg-rose-500/10 border border-rose-500/25 text-rose-300 inline-flex items-center gap-1.5"
            >
              <BellOff className="w-3.5 h-3.5 shrink-0" />
              Avisos bloqueados
            </span>
          )}
          {notificationStatus === 'unsupported' && (
            <span className="min-h-[44px] px-3 py-2 rounded-xl text-xs font-medium bg-[#12101c] border border-zinc-800 text-zinc-500 inline-flex items-center gap-1.5">
              <BellOff className="w-3.5 h-3.5 shrink-0" />
              Avisos no soportados
            </span>
          )}

          {onToggleHideBalances && (
            <button
              type="button"
              onClick={onToggleHideBalances}
              title={hideBalances ? 'Mostrar montos' : 'Ocultar montos'}
              aria-label={hideBalances ? 'Mostrar montos' : 'Ocultar montos'}
              className="min-h-[44px] min-w-[44px] px-2.5 rounded-xl bg-[#12101c] border border-purple-500/25 hover:border-purple-400 text-zinc-300 hover:text-purple-200 inline-flex items-center justify-center transition-colors cursor-pointer"
            >
              {hideBalances ? <EyeOff className="w-4 h-4 text-purple-300" /> : <Eye className="w-4 h-4" />}
            </button>
          )}

          <button
            type="button"
            onClick={() => (showForm ? resetForm() : openCreateForm())}
            className="neon-button min-h-[44px] px-4 py-2 rounded-xl text-sm font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            {headerMeta.addLabel}
          </button>
        </div>
      </div>

      {/* 3 Responsive Sub-tabs */}
      <div className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-[#12101c] border border-purple-500/20 max-w-2xl">
        <button
          type="button"
          onClick={() => {
            onSubTabChange('suscripciones');
            setShowForm(false);
            setErrorMsg(null);
          }}
          className={`min-h-[44px] py-2 px-2 sm:px-3 rounded-xl text-[11px] sm:text-sm font-semibold transition-colors inline-flex items-center justify-center gap-1.5 min-w-0 cursor-pointer ${
            activeSubTab === 'suscripciones'
              ? 'bg-fuchsia-600/25 text-white border border-fuchsia-500/45 shadow-sm'
              : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
          }`}
        >
          <CalendarSync className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
          <span className="truncate">
            <span className="sm:hidden">Suscrip.</span>
            <span className="hidden sm:inline">Suscripciones</span>
          </span>
          {activeCounts.suscripciones > 0 && (
            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-fuchsia-500/25 text-fuchsia-200 shrink-0">
              {activeCounts.suscripciones}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => {
            onSubTabChange('casa');
            setShowForm(false);
            setErrorMsg(null);
          }}
          className={`min-h-[44px] py-2 px-2 sm:px-3 rounded-xl text-[11px] sm:text-sm font-semibold transition-colors inline-flex items-center justify-center gap-1.5 min-w-0 cursor-pointer ${
            activeSubTab === 'casa'
              ? 'bg-purple-600/30 text-white border border-purple-500/45 shadow-sm'
              : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
          }`}
        >
          <Home className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
          <span className="truncate">
            <span className="sm:hidden">Casa</span>
            <span className="hidden sm:inline">Casa y Servicios</span>
          </span>
          {activeCounts.casa > 0 && (
            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-purple-500/25 text-purple-200 shrink-0">
              {activeCounts.casa}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => {
            onSubTabChange('conectividad');
            setShowForm(false);
            setErrorMsg(null);
          }}
          className={`min-h-[44px] py-2 px-2 sm:px-3 rounded-xl text-[11px] sm:text-sm font-semibold transition-colors inline-flex items-center justify-center gap-1.5 min-w-0 cursor-pointer ${
            activeSubTab === 'conectividad'
              ? 'bg-sky-600/25 text-white border border-sky-400/45 shadow-sm'
              : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
          }`}
        >
          <Wifi className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
          <span className="truncate">
            <span className="sm:hidden">Planes</span>
            <span className="hidden sm:inline">Telefonía e Internet</span>
          </span>
          {activeCounts.conectividad > 0 && (
            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-sky-500/25 text-sky-200 shrink-0">
              {activeCounts.conectividad}
            </span>
          )}
        </button>
      </div>

      {/* Top 3 Exclusive KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="vault-card-glow rounded-2xl p-4">
          <p className="text-xs text-purple-200 uppercase font-semibold">
            {headerMeta.kpiTotalLabel}
          </p>
          <p className="text-xl font-extrabold text-white mt-1 tabular-nums break-words">
            {formatMoney(totalMonthlyActive, hideBalances)}{' '}
            <span className="text-xs font-medium text-purple-300">/ mes</span>
          </p>
        </div>

        <div className="vault-card rounded-2xl p-4">
          <p className="text-xs text-zinc-400 uppercase font-semibold">Proyección Anual</p>
          <p className="text-xl font-bold text-purple-300 mt-1 tabular-nums break-words">
            {formatMoney(yearlyProjection, hideBalances)}
          </p>
        </div>

        <div className="vault-card rounded-2xl p-4">
          <p className="text-xs text-zinc-400 uppercase font-semibold">
            {headerMeta.kpiThirdLabel}
          </p>
          <p className="text-xl font-bold text-white mt-1 tabular-nums">
            {activeSubTab === 'casa'
              ? `${houseMonthPaymentsStats.paid} / ${houseMonthPaymentsStats.expected}`
              : `${visibleActive.length} de ${visibleList.length}`}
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

      {/* Create / Edit Modal / Bottom-Sheet */}
      {showForm && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={resetForm}
        >
          <form
            role="dialog"
            aria-modal="true"
            aria-label={editingId ? 'Editar mensualidad' : headerMeta.addLabel}
            onSubmit={handleSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-2xl max-h-[90vh] bg-[#12101c] border-t sm:border border-purple-500/40 rounded-t-2xl sm:rounded-2xl shadow-2xl flex flex-col overflow-hidden"
          >
            {/* Modal Header */}
            <div className="px-4 sm:px-5 py-3.5 border-b border-purple-500/20 flex items-center justify-between gap-2 shrink-0">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-purple-400">
                  {editingId ? 'Edición rápida' : headerMeta.eyebrow}
                </p>
                <h3 className="text-base font-bold text-white truncate">
                  {editingId ? `Editar: ${name || 'Registro'}` : headerMeta.addLabel}
                </h3>
              </div>
              <button
                type="button"
                onClick={resetForm}
                aria-label="Cerrar formulario"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-zinc-400 hover:text-white hover:bg-white/5 transition-colors cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Scrollable Body */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
              {errorMsg && (
                <div className="rounded-xl bg-rose-500/10 border border-rose-500/35 px-4 py-3 text-sm text-rose-300">
                  {errorMsg}
                </div>
              )}

              {(activeSubTab === 'conectividad' ||
                getSubscriptionGroup(category) === 'conectividad') && (
                <div className="rounded-xl bg-sky-500/10 border border-sky-400/30 px-3.5 py-2.5 text-xs text-sky-200 flex items-start gap-2">
                  <Info className="w-4 h-4 text-sky-300 shrink-0 mt-0.5" />
                  <span>
                    Si tu plan de celular ya incluye el internet y la TV de la casa en una sola
                    factura, elige <strong>Combo Celular + Internet/TV</strong> para registrarlo
                    como un único pago.
                  </span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-zinc-300">Nombre *</label>
                  <input
                    ref={nameInputRef}
                    type="text"
                    required
                    autoFocus
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={
                      activeSubTab === 'casa'
                        ? 'Ej. Aporte Casa, Luz, Agua, Gas'
                        : activeSubTab === 'conectividad'
                          ? 'Ej. Plan Claro Combo Hogar + Móvil, Movistar Fibra'
                          : 'Ej. Google AI Pro, Twitch, Crunchyroll'
                    }
                    className="vault-input w-full min-h-[44px] rounded-xl px-3.5 py-2.5"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-zinc-300">Categoría</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as SubscriptionCategory)}
                    className="vault-input w-full min-h-[44px] rounded-xl px-3.5 py-2.5"
                  >
                    <optgroup label="Casa y Servicios Públicos">
                      <option value="Casa">Casa</option>
                      <option value="Servicios Públicos">Servicios Públicos</option>
                      {category === 'Servicios' && (
                        <option value="Servicios">Servicios (anterior)</option>
                      )}
                    </optgroup>
                    <optgroup label="Telefonía, Internet y Planes">
                      <option value="Combo Celular + Internet/TV">
                        Combo Celular + Internet/TV
                      </option>
                      <option value="Plan Celular">Plan Celular</option>
                      <option value="Internet / TV Hogar">Internet / TV Hogar</option>
                      {category === 'Telefonía/Internet' && (
                        <option value="Telefonía/Internet">Telefonía/Internet (anterior)</option>
                      )}
                    </optgroup>
                    <optgroup label="Suscripciones y Membresías">
                      <option value="Suscripciones">Suscripciones</option>
                      <option value="Membresías">Membresías</option>
                      <option value="Otros">Otros</option>
                    </optgroup>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-zinc-300">Ciclo de facturación</label>
                  <select
                    value={billingCycle}
                    onChange={(e) => setBillingCycle(e.target.value as BillingCycle)}
                    className="vault-input w-full min-h-[44px] rounded-xl px-3.5 py-2.5"
                  >
                    <option value="monthly">Mensual</option>
                    <option value="yearly">Anual (prorrateado mensual)</option>
                    <option value="biweekly">Quincenal (15 y 30 / fin de mes)</option>
                    <option value="payday">Cada día de pago (sincronizado con Salario)</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-zinc-300">
                    {isFormMultiPayment ? 'Monto por pago (COP) *' : 'Monto Mensual (COP) *'}
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    required
                    value={monthlyAmountInput}
                    onChange={(e) => setMonthlyAmountInput(e.target.value)}
                    placeholder={isFormMultiPayment ? 'Ej. 300000' : 'Ej. 85000'}
                    className="vault-input w-full min-h-[44px] rounded-xl px-3.5 py-2.5"
                  />
                  {parsedFormAmount > 0 && (
                    <p className="text-[11px] text-purple-300">
                      {isFormMultiPayment
                        ? `${formatCOP(parsedFormAmount)} / pago · Equiv. ${formatCOP(parsedFormAmount * formPaymentsPerMonth)} / mes`
                        : `${formatCOP(parsedFormAmount)} / mes`}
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
                    required={!isFormMultiPayment}
                    disabled={isFormMultiPayment}
                    value={isFormMultiPayment ? '15' : billingDay}
                    onChange={(e) => setBillingDay(e.target.value)}
                    className="vault-input w-full min-h-[44px] rounded-xl px-3.5 py-2.5 disabled:opacity-45 disabled:cursor-not-allowed"
                  />
                  {isFormMultiPayment && (
                    <p className="text-[11px] text-zinc-400">
                      {billingCycle === 'payday'
                        ? 'Fechas tomadas automáticamente de tu calendario de Salario.'
                        : 'Fechas fijadas automáticamente el 15 y el 30 / último día del mes.'}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-medium text-zinc-300 inline-flex items-center gap-1">
                      <CalendarCheck2 className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                      Inicio de seguimiento (corte)
                    </label>
                    {trackingStartDateInput && (
                      <button
                        type="button"
                        onClick={() => setTrackingStartDateInput('')}
                        className="text-[10px] font-semibold text-zinc-400 hover:text-zinc-200 cursor-pointer"
                      >
                        Quitar
                      </button>
                    )}
                  </div>
                  <input
                    type="date"
                    value={trackingStartDateInput}
                    onChange={(e) => setTrackingStartDateInput(e.target.value)}
                    className="vault-input w-full min-h-[44px] rounded-xl px-3.5 py-2.5"
                  />
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    <button
                      type="button"
                      onClick={() => setTrackingStartDateInput(todayISO)}
                      className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-[#0b0a12] border border-purple-500/30 hover:border-purple-400 text-purple-200 cursor-pointer"
                    >
                      Hoy
                    </button>
                    <button
                      type="button"
                      onClick={() => setTrackingStartDateInput(firstDayOfCurrentMonthISO)}
                      className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-[#0b0a12] border border-purple-500/30 hover:border-purple-400 text-purple-200 cursor-pointer"
                    >
                      Día 1 del mes
                    </button>
                  </div>
                  <p className="text-[11px] text-zinc-500">
                    Cobros anteriores a esta fecha no se marcarán como vencidos.
                  </p>
                </div>
              </div>

              {/* Precio Promocional Temporal */}
              <div className="rounded-xl bg-[#0b0a12] border border-purple-500/20 p-4 space-y-3">
                <label className="flex items-center gap-2.5 text-sm text-zinc-200 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={hasPromo}
                    onChange={(e) => setHasPromo(e.target.checked)}
                    className="w-4 h-4 accent-purple-600"
                  />
                  Tiene precio promocional temporal
                </label>

                {hasPromo && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-zinc-300">
                        Precio promocional (COP) *
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        required={hasPromo}
                        value={promoAmountInput}
                        onChange={(e) => setPromoAmountInput(e.target.value)}
                        placeholder="Ej. 7900"
                        className="vault-input w-full min-h-[44px] rounded-xl px-3.5 py-2.5"
                      />
                      <p className="text-[11px] text-zinc-400">
                        {promoAmountInput
                          ? `${formatCOP(parseCOPInput(promoAmountInput))} mientras dure la promo. `
                          : ''}
                        El campo superior guarda el precio normal completo al terminar.
                      </p>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-zinc-300">
                        Válido hasta (fecha) *
                      </label>
                      <input
                        type="date"
                        required={hasPromo}
                        value={promoEndDate}
                        onChange={(e) => setPromoEndDate(e.target.value)}
                        className="vault-input w-full min-h-[44px] rounded-xl px-3.5 py-2.5"
                      />
                      <div className="flex flex-wrap gap-1.5 pt-0.5">
                        {[3, 6, 12].map((months) => (
                          <button
                            key={months}
                            type="button"
                            onClick={() => setPromoEndDate(addMonthsToTodayISO(months))}
                            className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-[#12101c] border border-purple-500/30 hover:border-purple-400 text-purple-200 cursor-pointer"
                          >
                            +{months} meses
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Modal Sticky Footer */}
            <div className="px-4 sm:px-5 py-3.5 border-t border-purple-500/20 bg-[#0b0a12]/90 flex justify-end gap-2 shrink-0 pb-[calc(0.875rem+env(safe-area-inset-bottom))] sm:pb-3.5">
              <button
                type="button"
                onClick={resetForm}
                className="min-h-[44px] px-4 py-2 rounded-xl text-sm text-zinc-400 hover:text-white transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="neon-button min-h-[44px] px-5 py-2 rounded-xl text-sm font-semibold text-white disabled:opacity-50 cursor-pointer"
              >
                {submitting ? 'Guardando...' : editingId ? 'Guardar Cambios' : 'Guardar'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* List */}
      {visibleList.length === 0 ? (
        <div className="vault-card rounded-2xl p-10 text-center space-y-2">
          {activeSubTab === 'casa' ? (
            <Home className="w-8 h-8 text-purple-400 mx-auto opacity-80" />
          ) : activeSubTab === 'conectividad' ? (
            <Wifi className="w-8 h-8 text-sky-400 mx-auto opacity-80" />
          ) : (
            <CalendarSync className="w-8 h-8 text-fuchsia-400 mx-auto opacity-80" />
          )}
          <p className="text-base font-semibold text-white">{headerMeta.emptyTitle}</p>
          <p className="text-sm text-zinc-400">{headerMeta.emptyDesc}</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {visibleList.map((sub) => {
            const status = subscriptionStatusById.get(sub.id);
            if (!status) return null;
            const {
              paidCount,
              expectedPayments,
              isFullyPaid,
              isManuallyMarkedPaid,
              trackingStartDate,
              effectiveAmount,
              monthlyEquivalent,
              annualEquivalent,
              daysUntil,
              nextDateISO,
              scheduleLabel,
              promoActive,
              promoDaysRemaining,
              promoEndingSoon,
              promoEndMonthLabel,
            } = status;
            const isMulti = isMultiPaymentCycle(sub.billing_cycle);
            const group = getSubscriptionGroup(sub.category);
            const isPayingThis = Boolean(payingKeys[`${group}:${sub.id}`]);
            const isBeingEdited = showForm && editingId === sub.id;

            const countdownLabel =
              daysUntil === 0
                ? 'Cobra hoy'
                : daysUntil === 1
                  ? 'Cobra mañana'
                  : `Faltan ${daysUntil} días`;

            const countdownUrgent = sub.is_active && daysUntil <= 5;
            const isCombo = sub.category === 'Combo Celular + Internet/TV';
            const isExpanded = Boolean(expandedSubIds[sub.id]);
            const subHistory = subTransactionsById.get(sub.id) ?? [];

            return (
              <article
                key={sub.id}
                className={`vault-card rounded-2xl p-5 flex flex-col justify-between gap-4 transition-colors ${
                  sub.is_active ? 'opacity-100' : 'opacity-65'
                } ${isExpanded ? 'border-purple-500/50' : ''}`}
              >
                <div className="space-y-3">
                  {/* Top Row */}
                  <div className="flex items-start justify-between gap-3">
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => toggleExpandSub(sub.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          toggleExpandSub(sub.id);
                        }
                      }}
                      className="space-y-1.5 min-w-0 flex-1 cursor-pointer focus:outline-none"
                    >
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
                        {sub.is_active && paidCount > 0 && (
                          <span
                            className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${
                              isFullyPaid
                                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                            }`}
                          >
                            {expectedPayments > 1
                              ? `Pagado ${paidCount} / ${expectedPayments} este mes`
                              : isManuallyMarkedPaid
                                ? 'Pagada este mes · marcada'
                                : 'Pagada este mes'}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2 flex-wrap text-xs">
                        {isCombo ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md border font-semibold bg-sky-500/15 border-sky-400/45 text-sky-200">
                            <Smartphone className="w-3 h-3 text-sky-300" />
                            <Wifi className="w-3 h-3 text-purple-300" />
                            Combo Celular + Internet/TV
                          </span>
                        ) : (
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border font-medium ${
                              group === 'casa'
                                ? 'bg-purple-600/25 border-purple-400/50 text-purple-200'
                                : group === 'conectividad'
                                  ? 'bg-sky-500/15 border-sky-400/35 text-sky-200'
                                  : 'bg-zinc-900 border-zinc-800 text-zinc-300'
                            }`}
                          >
                            {group === 'casa' && <Home className="w-3 h-3 text-purple-300" />}
                            {group === 'conectividad' && <Wifi className="w-3 h-3 text-sky-300" />}
                            {sub.category}
                          </span>
                        )}

                        <span className="text-zinc-400">
                          Ciclo:{' '}
                          <strong className="text-zinc-200">
                            {getBillingCycleLabel(sub.billing_cycle)}
                          </strong>
                        </span>
                      </div>

                      {promoActive && (
                        <div
                          className={`inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-lg border ${
                            promoEndingSoon
                              ? 'bg-amber-500/15 border-amber-400/45 text-amber-200'
                              : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                          }`}
                        >
                          <Tag className="w-3 h-3 shrink-0" />
                          <span>
                            Promo hasta {promoEndMonthLabel} · Luego{' '}
                            {formatMoney(sub.monthly_amount, hideBalances, false)}
                            {promoEndingSoon ? ` (${promoDaysRemaining}d)` : ''}
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Action Icons */}
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openEditForm(sub);
                        }}
                        title="Editar"
                        aria-label={`Editar ${sub.name}`}
                        className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl transition-all active:scale-95 cursor-pointer ${
                          isBeingEdited
                            ? 'bg-purple-600/30 text-purple-200 ring-2 ring-purple-400/70'
                            : 'text-zinc-400 hover:text-purple-300 hover:bg-purple-500/15 active:bg-purple-500/25'
                        }`}
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        disabled={togglingId === sub.id}
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleToggle(sub);
                        }}
                        title={sub.is_active ? 'Pausar' : 'Reactivar'}
                        className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-zinc-400 hover:text-amber-300 hover:bg-amber-500/10 transition-colors disabled:opacity-40 cursor-pointer"
                      >
                        {sub.is_active ? (
                          <PauseCircle className="w-4 h-4" />
                        ) : (
                          <PlayCircle className="w-4 h-4 text-emerald-400" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void onDeleteSubscription(sub.id);
                        }}
                        title="Eliminar"
                        className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Amount + Billing Countdown */}
                  <div className="grid grid-cols-2 gap-3 rounded-xl bg-[#0b0a12] border border-purple-500/15 p-3">
                    <div>
                      <p className="text-[11px] text-zinc-500">
                        {isMulti ? 'Monto por pago' : 'Cobro Mensual'}
                      </p>
                      <p className="text-sm font-bold text-purple-300 tabular-nums">
                        {formatMoney(effectiveAmount, hideBalances)}
                        {isMulti && (
                          <span className="text-[11px] font-medium text-zinc-400"> / pago</span>
                        )}
                      </p>
                      {isMulti && (
                        <p className="text-[11px] text-zinc-400 mt-0.5 tabular-nums">
                          {formatMoney(monthlyEquivalent, hideBalances, false)} / mes
                        </p>
                      )}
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
                      {sub.is_active && (
                        <p className="text-[11px] text-zinc-500 mt-0.5">
                          {formatShortDate(nextDateISO)}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 text-xs text-zinc-400 flex-wrap">
                    <span className="inline-flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                      <strong className="text-zinc-200">{scheduleLabel}</strong>
                    </span>
                    <span className="tabular-nums">
                      Al año:{' '}
                      <strong className="text-zinc-300">
                        {formatMoney(annualEquivalent, hideBalances, false)}
                      </strong>
                    </span>
                  </div>

                  {trackingStartDate && (
                    <p className="text-[11px] text-zinc-500 inline-flex items-center gap-1.5">
                      <CalendarCheck2 className="w-3 h-3 text-purple-400 shrink-0" />
                      Seguimiento desde{' '}
                      <span className="text-zinc-300 font-medium">
                        {formatShortDate(trackingStartDate)}
                      </span>
                    </p>
                  )}

                  {/* Botón desplegable de Historial de Fechas de Pago */}
                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    onClick={() => toggleExpandSub(sub.id)}
                    className="min-h-[44px] w-full px-3 py-2 rounded-xl bg-[#0b0a12] border border-purple-500/20 hover:border-purple-400/50 text-xs font-semibold text-zinc-200 flex items-center justify-between gap-2 transition-colors cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
                      <History className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                      <span className="truncate">
                        {isExpanded ? 'Ocultar historial de pagos' : 'Ver historial de pagos'}
                      </span>
                    </span>
                    <span className="inline-flex items-center gap-1 text-[11px] text-purple-300 shrink-0">
                      {subHistory.length}
                      {isExpanded ? (
                        <ChevronUp className="w-4 h-4" />
                      ) : (
                        <ChevronDown className="w-4 h-4" />
                      )}
                    </span>
                  </button>

                  {/* Panel desplegable: Cuadros de Fechas de Pago (sin cuotas fijas) */}
                  {isExpanded && (
                    <div className="rounded-xl bg-[#0b0a12] border border-purple-500/25 p-3 space-y-2.5">
                      <div className="flex items-center justify-between gap-2 flex-wrap text-xs">
                        <span className="font-semibold text-zinc-200">
                          Fechas pagadas registradas
                        </span>
                        <span className="text-[11px] text-zinc-400">
                          {subHistory.length}{' '}
                          {subHistory.length === 1 ? 'pago' : 'pagos'} en historial
                        </span>
                      </div>

                      {subHistory.length === 0 ? (
                        <p className="text-xs text-zinc-500 py-2 text-center">
                          Aún no hay pagos registrados en el historial.
                        </p>
                      ) : (
                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 max-h-56 overflow-y-auto pr-0.5">
                          {subHistory.map((tx) => (
                            <div
                              key={tx.id}
                              className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-2.5 flex flex-col justify-between gap-1 min-w-0"
                            >
                              <div className="flex items-center justify-between gap-1">
                                <span className="text-xs font-bold text-emerald-100 truncate">
                                  {formatDayMonthShort(tx.date, currentYear)}
                                </span>
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                              </div>
                              <p className="text-[11px] font-medium text-emerald-300 tabular-nums truncate">
                                {formatMoney(tx.amount, hideBalances, false)}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Action Buttons */}
                {sub.is_active ? (
                  <div className="space-y-2">
                    <button
                      type="button"
                      disabled={isPayingThis}
                      onClick={(e) => {
                        e.stopPropagation();
                        void handlePay(sub);
                      }}
                      className="neon-button min-h-[44px] w-full py-2.5 rounded-xl text-sm font-semibold text-white disabled:opacity-45 cursor-pointer"
                    >
                      {isPayingThis
                        ? 'Registrando pago...'
                        : isMulti
                          ? `Registrar Pago (${formatMoney(effectiveAmount, hideBalances, false)})`
                          : promoActive
                            ? `Registrar Pago Promo (${formatMoney(effectiveAmount, hideBalances, false)})`
                            : 'Registrar Pago del Mes'}
                    </button>

                    {!isFullyPaid && onMarkPaidThisMonth && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onMarkPaidThisMonth(sub);
                          setFeedback(`"${sub.name}" marcada como pagada este mes sin duplicar gasto.`);
                          setTimeout(() => setFeedback(null), 3500);
                        }}
                        className="min-h-[44px] w-full px-3 py-2 rounded-xl text-xs font-semibold border border-emerald-500/35 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-200 inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <CheckCheck className="w-3.5 h-3.5 shrink-0" />
                        Marcar como pagada este mes
                      </button>
                    )}

                    {isManuallyMarkedPaid && onUnmarkPaidThisMonth && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onUnmarkPaidThisMonth(sub.id);
                          setFeedback(`Marca manual retirada en "${sub.name}".`);
                          setTimeout(() => setFeedback(null), 3500);
                        }}
                        className="min-h-[44px] w-full px-3 py-2 rounded-xl text-xs font-medium border border-zinc-700/80 bg-[#0b0a12] hover:border-purple-400/50 text-zinc-300 hover:text-white inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                        Desmarcar pagada este mes
                      </button>
                    )}
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={togglingId === sub.id}
                    onClick={() => void handleToggle(sub)}
                    className="min-h-[44px] w-full py-2.5 rounded-xl text-sm font-semibold border border-purple-500/35 bg-purple-500/10 hover:bg-purple-500/20 text-purple-200 transition-colors cursor-pointer"
                  >
                    Reactivar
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
