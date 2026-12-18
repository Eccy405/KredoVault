import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Banknote,
  Calendar as CalendarIcon,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  MinusCircle,
  Plus,
  Save,
  Trash2,
} from 'lucide-react';
import {
  formatCOP,
  formatMonthLabel,
  formatShortDate,
  getCurrentMonthKey,
  getTodayISO,
  parseCOPInput,
} from '../lib/format';
import { getColombiaHolidaysForMonth } from '../lib/colombiaHolidays';
import {
  calculateMonthlySalaryPayments,
  calculateSalaryBreakdown,
  DEFAULT_SALARY_CONFIG,
  getLastDayOfMonth,
  shiftMonthKey,
  toISODate,
  type ScheduledSalaryPayment,
} from '../lib/salary';
import type {
  DeductionType,
  KvSalaryConfig,
  KvTransaction,
  PaymentFrequency,
  SalaryDeduction,
  ShiftRule,
  UpsertKvSalaryConfigInput,
} from '../types/database';

interface SalaryViewProps {
  salaryConfig: KvSalaryConfig | null;
  transactions: KvTransaction[];
  onSaveConfig: (input: UpsertKvSalaryConfigInput) => Promise<unknown>;
  onRegisterPayment: (payment: ScheduledSalaryPayment) => Promise<unknown>;
}

const WEEKDAY_HEADERS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

function createDeductionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `ded-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function parsePercentageInput(raw: string): number {
  const normalized = raw.replace(',', '.').replace(/[^\d.]/g, '');
  const parsed = Number.parseFloat(normalized);
  if (!Number.isFinite(parsed) || parsed <= 0) return 0;
  return Math.min(100, Math.round(parsed * 100) / 100);
}

export function SalaryView({
  salaryConfig,
  transactions,
  onSaveConfig,
  onRegisterPayment,
}: SalaryViewProps) {
  const [monthlyAmountInput, setMonthlyAmountInput] = useState('');
  const [transportAllowanceInput, setTransportAllowanceInput] = useState('');
  const [frequency, setFrequency] = useState<PaymentFrequency>('biweekly');
  const [payDay1, setPayDay1] = useState('15');
  const [payDay2, setPayDay2] = useState('31');
  const [excludeSaturdays, setExcludeSaturdays] = useState(true);
  const [excludeSundays, setExcludeSundays] = useState(true);
  const [nonWorkingDates, setNonWorkingDates] = useState<string[]>([]);
  const [shiftRule, setShiftRule] = useState<ShiftRule>('previous');
  const [autoRegister, setAutoRegister] = useState(true);
  const [deductions, setDeductions] = useState<SalaryDeduction[]>([]);

  // Mini formulario para agregar descuento de nómina
  const [newDedName, setNewDedName] = useState('');
  const [newDedType, setNewDedType] = useState<DeductionType>('percentage');
  const [newDedValue, setNewDedValue] = useState('');

  const [calendarMonth, setCalendarMonth] = useState(getCurrentMonthKey());
  const [saving, setSaving] = useState(false);
  const [registeringKey, setRegisteringKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const src = salaryConfig ?? DEFAULT_SALARY_CONFIG;
    setMonthlyAmountInput(src.monthly_amount > 0 ? String(Math.round(src.monthly_amount)) : '');
    setTransportAllowanceInput(
      src.transport_allowance > 0 ? String(Math.round(src.transport_allowance)) : ''
    );
    setFrequency(src.payment_frequency);
    if (src.payment_frequency === 'biweekly') {
      setPayDay1(String(src.pay_days[0] ?? 15));
      setPayDay2(String(src.pay_days[1] ?? 31));
    } else {
      setPayDay1(String(src.pay_days[0] ?? 30));
      setPayDay2('31');
    }
    setExcludeSaturdays(src.exclude_saturdays);
    setExcludeSundays(src.exclude_sundays);
    setNonWorkingDates(src.non_working_dates ?? []);
    setShiftRule(src.shift_rule);
    setAutoRegister(src.auto_register);
    setDeductions(src.deductions ?? []);
  }, [salaryConfig]);

  const parsedMonthlyAmount = parseCOPInput(monthlyAmountInput);
  const parsedTransportAllowance = parseCOPInput(transportAllowanceInput);

  const buildCurrentPayload = (overrides?: {
    nonWorkingDates?: string[];
    deductions?: SalaryDeduction[];
  }): UpsertKvSalaryConfigInput => {
    const d1 = Math.min(31, Math.max(1, Number(payDay1) || 15));
    const d2 = Math.min(31, Math.max(1, Number(payDay2) || 31));
    const payDays = frequency === 'biweekly' ? [d1, d2].sort((a, b) => a - b) : [d1];

    return {
      monthly_amount: parsedMonthlyAmount,
      transport_allowance: parsedTransportAllowance,
      payment_frequency: frequency,
      pay_days: payDays,
      exclude_saturdays: excludeSaturdays,
      exclude_sundays: excludeSundays,
      non_working_dates: (overrides?.nonWorkingDates ?? nonWorkingDates).sort(),
      shift_rule: shiftRule,
      auto_register: autoRegister,
      deductions: overrides?.deductions ?? deductions,
    };
  };

  const draftConfig = useMemo(
    () => buildCurrentPayload(),
    [
      parsedMonthlyAmount,
      parsedTransportAllowance,
      frequency,
      payDay1,
      payDay2,
      excludeSaturdays,
      excludeSundays,
      nonWorkingDates,
      shiftRule,
      autoRegister,
      deductions,
    ]
  );

  const salaryBreakdown = useMemo(
    () => calculateSalaryBreakdown(draftConfig),
    [draftConfig]
  );

  const hasSalud = useMemo(
    () => deductions.some((d) => d.name.trim().toLowerCase() === 'salud'),
    [deductions]
  );
  const hasPension = useMemo(
    () =>
      deductions.some((d) => {
        const n = d.name.trim().toLowerCase();
        return n === 'pensión' || n === 'pension';
      }),
    [deductions]
  );

  const currentMonthKey = getCurrentMonthKey();
  const currentMonthPayments = useMemo(
    () => calculateMonthlySalaryPayments(currentMonthKey, draftConfig),
    [currentMonthKey, draftConfig]
  );

  const calendarMonthPayments = useMemo(
    () => calculateMonthlySalaryPayments(calendarMonth, draftConfig),
    [calendarMonth, draftConfig]
  );

  const registeredSalaryDescriptions = useMemo(
    () =>
      new Set(
        transactions
          .filter((tx) => tx.type === 'income' && tx.category === 'Salario')
          .map((tx) => (tx.description ?? '').trim().toLowerCase())
      ),
    [transactions]
  );

  const persistDeductionsIfConfigured = async (nextDeductions: SalaryDeduction[]) => {
    setDeductions(nextDeductions);
    if (parsedMonthlyAmount > 0 && salaryConfig) {
      try {
        await onSaveConfig(buildCurrentPayload({ deductions: nextDeductions }));
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : 'No se pudieron guardar los descuentos en Supabase.'
        );
      }
    }
  };

  const handleAddPresetDeduction = async (presetName: string, percentage: number) => {
    setErrorMsg(null);
    const next: SalaryDeduction[] = [
      ...deductions,
      {
        id: createDeductionId(),
        name: presetName,
        type: 'percentage',
        value: percentage,
      },
    ];
    await persistDeductionsIfConfigured(next);
  };

  const handleAddCustomDeduction = async () => {
    setErrorMsg(null);
    const trimmedName = newDedName.trim();
    const numericVal =
      newDedType === 'percentage'
        ? parsePercentageInput(newDedValue)
        : parseCOPInput(newDedValue);

    if (!trimmedName || numericVal <= 0) {
      setErrorMsg('Ingresa un nombre y un valor mayor a 0 para el descuento.');
      return;
    }

    const next: SalaryDeduction[] = [
      ...deductions,
      {
        id: createDeductionId(),
        name: trimmedName,
        type: newDedType,
        value: numericVal,
      },
    ];
    setNewDedName('');
    setNewDedValue('');
    await persistDeductionsIfConfigured(next);
  };

  const handleRemoveDeduction = async (id: string) => {
    setErrorMsg(null);
    const next = deductions.filter((d) => d.id !== id);
    await persistDeductionsIfConfigured(next);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (parsedMonthlyAmount <= 0) {
      setErrorMsg('Ingresa un salario bruto mensual mayor a $ 0 COP.');
      return;
    }

    setSaving(true);
    try {
      await onSaveConfig(buildCurrentPayload());
      setFeedback(
        'Configuración de salario y descuentos guardada en Supabase. Se usará el Salario Neto Real en tus próximos pagos.'
      );
      setTimeout(() => setFeedback(null), 4000);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'No se pudo guardar la configuración de salario.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleToggleNonWorkingDate = async (isoDate: string) => {
    setErrorMsg(null);
    const exists = nonWorkingDates.includes(isoDate);
    const nextDates = exists
      ? nonWorkingDates.filter((d) => d !== isoDate)
      : [...nonWorkingDates, isoDate].sort();

    setNonWorkingDates(nextDates);

    if (parsedMonthlyAmount > 0) {
      try {
        await onSaveConfig(buildCurrentPayload({ nonWorkingDates: nextDates }));
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : 'No se pudo actualizar el calendario en Supabase.'
        );
      }
    }
  };

  const handleManualRegister = async (payment: ScheduledSalaryPayment) => {
    setErrorMsg(null);
    setRegisteringKey(payment.key);
    try {
      await onRegisterPayment(payment);
      setFeedback(
        `${payment.description} (${formatCOP(payment.amount)} neto) registrado en Movimientos.`
      );
      setTimeout(() => setFeedback(null), 4000);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo registrar el pago.');
    } finally {
      setRegisteringKey(null);
    }
  };

  // Build calendar grid (Monday-first)
  const calendarCells = useMemo(() => {
    const [yearStr, monthStr] = calendarMonth.split('-');
    const year = Number(yearStr);
    const month = Number(monthStr);
    const totalDays = getLastDayOfMonth(year, month);
    const firstDayOfWeek = new Date(year, month - 1, 1).getDay();
    const leadingBlanks = (firstDayOfWeek + 6) % 7;

    const cells: Array<{
      iso: string | null;
      dayNumber: number | null;
      dayOfWeek: number | null;
    }> = [];

    for (let i = 0; i < leadingBlanks; i++) {
      cells.push({ iso: null, dayNumber: null, dayOfWeek: null });
    }
    for (let day = 1; day <= totalDays; day++) {
      const dateObj = new Date(year, month - 1, day);
      cells.push({
        iso: toISODate(dateObj),
        dayNumber: day,
        dayOfWeek: dateObj.getDay(),
      });
    }
    return cells;
  }, [calendarMonth]);

  const paymentByActualDate = useMemo(() => {
    const map = new Map<string, ScheduledSalaryPayment>();
    for (const p of calendarMonthPayments) {
      map.set(p.actualDate, p);
    }
    return map;
  }, [calendarMonthPayments]);

  const shiftedNotices = useMemo(
    () =>
      calendarMonthPayments
        .filter((p) => p.shifted && p.shiftNotice)
        .map((p) => p.shiftNotice as string),
    [calendarMonthPayments]
  );

  const colombiaHolidaysThisMonth = useMemo(
    () => getColombiaHolidaysForMonth(calendarMonth),
    [calendarMonth]
  );

  const officialHolidayMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const h of colombiaHolidaysThisMonth) {
      const existing = map.get(h.date);
      map.set(h.date, existing ? `${existing} / ${h.name}` : h.name);
    }
    return map;
  }, [colombiaHolidaysThisMonth]);

  const nonWorkingDatesSet = useMemo(
    () => new Set(nonWorkingDates),
    [nonWorkingDates]
  );

  const todayISO = getTodayISO();

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-purple-400">
            Ingresos Recurrentes &amp; Nómina Real
          </p>
          <h2 className="text-2xl font-bold text-white tracking-tight">
            Salario y Calendario de Pagos
          </h2>
        </div>
        {salaryConfig && salaryConfig.monthly_amount > 0 && (
          <span className="self-start sm:self-auto text-xs font-medium px-3 py-1.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300">
            Arrastre mensual automático activo
          </span>
        )}
      </div>

      {/* Tarjeta Resumen de Nómina (Devengado vs. Deducciones vs. Neto) */}
      {parsedMonthlyAmount > 0 && (
        <section className="vault-card-glow rounded-2xl p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <p className="text-xs text-zinc-400 uppercase font-semibold">Total Devengado</p>
              <p className="text-xl font-bold text-white mt-1 tabular-nums break-words">
                {formatCOP(salaryBreakdown.grossMonthly)}
              </p>
              <p className="text-[11px] text-zinc-400 mt-0.5 tabular-nums">
                Básico: {formatCOP(salaryBreakdown.baseSalary, false)}
                {salaryBreakdown.transportAllowance > 0
                  ? ` + Auxilio: ${formatCOP(salaryBreakdown.transportAllowance, false)}`
                  : ''}
              </p>
            </div>

            <div>
              <p className="text-xs text-zinc-400 uppercase font-semibold">Descuentos Empresa</p>
              <p
                className={`text-xl font-bold mt-1 tabular-nums break-words ${
                  salaryBreakdown.totalDeductions > 0 ? 'text-rose-300' : 'text-zinc-400'
                }`}
              >
                {salaryBreakdown.totalDeductions > 0
                  ? `-${formatCOP(salaryBreakdown.totalDeductions)}`
                  : formatCOP(0)}
              </p>
              <p className="text-[11px] text-zinc-400 mt-0.5">
                {deductions.length === 0
                  ? 'Sin descuentos configurados'
                  : 'Calculado sobre básico'}
              </p>
            </div>

            <div>
              <p className="text-xs text-emerald-300 uppercase font-semibold">
                Salario Neto Real (a tu cuenta)
              </p>
              <p className="text-2xl font-extrabold text-emerald-400 mt-1 tabular-nums break-words">
                {formatCOP(salaryBreakdown.netMonthly)}{' '}
                <span className="text-xs font-medium text-emerald-300/80">/ mes</span>
              </p>
              {frequency === 'biweekly' && (
                <p className="text-xs text-purple-200 mt-1 tabular-nums">
                  Quincena 1:{' '}
                  <strong className="text-white">
                    {formatCOP(salaryBreakdown.firstPaymentNet, false)}
                  </strong>{' '}
                  · Quincena 2:{' '}
                  <strong className="text-white">
                    {formatCOP(salaryBreakdown.secondPaymentNet, false)}
                  </strong>
                </p>
              )}
            </div>
          </div>
        </section>
      )}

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

      {/* Top Grid: Config Form + Current Month Payments */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Panel de Configuración del Salario */}
        <form onSubmit={handleSave} className="lg:col-span-7 vault-card rounded-2xl p-5 space-y-5">
          <div className="flex items-center gap-2">
            <Banknote className="w-5 h-5 text-purple-400" />
            <h3 className="text-base font-semibold text-white">Configuración del Salario</h3>
          </div>

          {/* Salario Básico + Auxilio de Transporte */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-300">
                Salario Básico Mensual (COP) *
              </label>
              <input
                type="text"
                inputMode="numeric"
                required
                value={monthlyAmountInput}
                onChange={(e) => setMonthlyAmountInput(e.target.value)}
                placeholder="Ej. 1850905"
                className="vault-input w-full rounded-xl px-3.5 py-2.5 text-base font-semibold"
              />
              <p className="text-[11px] text-zinc-400">
                Base salarial sobre la que se calculan Salud, Pensión y descuentos en %.
              </p>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-300">
                Auxilio de Transporte / No salarial (COP)
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={transportAllowanceInput}
                onChange={(e) => setTransportAllowanceInput(e.target.value)}
                placeholder="Ej. 249095 (opcional)"
                className="vault-input w-full rounded-xl px-3.5 py-2.5 text-base font-semibold"
              />
              <p className="text-[11px] text-zinc-400">
                Se suma a tu pago pero NO genera descuentos de Salud ni Pensión.
              </p>
            </div>
          </div>

          {/* Frecuencia y días */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1.5 sm:col-span-1">
              <label className="text-xs font-medium text-zinc-300">Frecuencia</label>
              <select
                value={frequency}
                onChange={(e) => {
                  const next = e.target.value as PaymentFrequency;
                  setFrequency(next);
                  if (next === 'biweekly') {
                    setPayDay1('15');
                    setPayDay2('31');
                  } else {
                    setPayDay1('30');
                  }
                }}
                className="vault-input w-full rounded-xl px-3 py-2.5"
              >
                <option value="biweekly">Quincenal (15 y fin de mes)</option>
                <option value="monthly">Mensual</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-300">
                {frequency === 'biweekly' ? 'Día Quincena 1' : 'Día de pago'}
              </label>
              <input
                type="number"
                inputMode="numeric"
                min={1}
                max={31}
                required
                value={payDay1}
                onChange={(e) => setPayDay1(e.target.value)}
                className="vault-input w-full rounded-xl px-3 py-2.5"
              />
            </div>

            {frequency === 'biweekly' && (
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-zinc-300">
                  Día Quincena 2 (31 = fin mes)
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={31}
                  required
                  value={payDay2}
                  onChange={(e) => setPayDay2(e.target.value)}
                  className="vault-input w-full rounded-xl px-3 py-2.5"
                />
              </div>
            )}
          </div>

          {/* Descuentos de nómina (Empresa) */}
          <div className="rounded-xl bg-[#0b0a12] border border-purple-500/20 p-4 space-y-3.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <MinusCircle className="w-4 h-4 text-rose-400 shrink-0" />
                <p className="text-xs font-semibold uppercase tracking-wider text-zinc-300">
                  Descuentos de nómina (Empresa)
                </p>
              </div>

              {/* Botones rápidos 1 clic Colombia */}
              {(!hasSalud || !hasPension) && (
                <div className="flex flex-wrap gap-1.5">
                  {!hasSalud && (
                    <button
                      type="button"
                      onClick={() => void handleAddPresetDeduction('Salud', 4)}
                      className="min-h-[36px] px-2.5 py-1 rounded-lg text-xs font-semibold bg-purple-600/20 hover:bg-purple-600/35 border border-purple-500/40 text-purple-200 transition-colors cursor-pointer"
                    >
                      + Salud (4 %)
                    </button>
                  )}
                  {!hasPension && (
                    <button
                      type="button"
                      onClick={() => void handleAddPresetDeduction('Pensión', 4)}
                      className="min-h-[36px] px-2.5 py-1 rounded-lg text-xs font-semibold bg-purple-600/20 hover:bg-purple-600/35 border border-purple-500/40 text-purple-200 transition-colors cursor-pointer"
                    >
                      + Pensión (4 %)
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Lista de descuentos configurados */}
            {salaryBreakdown.items.length > 0 ? (
              <div className="space-y-2">
                {salaryBreakdown.items.map(({ deduction, monthlyAmount, perPaymentAmount }) => (
                  <div
                    key={deduction.id}
                    className="rounded-xl bg-[#12101c] border border-zinc-800/90 px-3 py-2.5 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-white truncate">
                        {deduction.name}{' '}
                        <span className="text-xs font-normal text-zinc-400">
                          ·{' '}
                          {deduction.type === 'percentage'
                            ? `${deduction.value} %`
                            : 'Monto fijo'}
                        </span>
                      </p>
                      <p className="text-xs text-rose-300 tabular-nums mt-0.5">
                        -{formatCOP(monthlyAmount)} / mes
                        {frequency === 'biweekly' && (
                          <span className="text-zinc-400">
                            {' '}
                            (-{formatCOP(perPaymentAmount, false)} / quincena)
                          </span>
                        )}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleRemoveDeduction(deduction.id)}
                      title={`Eliminar ${deduction.name}`}
                      className="p-2 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 transition-colors shrink-0 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-zinc-500">
                Agrega Salud, Pensión, Fondo de empleados o libranzas para calcular tu salario neto
                real.
              </p>
            )}

            {/* Formulario compacto para agregar descuento */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-1">
              <input
                type="text"
                value={newDedName}
                onChange={(e) => setNewDedName(e.target.value)}
                placeholder="Ej. Fondo empleados, Libranza"
                className="vault-input sm:col-span-5 rounded-xl px-3 py-2"
              />
              <select
                value={newDedType}
                onChange={(e) => {
                  setNewDedType(e.target.value as DeductionType);
                  setNewDedValue('');
                }}
                className="vault-input sm:col-span-3 rounded-xl px-2.5 py-2"
              >
                <option value="percentage">Porcentaje (%)</option>
                <option value="fixed">Fijo (COP/mes)</option>
              </select>
              <input
                type="text"
                inputMode={newDedType === 'percentage' ? 'decimal' : 'numeric'}
                value={newDedValue}
                onChange={(e) => setNewDedValue(e.target.value)}
                placeholder={newDedType === 'percentage' ? 'Ej. 4' : 'Ej. 80000'}
                className="vault-input sm:col-span-2 rounded-xl px-3 py-2"
              />
              <button
                type="button"
                onClick={() => void handleAddCustomDeduction()}
                className="sm:col-span-2 min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold bg-purple-600/25 hover:bg-purple-600/40 border border-purple-500/45 text-purple-100 inline-flex items-center justify-center gap-1 transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Agregar
              </button>
            </div>
          </div>

          {/* Reglas de días hábiles */}
          <div className="rounded-xl bg-[#0b0a12] border border-purple-500/15 p-4 space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Reglas de días hábiles y automatización
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="flex items-center gap-2.5 text-sm text-zinc-200 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={excludeSaturdays}
                  onChange={(e) => setExcludeSaturdays(e.target.checked)}
                  className="w-4 h-4 accent-purple-600"
                />
                No pagan sábados
              </label>

              <label className="flex items-center gap-2.5 text-sm text-zinc-200 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={excludeSundays}
                  onChange={(e) => setExcludeSundays(e.target.checked)}
                  className="w-4 h-4 accent-purple-600"
                />
                No pagan domingos
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div className="space-y-1">
                <label className="text-xs text-zinc-400">Si cae en día no hábil, mover al:</label>
                <select
                  value={shiftRule}
                  onChange={(e) => setShiftRule(e.target.value as ShiftRule)}
                  className="vault-input w-full rounded-xl px-3 py-2"
                >
                  <option value="previous">Día hábil anterior</option>
                  <option value="next">Día hábil siguiente</option>
                </select>
              </div>

              <label className="flex items-center gap-2.5 text-sm text-zinc-200 cursor-pointer select-none sm:pt-5">
                <input
                  type="checkbox"
                  checked={autoRegister}
                  onChange={(e) => setAutoRegister(e.target.checked)}
                  className="w-4 h-4 accent-purple-600"
                />
                Registro automático mensual
              </label>
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 flex-wrap">
            <p className="text-[11px] text-zinc-500">
              Editar tu salario o descuentos no altera ingresos históricos ya guardados.
            </p>
            <button
              type="submit"
              disabled={saving}
              className="neon-button px-5 py-2.5 rounded-xl text-sm font-semibold text-white inline-flex items-center gap-2 disabled:opacity-50 cursor-pointer"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Guardando...' : 'Guardar Configuración'}
            </button>
          </div>
        </form>

        {/* Pagos netos programados del mes actual */}
        <section className="lg:col-span-5 vault-card rounded-2xl p-5 flex flex-col justify-between gap-4">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-purple-400" />
                <h3 className="text-base font-semibold text-white">
                  Pagos Netos de {formatMonthLabel(currentMonthKey)}
                </h3>
              </div>
              <span className="text-xs text-zinc-400">
                {frequency === 'biweekly' ? 'Quincenal' : 'Mensual'}
              </span>
            </div>

            {currentMonthPayments.length === 0 ? (
              <div className="py-10 text-center text-sm text-zinc-500">
                Ingresa tu salario mensual y guarda la configuración para calcular tus fechas exactas
                de pago neto.
              </div>
            ) : (
              <div className="space-y-3">
                {currentMonthPayments.map((payment) => {
                  const isRegistered = registeredSalaryDescriptions.has(
                    payment.description.trim().toLowerCase()
                  );
                  const isDue = payment.actualDate <= todayISO;

                  return (
                    <div
                      key={payment.key}
                      className="rounded-xl bg-[#0b0a12] border border-purple-500/20 p-4 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-bold text-white">{payment.label}</p>
                          <p className="text-xs text-zinc-400 mt-0.5">
                            Fecha hábil:{' '}
                            <strong className="text-purple-300">
                              {formatShortDate(payment.actualDate)}
                            </strong>
                          </p>
                        </div>
                        {isRegistered ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 shrink-0">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Registrado
                          </span>
                        ) : (
                          <span
                            className={`text-[11px] font-semibold px-2.5 py-1 rounded-lg border shrink-0 ${
                              isDue
                                ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                                : 'bg-zinc-900 text-zinc-400 border-zinc-700'
                            }`}
                          >
                            {isDue ? 'Disponible' : 'Pendiente'}
                          </span>
                        )}
                      </div>

                      <p className="text-lg font-extrabold text-emerald-400 tabular-nums">
                        {formatCOP(payment.amount)}{' '}
                        <span className="text-[11px] font-medium text-zinc-400">neto</span>
                      </p>

                      {payment.shiftNotice && (
                        <p className="text-[11px] text-amber-300/90 bg-amber-500/10 border border-amber-500/25 rounded-lg px-2.5 py-1.5">
                          {payment.shiftNotice}
                        </p>
                      )}

                      {!isRegistered && (
                        <button
                          type="button"
                          disabled={registeringKey === payment.key}
                          onClick={() => void handleManualRegister(payment)}
                          className="min-h-[44px] w-full py-2 rounded-xl text-xs font-semibold border border-purple-500/40 bg-purple-600/20 hover:bg-purple-600/35 text-purple-100 transition-colors disabled:opacity-45 cursor-pointer"
                        >
                          {registeringKey === payment.key
                            ? 'Registrando...'
                            : 'Registrar pago ahora'}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <p className="text-[11px] text-zinc-500">
            Al registrarse, se guarda el <strong className="text-zinc-300">Salario Neto Real</strong>{' '}
            en <code className="text-zinc-300">kv_transactions</code> bajo categoría{' '}
            <strong className="text-zinc-300">Salario</strong> sin duplicados.
          </p>
        </section>
      </div>

      {/* Interactive Holiday / Non-Working Days Calendar */}
      <section className="vault-card rounded-2xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <CalendarIcon className="w-4 h-4 text-purple-400" />
              <h3 className="text-base font-semibold text-white">
                Calendario de Festivos y Días No Hábiles
              </h3>
            </div>
            <p className="text-xs text-zinc-400 mt-0.5">
              Haz clic en cualquier día para marcarlo o desmarcarlo como festivo / día que no pagan.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 self-start sm:self-auto max-w-full">
            <button
              type="button"
              onClick={() => setCalendarMonth((m) => shiftMonthKey(m, -1))}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-[#0b0a12] border border-purple-500/25 hover:border-purple-400 text-zinc-300 transition-colors cursor-pointer"
              aria-label="Mes anterior"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-xs sm:text-sm font-semibold text-white min-w-[116px] sm:min-w-[140px] text-center">
              {formatMonthLabel(calendarMonth)}
            </span>
            <button
              type="button"
              onClick={() => setCalendarMonth((m) => shiftMonthKey(m, 1))}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-[#0b0a12] border border-purple-500/25 hover:border-purple-400 text-zinc-300 transition-colors cursor-pointer"
              aria-label="Mes siguiente"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setCalendarMonth(getCurrentMonthKey())}
              className="min-h-[44px] px-3 py-1.5 rounded-xl text-xs font-medium bg-[#0b0a12] border border-zinc-800 hover:border-purple-500/40 text-zinc-300 cursor-pointer"
            >
              Hoy
            </button>
          </div>
        </div>

        {/* Shifted paydays notice */}
        {shiftedNotices.length > 0 && (
          <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 p-3.5 space-y-1">
            {shiftedNotices.map((notice) => (
              <p key={notice} className="text-xs text-amber-200 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
                {notice}
              </p>
            ))}
          </div>
        )}

        {/* Weekday Headers */}
        <div className="grid grid-cols-7 gap-1 sm:gap-1.5 text-center">
          {WEEKDAY_HEADERS.map((day) => (
            <div key={day} className="text-[11px] font-semibold uppercase text-zinc-500 py-1">
              {day}
            </div>
          ))}

          {calendarCells.map((cell, idx) => {
            if (!cell.iso || cell.dayNumber === null) {
              return <div key={`blank-${idx}`} className="min-h-[48px] sm:h-16 rounded-xl bg-transparent" />;
            }

            const officialHolidayName = officialHolidayMap.get(cell.iso) ?? null;
            const isManualHoliday = nonWorkingDatesSet.has(cell.iso);
            const isWeekendBlocked =
              (excludeSaturdays && cell.dayOfWeek === 6) ||
              (excludeSundays && cell.dayOfWeek === 0);
            const payment = paymentByActualDate.get(cell.iso);
            const isToday = cell.iso === todayISO;

            let cellStyle =
              'bg-[#0b0a12] border-zinc-800/80 text-zinc-200 hover:border-purple-500/60';

            if (payment) {
              cellStyle =
                'bg-emerald-500/15 border-emerald-400/70 text-emerald-200 shadow-[0_0_16px_-6px_rgba(16,185,129,0.7)] hover:border-emerald-300';
            } else if (officialHolidayName) {
              cellStyle =
                'bg-amber-500/15 border-amber-400/65 text-amber-200 hover:border-amber-300';
            } else if (isManualHoliday) {
              cellStyle =
                'bg-rose-500/15 border-rose-500/60 text-rose-200 hover:border-rose-400';
            } else if (isWeekendBlocked) {
              cellStyle =
                'bg-zinc-900/70 border-zinc-800/60 text-zinc-500 hover:border-purple-500/40';
            }

            return (
              <button
                key={cell.iso}
                type="button"
                onClick={() => void handleToggleNonWorkingDate(cell.iso!)}
                title={
                  payment
                    ? `${payment.label}: ${formatCOP(payment.amount)} neto`
                    : officialHolidayName
                      ? `Festivo Colombia: ${officialHolidayName}`
                      : isManualHoliday
                        ? 'Día no hábil personalizado (clic para quitar)'
                        : 'Clic para marcar como día no hábil personalizado'
                }
                className={`min-h-[48px] sm:h-16 rounded-xl border p-1 sm:p-1.5 flex flex-col items-start justify-between transition-colors cursor-pointer text-left min-w-0 ${cellStyle} ${
                  isToday ? 'ring-1 ring-purple-400' : ''
                }`}
              >
                <div className="w-full flex items-center justify-between">
                  <span className="text-xs sm:text-sm font-bold leading-none">
                    {cell.dayNumber}
                  </span>
                  {isToday && (
                    <span className="w-1.5 h-1.5 rounded-full bg-purple-400" title="Hoy" />
                  )}
                </div>

                <div className="w-full truncate text-[9px] sm:text-[10px] font-semibold leading-tight">
                  {payment ? (
                    <span className="text-emerald-300">Pago</span>
                  ) : officialHolidayName ? (
                    <span className="text-amber-300">Festivo</span>
                  ) : isManualHoliday ? (
                    <span className="text-rose-300">Manual</span>
                  ) : isWeekendBlocked ? (
                    <span className="text-zinc-500">No hábil</span>
                  ) : null}
                </div>
              </button>
            );
          })}
        </div>

        {/* Festivos oficiales de Colombia del mes visible */}
        <div className="rounded-xl bg-[#0b0a12] border border-amber-500/20 p-3.5 space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-300">
            Festivos oficiales de Colombia en {formatMonthLabel(calendarMonth)}
          </p>
          {colombiaHolidaysThisMonth.length === 0 ? (
            <p className="text-xs text-zinc-500">
              No hay festivos oficiales de Colombia en este mes.
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {colombiaHolidaysThisMonth.map((holiday) => (
                <span
                  key={`${holiday.date}-${holiday.name}`}
                  className="inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-lg bg-amber-500/10 border border-amber-400/35 text-amber-200"
                >
                  <strong className="text-amber-300">
                    {formatShortDate(holiday.date).replace(/\s\d{4}$/, '')}
                  </strong>
                  <span>· {holiday.name}</span>
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Legend */}
        <div className="flex flex-wrap items-center gap-4 pt-2 border-t border-zinc-800/80 text-xs text-zinc-400">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded bg-emerald-500/30 border border-emerald-400" />
            Día de pago calculado
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded bg-amber-500/30 border border-amber-400" />
            Festivo oficial Colombia
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded bg-rose-500/30 border border-rose-500" />
            Día no hábil manual
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded bg-zinc-900 border border-zinc-700" />
            Fin de semana bloqueado
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-purple-400" />
            Hoy
          </span>
        </div>
      </section>
    </div>
  );
}
