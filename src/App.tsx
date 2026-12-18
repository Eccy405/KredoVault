import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import type { Session } from '@supabase/supabase-js';
import {
  ArrowLeftRight,
  Banknote,
  Bell,
  CalendarSync,
  CreditCard,
  Download,
  Eye,
  EyeOff,
  LayoutDashboard,
  LogOut,
  Pencil,
  PiggyBank,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { AuthView } from './components/AuthView';
import { DashboardView } from './components/DashboardView';
import { DebtsView } from './components/DebtsView';
import { SalaryView } from './components/SalaryView';
import { SavingsAndGoalsView } from './components/SavingsAndGoalsView';
import { SubscriptionAlertsDrawer } from './components/SubscriptionAlertsDrawer';
import { SubscriptionsView } from './components/SubscriptionsView';
import { ToastBanner } from './components/ToastBanner';
import { TransactionsView } from './components/TransactionsView';
import { useKredoData } from './hooks/useKredoData';
import { usePwaInstall } from './hooks/usePwaInstall';
import { useSubscriptionAlerts } from './hooks/useSubscriptionAlerts';
import type { DebtPaymentOptions } from './lib/debtInterest';
import {
  formatCOP,
  getCurrentMonthKey,
  readPrivacyBalancesPreference,
  savePrivacyBalancesPreference,
} from './lib/format';
import { buildUrlForTab, parseCurrentRoute } from './lib/routes';
import { supabase } from './lib/supabase';
import type {
  ActiveTab,
  DebtsSubTab,
  KvDebt,
  KvSubscription,
  NavigateOptions,
  SubscriptionsSubTab,
  ToastMessage,
  ToastVariant,
  TransactionFilterOptions,
} from './types/database';

const NAV_ITEMS: Array<{
  id: ActiveTab;
  label: string;
  shortLabel: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'dashboard', label: 'Dashboard', shortLabel: 'Inicio', icon: LayoutDashboard },
  { id: 'debts', label: 'Deudas y Cuotas', shortLabel: 'Deudas', icon: CreditCard },
  { id: 'subscriptions', label: 'Mensualidades', shortLabel: 'Mensual', icon: CalendarSync },
  { id: 'salary', label: 'Salario', shortLabel: 'Salario', icon: Banknote },
  { id: 'transactions', label: 'Movimientos', shortLabel: 'Movim.', icon: ArrowLeftRight },
  { id: 'savings', label: 'Ahorros y Metas', shortLabel: 'Ahorros', icon: PiggyBank },
];

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<ActiveTab>(() => parseCurrentRoute().tab);
  const [debtsSubTab, setDebtsSubTab] = useState<DebtsSubTab>(
    () => parseCurrentRoute().debtsSubTab
  );
  const [subscriptionsSubTab, setSubscriptionsSubTab] = useState<SubscriptionsSubTab>(
    () => parseCurrentRoute().subscriptionsSubTab
  );
  const [selectedMonth, setSelectedMonth] = useState(getCurrentMonthKey());
  const [txFilter, setTxFilter] = useState<TransactionFilterOptions | null>(
    () => parseCurrentRoute().txFilter
  );
  const [editingUsername, setEditingUsername] = useState(false);
  const [usernameDraft, setUsernameDraft] = useState('');
  const [savingUsername, setSavingUsername] = useState(false);
  const [usernameError, setUsernameError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [hideBalances, setHideBalances] = useState<boolean>(() =>
    readPrivacyBalancesPreference()
  );
  const toastTimerRef = useRef<number | null>(null);
  const { canInstall, promptInstall } = usePwaInstall();

  const toggleHideBalances = useCallback(() => {
    setHideBalances((prev) => {
      const next = !prev;
      savePrivacyBalancesPreference(next);
      return next;
    });
  }, []);

  const showToast = useCallback((text: string, variant: ToastVariant = 'success') => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast({ id: Date.now(), text, variant });
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 4200);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  // Normaliza '/' o rutas desconocidas a '/dashboard' sin agregar entrada extra al historial
  // y sincroniza el estado al usar los botones Atrás/Adelante del navegador (popstate).
  useEffect(() => {
    const initial = parseCurrentRoute();
    if (initial.needsCanonicalReplace) {
      window.history.replaceState(
        {
          tab: initial.tab,
          txFilter: initial.txFilter,
          debtsSubTab: initial.debtsSubTab,
          subscriptionsSubTab: initial.subscriptionsSubTab,
        },
        '',
        buildUrlForTab(initial.tab, {
          ...(initial.txFilter ?? {}),
          debtsSubTab: initial.debtsSubTab,
          subscriptionsSubTab: initial.subscriptionsSubTab,
        })
      );
    }

    const handlePopState = () => {
      const next = parseCurrentRoute();
      setActiveTab(next.tab);
      setDebtsSubTab(next.debtsSubTab);
      setSubscriptionsSubTab(next.subscriptionsSubTab);
      setTxFilter(
        next.txFilter ?? (next.tab === 'transactions' ? { type: 'all', category: 'all' } : null)
      );
    };

    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, []);

  useEffect(() => {
    if (!supabase) {
      setAuthLoading(false);
      return;
    }

    let mounted = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      setSession(data.session);
      setAuthLoading(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
    });

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  const handleNavigate = useCallback(
    (tab: ActiveTab, options?: NavigateOptions) => {
      const nextFilter: TransactionFilterOptions | null =
        tab === 'transactions'
          ? {
              type: options?.type ?? 'all',
              category: options?.category ?? 'all',
            }
          : null;
      const nextDebtsSubTab: DebtsSubTab =
        tab === 'debts' ? (options?.debtsSubTab ?? 'debo') : 'debo';
      const nextSubsSubTab: SubscriptionsSubTab =
        tab === 'subscriptions' ? (options?.subscriptionsSubTab ?? 'suscripciones') : 'suscripciones';

      const targetUrl = buildUrlForTab(tab, {
        ...(nextFilter ?? {}),
        debtsSubTab: nextDebtsSubTab,
        subscriptionsSubTab: tab === 'subscriptions' ? nextSubsSubTab : undefined,
      });
      const currentUrl = `${window.location.pathname}${window.location.search}`;

      if (currentUrl !== targetUrl) {
        window.history.pushState(
          {
            tab,
            txFilter: nextFilter,
            debtsSubTab: nextDebtsSubTab,
            subscriptionsSubTab: nextSubsSubTab,
          },
          '',
          targetUrl
        );
      }

      if (tab === 'transactions') {
        setTxFilter(nextFilter);
      } else {
        setTxFilter(null);
      }
      if (tab === 'debts') {
        setDebtsSubTab(nextDebtsSubTab);
      }
      if (tab === 'subscriptions') {
        setSubscriptionsSubTab(nextSubsSubTab);
      }
      setActiveTab(tab);
    },
    []
  );

  const userId = session?.user.id ?? null;
  const userEmail = session?.user.email ?? '';
  const metadataUsername =
    typeof session?.user.user_metadata?.username === 'string'
      ? session.user.user_metadata.username.trim()
      : '';
  const displayUsername = metadataUsername || userEmail.split('@')[0] || 'Usuario';
  const avatarInitial = displayUsername.charAt(0).toUpperCase();

  const openUsernameModal = () => {
    setUsernameDraft(displayUsername);
    setUsernameError(null);
    setEditingUsername(true);
  };

  const handleSaveUsername = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = usernameDraft.trim();
    if (!trimmed) {
      setUsernameError('Ingresa un nombre de usuario válido.');
      return;
    }
    if (!supabase) return;

    setSavingUsername(true);
    setUsernameError(null);
    try {
      const { data, error: updateError } = await supabase.auth.updateUser({
        data: { username: trimmed },
      });
      if (updateError) throw updateError;
      if (data.user) {
        setSession((prev) => (prev ? { ...prev, user: data.user } : prev));
      }
      setEditingUsername(false);
    } catch (err) {
      setUsernameError(
        err instanceof Error ? err.message : 'No se pudo actualizar el nombre de usuario.'
      );
    } finally {
      setSavingUsername(false);
    }
  };

  const {
    transactions,
    debts,
    loansGiven,
    subscriptions,
    savingsGoals,
    salaryConfig,
    metrics,
    periodPaymentSummary,
    payingKeys,
    pendingLocalSyncCount,
    loading,
    error,
    refresh,
    updateInitialBalance,
    adjustGeneralSavings,
    addTransaction,
    editTransaction,
    updateTransactionCategory,
    removeTransaction,
    addDebt,
    editDebt,
    removeDebt,
    payDebtInstallment,
    addLoanGiven,
    recordLoanRepayment,
    removeLoanGiven,
    addSubscription,
    editSubscription,
    toggleSubscriptionActive,
    removeSubscription,
    paySubscription,
    subscriptionTracking,
    markSubscriptionPaidForMonth,
    unmarkSubscriptionPaidForMonth,
    setSubscriptionTrackingStartDate,
    setAppTrackingStartDate,
    saveSalaryConfig,
    registerSalaryPayment,
    addSavingsGoal,
    removeSavingsGoal,
    contributeToGoal,
  } = useKredoData({
    userId,
    selectedMonth,
    onLocalSyncSuccess: (syncedCount) => {
      showToast(
        `Sincronización completada: ${syncedCount} ${syncedCount === 1 ? 'deuda local actualizada' : 'deudas locales actualizadas'} en Supabase.`,
        'success'
      );
    },
  });

  const {
    alerts: subscriptionAlerts,
    urgentCount: urgentAlertsCount,
    totalAlertsCount,
    notificationStatus,
    requestNotificationPermission,
  } = useSubscriptionAlerts({
    subscriptions,
    subscriptionStatusById: periodPaymentSummary.subscriptionStatusById,
    salaryConfig,
    selectedMonth,
  });

  const handleQuickPayDebtWithToast = useCallback(
    async (
      debt: KvDebt,
      customAmount?: number,
      customDate?: string,
      customDescription?: string,
      extraOptions?: Pick<DebtPaymentOptions, 'isCapitalAbono' | 'applyInterestToAbono'>
    ) => {
      try {
        const res = await payDebtInstallment(
          debt,
          customAmount,
          customDate,
          customDescription,
          extraOptions
        );
        if (res) {
          showToast(`Pago registrado: ${debt.name} (${formatCOP(res.amount)})`, 'success');
        }
        return res;
      } catch (err) {
        const detail = err instanceof Error ? err.message : 'Error de red o permisos RLS';
        showToast(`No se pudo pagar ${debt.name}. Cambio revertido: ${detail}`, 'error');
        return undefined;
      }
    },
    [payDebtInstallment, showToast]
  );

  const handleQuickPaySubWithToast = useCallback(
    async (sub: KvSubscription) => {
      try {
        const res = await paySubscription(sub);
        if (res) {
          showToast(`Pago registrado: ${sub.name} (${formatCOP(res.amount)})`, 'success');
        }
      } catch (err) {
        const detail = err instanceof Error ? err.message : 'Error de red o permisos RLS';
        showToast(`No se pudo pagar ${sub.name}. Cambio revertido: ${detail}`, 'error');
      }
    },
    [paySubscription, showToast]
  );

  const handleMarkSubPaidWithToast = useCallback(
    (sub: KvSubscription) => {
      markSubscriptionPaidForMonth(sub, selectedMonth);
      showToast(`"${sub.name}" marcada como pagada este mes (sin duplicar gasto).`, 'success');
    },
    [markSubscriptionPaidForMonth, selectedMonth, showToast]
  );

  const handleSignOut = async () => {
    if (supabase) {
      await supabase.auth.signOut();
    }
  };

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#09090b] flex items-center justify-center text-zinc-400 text-sm">
        <div className="flex items-center gap-2.5">
          <RefreshCw className="w-4 h-4 animate-spin text-purple-400" />
          Cargando EccyPlan...
        </div>
      </div>
    );
  }

  if (!userId) {
    return <AuthView />;
  }

  return (
    <div className="min-h-screen bg-[#09090b] text-zinc-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-[#12101c] border-r border-purple-500/15 px-4 py-5">
        <div className="flex-1 min-h-0 overflow-y-auto space-y-6 pr-0.5">
          {/* Logo */}
          <div className="flex items-center gap-3 px-2">
            <div className="w-10 h-10 rounded-xl bg-purple-600/20 border border-purple-500/40 flex items-center justify-center shadow-[0_0_20px_rgba(147,51,234,0.35)] shrink-0">
              <ShieldCheck className="w-5 h-5 text-purple-400" />
            </div>
            <div className="min-w-0">
              <h1 className="text-lg font-extrabold tracking-tight text-white leading-none">
                Eccy<span className="text-purple-400">Plan</span>
              </h1>
              <p className="text-[11px] text-zinc-400 mt-0.5 truncate">Organizador Personal</p>
            </div>
          </div>

          {/* Nav Links */}
          <nav className="space-y-1.5">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavigate(item.id)}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-purple-600/25 text-white border border-purple-500/40 shadow-[0_0_16px_-6px_rgba(168,85,247,0.7)]'
                      : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.03] border border-transparent'
                  }`}
                >
                  <Icon className={`w-4 h-4 ${isActive ? 'text-purple-300' : 'text-zinc-500'}`} />
                  {item.label}
                </button>
              );
            })}
          </nav>
        </div>

        {/* User Footer (always visible) */}
        <div className="shrink-0 space-y-2.5 pt-4 mt-3 border-t border-purple-500/15">
          {/* Account Card */}
          <div
            role="button"
            tabIndex={0}
            onClick={openUsernameModal}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                openUsernameModal();
              }
            }}
            title="Editar nombre de usuario"
            className="rounded-xl bg-[#0b0a12] border border-purple-500/20 hover:border-purple-400/50 p-2.5 flex items-center gap-2.5 transition-colors cursor-pointer group"
          >
            <div className="w-9 h-9 rounded-full bg-gradient-to-br from-purple-600 to-fuchsia-500 flex items-center justify-center text-sm font-extrabold text-white shrink-0 shadow-[0_0_14px_-4px_rgba(168,85,247,0.85)]">
              {avatarInitial}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold text-white truncate leading-tight">
                {displayUsername}
              </p>
              <p className="text-[11px] text-zinc-400 truncate mt-0.5">{userEmail}</p>
            </div>
            <Pencil className="w-3.5 h-3.5 text-zinc-500 group-hover:text-purple-300 shrink-0 transition-colors" />
          </div>

          {canInstall && (
            <button
              type="button"
              onClick={() => void promptInstall()}
              className="w-full min-h-[40px] flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold text-purple-200 bg-purple-600/20 hover:bg-purple-600/35 border border-purple-500/40 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-purple-300" />
              Instalar App
            </button>
          )}

          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="w-full min-h-[40px] flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-medium text-zinc-300 bg-[#0b0a12] hover:bg-rose-500/15 hover:text-rose-300 border border-zinc-800 hover:border-rose-500/30 transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Cerrar sesión
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-h-screen min-w-0 overflow-x-hidden">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 bg-[#09090b]/90 backdrop-blur-md border-b border-purple-500/15 px-3 sm:px-6 pt-[calc(0.625rem+env(safe-area-inset-top))] pb-2.5">
          <div className="max-w-6xl mx-auto flex items-center justify-between gap-2">
            {/* Mobile Brand + Compact User Badge */}
            <div className="flex items-center gap-1.5 sm:gap-2 lg:hidden min-w-0">
              <div className="hidden min-[400px]:flex w-8 h-8 rounded-lg bg-purple-600/20 border border-purple-500/40 items-center justify-center shrink-0">
                <ShieldCheck className="w-4 h-4 text-purple-400" />
              </div>
              <button
                type="button"
                onClick={openUsernameModal}
                title="Cambiar nombre de usuario"
                className="min-h-[44px] min-w-[40px] flex items-center justify-center gap-1.5 px-2 py-1 rounded-xl bg-[#12101c] border border-purple-500/25 hover:border-purple-400/50 min-w-0 max-w-[126px] cursor-pointer"
              >
                <span className="w-5 h-5 rounded-full bg-gradient-to-br from-purple-600 to-fuchsia-500 flex items-center justify-center text-[10px] font-extrabold text-white shrink-0">
                  {avatarInitial}
                </span>
                <span className="hidden min-[430px]:inline text-xs font-semibold text-zinc-100 truncate">
                  {displayUsername}
                </span>
              </button>
            </div>

            <div className="hidden lg:flex items-center gap-2 text-xs text-zinc-400">
              <span>Periodo activo:</span>
              <span className="text-purple-300 font-semibold">{selectedMonth}</span>
            </div>

            {/* Right Controls */}
            <div className="flex items-center gap-1 sm:gap-2 min-w-0">
              {canInstall && (
                <button
                  type="button"
                  onClick={() => void promptInstall()}
                  title="Instalar EccyPlan"
                  className="lg:hidden min-h-[44px] px-2 rounded-xl bg-purple-600/25 border border-purple-500/45 text-purple-200 hover:bg-purple-600/35 text-xs font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span className="hidden min-[460px]:inline">Instalar</span>
                </button>
              )}

              <input
                type="month"
                aria-label="Seleccionar mes"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="vault-input rounded-xl px-1.5 sm:px-2.5 py-1.5 text-xs sm:text-sm w-[104px] min-[400px]:w-[126px] sm:w-auto"
              />

              <button
                type="button"
                onClick={toggleHideBalances}
                title={hideBalances ? 'Mostrar saldos' : 'Ocultar saldos'}
                aria-label={hideBalances ? 'Mostrar saldos' : 'Ocultar saldos'}
                aria-pressed={hideBalances}
                className={`min-h-[44px] min-w-[38px] sm:min-w-[44px] flex items-center justify-center rounded-xl border transition-colors shrink-0 cursor-pointer ${
                  hideBalances
                    ? 'bg-purple-600/25 border-purple-400/50 text-purple-200'
                    : 'bg-[#12101c] border-purple-500/20 hover:border-purple-400/50 text-zinc-300 hover:text-purple-200'
                }`}
              >
                {hideBalances ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>

              <button
                type="button"
                onClick={() => setAlertsOpen(true)}
                title="Avisos de mensualidades pendientes"
                aria-label="Abrir avisos de mensualidades"
                className="relative min-h-[44px] min-w-[38px] sm:min-w-[44px] flex items-center justify-center rounded-xl bg-[#12101c] border border-purple-500/20 hover:border-purple-400/50 text-zinc-300 hover:text-purple-200 transition-colors shrink-0 cursor-pointer"
              >
                <Bell className={`w-4 h-4 ${urgentAlertsCount > 0 ? 'text-amber-300' : ''}`} />
                {totalAlertsCount > 0 && (
                  <span
                    className={`absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold flex items-center justify-center border border-[#09090b] ${
                      urgentAlertsCount > 0
                        ? 'bg-rose-500 text-white'
                        : 'bg-purple-600 text-white'
                    }`}
                  >
                    {totalAlertsCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => void refresh()}
                title={
                  pendingLocalSyncCount > 0
                    ? `Sincronizar con Supabase (${pendingLocalSyncCount} pendiente(s) · auto-sync 19 dic 00:00)`
                    : 'Sincronizar con Supabase'
                }
                aria-label="Sincronizar con Supabase"
                className="relative min-h-[44px] min-w-[38px] sm:min-w-[44px] flex items-center justify-center rounded-xl bg-[#12101c] border border-purple-500/20 text-zinc-400 hover:text-purple-300 transition-colors shrink-0 cursor-pointer"
              >
                <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-purple-400' : ''}`} />
                {pendingLocalSyncCount > 0 && !loading && (
                  <span
                    className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-purple-400 ring-2 ring-[#12101c]"
                    aria-hidden="true"
                  />
                )}
              </button>

              <button
                type="button"
                onClick={() => void handleSignOut()}
                title="Cerrar sesión"
                className="lg:hidden min-h-[44px] min-w-[38px] sm:min-w-[44px] flex items-center justify-center rounded-xl bg-[#12101c] border border-purple-500/20 text-zinc-400 hover:text-rose-300 transition-colors shrink-0 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>
        </header>

        {/* Main View */}
        <main className="flex-1 px-3.5 sm:px-6 py-5 sm:py-6 pb-[calc(5.5rem+env(safe-area-inset-bottom))] lg:pb-10">
          <div className="max-w-6xl mx-auto space-y-5">
            {error && (
              <div className="rounded-xl bg-rose-500/10 border border-rose-500/35 px-4 py-3 text-sm text-rose-300">
                <strong>Error de Supabase:</strong> {error}
              </div>
            )}

            {activeTab === 'dashboard' && (
              <DashboardView
                metrics={metrics}
                periodPaymentSummary={periodPaymentSummary}
                payingKeys={payingKeys}
                debts={debts}
                transactions={transactions}
                subscriptions={subscriptions}
                savingsGoals={savingsGoals}
                salaryConfig={salaryConfig}
                hideBalances={hideBalances}
                onToggleHideBalances={toggleHideBalances}
                onNavigate={handleNavigate}
                onUpdateInitialBalance={updateInitialBalance}
                onQuickPayDebt={handleQuickPayDebtWithToast}
                onQuickPaySubscription={handleQuickPaySubWithToast}
              />
            )}

            {activeTab === 'debts' && (
              <DebtsView
                debts={debts}
                loansGiven={loansGiven}
                transactions={transactions}
                salaryConfig={salaryConfig}
                debtStatusById={periodPaymentSummary.debtStatusById}
                payingKeys={payingKeys}
                selectedMonth={selectedMonth}
                activeSubTab={debtsSubTab}
                hideBalances={hideBalances}
                onToggleHideBalances={toggleHideBalances}
                onSubTabChange={(subTab) => handleNavigate('debts', { debtsSubTab: subTab })}
                onAddDebt={addDebt}
                onEditDebt={editDebt}
                onPayInstallment={handleQuickPayDebtWithToast}
                onEditTransaction={editTransaction}
                onDeleteDebt={removeDebt}
                onAddLoanGiven={addLoanGiven}
                onRecordLoanRepayment={recordLoanRepayment}
                onDeleteLoanGiven={removeLoanGiven}
              />
            )}

            {activeTab === 'subscriptions' && (
              <SubscriptionsView
                subscriptions={subscriptions}
                transactions={transactions}
                subscriptionStatusById={periodPaymentSummary.subscriptionStatusById}
                payingKeys={payingKeys}
                activeSubTab={subscriptionsSubTab}
                hideBalances={hideBalances}
                onToggleHideBalances={toggleHideBalances}
                trackingMetaBySubId={subscriptionTracking.bySubId}
                notificationStatus={notificationStatus}
                onRequestNotificationPermission={requestNotificationPermission}
                onSubTabChange={(subTab) =>
                  handleNavigate('subscriptions', { subscriptionsSubTab: subTab })
                }
                onAddSubscription={addSubscription}
                onEditSubscription={editSubscription}
                onToggleActive={toggleSubscriptionActive}
                onPaySubscription={handleQuickPaySubWithToast}
                onMarkPaidThisMonth={handleMarkSubPaidWithToast}
                onUnmarkPaidThisMonth={(subId) => unmarkSubscriptionPaidForMonth(subId, selectedMonth)}
                onSetTrackingStartDate={setSubscriptionTrackingStartDate}
                onDeleteSubscription={removeSubscription}
              />
            )}

            {activeTab === 'salary' && (
              <SalaryView
                salaryConfig={salaryConfig}
                transactions={transactions}
                onSaveConfig={saveSalaryConfig}
                onRegisterPayment={registerSalaryPayment}
              />
            )}

            {activeTab === 'transactions' && (
              <TransactionsView
                transactions={transactions}
                debts={debts}
                subscriptions={subscriptions}
                selectedMonth={selectedMonth}
                hideBalances={hideBalances}
                onToggleHideBalances={toggleHideBalances}
                initialFilter={txFilter}
                onClearInitialFilter={() => {
                  setTxFilter(null);
                  if (window.location.pathname === '/movimientos' && window.location.search) {
                    window.history.replaceState({ tab: 'transactions', txFilter: null }, '', '/movimientos');
                  }
                }}
                onMonthChange={setSelectedMonth}
                onAddTransaction={addTransaction}
                onEditTransaction={editTransaction}
                onUpdateTransactionCategory={updateTransactionCategory}
                onDeleteTransaction={removeTransaction}
              />
            )}

            {activeTab === 'savings' && (
              <SavingsAndGoalsView
                savingsBalance={metrics.savingsBalance}
                goals={savingsGoals}
                onAdjustGeneralSavings={adjustGeneralSavings}
                onAddGoal={addSavingsGoal}
                onContributeGoal={contributeToGoal}
                onDeleteGoal={removeSavingsGoal}
              />
            )}
          </div>
        </main>
      </div>

      {/* Mobile Bottom Navigation (6 compact responsive items + safe-area) */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-[#12101c]/95 backdrop-blur-md border-t border-purple-500/20 px-1 pt-1.5 pb-[calc(0.375rem+env(safe-area-inset-bottom))]">
        <div className="grid grid-cols-6 gap-0.5 max-w-lg mx-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                className={`min-h-[48px] flex flex-col items-center justify-center py-1 px-0.5 rounded-xl text-[10px] leading-tight font-medium transition-colors min-w-0 cursor-pointer ${
                  isActive
                    ? 'text-purple-300 bg-purple-600/20'
                    : 'text-zinc-500 hover:text-zinc-300'
                }`}
              >
                <Icon className={`w-4 h-4 mb-0.5 shrink-0 ${isActive ? 'text-purple-400' : ''}`} />
                <span className="truncate w-full text-center">{item.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <ToastBanner toast={toast} onDismiss={() => setToast(null)} />

      {/* Edit Username Modal */}
      {editingUsername && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setEditingUsername(false)}
        >
          <form
            onSubmit={handleSaveUsername}
            onClick={(e) => e.stopPropagation()}
            className="vault-card w-full max-w-sm rounded-2xl p-5 space-y-4 border-purple-500/40"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-full bg-gradient-to-br from-purple-600 to-fuchsia-500 flex items-center justify-center text-sm font-extrabold text-white shrink-0">
                  {(usernameDraft.trim() || displayUsername).charAt(0).toUpperCase()}
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">Editar nombre de usuario</h3>
                  <p className="text-[11px] text-zinc-400 truncate max-w-[210px]">{userEmail}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditingUsername(false)}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-white cursor-pointer"
                aria-label="Cerrar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-300">
                Nombre de usuario / Apodo
              </label>
              <input
                type="text"
                required
                autoFocus
                maxLength={32}
                value={usernameDraft}
                onChange={(e) => setUsernameDraft(e.target.value)}
                placeholder="Ej. Black Dragon o Esteban"
                className="vault-input w-full rounded-xl px-3.5 py-2.5"
              />
            </div>

            {usernameError && (
              <p className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-xl px-3 py-2">
                {usernameError}
              </p>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setEditingUsername(false)}
                className="min-h-[44px] px-4 py-2 rounded-xl text-xs text-zinc-400 hover:text-white cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingUsername || !usernameDraft.trim()}
                className="neon-button px-5 py-2 rounded-xl text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
              >
                {savingUsername ? 'Guardando...' : 'Guardar'}
              </button>
            </div>
          </form>
        </div>
      )}
      {/* Centro de Avisos de Mensualidades */}
      <SubscriptionAlertsDrawer
        open={alertsOpen}
        alerts={subscriptionAlerts}
        payingKeys={payingKeys}
        notificationStatus={notificationStatus}
        hideBalances={hideBalances}
        appTrackingStartDate={subscriptionTracking.appTrackingStartDate ?? null}
        onChangeAppTrackingStartDate={setAppTrackingStartDate}
        onClose={() => setAlertsOpen(false)}
        onRequestPermission={requestNotificationPermission}
        onQuickPay={handleQuickPaySubWithToast}
        onMarkPaidThisMonth={handleMarkSubPaidWithToast}
        onGoToModule={(group) => handleNavigate('subscriptions', { subscriptionsSubTab: group })}
      />
    </div>
  );
}
