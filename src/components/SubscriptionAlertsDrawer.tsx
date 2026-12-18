import {
  ArrowRight,
  Bell,
  BellOff,
  BellRing,
  CalendarCheck2,
  CheckCheck,
  CheckCircle2,
  Clock,
  Home,
  Wifi,
  X,
} from 'lucide-react';
import { formatDayMonthShort, formatMoney, getTodayISO } from '../lib/format';
import type {
  NotificationPermissionStatus,
  SubscriptionAlertItem,
} from '../hooks/useSubscriptionAlerts';
import type { KvSubscription, SubscriptionGroup } from '../types/database';

interface SubscriptionAlertsDrawerProps {
  open: boolean;
  alerts: SubscriptionAlertItem[];
  payingKeys: Record<string, boolean>;
  notificationStatus: NotificationPermissionStatus;
  hideBalances?: boolean;
  appTrackingStartDate?: string | null;
  onChangeAppTrackingStartDate?: (dateISO: string | null) => void;
  onClose: () => void;
  onRequestPermission: () => Promise<NotificationPermissionStatus>;
  onQuickPay: (sub: KvSubscription) => Promise<unknown>;
  onMarkPaidThisMonth?: (sub: KvSubscription) => void;
  onGoToModule: (group: SubscriptionGroup) => void;
}

export function SubscriptionAlertsDrawer({
  open,
  alerts,
  payingKeys,
  notificationStatus,
  hideBalances = false,
  appTrackingStartDate = null,
  onChangeAppTrackingStartDate,
  onClose,
  onRequestPermission,
  onQuickPay,
  onMarkPaidThisMonth,
  onGoToModule,
}: SubscriptionAlertsDrawerProps) {
  if (!open) return null;

  const todayISO = getTodayISO();
  const currentYear = todayISO.slice(0, 4);

  const renderPermissionButton = () => {
    if (notificationStatus === 'granted') {
      return (
        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-300">
          <BellRing className="w-3.5 h-3.5 shrink-0" />
          Notificaciones activadas
        </span>
      );
    }
    if (notificationStatus === 'denied') {
      return (
        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300">
          <BellOff className="w-3.5 h-3.5 shrink-0" />
          Bloqueadas en navegador
        </span>
      );
    }
    if (notificationStatus === 'unsupported') {
      return (
        <span className="inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-1.5 rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-400">
          <BellOff className="w-3.5 h-3.5 shrink-0" />
          No soportadas aquí
        </span>
      );
    }
    return (
      <button
        type="button"
        onClick={() => void onRequestPermission()}
        className="min-h-[44px] px-3 py-1.5 rounded-xl text-xs font-semibold bg-purple-600/25 hover:bg-purple-600/40 border border-purple-400/45 text-purple-100 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
      >
        <Bell className="w-3.5 h-3.5 shrink-0" />
        Activar avisos PWA
      </button>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end sm:items-start sm:justify-end p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Centro de avisos de mensualidades"
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md max-h-[85vh] bg-[#12101c] border-t sm:border border-purple-500/35 rounded-t-2xl sm:rounded-2xl shadow-2xl flex flex-col overflow-hidden pb-[env(safe-area-inset-bottom)] sm:pb-0"
      >
        {/* Header */}
        <div className="px-4 py-3.5 border-b border-purple-500/20 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-purple-600/25 border border-purple-400/40 flex items-center justify-center shrink-0">
              <BellRing className="w-4 h-4 text-purple-300" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-white truncate">Avisos de Mensualidades</h3>
              <p className="text-[11px] text-zinc-400 truncate">
                {alerts.length === 0
                  ? 'Sin cobros próximos o vencidos'
                  : `${alerts.length} ${alerts.length === 1 ? 'cobro por atender' : 'cobros por atender'}`}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar avisos"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-zinc-400 hover:text-white hover:bg-white/5 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Permission bar */}
        <div className="px-4 py-2.5 bg-[#0b0a12]/80 border-b border-zinc-800/80 space-y-2.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-[11px] text-zinc-400">Notificaciones locales:</span>
            {renderPermissionButton()}
          </div>

          {onChangeAppTrackingStartDate && (
            <div className="pt-2 border-t border-zinc-800/70 flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1.5 text-[11px] text-zinc-400 min-w-0">
                <CalendarCheck2 className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                <span className="truncate">Inicio seguimiento app:</span>
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  type="date"
                  aria-label="Fecha de corte de seguimiento global"
                  value={appTrackingStartDate ?? ''}
                  onChange={(e) => onChangeAppTrackingStartDate(e.target.value || null)}
                  className="vault-input min-h-[36px] rounded-lg px-2 py-1 text-[11px] text-zinc-100"
                />
                {!appTrackingStartDate ? (
                  <button
                    type="button"
                    onClick={() => onChangeAppTrackingStartDate(todayISO)}
                    className="min-h-[36px] px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-purple-600/20 hover:bg-purple-600/35 border border-purple-500/35 text-purple-200 cursor-pointer"
                  >
                    Hoy
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onChangeAppTrackingStartDate(null)}
                    className="min-h-[36px] px-2 py-1 rounded-lg text-[11px] font-medium text-zinc-400 hover:text-white cursor-pointer"
                  >
                    Limpiar
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Alerts list */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {alerts.length === 0 ? (
            <div className="py-10 text-center space-y-2">
              <CheckCircle2 className="w-8 h-8 text-emerald-400 mx-auto opacity-85" />
              <p className="text-sm font-semibold text-white">Todo al día</p>
              <p className="text-xs text-zinc-400">
                No tienes mensualidades vencidas ni por vencer en los próximos 3 días.
              </p>
            </div>
          ) : (
            alerts.map((item) => {
              const isPaying = Boolean(payingKeys[item.lockKey]);
              const severityBadgeStyle =
                item.severity === 'overdue'
                  ? 'bg-rose-500/15 border-rose-400/45 text-rose-200'
                  : item.severity === 'today'
                    ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                    : item.severity === 'tomorrow'
                      ? 'bg-purple-500/20 border-purple-400/45 text-purple-200'
                      : 'bg-zinc-800/90 border-zinc-700 text-zinc-300';

              const groupBadgeStyle =
                item.group === 'casa'
                  ? 'bg-purple-600/20 border-purple-400/40 text-purple-200'
                  : item.group === 'conectividad'
                    ? 'bg-sky-500/15 border-sky-400/35 text-sky-200'
                    : 'bg-zinc-900 border-zinc-800 text-zinc-300';

              return (
                <div
                  key={item.id}
                  className="rounded-xl bg-[#0b0a12] border border-purple-500/20 p-3.5 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full border ${severityBadgeStyle}`}
                        >
                          <Clock className="w-2.5 h-2.5 shrink-0" />
                          {item.severityLabel}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-md border ${groupBadgeStyle}`}
                        >
                          {item.group === 'casa' && <Home className="w-2.5 h-2.5 shrink-0" />}
                          {item.group === 'conectividad' && (
                            <Wifi className="w-2.5 h-2.5 shrink-0" />
                          )}
                          {item.groupLabel}
                        </span>
                      </div>
                      <p className="text-sm font-bold text-white truncate">
                        {item.subscription.name}
                      </p>
                      <p className="text-[11px] text-zinc-400">
                        Fecha:{' '}
                        <strong className="text-zinc-200">
                          {formatDayMonthShort(item.dueDateISO, currentYear)}
                        </strong>
                        {item.expectedPayments > 1 && (
                          <span>
                            {' '}
                            · Pago {item.paidCount + 1}/{item.expectedPayments}
                          </span>
                        )}
                      </p>
                    </div>

                    <p className="text-sm font-extrabold text-purple-300 tabular-nums shrink-0">
                      {formatMoney(item.amount, hideBalances, false)}
                    </p>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={isPaying}
                        onClick={(e) => {
                          e.stopPropagation();
                          void onQuickPay(item.subscription);
                        }}
                        className="neon-button min-h-[44px] flex-1 px-3 py-2 rounded-xl text-xs font-semibold text-white disabled:opacity-45 cursor-pointer"
                      >
                        {isPaying ? 'Pagando...' : 'Pagar ahora'}
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onGoToModule(item.group);
                          onClose();
                        }}
                        className="min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold bg-[#12101c] border border-purple-500/30 hover:border-purple-400 text-purple-200 inline-flex items-center gap-1 transition-colors shrink-0 cursor-pointer"
                      >
                        Ver módulo
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {onMarkPaidThisMonth && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onMarkPaidThisMonth(item.subscription);
                        }}
                        className="min-h-[44px] w-full px-3 py-2 rounded-xl text-xs font-semibold bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/35 text-emerald-200 inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <CheckCheck className="w-3.5 h-3.5 shrink-0" />
                        Marcar como pagada este mes (sin duplicar gasto)
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
