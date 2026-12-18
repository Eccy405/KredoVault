import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  CreditCard,
  Eye,
  EyeOff,
  HandCoins,
  History,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  User,
  X,
} from 'lucide-react';
import {
  formatCOP,
  formatDayMonthShort,
  formatMoney,
  formatMonthLabel,
  formatShortDate,
  getTodayISO,
  parseCOPInput,
} from '../lib/format';
import {
  computeDebtProgress,
  DEBT_SCHEDULE_OPTIONS,
  generateDebtInstallmentSchedule,
  getDebtPaymentsPerMonth,
  getDebtScheduledDatesForMonth,
  getUpcomingDebtInstallmentDates,
  sanitizePaymentDays,
} from '../lib/debts';
import {
  computeDebtInterestSummary,
  splitInstallmentCapitalAndInterest,
  type DebtPaymentOptions,
} from '../lib/debtInterest';
import { DebtPaymentConfirmModal } from './DebtPaymentConfirmModal';
import { addMonthsToTodayISO, isDebtInGracePeriod } from '../lib/subscriptions';
import {
  readAllDebtInstallmentOverrides,
  saveDebtInstallmentOverride,
  type DebtInstallmentOverride,
} from '../lib/storage';
import type {
  DebtPaymentSchedule,
  DebtPeriodStatus,
  DebtsSubTab,
  KvDebt,
  KvLoanGiven,
  KvSalaryConfig,
  KvTransaction,
  NewKvDebtInput,
  NewKvLoanGivenInput,
} from '../types/database';

interface DebtsViewProps {
  debts: KvDebt[];
  loansGiven: KvLoanGiven[];
  transactions: KvTransaction[];
  salaryConfig: KvSalaryConfig | null;
  debtStatusById: Map<string, DebtPeriodStatus>;
  payingKeys: Record<string, boolean>;
  selectedMonth: string;
  activeSubTab: DebtsSubTab;
  hideBalances?: boolean;
  onToggleHideBalances?: () => void;
  onSubTabChange: (subTab: DebtsSubTab) => void;
  onAddDebt: (input: NewKvDebtInput) => Promise<unknown>;
  onEditDebt: (
    id: string,
    patch: Partial<
      Pick<
        KvDebt,
        | 'name'
        | 'creditor'
        | 'total_amount'
        | 'remaining_amount'
        | 'monthly_payment'
        | 'total_installments'
        | 'paid_installments'
        | 'due_day'
        | 'payment_schedule'
        | 'payment_days'
        | 'status'
        | 'first_payment_date'
      >
    >
  ) => Promise<unknown>;
  onPayInstallment: (
    debt: KvDebt,
    customAmount?: number,
    customDate?: string,
    customDescription?: string,
    extraOptions?: Pick<DebtPaymentOptions, 'isCapitalAbono' | 'applyInterestToAbono'>
  ) => Promise<unknown>;
  onEditTransaction: (
    id: string,
    patch: Partial<Pick<KvTransaction, 'category' | 'description' | 'amount' | 'date' | 'debt_id'>>
  ) => Promise<unknown>;
  onDeleteDebt: (id: string) => Promise<void>;
  onAddLoanGiven: (
    input: NewKvLoanGivenInput,
    deductFromCurrentBalance: boolean
  ) => Promise<unknown>;
  onRecordLoanRepayment: (
    loan: KvLoanGiven,
    amount: number,
    addToCurrentBalance: boolean
  ) => Promise<unknown>;
  onDeleteLoanGiven: (id: string) => Promise<void>;
}

export function DebtsView({
  debts,
  loansGiven,
  transactions,
  salaryConfig,
  debtStatusById,
  payingKeys,
  selectedMonth,
  activeSubTab,
  hideBalances = false,
  onToggleHideBalances,
  onSubTabChange,
  onAddDebt,
  onEditDebt,
  onPayInstallment,
  onEditTransaction,
  onDeleteDebt,
  onAddLoanGiven,
  onRecordLoanRepayment,
  onDeleteLoanGiven,
}: DebtsViewProps) {
  // --- Estado "Lo que debo" (kv_debts) ---
  const [showDebtForm, setShowDebtForm] = useState(false);
  const [editingDebtId, setEditingDebtId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [creditor, setCreditor] = useState('');
  const [totalAmountInput, setTotalAmountInput] = useState('');
  const [remainingAmountInput, setRemainingAmountInput] = useState('');
  const [monthlyPaymentInput, setMonthlyPaymentInput] = useState('');
  const [paymentSchedule, setPaymentSchedule] = useState<DebtPaymentSchedule>('fixed');
  const [selectedDays, setSelectedDays] = useState<number[]>([15]);
  const [firstPaymentDate, setFirstPaymentDate] = useState('');
  const [totalInstallments, setTotalInstallments] = useState('12');
  const [paidInstallments, setPaidInstallments] = useState('0');
  const [totalManualOverride, setTotalManualOverride] = useState(false);
  const [paidManualOverride, setPaidManualOverride] = useState(false);
  const [submittingDebt, setSubmittingDebt] = useState(false);

  // --- Estado "Me deben" (kv_loans_given) ---
  const [showLoanForm, setShowLoanForm] = useState(false);
  const [borrowerName, setBorrowerName] = useState('');
  const [loanDescription, setLoanDescription] = useState('');
  const [loanTotalInput, setLoanTotalInput] = useState('');
  const [loanRemainingInput, setLoanRemainingInput] = useState('');
  const [loanDate, setLoanDate] = useState(getTodayISO());
  const [loanDueDate, setLoanDueDate] = useState('');
  const [deductFromBalance, setDeductFromBalance] = useState(false);
  const [submittingLoan, setSubmittingLoan] = useState(false);

  // Abono inline por préstamo
  const [repayingLoanId, setRepayingLoanId] = useState<string | null>(null);
  const [repayAmountInput, setRepayAmountInput] = useState('');
  const [addRepayToBalance, setAddRepayToBalance] = useState(true);
  const [savingRepayment, setSavingRepayment] = useState(false);

  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [expandedDebtIds, setExpandedDebtIds] = useState<Record<string, boolean>>({});
  const savedScrollYRef = useRef<number>(0);
  const debtNameInputRef = useRef<HTMLInputElement | null>(null);

  // Modal de confirmación de pago / abono
  const [confirmDebtModal, setConfirmDebtModal] = useState<{
    debt: KvDebt;
    mode: 'same' | 'different';
  } | null>(null);

  // Editor inline de cuota del calendario + overrides locales
  const [installmentOverrides, setInstallmentOverrides] = useState<
    Record<string, Record<number, DebtInstallmentOverride>>
  >(() => readAllDebtInstallmentOverrides());
  const [editingTile, setEditingTile] = useState<{ debtId: string; slotNumber: number } | null>(
    null
  );
  const [tileTargetPaid, setTileTargetPaid] = useState(false);
  const [tileDateInput, setTileDateInput] = useState('');
  const [tileLinkedTxId, setTileLinkedTxId] = useState('');
  const [tileRegisterTx, setTileRegisterTx] = useState(true);
  const [savingTile, setSavingTile] = useState(false);

  const todayISO = getTodayISO();
  const currentYear = todayISO.slice(0, 4);

  const toggleExpandDebt = (debtId: string) => {
    setExpandedDebtIds((prev) => ({ ...prev, [debtId]: !prev[debtId] }));
  };

  // Historial real de pagos agrupado por debt_id (ordenado cronológicamente)
  const debtTransactionsById = useMemo(() => {
    const map = new Map<string, KvTransaction[]>();
    for (const tx of transactions) {
      if (tx.type !== 'expense' || !tx.debt_id) continue;
      const list = map.get(tx.debt_id);
      if (list) list.push(tx);
      else map.set(tx.debt_id, [tx]);
    }
    for (const list of map.values()) {
      list.sort((a, b) => {
        const byDate = a.date.localeCompare(b.date);
        return byDate !== 0 ? byDate : a.created_at.localeCompare(b.created_at);
      });
    }
    return map;
  }, [transactions]);

  const formPaymentsPerMonth = useMemo(
    () => getDebtPaymentsPerMonth(paymentSchedule, selectedDays, salaryConfig),
    [paymentSchedule, selectedDays, salaryConfig]
  );

  const isMultiPaymentForm = formPaymentsPerMonth > 1;
  const parsedPerPaymentInput = parseCOPInput(monthlyPaymentInput);
  const formMonthlyEquivalent = parsedPerPaymentInput * formPaymentsPerMonth;

  const formScheduledPreview = useMemo(() => {
    const primaryDay = selectedDays[0] ?? 15;
    return getDebtScheduledDatesForMonth(
      paymentSchedule,
      selectedDays,
      primaryDay,
      selectedMonth,
      salaryConfig
    );
  }, [paymentSchedule, selectedDays, selectedMonth, salaryConfig]);

  // Cálculo automático en tiempo real de Total de cuotas y Cuotas ya pagadas
  const autoInstallments = useMemo(() => {
    const montoTotal = parseCOPInput(totalAmountInput);
    const valorCuota = parseCOPInput(monthlyPaymentInput);
    if (montoTotal <= 0 || valorCuota <= 0) {
      return null;
    }
    const autoTotal = Math.max(1, Math.ceil(montoTotal / valorCuota));
    const hasRemaining = remainingAmountInput.trim() !== '';
    const saldoPendiente = hasRemaining ? parseCOPInput(remainingAmountInput) : montoTotal;
    const autoPaid =
      !hasRemaining || saldoPendiente > montoTotal
        ? 0
        : Math.max(
            0,
            Math.min(autoTotal, Math.floor((montoTotal - saldoPendiente) / valorCuota))
          );

    return { autoTotal, autoPaid };
  }, [totalAmountInput, remainingAmountInput, monthlyPaymentInput]);

  useEffect(() => {
    if (!autoInstallments) return;
    if (!totalManualOverride) {
      setTotalInstallments(String(autoInstallments.autoTotal));
    }
    if (!paidManualOverride) {
      setPaidInstallments(String(autoInstallments.autoPaid));
    }
  }, [autoInstallments, totalManualOverride, paidManualOverride]);

  const effectiveTotalInstallments = Math.max(0, Number(totalInstallments) || 0);
  const effectivePaidInstallments = Math.max(0, Number(paidInstallments) || 0);
  const remainingInstallmentsCount = Math.max(
    0,
    effectiveTotalInstallments - effectivePaidInstallments
  );

  // Métricas "Lo que debo" sincronizadas con el resumen centralizado del periodo
  const activeDebts = debts.filter((d) => d.status === 'active' && d.remaining_amount > 0);
  const totalPendingDebt = activeDebts.reduce((acc, d) => acc + d.remaining_amount, 0);
  const totalMonthlyCommitment = activeDebts.reduce((acc, d) => {
    const st = debtStatusById.get(d.id);
    if (st) return acc + st.monthlyPlannedAmount;
    if (isDebtInGracePeriod(d, selectedMonth)) return acc;
    return acc + Math.min(d.monthly_payment, d.remaining_amount);
  }, 0);

  // Métricas "Me deben"
  const activeLoans = loansGiven.filter((l) => l.status === 'active' && l.remaining_amount > 0);
  const totalToCollect = activeLoans.reduce((acc, l) => acc + l.remaining_amount, 0);
  const totalRecovered = loansGiven.reduce(
    (acc, l) => acc + Math.max(0, l.total_amount - l.remaining_amount),
    0
  );

  const showToast = (msg: string) => {
    setFeedback(msg);
    setTimeout(() => setFeedback(null), 4000);
  };

  const handleScheduleChange = (nextSchedule: DebtPaymentSchedule) => {
    setPaymentSchedule(nextSchedule);
    if (nextSchedule === 'fixed') {
      setSelectedDays((prev) => [prev[0] ?? 15]);
    } else if (nextSchedule === 'biweekly') {
      setSelectedDays([15, 31]);
    } else if (nextSchedule === 'custom') {
      setSelectedDays((prev) => (prev.length > 0 ? prev : [15]));
    }
  };

  const handleToggleDay = (day: number) => {
    if (paymentSchedule === 'fixed') {
      setSelectedDays([day]);
      return;
    }
    if (paymentSchedule === 'custom') {
      setSelectedDays((prev) => {
        if (prev.includes(day)) {
          if (prev.length <= 1) return prev; // Siempre al menos 1 día seleccionado
          return prev.filter((d) => d !== day);
        }
        return [...prev, day].sort((a, b) => a - b);
      });
    }
  };

  const resetDebtForm = useCallback(() => {
    const restoreY = savedScrollYRef.current;
    setEditingDebtId(null);
    setName('');
    setCreditor('');
    setTotalAmountInput('');
    setRemainingAmountInput('');
    setMonthlyPaymentInput('');
    setPaymentSchedule('fixed');
    setSelectedDays([15]);
    setFirstPaymentDate('');
    setTotalInstallments('12');
    setPaidInstallments('0');
    setTotalManualOverride(false);
    setPaidManualOverride(false);
    setShowDebtForm(false);
    requestAnimationFrame(() => {
      window.scrollTo(0, restoreY);
    });
  }, []);

  useEffect(() => {
    if (!showDebtForm) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const focusTimer = requestAnimationFrame(() => {
      debtNameInputRef.current?.focus();
    });

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        resetDebtForm();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      cancelAnimationFrame(focusTimer);
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [showDebtForm, resetDebtForm]);

  const openCreateDebtForm = () => {
    savedScrollYRef.current = window.scrollY;
    setEditingDebtId(null);
    setName('');
    setCreditor('');
    setTotalAmountInput('');
    setRemainingAmountInput('');
    setMonthlyPaymentInput('');
    setPaymentSchedule('fixed');
    setSelectedDays([15]);
    setFirstPaymentDate('');
    setTotalInstallments('12');
    setPaidInstallments('0');
    setTotalManualOverride(false);
    setPaidManualOverride(false);
    setErrorMsg(null);
    setShowDebtForm(true);
  };

  const openEditDebtForm = (debt: KvDebt) => {
    savedScrollYRef.current = window.scrollY;
    setEditingDebtId(debt.id);
    setName(debt.name);
    setCreditor(debt.creditor);
    setTotalAmountInput(String(Math.round(debt.total_amount)));
    setRemainingAmountInput(String(Math.round(debt.remaining_amount)));
    setMonthlyPaymentInput(String(Math.round(debt.monthly_payment)));
    const nextSchedule = debt.payment_schedule ?? 'fixed';
    setPaymentSchedule(nextSchedule);
    if (nextSchedule === 'biweekly') {
      setSelectedDays(
        debt.payment_days.length >= 2 ? debt.payment_days.slice(0, 2) : [15, 31]
      );
    } else if (nextSchedule === 'custom') {
      setSelectedDays(sanitizePaymentDays(debt.payment_days, debt.due_day));
    } else {
      setSelectedDays([debt.due_day || 15]);
    }
    setFirstPaymentDate(debt.first_payment_date ?? '');
    setTotalInstallments(String(debt.total_installments));
    setPaidInstallments(String(debt.paid_installments));
    setTotalManualOverride(true);
    setPaidManualOverride(true);
    setErrorMsg(null);
    setShowDebtForm(true);
  };

  const handleDebtSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const perPayment = parseCOPInput(monthlyPaymentInput);
    const total = parseCOPInput(totalAmountInput);
    const remaining = remainingAmountInput.trim()
      ? parseCOPInput(remainingAmountInput)
      : total;

    if (!name.trim() || !creditor.trim() || perPayment <= 0 || total <= 0) {
      setErrorMsg('Completa nombre, acreedor, monto total y valor por pago válidos.');
      return;
    }

    const effectivePaymentDays =
      paymentSchedule === 'payday'
        ? []
        : paymentSchedule === 'biweekly'
          ? [15, 31]
          : sanitizePaymentDays(selectedDays, 15);

    const primaryDueDay =
      paymentSchedule === 'payday'
        ? (formScheduledPreview[0]?.dayOfMonth ?? salaryConfig?.pay_days[0] ?? 15)
        : (effectivePaymentDays[0] ?? 15);

    setSubmittingDebt(true);
    try {
      const clampedRemaining = Math.min(remaining, total);
      const payload = {
        name: name.trim(),
        creditor: creditor.trim(),
        total_amount: total,
        remaining_amount: clampedRemaining,
        monthly_payment: perPayment,
        total_installments: Math.max(1, Number(totalInstallments) || 1),
        paid_installments: Math.max(0, Number(paidInstallments) || 0),
        due_day: Math.min(31, Math.max(1, primaryDueDay)),
        payment_schedule: paymentSchedule,
        payment_days: effectivePaymentDays,
        status: (clampedRemaining <= 0 ? 'paid' : 'active') as 'active' | 'paid',
        first_payment_date: firstPaymentDate.trim() || null,
      };

      if (editingDebtId) {
        await onEditDebt(editingDebtId, payload);
        showToast('Deuda actualizada correctamente.');
      } else {
        await onAddDebt(payload);
        showToast('Deuda guardada correctamente.');
      }
      resetDebtForm();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo guardar la deuda.');
    } finally {
      setSubmittingDebt(false);
    }
  };

  const openPayModal = (debt: KvDebt, mode: 'same' | 'different' = 'same') => {
    setErrorMsg(null);
    setConfirmDebtModal({ debt, mode });
  };

  const openTileEditor = (
    debt: KvDebt,
    tile: {
      number: number;
      status: 'paid' | 'early' | 'grace' | 'pending';
      isoDate: string | null;
      matchedTxId: string | null;
    }
  ) => {
    setEditingTile({ debtId: debt.id, slotNumber: tile.number });
    setTileTargetPaid(tile.status === 'paid' || tile.status === 'early');
    setTileDateInput(tile.isoDate ?? getTodayISO());
    setTileLinkedTxId(tile.matchedTxId ?? '');
    setTileRegisterTx(false);
    setErrorMsg(null);
  };

  const handleSaveTileEdit = async (
    debt: KvDebt,
    tile: {
      number: number;
      status: 'paid' | 'early' | 'grace' | 'pending';
      isoDate: string | null;
      matchedTx: KvTransaction | null;
    }
  ) => {
    setErrorMsg(null);
    setSavingTile(true);
    try {
      const wasPaid = tile.status === 'paid' || tile.status === 'early';
      const chosenDate = tileDateInput.trim() || getTodayISO();

      // 1. Si se vinculó o modificó un movimiento real existente, actualizar su fecha si cambió
      const selectedTx = tileLinkedTxId
        ? transactions.find((t) => t.id === tileLinkedTxId) ?? null
        : null;

      if (selectedTx && chosenDate && selectedTx.date !== chosenDate) {
        await onEditTransaction(selectedTx.id, { date: chosenDate });
      } else if (!selectedTx && tile.matchedTx && chosenDate && tile.matchedTx.date !== chosenDate) {
        await onEditTransaction(tile.matchedTx.id, { date: chosenDate });
      }

      // 2. Guardar override de fecha/tx para esta cuota en el calendario
      const nextOverrides = saveDebtInstallmentOverride(debt.id, tile.number, {
        customDate: chosenDate || null,
        txId: tileLinkedTxId || null,
      });
      setInstallmentOverrides(nextOverrides);

      // 3. Sincronizar estado Pagada / Pendiente con kv_debts (y opcionalmente crear movimiento)
      if (!wasPaid && tileTargetPaid) {
        if (tileRegisterTx && !selectedTx) {
          await onPayInstallment(
            debt,
            Math.min(debt.monthly_payment, debt.remaining_amount),
            chosenDate,
            `Cuota #${tile.number} - ${debt.name} (${debt.creditor})`
          );
        } else {
          const nextPaid = Math.min(debt.total_installments, Math.max(debt.paid_installments + 1, tile.number));
          const deltaCount = Math.max(0, nextPaid - debt.paid_installments);
          const nextRemaining = Math.max(0, debt.remaining_amount - deltaCount * debt.monthly_payment);
          await onEditDebt(debt.id, {
            paid_installments: nextPaid,
            remaining_amount: nextRemaining,
            status: nextRemaining <= 0 ? 'paid' : 'active',
          });
        }
        showToast(`Cuota #${tile.number} marcada como pagada.`);
      } else if (wasPaid && !tileTargetPaid) {
        const nextPaid = Math.max(0, Math.min(debt.paid_installments - 1, tile.number - 1));
        const deltaCount = Math.max(1, debt.paid_installments - nextPaid);
        const nextRemaining = Math.min(
          debt.total_amount,
          debt.remaining_amount + deltaCount * debt.monthly_payment
        );
        await onEditDebt(debt.id, {
          paid_installments: nextPaid,
          remaining_amount: nextRemaining,
          status: nextRemaining > 0 ? 'active' : 'paid',
        });
        showToast(`Cuota #${tile.number} marcada como pendiente y saldo restaurado.`);
      } else {
        showToast(`Cuota #${tile.number} actualizada.`);
      }

      setEditingTile(null);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'No se pudo actualizar la cuota en el calendario.'
      );
    } finally {
      setSavingTile(false);
    }
  };

  const handleLoanSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const total = parseCOPInput(loanTotalInput);
    const remaining = loanRemainingInput.trim() ? parseCOPInput(loanRemainingInput) : total;

    if (!borrowerName.trim() || total <= 0) {
      setErrorMsg('Ingresa el nombre de la persona y un monto prestado válido en COP.');
      return;
    }

    setSubmittingLoan(true);
    try {
      const clampedRemaining = Math.min(remaining, total);
      await onAddLoanGiven(
        {
          borrower_name: borrowerName.trim(),
          description: loanDescription.trim() || null,
          total_amount: total,
          remaining_amount: clampedRemaining,
          loan_date: loanDate,
          due_date: loanDueDate.trim() || null,
          status: clampedRemaining <= 0 ? 'paid' : 'active',
        },
        deductFromBalance
      );
      setBorrowerName('');
      setLoanDescription('');
      setLoanTotalInput('');
      setLoanRemainingInput('');
      setLoanDate(getTodayISO());
      setLoanDueDate('');
      setDeductFromBalance(false);
      setShowLoanForm(false);
      showToast(
        deductFromBalance
          ? `Préstamo a ${borrowerName.trim()} guardado y descontado de tu Saldo Actual.`
          : `Préstamo a ${borrowerName.trim()} registrado en "Me deben".`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo registrar el préstamo.');
    } finally {
      setSubmittingLoan(false);
    }
  };

  const handleRepaymentSubmit = async (loan: KvLoanGiven) => {
    const amount = parseCOPInput(repayAmountInput);
    if (amount <= 0) return;

    setErrorMsg(null);
    setSavingRepayment(true);
    try {
      const effective = Math.min(amount, loan.remaining_amount);
      await onRecordLoanRepayment(loan, effective, addRepayToBalance);
      setRepayingLoanId(null);
      setRepayAmountInput('');
      showToast(
        addRepayToBalance
          ? `Abono de ${loan.borrower_name} (${formatCOP(effective)}) sumado a tu Saldo Actual.`
          : `Abono de ${loan.borrower_name} (${formatCOP(effective)}) descontado del saldo pendiente.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo registrar el abono.');
    } finally {
      setSavingRepayment(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header + Sub-tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-purple-400">
            {activeSubTab === 'debo'
              ? 'Créditos, Tarjetas y Préstamos (Cuotas Finitas)'
              : 'Préstamos Otorgados a Amigos o Familiares'}
          </p>
          <h2 className="text-2xl font-bold text-white tracking-tight">
            {activeSubTab === 'debo' ? 'Deudas y Cuotas' : 'Me Deben'}
          </h2>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          {onToggleHideBalances && (
            <button
              type="button"
              onClick={onToggleHideBalances}
              title={hideBalances ? 'Mostrar montos' : 'Ocultar montos'}
              aria-label={hideBalances ? 'Mostrar montos' : 'Ocultar montos'}
              className="min-h-[44px] min-w-[44px] px-2.5 rounded-xl bg-[#12101c] border border-purple-500/25 hover:border-purple-400 text-zinc-300 hover:text-purple-200 inline-flex items-center justify-center transition-colors cursor-pointer"
            >
              {hideBalances ? (
                <EyeOff className="w-4 h-4 text-purple-300" />
              ) : (
                <Eye className="w-4 h-4" />
              )}
            </button>
          )}

          {activeSubTab === 'debo' ? (
            <button
              type="button"
              onClick={() => (showDebtForm ? resetDebtForm() : openCreateDebtForm())}
              className="neon-button min-h-[44px] px-4 py-2 rounded-xl text-sm font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Nueva deuda
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setShowLoanForm((v) => !v)}
              className="neon-button min-h-[44px] px-4 py-2 rounded-xl text-sm font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              {showLoanForm ? 'Cerrar formulario' : 'Nuevo préstamo'}
            </button>
          )}
        </div>
      </div>

      {/* Segmented Sub-tabs: Lo que debo / Me deben */}
      <div className="grid grid-cols-2 p-1 rounded-2xl bg-[#12101c] border border-purple-500/20 max-w-md">
        <button
          type="button"
          onClick={() => {
            onSubTabChange('debo');
            setErrorMsg(null);
          }}
          className={`min-h-[44px] py-2 px-3 rounded-xl text-xs sm:text-sm font-semibold transition-colors inline-flex items-center justify-center gap-2 cursor-pointer ${
            activeSubTab === 'debo'
              ? 'bg-purple-600/30 text-white border border-purple-500/45 shadow-sm'
              : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
          }`}
        >
          <CreditCard className="w-4 h-4 shrink-0" />
          <span>Lo que debo</span>
          {activeDebts.length > 0 && (
            <span className="text-[11px] px-1.5 py-0.5 rounded-full bg-purple-500/25 text-purple-200">
              {activeDebts.length}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => {
            onSubTabChange('me-deben');
            setErrorMsg(null);
          }}
          className={`min-h-[44px] py-2 px-3 rounded-xl text-xs sm:text-sm font-semibold transition-colors inline-flex items-center justify-center gap-2 cursor-pointer ${
            activeSubTab === 'me-deben'
              ? 'bg-emerald-600/25 text-white border border-emerald-500/45 shadow-sm'
              : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
          }`}
        >
          <HandCoins className="w-4 h-4 shrink-0" />
          <span>Me deben</span>
          {activeLoans.length > 0 && (
            <span className="text-[11px] px-1.5 py-0.5 rounded-full bg-emerald-500/25 text-emerald-200">
              {activeLoans.length}
            </span>
          )}
        </button>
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
      {/* SUB-PESTAÑA 1: LO QUE DEBO (kv_debts)                                */}
      {/* ==================================================================== */}
      {activeSubTab === 'debo' && (
        <div className="space-y-6">
          {/* Summary Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="vault-card rounded-2xl p-4">
              <p className="text-xs text-zinc-400 uppercase font-semibold">Saldo Total Pendiente</p>
              <p className="text-xl font-bold text-white mt-1 tabular-nums break-words">
                {formatMoney(totalPendingDebt, hideBalances)}
              </p>
            </div>
            <div className="vault-card-glow rounded-2xl p-4">
              <p className="text-xs text-purple-200 uppercase font-semibold">Compromiso Mensual</p>
              <p className="text-xl font-bold text-purple-300 mt-1 tabular-nums break-words">
                {formatMoney(totalMonthlyCommitment, hideBalances)}
              </p>
            </div>
            <div className="vault-card rounded-2xl p-4">
              <p className="text-xs text-zinc-400 uppercase font-semibold">Deudas Activas</p>
              <p className="text-xl font-bold text-white mt-1">
                {activeDebts.length} de {debts.length}
              </p>
            </div>
          </div>

          {/* New / Edit Debt Modal / Bottom-Sheet */}
          {showDebtForm && (
            <div
              className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
              onClick={resetDebtForm}
            >
              <form
                role="dialog"
                aria-modal="true"
                aria-label={editingDebtId ? 'Editar Deuda o Compromiso' : 'Registrar Deuda o Compromiso'}
                onSubmit={handleDebtSubmit}
                onClick={(e) => e.stopPropagation()}
                className="w-full sm:max-w-3xl max-h-[90vh] bg-[#12101c] border-t sm:border border-purple-500/40 rounded-t-2xl sm:rounded-2xl shadow-2xl flex flex-col overflow-hidden"
              >
                <div className="px-4 sm:px-5 py-3.5 border-b border-purple-500/20 flex items-center justify-between gap-2 shrink-0">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-purple-400">
                      {editingDebtId ? 'Edición rápida' : 'Deudas y Cuotas'}
                    </p>
                    <h3 className="text-base font-bold text-white truncate">
                      {editingDebtId
                        ? `Editar: ${name || 'Deuda'}`
                        : 'Registrar Deuda o Compromiso'}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={resetDebtForm}
                    aria-label="Cerrar formulario"
                    className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-zinc-400 hover:text-white hover:bg-white/5 transition-colors cursor-pointer shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
                  {errorMsg && (
                    <div className="rounded-xl bg-rose-500/10 border border-rose-500/35 px-4 py-3 text-sm text-rose-300">
                      {errorMsg}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-zinc-300">Nombre de la deuda *</label>
                      <input
                        ref={debtNameInputRef}
                        type="text"
                        required
                        autoFocus
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Ej. Compra Monitor, Crédito Moto"
                        className="vault-input w-full min-h-[44px] rounded-xl px-3.5 py-2.5"
                      />
                    </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-zinc-300">Acreedor / Entidad *</label>
                  <input
                    type="text"
                    required
                    value={creditor}
                    onChange={(e) => setCreditor(e.target.value)}
                    placeholder="Ej. Nu Colombia, Bancolombia, Sistecrédito"
                    className="vault-input w-full rounded-xl px-3.5 py-2.5"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-zinc-300">
                    {isMultiPaymentForm ? 'Valor por pago (COP) *' : 'Cuota Mensual (COP) *'}
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    required
                    value={monthlyPaymentInput}
                    onChange={(e) => setMonthlyPaymentInput(e.target.value)}
                    placeholder="Ej. 100000"
                    className="vault-input w-full rounded-xl px-3.5 py-2.5"
                  />
                  {monthlyPaymentInput && (
                    <p className="text-[11px] text-purple-300 tabular-nums">
                      {isMultiPaymentForm
                        ? `${formatCOP(parsedPerPaymentInput)} / pago · ${formatCOP(formMonthlyEquivalent)} / mes (${formPaymentsPerMonth} pagos)`
                        : formatCOP(parsedPerPaymentInput)}
                    </p>
                  )}
                </div>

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
                    placeholder="Ej. 600000"
                    className="vault-input w-full rounded-xl px-3.5 py-2.5"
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
                    className="vault-input w-full rounded-xl px-3.5 py-2.5"
                  />
                  {remainingAmountInput && (
                    <p className="text-[11px] text-purple-300">
                      {formatCOP(parseCOPInput(remainingAmountInput))}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-zinc-300">
                    Días de pago / Frecuencia
                  </label>
                  <select
                    value={paymentSchedule}
                    onChange={(e) => handleScheduleChange(e.target.value as DebtPaymentSchedule)}
                    className="vault-input w-full rounded-xl px-3.5 py-2.5 cursor-pointer"
                  >
                    {DEBT_SCHEDULE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value} className="bg-[#12101c] text-white">
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <p className="text-[11px] text-zinc-400">
                    {DEBT_SCHEDULE_OPTIONS.find((o) => o.value === paymentSchedule)?.description}
                  </p>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-medium text-zinc-300">Total de cuotas</label>
                    {autoInstallments && !totalManualOverride && (
                      <span className="text-[10px] font-medium text-purple-300">
                        Calculado automáticamente
                      </span>
                    )}
                    {autoInstallments && totalManualOverride && (
                      <button
                        type="button"
                        onClick={() => {
                          setTotalManualOverride(false);
                          setTotalInstallments(String(autoInstallments.autoTotal));
                        }}
                        className="inline-flex items-center gap-1 text-[10px] font-semibold text-purple-300 hover:text-purple-200 cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        Recalcular
                      </button>
                    )}
                  </div>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={360}
                    required
                    value={totalInstallments}
                    onChange={(e) => {
                      setTotalManualOverride(true);
                      setTotalInstallments(e.target.value);
                    }}
                    className="vault-input w-full rounded-xl px-3.5 py-2.5"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-medium text-zinc-300">Cuotas ya pagadas</label>
                    {autoInstallments && !paidManualOverride && (
                      <span className="text-[10px] font-medium text-purple-300">
                        Calculado automáticamente
                      </span>
                    )}
                    {autoInstallments && paidManualOverride && (
                      <button
                        type="button"
                        onClick={() => {
                          setPaidManualOverride(false);
                          setPaidInstallments(String(autoInstallments.autoPaid));
                        }}
                        className="inline-flex items-center gap-1 text-[10px] font-semibold text-purple-300 hover:text-purple-200 cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        Recalcular
                      </button>
                    )}
                  </div>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={360}
                    value={paidInstallments}
                    onChange={(e) => {
                      setPaidManualOverride(true);
                      setPaidInstallments(e.target.value);
                    }}
                    className="vault-input w-full rounded-xl px-3.5 py-2.5"
                  />
                </div>

                {/* Periodo de gracia (Fecha del primer pago) */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-medium text-zinc-300">
                      Fecha del primer pago (Periodo de gracia)
                    </label>
                    {firstPaymentDate && (
                      <button
                        type="button"
                        onClick={() => setFirstPaymentDate('')}
                        className="text-[10px] font-semibold text-zinc-400 hover:text-zinc-200 cursor-pointer"
                      >
                        Quitar
                      </button>
                    )}
                  </div>
                  <input
                    type="date"
                    value={firstPaymentDate}
                    onChange={(e) => setFirstPaymentDate(e.target.value)}
                    className="vault-input w-full rounded-xl px-3.5 py-2.5"
                  />
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {[1, 3, 6].map((months) => (
                      <button
                        key={months}
                        type="button"
                        onClick={() => setFirstPaymentDate(addMonthsToTodayISO(months))}
                        className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-[#0b0a12] border border-purple-500/30 hover:border-purple-400 text-purple-200 cursor-pointer"
                      >
                        +{months} {months === 1 ? 'mes' : 'meses'}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Mini calendario interactivo (Día fijo / Personalizado) o Vista previa calculada (Payday / Quincenal) */}
              {paymentSchedule === 'fixed' || paymentSchedule === 'custom' ? (
                <div className="rounded-xl bg-[#0b0a12] border border-purple-500/25 p-3.5 sm:p-4 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold text-white inline-flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 text-purple-400" />
                        {paymentSchedule === 'fixed'
                          ? 'Selecciona el día de pago del mes'
                          : 'Selecciona los días de pago en el calendario'}
                      </p>
                      <p className="text-[11px] text-zinc-400 mt-0.5">
                        {paymentSchedule === 'fixed'
                          ? `Día seleccionado: ${selectedDays[0] === 31 ? 'Fin de mes (31)' : `Día ${selectedDays[0] ?? 15}`}`
                          : `Días seleccionados (${selectedDays.length}): ${selectedDays
                              .map((d) => (d === 31 ? 'Fin de mes' : String(d)))
                              .join(', ')}`}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleToggleDay(31)}
                      className={`min-h-[44px] px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors self-start sm:self-auto cursor-pointer ${
                        selectedDays.includes(31)
                          ? 'bg-purple-600/35 border-purple-400 text-white'
                          : 'bg-[#12101c] border-purple-500/30 text-purple-200 hover:border-purple-400'
                      }`}
                    >
                      Fin de mes / 31
                    </button>
                  </div>

                  <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
                    {Array.from({ length: 31 }, (_, i) => i + 1).map((day) => {
                      const isSelected = selectedDays.includes(day);
                      return (
                        <button
                          key={day}
                          type="button"
                          onClick={() => handleToggleDay(day)}
                          className={`min-h-[40px] sm:min-h-[44px] rounded-lg text-xs font-semibold border transition-colors cursor-pointer tabular-nums ${
                            isSelected
                              ? 'bg-purple-600/40 border-purple-400 text-white shadow-[0_0_12px_-4px_rgba(168,85,247,0.85)]'
                              : 'bg-[#12101c] border-zinc-800/90 text-zinc-300 hover:border-purple-500/50 hover:text-white'
                          }`}
                        >
                          {day}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="rounded-xl bg-[#0b0a12] border border-purple-500/25 p-3.5 sm:p-4 space-y-2">
                  <p className="text-xs font-semibold text-purple-200 inline-flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                    {paymentSchedule === 'payday'
                      ? 'Sincronizado automáticamente con tu módulo Salario (respeta fines de semana y festivos de Colombia)'
                      : 'Programación Quincenal (días 15 y fin de mes)'}
                  </p>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="text-zinc-400">
                      Próximos pagos ({formatMonthLabel(selectedMonth)}):
                    </span>
                      {formScheduledPreview.map((item) => (
                        <span
                          key={item.dateISO}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-purple-600/20 border border-purple-400/40 text-purple-100 font-semibold tabular-nums"
                        >
                          {formatDayMonthShort(item.dateISO, currentYear)}
                        </span>
                      ))}
                  </div>
                </div>
              )}

              {effectiveTotalInstallments > 0 && (
                <div className="rounded-xl bg-[#0b0a12] border border-purple-500/20 px-3.5 py-2.5 text-xs text-zinc-300 flex flex-wrap items-center justify-between gap-2">
                  <span>
                    <strong className="text-white">{effectiveTotalInstallments}</strong>{' '}
                    {effectiveTotalInstallments === 1 ? 'cuota total' : 'cuotas totales'} ·{' '}
                    <strong className="text-emerald-400">{effectivePaidInstallments}</strong>{' '}
                    {effectivePaidInstallments === 1 ? 'pagada' : 'pagadas'} ·{' '}
                    {remainingInstallmentsCount > 0 ? (
                      <>
                        Te faltan{' '}
                        <strong className="text-purple-300">
                          {remainingInstallmentsCount}{' '}
                          {remainingInstallmentsCount === 1 ? 'cuota' : 'cuotas'}
                        </strong>
                      </>
                    ) : (
                      <strong className="text-emerald-400">Cuotas completadas</strong>
                    )}
                  </span>
                  {(totalManualOverride || paidManualOverride) && autoInstallments && (
                    <button
                      type="button"
                      onClick={() => {
                        setTotalManualOverride(false);
                        setPaidManualOverride(false);
                        setTotalInstallments(String(autoInstallments.autoTotal));
                        setPaidInstallments(String(autoInstallments.autoPaid));
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-purple-300 hover:text-purple-200 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Restaurar cálculo automático
                    </button>
                  )}
                </div>
              )}

                </div>

                <div className="px-4 sm:px-5 py-3.5 border-t border-purple-500/20 bg-[#0b0a12]/90 flex justify-end gap-2 shrink-0 pb-[calc(0.875rem+env(safe-area-inset-bottom))] sm:pb-3.5">
                  <button
                    type="button"
                    onClick={resetDebtForm}
                    className="min-h-[44px] px-4 py-2 rounded-xl text-sm text-zinc-400 hover:text-white transition-colors cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={submittingDebt}
                    className="neon-button min-h-[44px] px-5 py-2 rounded-xl text-sm font-semibold text-white disabled:opacity-50 cursor-pointer"
                  >
                    {submittingDebt
                      ? 'Guardando...'
                      : editingDebtId
                        ? 'Guardar Cambios'
                        : 'Guardar Deuda'}
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* Debts List */}
          {debts.length === 0 ? (
            <div className="vault-card rounded-2xl p-10 text-center space-y-2">
              <CreditCard className="w-8 h-8 text-purple-400 mx-auto opacity-80" />
              <p className="text-base font-semibold text-white">Sin deudas registradas</p>
              <p className="text-sm text-zinc-400">
                Registra tus tarjetas, créditos o préstamos para llevar el control de cuotas y saldo
                pendiente.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {debts.map((debt) => {
                const progressMetrics = computeDebtProgress(debt);
                const interestSummary = computeDebtInterestSummary(debt);
                const {
                  isPaidOff,
                  paidAmount,
                  percentage: progress,
                  paidInstallments: displayPaidInstallments,
                  totalInstallments: displayTotalInstallments,
                } = progressMetrics;
                const debtStatus = debtStatusById.get(debt.id);
                const inGrace = !isPaidOff && (debtStatus?.isInGracePeriod ?? isDebtInGracePeriod(debt, selectedMonth));
                const paidCount = debtStatus?.paidCount ?? 0;
                const expectedPayments = debtStatus?.expectedPayments ?? 1;
                const paidThisMonth = debtStatus?.isFullyPaid ?? false;
                const scheduleLabel = debtStatus?.scheduleLabel ?? `Día ${debt.due_day}`;
                const isPayingThis = Boolean(payingKeys[`debt:${debt.id}`]);

                const isExpanded = Boolean(expandedDebtIds[debt.id]);
                const debtTxs = debtTransactionsById.get(debt.id) ?? [];
                const totalSlots = Math.max(1, displayTotalInstallments, displayPaidInstallments);
                const paidSlotsCount = isPaidOff
                  ? totalSlots
                  : Math.min(totalSlots, Math.max(displayPaidInstallments, debtTxs.length));
                const pendingSlotsCount = Math.max(0, totalSlots - paidSlotsCount);

                // Construir mapa cuota # -> transacción real cuando el historial esté expandido
                const installmentTiles = isExpanded
                  ? (() => {
                      const debtOverrides = installmentOverrides[debt.id] ?? {};
                      const txById = new Map(debtTxs.map((tx) => [tx.id, tx]));
                      const txBySlot = new Map<number, KvTransaction>();
                      const usedTxIds = new Set<string>();

                      // 1. Overrides manuales de txId por cuota
                      for (let num = 1; num <= totalSlots; num++) {
                        const ovTxId = debtOverrides[num]?.txId;
                        if (ovTxId && txById.has(ovTxId) && !usedTxIds.has(ovTxId)) {
                          txBySlot.set(num, txById.get(ovTxId)!);
                          usedTxIds.add(ovTxId);
                        }
                      }

                      // 2. Transacciones con número explícito "Cuota #N"
                      const unmatchedTxs: KvTransaction[] = [];
                      for (const tx of debtTxs) {
                        if (usedTxIds.has(tx.id)) continue;
                        const match = (tx.description ?? '').match(/cuota\s*#(\d+)/i);
                        const parsedNum = match ? Number(match[1]) : NaN;
                        if (
                          Number.isInteger(parsedNum) &&
                          parsedNum >= 1 &&
                          parsedNum <= totalSlots &&
                          !txBySlot.has(parsedNum)
                        ) {
                          txBySlot.set(parsedNum, tx);
                          usedTxIds.add(tx.id);
                        } else {
                          unmatchedTxs.push(tx);
                        }
                      }

                      // 3. Asignar pagos/abonos restantes (incluyendo pagos anticipados) en orden cronológico
                      const preExistingOffset = Math.max(
                        0,
                        paidSlotsCount - debtTxs.length
                      );
                      let cursor = preExistingOffset + 1;
                      for (const tx of unmatchedTxs) {
                        while (txBySlot.has(cursor) && cursor <= totalSlots) {
                          cursor += 1;
                        }
                        if (cursor <= totalSlots) {
                          txBySlot.set(cursor, tx);
                          usedTxIds.add(tx.id);
                          cursor += 1;
                        }
                      }

                      // Cronograma real anclado en first_payment_date (si existe)
                      const anchoredSchedule = generateDebtInstallmentSchedule(
                        debt,
                        salaryConfig,
                        totalSlots
                      );

                      // Fallback solo si la deuda no tiene first_payment_date configurada
                      const fallbackPendingDates = anchoredSchedule
                        ? []
                        : getUpcomingDebtInstallmentDates(
                            debt,
                            salaryConfig,
                            pendingSlotsCount,
                            paidCount
                          );

                      const tiles: Array<{
                        number: number;
                        status: 'paid' | 'early' | 'grace' | 'pending';
                        dateLabel: string;
                        isoDate: string | null;
                        subLabel?: string;
                        amount?: number;
                        capitalPortion: number;
                        interestPortion: number;
                        matchedTx: KvTransaction | null;
                        matchedTxId: string | null;
                      }> = [];

                      let pendingIdx = 0;
                      for (let num = 1; num <= totalSlots; num++) {
                        const matchedTx = txBySlot.get(num) ?? null;
                        const slotOverride = debtOverrides[num];
                        const isPaidSlot = Boolean(matchedTx) || num <= paidSlotsCount;
                        const scheduledISO =
                          slotOverride?.customDate ?? anchoredSchedule?.[num - 1] ?? null;

                        if (isPaidSlot) {
                          if (matchedTx) {
                            const isEarly =
                              Boolean(scheduledISO) && matchedTx.date < (scheduledISO as string);
                            const split = splitInstallmentCapitalAndInterest(
                              debt,
                              matchedTx.amount,
                              { txDescription: matchedTx.description }
                            );
                            tiles.push({
                              number: num,
                              status: isEarly ? 'early' : 'paid',
                              dateLabel: formatDayMonthShort(matchedTx.date, currentYear),
                              isoDate: matchedTx.date,
                              amount: matchedTx.amount,
                              capitalPortion: split.capitalPortion,
                              interestPortion: split.interestPortion,
                              matchedTx,
                              matchedTxId: matchedTx.id,
                            });
                          } else if (scheduledISO) {
                            tiles.push({
                              number: num,
                              status: 'paid',
                              dateLabel: formatDayMonthShort(scheduledISO, currentYear),
                              isoDate: scheduledISO,
                              subLabel: slotOverride?.customDate ? undefined : 'Previo',
                              capitalPortion: interestSummary.estimatedPerInstallmentCapital,
                              interestPortion: interestSummary.estimatedPerInstallmentInterest,
                              matchedTx: null,
                              matchedTxId: null,
                            });
                          } else {
                            tiles.push({
                              number: num,
                              status: 'paid',
                              dateLabel: 'Previo',
                              isoDate: null,
                              capitalPortion: interestSummary.estimatedPerInstallmentCapital,
                              interestPortion: interestSummary.estimatedPerInstallmentInterest,
                              matchedTx: null,
                              matchedTxId: null,
                            });
                          }
                        } else {
                          const targetISO =
                            slotOverride?.customDate ??
                            scheduledISO ??
                            fallbackPendingDates[pendingIdx] ??
                            null;
                          pendingIdx += 1;
                          tiles.push({
                            number: num,
                            status: inGrace ? 'grace' : 'pending',
                            dateLabel: targetISO
                              ? formatDayMonthShort(targetISO, currentYear)
                              : 'Por programar',
                            isoDate: targetISO,
                            capitalPortion: interestSummary.estimatedPerInstallmentCapital,
                            interestPortion: interestSummary.estimatedPerInstallmentInterest,
                            matchedTx: null,
                            matchedTxId: null,
                          });
                        }
                      }
                      return tiles;
                    })()
                  : [];

                const activeEditingTileObj =
                  editingTile && editingTile.debtId === debt.id
                    ? installmentTiles.find((t) => t.number === editingTile.slotNumber) ?? null
                    : null;

                return (
                  <article
                    key={debt.id}
                    className={`vault-card rounded-2xl p-5 flex flex-col justify-between gap-4 transition-colors ${
                      inGrace ? 'border-sky-500/35' : ''
                    } ${isExpanded ? 'border-purple-500/50' : ''}`}
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div
                          role="button"
                          tabIndex={0}
                          onClick={() => toggleExpandDebt(debt.id)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              toggleExpandDebt(debt.id);
                            }
                          }}
                          className="space-y-1 min-w-0 flex-1 cursor-pointer focus:outline-none"
                        >
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="text-base font-bold text-white">{debt.name}</h3>
                            {isPaidOff ? (
                              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                                Liquidada
                              </span>
                            ) : inGrace ? (
                              <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-200 border border-sky-400/35">
                                <Clock className="w-3 h-3 text-sky-300" />
                                En periodo de gracia · Empieza el{' '}
                                {formatShortDate(debt.first_payment_date!)}
                              </span>
                            ) : paidThisMonth ? (
                              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                                {expectedPayments > 1
                                  ? `Pagado ${paidCount}/${expectedPayments} este mes`
                                  : 'Pagada este mes'}
                              </span>
                            ) : expectedPayments > 1 && paidCount > 0 ? (
                              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-200 border border-amber-400/35">
                                Pagado {paidCount} / {expectedPayments} este mes
                              </span>
                            ) : (
                              <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-purple-500/15 text-purple-300 border border-purple-500/30">
                                Activa
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-zinc-400 inline-flex items-center gap-1.5">
                            <Building2 className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                            {debt.creditor}
                          </p>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openEditDebtForm(debt);
                            }}
                            title="Editar deuda"
                            aria-label={`Editar deuda ${debt.name}`}
                            className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl transition-all active:scale-95 cursor-pointer ${
                              showDebtForm && editingDebtId === debt.id
                                ? 'bg-purple-600/30 text-purple-200 ring-2 ring-purple-400/70'
                                : 'text-zinc-400 hover:text-purple-300 hover:bg-purple-500/15 active:bg-purple-500/25'
                            }`}
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void onDeleteDebt(debt.id);
                            }}
                            title="Eliminar deuda"
                            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-3 rounded-xl bg-[#0b0a12] border border-purple-500/15 p-3">
                        <div className="min-w-0">
                          <p className="text-[11px] text-zinc-500">
                            {expectedPayments > 1 ? 'Valor por pago' : 'Cuota Mensual'}
                          </p>
                          <p className="text-sm font-bold text-purple-300 tabular-nums break-words">
                            {formatMoney(debt.monthly_payment, hideBalances)}
                          </p>
                          {expectedPayments > 1 && (
                            <p className="text-[10px] text-zinc-400 mt-0.5 tabular-nums">
                              {formatMoney(debt.monthly_payment * expectedPayments, hideBalances, false)} / mes
                            </p>
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="text-[11px] text-zinc-500">Saldo Pendiente</p>
                          <p className="text-sm font-bold text-white tabular-nums break-words">
                            {formatMoney(debt.remaining_amount, hideBalances)}
                          </p>
                        </div>
                        <div className="min-w-0 pt-2 border-t border-zinc-800/70">
                          <p className="text-[11px] text-zinc-500">Capital Inicial</p>
                          <p className="text-xs font-semibold text-zinc-200 tabular-nums break-words">
                            {formatMoney(interestSummary.baseCapital, hideBalances, false)}
                          </p>
                        </div>
                        <div className="min-w-0 pt-2 border-t border-zinc-800/70">
                          <p className="text-[11px] text-zinc-500">Monto Completo</p>
                          <p className="text-xs font-semibold text-purple-200 tabular-nums break-words">
                            {formatMoney(interestSummary.fullAmountWithInterest, hideBalances, false)}
                          </p>
                          {interestSummary.hasInterest ? (
                            <p className="text-[10px] text-amber-300/90 tabular-nums">
                              Intereses: {formatMoney(interestSummary.totalInterest, hideBalances, false)}
                            </p>
                          ) : (
                            <p className="text-[10px] text-zinc-500">Sin intereses</p>
                          )}
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs text-zinc-400">
                          <span>
                            Pagado: {formatMoney(paidAmount, hideBalances, false)} /{' '}
                            {formatMoney(debt.total_amount, hideBalances, false)}
                          </span>
                          <span className="font-semibold text-purple-300">{progress}%</span>
                        </div>
                        <div className="h-2 w-full rounded-full bg-zinc-900 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-purple-600 to-fuchsia-400 transition-[width] duration-300 ease-out"
                            style={{ width: `${progress}%` }}
                          />
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 flex-wrap text-xs text-zinc-400">
                        <span className="inline-flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                          <strong className="text-zinc-200">{scheduleLabel}</strong>
                        </span>
                        <span>
                          Cuotas:{' '}
                          <strong className="text-zinc-200">
                            {displayPaidInstallments} / {displayTotalInstallments}
                          </strong>
                        </span>
                      </div>

                      {/* Botón desplegable de Cuadrícula de Cuotas / Historial */}
                      <button
                        type="button"
                        aria-expanded={isExpanded}
                        onClick={() => toggleExpandDebt(debt.id)}
                        className="min-h-[44px] w-full px-3 py-2 rounded-xl bg-[#0b0a12] border border-purple-500/20 hover:border-purple-400/50 text-xs font-semibold text-zinc-200 flex items-center justify-between gap-2 transition-colors cursor-pointer"
                      >
                        <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
                          <History className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                          <span className="truncate">
                            {isExpanded ? 'Ocultar cuotas e historial' : 'Ver cuotas / historial'}
                          </span>
                        </span>
                        <span className="inline-flex items-center gap-1 text-[11px] text-purple-300 shrink-0">
                          {paidSlotsCount}/{totalSlots}
                          {isExpanded ? (
                            <ChevronUp className="w-4 h-4" />
                          ) : (
                            <ChevronDown className="w-4 h-4" />
                          )}
                        </span>
                      </button>

                      {/* Panel desplegable: Calendario / Cuadrícula de Cuotas */}
                      {isExpanded && (
                        <div className="rounded-xl bg-[#0b0a12] border border-purple-500/25 p-3 space-y-3">
                          <div className="flex items-center justify-between gap-2 flex-wrap text-xs">
                            <span className="font-semibold text-zinc-200">
                              <strong className="text-emerald-400">{paidSlotsCount}</strong> de{' '}
                              <strong className="text-white">{totalSlots}</strong> pagadas ·{' '}
                              <strong className="text-purple-300">{pendingSlotsCount}</strong>{' '}
                              {pendingSlotsCount === 1 ? 'pendiente' : 'pendientes'}
                            </span>
                            {debtTxs.length > 0 && (
                              <span className="text-[11px] text-zinc-400">
                                {debtTxs.length}{' '}
                                {debtTxs.length === 1 ? 'pago registrado' : 'pagos registrados'}
                              </span>
                            )}
                          </div>

                          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 max-h-64 overflow-y-auto pr-0.5">
                            {installmentTiles.map((tile) => {
                              const isSelectedTile =
                                editingTile?.debtId === debt.id &&
                                editingTile?.slotNumber === tile.number;

                              return (
                                <button
                                  key={tile.number}
                                  type="button"
                                  onClick={() => openTileEditor(debt, tile)}
                                  title="Clic para editar esta cuota"
                                  className={`rounded-xl border p-2.5 flex flex-col justify-between gap-1 min-w-0 text-left transition-colors cursor-pointer ${
                                    tile.status === 'early'
                                      ? 'bg-teal-500/12 border-teal-400/45 text-teal-100 hover:border-teal-300'
                                      : tile.status === 'paid'
                                        ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-100 hover:border-emerald-400'
                                        : tile.status === 'grace'
                                          ? 'bg-sky-500/10 border-sky-400/35 text-sky-100 hover:border-sky-300'
                                          : 'bg-[#12101c] border-zinc-800/90 text-zinc-300 hover:border-purple-500/50'
                                  } ${isSelectedTile ? 'ring-2 ring-purple-400' : ''}`}
                                >
                                  <div className="flex items-center justify-between gap-1 w-full">
                                    <span className="text-xs font-bold tabular-nums">
                                      #{tile.number}
                                    </span>
                                    <span
                                      className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-md ${
                                        tile.status === 'early'
                                          ? 'bg-teal-500/25 text-teal-200'
                                          : tile.status === 'paid'
                                            ? 'bg-emerald-500/20 text-emerald-300'
                                            : tile.status === 'grace'
                                              ? 'bg-sky-500/20 text-sky-300'
                                              : 'bg-zinc-800 text-zinc-400'
                                      }`}
                                    >
                                      {tile.status === 'early'
                                        ? 'Anticipada'
                                        : tile.status === 'paid'
                                          ? 'Pagada'
                                          : tile.status === 'grace'
                                            ? 'Gracia'
                                            : 'Pendiente'}
                                    </span>
                                  </div>
                                  <p className="text-[11px] font-medium truncate opacity-90 w-full">
                                    {tile.dateLabel}
                                    {tile.subLabel && (
                                      <span className="text-[10px] text-emerald-300/70">
                                        {' '}
                                        · {tile.subLabel}
                                      </span>
                                    )}
                                  </p>
                                  <div className="w-full space-y-0.5 text-[10px] tabular-nums">
                                    <p className="text-zinc-300/90 truncate">
                                      Cap. {formatMoney(tile.capitalPortion, hideBalances, false)}
                                    </p>
                                    <p
                                      className={`truncate ${
                                        tile.interestPortion > 0
                                          ? 'text-amber-300/90'
                                          : 'text-zinc-500'
                                      }`}
                                    >
                                      Int. {formatMoney(tile.interestPortion, hideBalances, false)}
                                    </p>
                                  </div>
                                </button>
                              );
                            })}
                          </div>

                          <p className="text-[11px] text-zinc-500">
                            Toca cualquier cuota para cambiar su estado, ajustar la fecha o
                            vincular un pago real.
                          </p>

                          {/* Editor inline de la cuota seleccionada */}
                          {activeEditingTileObj && (
                            <div className="rounded-xl bg-[#12101c] border border-purple-500/40 p-3 space-y-3">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-semibold text-purple-200">
                                  Editar Cuota #{activeEditingTileObj.number}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setEditingTile(null)}
                                  className="text-[11px] text-zinc-400 hover:text-white cursor-pointer"
                                >
                                  Cerrar
                                </button>
                              </div>

                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                <div className="space-y-1">
                                  <label className="text-[11px] text-zinc-400">Estado</label>
                                  <div className="grid grid-cols-2 gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => setTileTargetPaid(true)}
                                      className={`min-h-[40px] rounded-lg text-xs font-semibold border cursor-pointer ${
                                        tileTargetPaid
                                          ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                                          : 'bg-[#0b0a12] border-zinc-800 text-zinc-400'
                                      }`}
                                    >
                                      Pagada
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setTileTargetPaid(false)}
                                      className={`min-h-[40px] rounded-lg text-xs font-semibold border cursor-pointer ${
                                        !tileTargetPaid
                                          ? 'bg-purple-600/25 border-purple-400 text-purple-100'
                                          : 'bg-[#0b0a12] border-zinc-800 text-zinc-400'
                                      }`}
                                    >
                                      Pendiente
                                    </button>
                                  </div>
                                </div>

                                <div className="space-y-1">
                                  <label className="text-[11px] text-zinc-400">Fecha de pago</label>
                                  <input
                                    type="date"
                                    value={tileDateInput}
                                    onChange={(e) => setTileDateInput(e.target.value)}
                                    className="vault-input w-full min-h-[40px] rounded-lg px-2.5 py-1.5 text-xs text-white"
                                  />
                                </div>
                              </div>

                              {debtTxs.length > 0 && (
                                <div className="space-y-1">
                                  <label className="text-[11px] text-zinc-400">
                                    Asignar movimiento existente (opcional)
                                  </label>
                                  <select
                                    value={tileLinkedTxId}
                                    onChange={(e) => setTileLinkedTxId(e.target.value)}
                                    className="vault-input w-full min-h-[40px] rounded-lg px-2.5 py-1.5 text-xs text-white cursor-pointer"
                                  >
                                    <option value="" className="bg-[#12101c] text-zinc-300">
                                      Automático (por orden cronológico)
                                    </option>
                                    {debtTxs.map((tx) => (
                                      <option
                                        key={tx.id}
                                        value={tx.id}
                                        className="bg-[#12101c] text-white"
                                      >
                                        {formatDayMonthShort(tx.date, currentYear)} ·{' '}
                                        {formatCOP(tx.amount, false)} · {tx.description || tx.category}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              )}

                              {activeEditingTileObj.status !== 'paid' &&
                                activeEditingTileObj.status !== 'early' &&
                                tileTargetPaid &&
                                !tileLinkedTxId && (
                                  <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                                    <input
                                      type="checkbox"
                                      checked={tileRegisterTx}
                                      onChange={(e) => setTileRegisterTx(e.target.checked)}
                                      className="rounded border-purple-500/40 accent-purple-500"
                                    />
                                    Registrar también este pago como egreso en Movimientos
                                  </label>
                                )}

                              <div className="flex justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => setEditingTile(null)}
                                  className="min-h-[40px] px-3 py-1.5 rounded-lg text-xs text-zinc-400 hover:text-white cursor-pointer"
                                >
                                  Cancelar
                                </button>
                                <button
                                  type="button"
                                  disabled={savingTile}
                                  onClick={() =>
                                    void handleSaveTileEdit(debt, activeEditingTileObj)
                                  }
                                  className="neon-button min-h-[40px] px-4 py-1.5 rounded-lg text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
                                >
                                  {savingTile ? 'Guardando...' : 'Guardar cuota'}
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-col sm:flex-row gap-2">
                      <button
                        type="button"
                        disabled={isPaidOff || isPayingThis}
                        onClick={(e) => {
                          e.stopPropagation();
                          openPayModal(debt, 'same');
                        }}
                        className="neon-button min-h-[44px] flex-1 py-2.5 px-3 rounded-xl text-sm font-semibold text-white disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                      >
                        {isPaidOff
                          ? 'Deuda liquidada'
                          : isPayingThis
                            ? 'Registrando pago...'
                            : expectedPayments > 1
                              ? `Registrar Pago (${paidCount}/${expectedPayments})`
                              : 'Registrar Pago de Cuota'}
                      </button>
                      {!isPaidOff && (
                        <button
                          type="button"
                          disabled={isPayingThis}
                          onClick={(e) => {
                            e.stopPropagation();
                            openPayModal(debt, 'different');
                          }}
                          className="min-h-[44px] px-3.5 py-2.5 rounded-xl text-xs font-semibold border border-purple-500/40 bg-purple-500/10 hover:bg-purple-500/20 text-purple-200 transition-colors shrink-0 cursor-pointer"
                        >
                          Abonar / Otro monto
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ==================================================================== */}
      {/* SUB-PESTAÑA 2: ME DEBEN (kv_loans_given)                             */}
      {/* ==================================================================== */}
      {activeSubTab === 'me-deben' && (
        <div className="space-y-6">
          {/* Summary Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="vault-card-glow rounded-2xl p-4">
              <p className="text-xs text-purple-200 uppercase font-semibold">Total por Cobrar</p>
              <p className="text-xl font-extrabold text-emerald-400 mt-1 tabular-nums break-words">
                {formatMoney(totalToCollect, hideBalances)}
              </p>
            </div>
            <div className="vault-card rounded-2xl p-4">
              <p className="text-xs text-zinc-400 uppercase font-semibold">Préstamos Activos</p>
              <p className="text-xl font-bold text-white mt-1">
                {activeLoans.length} de {loansGiven.length}
              </p>
            </div>
            <div className="vault-card rounded-2xl p-4">
              <p className="text-xs text-zinc-400 uppercase font-semibold">Total Recuperado</p>
              <p className="text-xl font-bold text-purple-300 mt-1 tabular-nums break-words">
                {formatMoney(totalRecovered, hideBalances)}
              </p>
            </div>
          </div>

          {/* New Loan Form */}
          {showLoanForm && (
            <form onSubmit={handleLoanSubmit} className="vault-card rounded-2xl p-5 space-y-4">
              <h3 className="text-base font-semibold text-white">Registrar Préstamo Otorgado</h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-zinc-300">Persona *</label>
                  <input
                    type="text"
                    required
                    value={borrowerName}
                    onChange={(e) => setBorrowerName(e.target.value)}
                    placeholder="Ej. Carlos, Hermano, Juan"
                    className="vault-input w-full rounded-xl px-3.5 py-2.5"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-zinc-300">Motivo (opcional)</label>
                  <input
                    type="text"
                    value={loanDescription}
                    onChange={(e) => setLoanDescription(e.target.value)}
                    placeholder="Ej. Pasajes, almuerzo, préstamo urgente"
                    className="vault-input w-full rounded-xl px-3.5 py-2.5"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-zinc-300">
                    Monto prestado (COP) *
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    required
                    value={loanTotalInput}
                    onChange={(e) => setLoanTotalInput(e.target.value)}
                    placeholder="Ej. 150000"
                    className="vault-input w-full rounded-xl px-3.5 py-2.5"
                  />
                  {loanTotalInput && (
                    <p className="text-[11px] text-purple-300">
                      {formatCOP(parseCOPInput(loanTotalInput))}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-zinc-300">
                    Saldo pendiente actual (COP)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={loanRemainingInput}
                    onChange={(e) => setLoanRemainingInput(e.target.value)}
                    placeholder="Igual al monto prestado si no han abonado"
                    className="vault-input w-full rounded-xl px-3.5 py-2.5"
                  />
                  {loanRemainingInput && (
                    <p className="text-[11px] text-purple-300">
                      {formatCOP(parseCOPInput(loanRemainingInput))}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-zinc-300">Fecha del préstamo</label>
                  <input
                    type="date"
                    required
                    value={loanDate}
                    onChange={(e) => setLoanDate(e.target.value)}
                    className="vault-input w-full rounded-xl px-3.5 py-2.5"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-zinc-300">
                    Fecha acordada de pago (opcional)
                  </label>
                  <input
                    type="date"
                    value={loanDueDate}
                    onChange={(e) => setLoanDueDate(e.target.value)}
                    className="vault-input w-full rounded-xl px-3.5 py-2.5"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2.5 text-xs sm:text-sm text-zinc-300 cursor-pointer select-none pt-1">
                <input
                  type="checkbox"
                  checked={deductFromBalance}
                  onChange={(e) => setDeductFromBalance(e.target.checked)}
                  className="w-4 h-4 accent-purple-600"
                />
                Descontar de mi Saldo Actual hoy (registra un egreso en «Préstamo otorgado»)
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowLoanForm(false)}
                  className="min-h-[44px] px-4 py-2 rounded-xl text-sm text-zinc-400 hover:text-white transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submittingLoan}
                  className="neon-button px-5 py-2 rounded-xl text-sm font-semibold text-white disabled:opacity-50 cursor-pointer"
                >
                  {submittingLoan ? 'Guardando...' : 'Guardar Préstamo'}
                </button>
              </div>
            </form>
          )}

          {/* Loans List */}
          {loansGiven.length === 0 ? (
            <div className="vault-card rounded-2xl p-10 text-center space-y-2">
              <HandCoins className="w-8 h-8 text-emerald-400 mx-auto opacity-80" />
              <p className="text-base font-semibold text-white">Sin préstamos por cobrar</p>
              <p className="text-sm text-zinc-400">
                Registra aquí el dinero que prestas a amigos o familiares para hacer seguimiento a
                sus abonos sin mezclarlos con tu dinero disponible.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {loansGiven.map((loan) => {
                const isPaidOff = loan.status === 'paid' || loan.remaining_amount <= 0;
                const isOverdue = Boolean(!isPaidOff && loan.due_date && loan.due_date < todayISO);
                const recovered = Math.max(0, loan.total_amount - loan.remaining_amount);
                const progress =
                  loan.total_amount > 0
                    ? Math.min(100, Math.round((recovered / loan.total_amount) * 100))
                    : 100;
                const isRepayingThis = repayingLoanId === loan.id;

                return (
                  <article
                    key={loan.id}
                    className={`vault-card rounded-2xl p-5 flex flex-col justify-between gap-4 ${
                      isOverdue ? 'border-amber-500/40' : ''
                    }`}
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="text-base font-bold text-white inline-flex items-center gap-1.5">
                              <User className="w-4 h-4 text-purple-400 shrink-0" />
                              <span className="truncate">{loan.borrower_name}</span>
                            </h3>
                            {isPaidOff ? (
                              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                                Pagado
                              </span>
                            ) : isOverdue ? (
                              <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-300 border border-rose-500/35">
                                <AlertTriangle className="w-3 h-3" />
                                Vencido
                              </span>
                            ) : (
                              <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-purple-500/15 text-purple-300 border border-purple-500/30">
                                Activo
                              </span>
                            )}
                          </div>
                          {loan.description && (
                            <p className="text-xs text-zinc-400 mt-1">{loan.description}</p>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => void onDeleteLoanGiven(loan.id)}
                          title="Eliminar préstamo"
                          className="p-2 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 transition-colors shrink-0 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="grid grid-cols-2 gap-3 rounded-xl bg-[#0b0a12] border border-purple-500/15 p-3">
                        <div>
                          <p className="text-[11px] text-zinc-500">Me deben aún</p>
                          <p className="text-sm font-bold text-emerald-400 tabular-nums">
                            {formatMoney(loan.remaining_amount, hideBalances)}
                          </p>
                        </div>
                        <div>
                          <p className="text-[11px] text-zinc-500">Monto prestado</p>
                          <p className="text-sm font-bold text-white tabular-nums">
                            {formatMoney(loan.total_amount, hideBalances)}
                          </p>
                        </div>
                      </div>

                      {/* Recovery Progress */}
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs text-zinc-400">
                          <span>
                            Recuperado: {formatMoney(recovered, hideBalances, false)} /{' '}
                            {formatMoney(loan.total_amount, hideBalances, false)}
                          </span>
                          <span className="font-semibold text-emerald-300">{progress}%</span>
                        </div>
                        <div className="h-2 w-full rounded-full bg-zinc-900 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-purple-400"
                            style={{ width: `${progress}%` }}
                          />
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 text-xs text-zinc-400 flex-wrap">
                        <span className="inline-flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5 text-purple-400" />
                          Prestado: <strong className="text-zinc-200">{formatShortDate(loan.loan_date)}</strong>
                        </span>
                        {loan.due_date && (
                          <span className={isOverdue ? 'text-rose-300 font-semibold' : ''}>
                            Pago acordado:{' '}
                            <strong className={isOverdue ? 'text-rose-200' : 'text-zinc-200'}>
                              {formatShortDate(loan.due_date)}
                            </strong>
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Inline Repayment Form */}
                    {isRepayingThis ? (
                      <div className="rounded-xl bg-[#0b0a12] border border-purple-500/35 p-3.5 space-y-3">
                        <div className="space-y-1">
                          <label className="text-xs font-medium text-zinc-300">
                            Monto del abono (COP)
                          </label>
                          <input
                            type="text"
                            inputMode="numeric"
                            autoFocus
                            value={repayAmountInput}
                            onChange={(e) => setRepayAmountInput(e.target.value)}
                            placeholder="Ej. 50000"
                            className="vault-input w-full rounded-lg px-3 py-2"
                          />
                          {repayAmountInput && (
                            <p className="text-[11px] text-emerald-300">
                              {formatCOP(
                                Math.min(parseCOPInput(repayAmountInput), loan.remaining_amount)
                              )}
                            </p>
                          )}
                        </div>

                        <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={addRepayToBalance}
                            onChange={(e) => setAddRepayToBalance(e.target.checked)}
                            className="w-4 h-4 accent-purple-600"
                          />
                          Sumar a mi Saldo Actual (registra ingreso «Préstamo cobrado»)
                        </label>

                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setRepayingLoanId(null);
                              setRepayAmountInput('');
                            }}
                            className="min-h-[40px] px-3 py-1.5 rounded-lg text-xs text-zinc-400 hover:text-white cursor-pointer"
                          >
                            Cancelar
                          </button>
                          <button
                            type="button"
                            disabled={savingRepayment || parseCOPInput(repayAmountInput) <= 0}
                            onClick={() => void handleRepaymentSubmit(loan)}
                            className="neon-button px-4 py-1.5 rounded-lg text-xs font-semibold text-white disabled:opacity-45 cursor-pointer"
                          >
                            {savingRepayment ? 'Guardando...' : 'Confirmar abono'}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={isPaidOff}
                        onClick={() => {
                          setRepayingLoanId(loan.id);
                          setRepayAmountInput(String(Math.round(loan.remaining_amount)));
                          setAddRepayToBalance(true);
                        }}
                        className="neon-button w-full py-2.5 rounded-xl text-sm font-semibold text-white disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                      >
                        {isPaidOff ? 'Préstamo pagado' : 'Registrar abono'}
                      </button>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}
      {/* Modal de confirmación de monto / abono al pagar deuda */}
      <DebtPaymentConfirmModal
        debt={confirmDebtModal?.debt ?? null}
        initialMode={confirmDebtModal?.mode ?? 'same'}
        transactions={transactions}
        isSubmitting={Boolean(
          confirmDebtModal && payingKeys[`debt:${confirmDebtModal.debt.id}`]
        )}
        onClose={() => setConfirmDebtModal(null)}
        onConfirm={onPayInstallment}
      />
    </div>
  );
}
