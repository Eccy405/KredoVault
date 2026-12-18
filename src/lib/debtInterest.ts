import type { KvDebt, KvTransaction } from '../types/database';

export interface DebtInterestSummary {
  baseCapital: number;
  fullAmountWithInterest: number;
  totalInterest: number;
  hasInterest: boolean;
  interestRatio: number; // 0..0.95
  estimatedPerInstallmentCapital: number;
  estimatedPerInstallmentInterest: number;
}

export interface InstallmentSplit {
  totalPaid: number;
  capitalPortion: number;
  interestPortion: number;
  isInterestFreeAbono: boolean;
}

export interface DebtPaymentOptions {
  customAmount?: number;
  customDate?: string;
  customDescription?: string;
  isCapitalAbono?: boolean;
  applyInterestToAbono?: boolean;
}

export interface DebtPaymentImpact {
  cashOutflow: number;
  capitalApplied: number;
  interestPaid: number;
  nextRemaining: number;
  nextPaidInstallments: number;
  nextStatus: 'active' | 'paid';
  txDescription: string;
}

/**
 * Calcula Capital inicial, Monto completo con intereses e Intereses totales estimados
 * de una deuda sin alterar el flujo de caja mensual ni generar doble conteo.
 */
export function computeDebtInterestSummary(
  debt: Pick<
    KvDebt,
    'total_amount' | 'monthly_payment' | 'total_installments' | 'interest_rate'
  >
): DebtInterestSummary {
  const baseCapital = Math.max(0, Math.round(debt.total_amount));
  const installments = Math.max(1, Math.round(debt.total_installments || 1));
  const perInstallment = Math.max(0, Math.round(debt.monthly_payment));
  const projectedByInstallments = perInstallment * installments;

  let fullAmountWithInterest = Math.max(baseCapital, projectedByInstallments);

  // Si la deuda tiene tasa mensual explícita y las cuotas no reflejan aún el interés, estimar interés simple sobre capital
  const rate = Number(debt.interest_rate ?? 0);
  if (rate > 0 && projectedByInstallments <= baseCapital && baseCapital > 0) {
    const estimatedInterest = Math.round(baseCapital * (rate / 100) * installments);
    fullAmountWithInterest = baseCapital + estimatedInterest;
  }

  const totalInterest = Math.max(0, fullAmountWithInterest - baseCapital);
  const hasInterest = totalInterest > 0;
  const interestRatio =
    hasInterest && fullAmountWithInterest > 0
      ? Math.min(0.95, totalInterest / fullAmountWithInterest)
      : 0;

  const estimatedPerInstallmentInterest = hasInterest
    ? Math.round(perInstallment * interestRatio)
    : 0;
  const estimatedPerInstallmentCapital = Math.max(
    0,
    perInstallment - estimatedPerInstallmentInterest
  );

  return {
    baseCapital,
    fullAmountWithInterest,
    totalInterest,
    hasInterest,
    interestRatio,
    estimatedPerInstallmentCapital,
    estimatedPerInstallmentInterest,
  };
}

/**
 * Determina cuánto correspondió a capital y cuánto a interés en una cuota o movimiento.
 * Los abonos extraordinarios a capital marcados sin interés tienen 0 de interés.
 */
export function splitInstallmentCapitalAndInterest(
  debt: Pick<
    KvDebt,
    'total_amount' | 'remaining_amount' | 'monthly_payment' | 'total_installments' | 'interest_rate'
  >,
  amount: number,
  options?: {
    txDescription?: string | null;
    isCapitalAbono?: boolean;
    applyInterestToAbono?: boolean;
  }
): InstallmentSplit {
  const safeAmount = Math.max(0, Math.round(amount));
  if (safeAmount <= 0) {
    return { totalPaid: 0, capitalPortion: 0, interestPortion: 0, isInterestFreeAbono: false };
  }

  const descLower = (options?.txDescription ?? '').toLowerCase();
  const markedNoInterest =
    descLower.includes('sin interés') ||
    descLower.includes('sin interes') ||
    (Boolean(options?.isCapitalAbono) && !options?.applyInterestToAbono);

  if (markedNoInterest) {
    return {
      totalPaid: safeAmount,
      capitalPortion: safeAmount,
      interestPortion: 0,
      isInterestFreeAbono: true,
    };
  }

  const summary = computeDebtInterestSummary(debt);
  if (!summary.hasInterest) {
    return {
      totalPaid: safeAmount,
      capitalPortion: safeAmount,
      interestPortion: 0,
      isInterestFreeAbono: Boolean(options?.isCapitalAbono),
    };
  }

  // Si la entidad sí aplica interés a un abono y hay tasa mensual explícita, calcular sobre saldo/monto
  const rate = Number(debt.interest_rate ?? 0);
  let interestPortion: number;
  if (rate > 0 && debt.remaining_amount > 0) {
    const monthlyInterest = Math.round(debt.remaining_amount * (rate / 100));
    interestPortion = Math.min(safeAmount, monthlyInterest);
  } else {
    interestPortion = Math.min(safeAmount, Math.round(safeAmount * summary.interestRatio));
  }

  const capitalPortion = Math.max(0, safeAmount - interestPortion);
  return {
    totalPaid: safeAmount,
    capitalPortion,
    interestPortion,
    isInterestFreeAbono: false,
  };
}

/**
 * Calcula el impacto exacto de un pago o abono sobre `kv_debts` y `kv_transactions`.
 * Por defecto los abonos extraordinarios a capital no generan interés adicional salvo que
 * `applyInterestToAbono` esté activado explícitamente para la entidad.
 */
export function computeDebtPaymentImpact(
  debt: KvDebt,
  options?: DebtPaymentOptions
): DebtPaymentImpact {
  const requestedAmount =
    options?.customAmount && options.customAmount > 0
      ? Math.round(options.customAmount)
      : Math.round(debt.monthly_payment);

  const isCapitalAbono = Boolean(options?.isCapitalAbono);
  const applyInterestToAbono = Boolean(options?.applyInterestToAbono);

  // Si es abono sin interés, tope en remaining_amount; si aplica interés, permitir cubrir capital + interés
  const split = splitInstallmentCapitalAndInterest(debt, requestedAmount, {
    isCapitalAbono,
    applyInterestToAbono,
  });

  const capitalApplied = Math.min(
    debt.remaining_amount,
    isCapitalAbono && !applyInterestToAbono ? requestedAmount : Math.max(split.capitalPortion, requestedAmount - split.interestPortion)
  );
  const interestPaid = isCapitalAbono && !applyInterestToAbono ? 0 : split.interestPortion;
  const cashOutflow = isCapitalAbono && !applyInterestToAbono
    ? capitalApplied
    : Math.min(requestedAmount, capitalApplied + interestPaid);

  const nextRemaining = Math.max(0, debt.remaining_amount - capitalApplied);

  let nextPaidInstallments = debt.paid_installments;
  if (nextRemaining <= 0) {
    nextPaidInstallments = Math.max(debt.paid_installments, debt.total_installments);
  } else if (debt.monthly_payment > 0) {
    if (!isCapitalAbono && cashOutflow >= debt.monthly_payment * 0.9) {
      nextPaidInstallments = Math.min(
        debt.total_installments,
        debt.paid_installments + Math.max(1, Math.round(cashOutflow / debt.monthly_payment))
      );
    } else {
      nextPaidInstallments = Math.max(
        debt.paid_installments,
        Math.min(
          debt.total_installments,
          Math.floor((debt.total_amount - nextRemaining) / debt.monthly_payment)
        )
      );
    }
  } else {
    nextPaidInstallments = Math.min(debt.total_installments, debt.paid_installments + 1);
  }

  const nextStatus: 'active' | 'paid' = nextRemaining <= 0 ? 'paid' : 'active';

  let txDescription = options?.customDescription?.trim() || '';
  if (!txDescription) {
    if (isCapitalAbono) {
      txDescription = applyInterestToAbono
        ? `Abono a deuda (con interés) - ${debt.name} (${debt.creditor})`
        : `Abono a capital (sin interés) - ${debt.name} (${debt.creditor})`;
    } else {
      txDescription = `Cuota #${nextPaidInstallments} - ${debt.name} (${debt.creditor})`;
    }
  }

  return {
    cashOutflow,
    capitalApplied,
    interestPaid,
    nextRemaining,
    nextPaidInstallments,
    nextStatus,
    txDescription,
  };
}

/**
 * Obtiene el último monto pagado para una deuda desde `kv_transactions`
 * (respaldo: `Math.min(debt.monthly_payment, debt.remaining_amount)`).
 */
export function getLastDebtPaymentAmount(
  debt: KvDebt,
  transactions: KvTransaction[]
): { amount: number; fromHistory: boolean; lastDate: string | null } {
  const latest = transactions
    .filter((tx) => tx.type === 'expense' && tx.debt_id === debt.id && tx.amount > 0)
    .sort((a, b) => {
      const byDate = b.date.localeCompare(a.date);
      return byDate !== 0 ? byDate : b.created_at.localeCompare(a.created_at);
    })[0];

  if (latest) {
    return {
      amount: Math.min(Math.round(latest.amount), Math.max(debt.remaining_amount, Math.round(latest.amount))),
      fromHistory: true,
      lastDate: latest.date,
    };
  }

  return {
    amount: Math.min(Math.round(debt.monthly_payment), Math.round(debt.remaining_amount)),
    fromHistory: false,
    lastDate: null,
  };
}
