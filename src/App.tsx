import { useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import {
  ArrowLeftRight,
  Cpu,
  CreditCard,
  LayoutDashboard,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { AuthView } from './components/AuthView';
import { DashboardView } from './components/DashboardView';
import { DebtsView } from './components/DebtsView';
import { HardwareVaultView } from './components/HardwareVaultView';
import { TransactionsView } from './components/TransactionsView';
import { useKredoData } from './hooks/useKredoData';
import { getCurrentMonthKey } from './lib/format';
import { isSupabaseConfigured, supabase } from './lib/supabase';
import type { ActiveTab } from './types/database';

const NAV_ITEMS: Array<{ id: ActiveTab; label: string; shortLabel: string; icon: typeof LayoutDashboard }> = [
  { id: 'dashboard', label: 'Dashboard', shortLabel: 'Inicio', icon: LayoutDashboard },
  { id: 'debts', label: 'Deudas y Cuotas', shortLabel: 'Deudas', icon: CreditCard },
  { id: 'transactions', label: 'Movimientos', shortLabel: 'Gastos', icon: ArrowLeftRight },
  { id: 'hardware', label: 'Alcancía Hardware', shortLabel: 'Hardware', icon: Cpu },
];

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [isDemo, setIsDemo] = useState(false);
  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [selectedMonth, setSelectedMonth] = useState(getCurrentMonthKey());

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
      if (nextSession) setIsDemo(false);
    });

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  const userId = session?.user.id ?? (isDemo ? 'demo-user' : null);
  const userEmail = session?.user.email ?? (isDemo ? 'Modo Demo Local' : '');

  const {
    transactions,
    debts,
    savingsGoals,
    metrics,
    loading,
    error,
    refresh,
    addTransaction,
    removeTransaction,
    addDebt,
    removeDebt,
    payDebtInstallment,
    addSavingsGoal,
    removeSavingsGoal,
    contributeToGoal,
  } = useKredoData({
    userId,
    isDemo,
    selectedMonth,
  });

  const handleSignOut = async () => {
    if (isDemo) {
      setIsDemo(false);
      return;
    }
    if (supabase) {
      await supabase.auth.signOut();
    }
  };

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#09090b] flex items-center justify-center text-zinc-400 text-sm">
        <div className="flex items-center gap-2.5">
          <RefreshCw className="w-4 h-4 animate-spin text-purple-400" />
          Cargando KredoVault...
        </div>
      </div>
    );
  }

  if (!userId) {
    return <AuthView onEnterDemo={() => setIsDemo(true)} />;
  }

  return (
    <div className="min-h-screen bg-[#09090b] text-zinc-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-[#12101c] border-r border-purple-500/15 px-4 py-6 justify-between">
        <div className="space-y-8">
          {/* Logo */}
          <div className="flex items-center gap-3 px-2">
            <div className="w-10 h-10 rounded-xl bg-purple-600/20 border border-purple-500/40 flex items-center justify-center shadow-[0_0_20px_rgba(147,51,234,0.35)]">
              <ShieldCheck className="w-5 h-5 text-purple-400" />
            </div>
            <div>
              <h1 className="text-lg font-extrabold tracking-tight text-white leading-none">
                Kredo<span className="text-purple-400">Vault</span>
              </h1>
              <p className="text-[11px] text-zinc-400 mt-0.5">Finanzas &amp; Hardware COP</p>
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
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all ${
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

        {/* User Footer */}
        <div className="space-y-3 pt-4 border-t border-purple-500/15">
          <div className="px-2">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold">
              {isDemo ? (
                <span className="inline-flex items-center gap-1 text-amber-300">
                  <Sparkles className="w-3 h-3" />
                  Modo Demo (Local)
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-emerald-400">
                  <span className="w-2 h-2 rounded-full bg-emerald-400" />
                  Supabase RLS Activo
                </span>
              )}
            </div>
            <p className="text-xs text-zinc-400 truncate mt-1">{userEmail}</p>
          </div>

          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-medium text-zinc-300 bg-[#0b0a12] hover:bg-rose-500/15 hover:text-rose-300 border border-zinc-800 hover:border-rose-500/30 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            {isDemo ? 'Salir del Demo' : 'Cerrar sesión'}
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-h-screen">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 bg-[#09090b]/85 backdrop-blur-md border-b border-purple-500/15 px-4 sm:px-6 py-3">
          <div className="max-w-6xl mx-auto flex items-center justify-between gap-3">
            {/* Mobile Brand */}
            <div className="flex items-center gap-2.5 lg:hidden">
              <div className="w-8 h-8 rounded-lg bg-purple-600/20 border border-purple-500/40 flex items-center justify-center">
                <ShieldCheck className="w-4 h-4 text-purple-400" />
              </div>
              <span className="text-base font-extrabold tracking-tight text-white">
                Kredo<span className="text-purple-400">Vault</span>
              </span>
            </div>

            <div className="hidden lg:flex items-center gap-2 text-xs text-zinc-400">
              <span>Periodo activo:</span>
              <span className="text-purple-300 font-semibold">{selectedMonth}</span>
            </div>

            {/* Right Controls */}
            <div className="flex items-center gap-2">
              <input
                type="month"
                aria-label="Seleccionar mes"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="vault-input rounded-xl px-2.5 py-1.5 text-xs sm:text-sm"
              />

              <button
                type="button"
                onClick={() => void refresh()}
                title="Sincronizar datos"
                className="p-2 rounded-xl bg-[#12101c] border border-purple-500/20 text-zinc-400 hover:text-purple-300 transition-colors"
              >
                <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-purple-400' : ''}`} />
              </button>

              <button
                type="button"
                onClick={() => void handleSignOut()}
                title={isDemo ? 'Salir del Demo' : 'Cerrar sesión'}
                className="lg:hidden p-2 rounded-xl bg-[#12101c] border border-purple-500/20 text-zinc-400 hover:text-rose-300 transition-colors"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>
        </header>

        {/* Main View */}
        <main className="flex-1 px-4 sm:px-6 py-6 pb-24 lg:pb-10">
          <div className="max-w-6xl mx-auto space-y-5">
            {isDemo && !isSupabaseConfigured && (
              <div className="rounded-xl bg-purple-500/10 border border-purple-500/30 px-4 py-2.5 text-xs text-purple-200 flex items-center justify-between gap-2 flex-wrap">
                <span>
                  Estás en <strong>Modo Demo Local</strong>. Configura tu archivo{' '}
                  <code className="text-purple-100">.env</code> y ejecuta{' '}
                  <code className="text-purple-100">supabase/schema.sql</code> para sincronizar en la nube.
                </span>
              </div>
            )}

            {error && (
              <div className="rounded-xl bg-rose-500/10 border border-rose-500/35 px-4 py-3 text-sm text-rose-300">
                <strong>Error de sincronización:</strong> {error}
              </div>
            )}

            {activeTab === 'dashboard' && (
              <DashboardView
                metrics={metrics}
                debts={debts}
                transactions={transactions}
                savingsGoals={savingsGoals}
                onNavigate={setActiveTab}
                onQuickPayDebt={async (debt) => {
                  await payDebtInstallment(debt);
                }}
              />
            )}

            {activeTab === 'debts' && (
              <DebtsView
                debts={debts}
                transactions={transactions}
                selectedMonth={selectedMonth}
                onAddDebt={addDebt}
                onPayInstallment={(debt) => payDebtInstallment(debt)}
                onDeleteDebt={removeDebt}
              />
            )}

            {activeTab === 'transactions' && (
              <TransactionsView
                transactions={transactions}
                selectedMonth={selectedMonth}
                onMonthChange={setSelectedMonth}
                onAddTransaction={addTransaction}
                onDeleteTransaction={removeTransaction}
              />
            )}

            {activeTab === 'hardware' && (
              <HardwareVaultView
                goals={savingsGoals}
                onAddGoal={addSavingsGoal}
                onContribute={contributeToGoal}
                onDeleteGoal={removeSavingsGoal}
              />
            )}
          </div>
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-[#12101c]/95 backdrop-blur-md border-t border-purple-500/20 px-2 py-1.5">
        <div className="grid grid-cols-4 gap-1 max-w-md mx-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex flex-col items-center justify-center py-1.5 rounded-xl text-[11px] font-medium transition-colors ${
                  isActive
                    ? 'text-purple-300 bg-purple-600/20'
                    : 'text-zinc-500 hover:text-zinc-300'
                }`}
              >
                <Icon className={`w-5 h-5 mb-0.5 ${isActive ? 'text-purple-400' : ''}`} />
                {item.shortLabel}
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
