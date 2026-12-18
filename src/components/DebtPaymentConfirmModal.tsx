import { useEffect, useMemo, useState } from 'react';
import { Check, CreditCard, X } from 'lucide-react';
import {
  computeDebtPaymentImpact,
  getLastDebtPaymentAmount,
  type DebtPaymentOptions,
} from '../lib/debtInterest';
import { formatCOP, formatDayMonthShort, getTodayISO, parseCOPInput } from '../lib/format';
import type { KvDebt, KvTransaction } from '../types/database';

interface DebtPaymentConfirmModalProps {
  debt: KvDebt | null;
  transactions: KvTransaction[];
  isSubmitting: boolean;
  initialMode?: 'same' | 'different';
  onClose: () => void;
  onConfirm: (
    debt: KvDebt,
    customAmount?: number,
    customDate?: string,
    customDescription?: string,
    extraOptions?: Pick<DebtPaymentOptions, 'isCapitalAbono' | 'applyInterestToAbono'>
  ) => Promise<unknown>;
}

export function DebtPaymentConfirmModal({
  debt,
  transactions,
  isSubmitting,
  initialMode = 'same',
  onClose,
  onConfirm,
}: DebtPaymentConfirmModalProps) {
  const [mode, setMode] = useState<'same' | 'different'>(initialMode);
  const [customAmountInput, setCustomAmountInput] = useState('');
  const [paymentDate, setPaymentDate] = useState(getTodayISO());
  const [isCapitalAbono, setIsCapitalAbono] = useState(false);
  const [applyInterestToAbono, setApplyInterestToAbono] = useState(false);

  const lastPaymentInfo = useMemo(
    () => (debt ? getLastDebtPaymentAmount(debt, transactions) : null),
    [debt, transactions]
  );

  useEffect(() => {
    if (!debt || !lastPaymentInfo) return;
    setMode(initialMode);
    setCustomAmountInput(String(Math.round(lastPaymentInfo.amount)));
    setPaymentDate(getTodayISO());
    setIsCapitalAbono(initialMode === 'different');
    setApplyInterestToAbono(Boolean(debt.abono_applies_interest));
  }, [debt, lastPaymentInfo, initialMode]);

  const parsedCustomAmount = parseCOPInput(customAmountInput);
  const activeAmount =
    mode === 'different' ? parsedCustomAmount : (lastPaymentInfo?.amount ?? 0);

  const previewImpact = useMemo(() => {
    if (!debt || activeAmount <= 0) return null;
    return computeDebtPaymentImpact(debt, {
      customAmount: activeAmount,
      customDate: paymentDate,
      isCapitalAbono: mode === 'different' ? isCapitalAbono : false,
      applyInterestToAbono:
        mode === 'different' && isCapitalAbono ? applyInterestToAbono : false,
    });
  }, [debt, activeAmount, paymentDate, mode, isCapitalAbono, applyInterestToAbono]);

  if (!debt || !lastPaymentInfo) return null;

  const currentYear = getTodayISO().slice(0, 4);

  const handleConfirmSame = async () => {
    await onConfirm(debt, lastPaymentInfo.amount, getTodayISO());
    onClose();
  };

  const handleConfirmDifferent = async () => {
    if (parsedCustomAmount <= 0) return;
    await onConfirm(
      debt,
      parsedCustomAmount,
      paymentDate || getTodayISO(),
      undefined,
      {
        isCapitalAbono,
        applyInterestToAbono: isCapitalAbono ? applyInterestToAbono : false,
      }
    );
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Confirmar pago de ${debt.name}`}
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md bg-[#12101c] border-t sm:border border-purple-500/40 rounded-t-2xl sm:rounded-2xl shadow-2xl p-5 space-y-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-5"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-purple-600/25 border border-purple-400/40 flex items-center justify-center shrink-0">
              <CreditCard className="w-4 h-4 text-purple-300" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold text-white truncate">{debt.name}</h3>
              <p className="text-xs text-zinc-400 truncate">
                {debt.creditor} · Saldo:{' '}
                <strong className="text-zinc-200 tabular-nums">
                  {formatCOP(debt.remaining_amount, false)}
                </strong>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar confirmación"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-zinc-400 hover:text-white hover:bg-white/5 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Reference previous payment */}
        <div className="rounded-xl bg-[#0b0a12] border border-purple-500/20 px-3.5 py-2.5 text-xs text-zinc-300 flex items-center justify-between gap-2 flex-wrap">
          <span>
            {lastPaymentInfo.fromHistory ? 'Último pago:' : 'Cuota de referencia:'}{' '}
            <strong className="text-purple-200 tabular-nums">
              {formatCOP(lastPaymentInfo.amount)}
            </strong>
          </span>
          {lastPaymentInfo.lastDate && (
            <span className="text-[11px] text-zinc-500">
              {formatDayMonthShort(lastPaymentInfo.lastDate, currentYear)}
            </span>
          )}
        </div>

        {/* Question + Quick Toggle */}
        <div className="space-y-2">
          <p className="text-xs font-semibold text-white">
            ¿Esta vez pagaste un monto diferente al anterior?
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => {
                if (mode === 'same') {
                  void handleConfirmSame();
                } else {
                  setMode('same');
                }
              }}
              className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer tabular-nums ${
                mode === 'same'
                  ? 'bg-purple-600/35 border-purple-400 text-white'
                  : 'bg-[#0b0a12] border-zinc-800 text-zinc-300 hover:border-purple-500/40'
              }`}
            >
              Igual ({formatCOP(lastPaymentInfo.amount, false)})
            </button>
            <button
              type="button"
              onClick={() => setMode('different')}
              className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                mode === 'different'
                  ? 'bg-purple-600/35 border-purple-400 text-white'
                  : 'bg-[#0b0a12] border-zinc-800 text-zinc-300 hover:border-purple-500/40'
              }`}
            >
              Monto diferente
            </button>
          </div>
        </div>

        {/* Custom amount & abono options */}
        {mode === 'different' && (
          <div className="space-y-3 rounded-xl bg-[#0b0a12] border border-purple-500/25 p-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-zinc-300">
                  Monto real pagado (COP) *
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  autoFocus
                  value={customAmountInput}
                  onChange={(e) => setCustomAmountInput(e.target.value)}
                  placeholder="Ej. 150000"
                  className="vault-input w-full min-h-[44px] rounded-xl px-3 py-2 text-sm text-white"
                />
                {customAmountInput && (
                  <p className="text-[11px] text-purple-300 tabular-nums">
                    {formatCOP(parsedCustomAmount)}
                  </p>
                )}
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-medium text-zinc-300">Fecha del pago</label>
                <input
                  type="date"
                  value={paymentDate}
                  onChange={(e) => setPaymentDate(e.target.value)}
                  className="vault-input w-full min-h-[44px] rounded-xl px-3 py-2 text-sm text-white"
                />
              </div>
            </div>

            <label className="flex items-start gap-2.5 text-xs text-zinc-200 cursor-pointer pt-0.5">
              <input
                type="checkbox"
                checked={isCapitalAbono}
                onChange={(e) => setIsCapitalAbono(e.target.checked)}
                className="mt-0.5 rounded border-purple-500/40 accent-purple-500"
              />
              <span>
                <strong>Es un abono a capital</strong> (por defecto no genera intereses adicionales)
              </span>
            </label>

            {isCapitalAbono && (
              <label className="flex items-start gap-2.5 text-xs text-amber-200/90 bg-amber-500/10 border border-amber-500/25 rounded-lg p-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={applyInterestToAbono}
                  onChange={(e) => setApplyInterestToAbono(e.target.checked)}
                  className="mt-0.5 rounded border-amber-500/40 accent-amber-500"
                />
                <span>Esta entidad sí aplica interés a este abono</span>
              </label>
            )}
          </div>
        )}

        {/* Live breakdown preview */}
        {previewImpact && (
          <div className="rounded-xl bg-[#0b0a12] border border-zinc-800/90 p-3 text-xs space-y-1">
            <div className="flex items-center justify-between text-zinc-400">
              <span>Capital aplicado:</span>
              <strong className="text-emerald-300 tabular-nums">
                {formatCOP(previewImpact.capitalApplied, false)}
              </strong>
            </div>
            <div className="flex items-center justify-between text-zinc-400">
              <span>Interés del pago:</span>
              <strong
                className={`tabular-nums ${
                  previewImpact.interestPaid > 0 ? 'text-amber-300' : 'text-zinc-300'
                }`}
              >
                {formatCOP(previewImpact.interestPaid, false)}
              </strong>
            </div>
            <div className="flex items-center justify-between text-zinc-300 pt-1 border-t border-zinc-800">
              <span>Nuevo saldo pendiente:</span>
              <strong className="text-white tabular-nums">
                {formatCOP(previewImpact.nextRemaining)}
              </strong>
            </div>
          </div>
        )}

        {/* Footer buttons */}
        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-4 py-2 rounded-xl text-xs text-zinc-400 hover:text-white cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={isSubmitting || (mode === 'different' && parsedCustomAmount <= 0)}
            onClick={() =>
              void (mode === 'same' ? handleConfirmSame() : handleConfirmDifferent())
            }
            className="neon-button min-h-[44px] px-5 py-2 rounded-xl text-xs font-semibold text-white inline-flex items-center gap-1.5 disabled:opacity-45 cursor-pointer"
          >
            <Check className="w-4 h-4" />
            {isSubmitting
              ? 'Registrando...'
              : mode === 'same'
                ? `Confirmar ${formatCOP(lastPaymentInfo.amount, false)}`
                : `Confirmar ${formatCOP(parsedCustomAmount, false)}`}
          </button>
        </div>
      </div>
    </div>
  );
}
