import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ArrowDownCircle,
  ArrowUpCircle,
  Check,
  Download,
  Eye,
  EyeOff,
  Filter,
  Link2,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  formatCOP,
  formatMoney,
  formatShortDate,
  getTodayISO,
  parseCOPInput,
} from '../lib/format';
import { exportTransactionsToExcelXLSX } from '../lib/excelExport';
import {
  getEffectiveSubscriptionAmount,
  getSubscriptionPaymentDescription,
} from '../lib/subscriptions';
import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  SUBSCRIPTION_CATEGORIES,
  type KvDebt,
  type KvSubscription,
  type KvTransaction,
  type NewKvTransactionInput,
  type TransactionFilterOptions,
  type TransactionType,
} from '../types/database';

interface TransactionsViewProps {
  transactions: KvTransaction[];
  debts: KvDebt[];
  subscriptions: KvSubscription[];
  selectedMonth: string;
  hideBalances?: boolean;
  onToggleHideBalances?: () => void;
  initialFilter?: TransactionFilterOptions | null;
  onClearInitialFilter?: () => void;
  onMonthChange: (month: string) => void;
  onAddTransaction: (input: NewKvTransactionInput) => Promise<unknown>;
  onEditTransaction: (
    id: string,
    patch: Partial<Pick<KvTransaction, 'category' | 'description' | 'amount' | 'date' | 'debt_id'>>
  ) => Promise<unknown>;
  onUpdateTransactionCategory: (id: string, category: string) => Promise<unknown>;
  onDeleteTransaction: (id: string) => Promise<void>;
}

export function TransactionsView({
  transactions,
  debts,
  subscriptions,
  selectedMonth,
  hideBalances = false,
  onToggleHideBalances,
  initialFilter,
  onClearInitialFilter,
  onMonthChange,
  onAddTransaction,
  onEditTransaction,
  onDeleteTransaction,
}: TransactionsViewProps) {
  const [type, setType] = useState<TransactionType>('expense');
  const [category, setCategory] = useState<string>(EXPENSE_CATEGORIES[1]); // Comida
  const [amountInput, setAmountInput] = useState('');
  const [description, setDescription] = useState('');
  const [date, setDate] = useState(getTodayISO());
  const [linkedTarget, setLinkedTarget] = useState<string>(''); // '', 'debt:<id>', 'sub:<id>'
  const [submitting, setSubmitting] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);
  const [editingTxId, setEditingTxId] = useState<string | null>(null);
  const [editCategory, setEditCategory] = useState('');
  const [editAmountInput, setEditAmountInput] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editDebtId, setEditDebtId] = useState<string>('');
  const [updatingTxId, setUpdatingTxId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const activeDebts = useMemo(
    () => debts.filter((d) => d.status === 'active' && d.remaining_amount > 0),
    [debts]
  );
  const activeSubscriptions = useMemo(
    () => subscriptions.filter((s) => s.is_active),
    [subscriptions]
  );
  const debtById = useMemo(() => new Map(debts.map((d) => [d.id, d])), [debts]);

  // Filters
  const [filterType, setFilterType] = useState<'all' | TransactionType>(
    initialFilter?.type ?? 'all'
  );
  const [filterCategory, setFilterCategory] = useState<string>(
    initialFilter?.category ?? 'all'
  );
  const [searchTerm, setSearchTerm] = useState('');

  useEffect(() => {
    if (!initialFilter) return;
    setFilterType(initialFilter.type ?? 'all');
    setFilterCategory(initialFilter.category ?? 'all');
  }, [initialFilter]);

  const hasActiveFilters =
    filterType !== 'all' || filterCategory !== 'all' || searchTerm.trim() !== '';

  const clearAllFilters = () => {
    setFilterType('all');
    setFilterCategory('all');
    setSearchTerm('');
    onClearInitialFilter?.();
  };

  const availableCategories = type === 'expense' ? EXPENSE_CATEGORIES : INCOME_CATEGORIES;

  const handleTypeSwitch = (nextType: TransactionType) => {
    setType(nextType);
    setCategory(nextType === 'expense' ? EXPENSE_CATEGORIES[0] : INCOME_CATEGORIES[0]);
    if (nextType === 'income') {
      setLinkedTarget('');
    }
  };

  const handleLinkedTargetChange = (value: string) => {
    setLinkedTarget(value);
    if (!value) return;

    if (value.startsWith('debt:')) {
      const debtId = value.slice(5);
      const debt = activeDebts.find((d) => d.id === debtId);
      if (debt) {
        setCategory('Deudas');
        const suggested = Math.min(debt.monthly_payment, debt.remaining_amount);
        setAmountInput(String(Math.round(suggested)));
        setDescription(`Abono a deuda - ${debt.name} (${debt.creditor})`);
      }
    } else if (value.startsWith('sub:')) {
      const subId = value.slice(4);
      const sub = activeSubscriptions.find((s) => s.id === subId);
      if (sub) {
        setCategory(sub.category);
        const effAmount = getEffectiveSubscriptionAmount(sub, date || getTodayISO());
        setAmountInput(String(Math.round(effAmount)));
        setDescription(getSubscriptionPaymentDescription(sub.name));
      }
    }
  };

  const openInlineEdit = (tx: KvTransaction) => {
    setEditingTxId(tx.id);
    setEditCategory(tx.category);
    setEditAmountInput(String(Math.round(tx.amount)));
    setEditDescription(tx.description ?? '');
    setEditDate(tx.date);
    setEditDebtId(tx.debt_id ?? '');
    setErrorMsg(null);
  };

  const handleSaveInlineEdit = async (tx: KvTransaction) => {
    setErrorMsg(null);
    const parsedAmt = parseCOPInput(editAmountInput);
    if (parsedAmt <= 0 || !editDate) {
      setErrorMsg('Ingresa un monto mayor a $ 0 COP y una fecha válida.');
      return;
    }

    setUpdatingTxId(tx.id);
    try {
      await onEditTransaction(tx.id, {
        category: editCategory.trim() || tx.category,
        amount: parsedAmt,
        description: editDescription.trim() || editCategory.trim() || tx.category,
        date: editDate,
        debt_id: tx.type === 'expense' ? editDebtId || null : null,
      });
      setEditingTxId(null);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'No se pudo actualizar el movimiento.'
      );
    } finally {
      setUpdatingTxId(null);
    }
  };

  const handleExportExcel = async () => {
    if (filteredTransactions.length === 0 || exportingExcel) return;
    setErrorMsg(null);
    setExportingExcel(true);
    try {
      await exportTransactionsToExcelXLSX(filteredTransactions, selectedMonth || undefined);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'No se pudo generar el archivo Excel (.xlsx).'
      );
    } finally {
      setExportingExcel(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const parsedAmount = parseCOPInput(amountInput);
    if (parsedAmount <= 0) return;

    setSubmitting(true);
    try {
      const linkedDebtId =
        type === 'expense' && linkedTarget.startsWith('debt:')
          ? linkedTarget.slice(5)
          : null;

      await onAddTransaction({
        type,
        category,
        amount: parsedAmount,
        description: description.trim() || category,
        date,
        debt_id: linkedDebtId,
      });
      setAmountInput('');
      setDescription('');
      setLinkedTarget('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo registrar el movimiento.');
    } finally {
      setSubmitting(false);
    }
  };

  const allFilterCategories = useMemo(() => {
    const set = new Set<string>([
      ...EXPENSE_CATEGORIES,
      ...SUBSCRIPTION_CATEGORIES,
      ...INCOME_CATEGORIES,
    ]);
    for (const tx of transactions) set.add(tx.category);
    return Array.from(set);
  }, [transactions]);

  const filteredTransactions = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (selectedMonth && !tx.date.startsWith(selectedMonth)) return false;
      if (filterType !== 'all' && tx.type !== filterType) return false;
      if (filterCategory !== 'all' && tx.category !== filterCategory) return false;
      if (
        term &&
        !(tx.description ?? '').toLowerCase().includes(term) &&
        !tx.category.toLowerCase().includes(term)
      ) {
        return false;
      }
      return true;
    });
  }, [transactions, selectedMonth, filterType, filterCategory, searchTerm]);

  const filteredSummary = useMemo(() => {
    let income = 0;
    let expense = 0;
    for (const tx of filteredTransactions) {
      if (tx.type === 'income') income += tx.amount;
      else expense += tx.amount;
    }
    return { income, expense, net: income - expense };
  }, [filteredTransactions]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-purple-400">
            Registro Diario
          </p>
          <h2 className="text-2xl font-bold text-white tracking-tight">Movimientos Rápidos</h2>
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

          <button
            type="button"
            onClick={() => void handleExportExcel()}
            disabled={filteredTransactions.length === 0 || exportingExcel}
            className="min-h-[44px] px-4 py-2 rounded-xl text-sm font-semibold border border-purple-500/40 bg-purple-500/15 hover:bg-purple-500/25 text-purple-200 transition-colors inline-flex items-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            <Download className="w-4 h-4 shrink-0" />
            {exportingExcel ? 'Generando Excel...' : 'Exportar Excel (.xlsx)'}
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-xl bg-rose-500/10 border border-rose-500/35 px-4 py-3 text-sm text-rose-300">
          {errorMsg}
        </div>
      )}

      {/* Quick Entry Form */}
      <form onSubmit={handleSubmit} className="vault-card rounded-2xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h3 className="text-base font-semibold text-white flex items-center gap-2">
            <Plus className="w-4 h-4 text-purple-400" />
            Nuevo Movimiento
          </h3>

          {/* Type Toggle */}
          <div className="grid grid-cols-2 p-1 rounded-xl bg-[#0b0a12] border border-purple-500/20 w-full sm:w-64">
            <button
              type="button"
              onClick={() => handleTypeSwitch('expense')}
              className={`py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                type === 'expense'
                  ? 'bg-rose-600/85 text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Gasto / Egreso
            </button>
            <button
              type="button"
              onClick={() => handleTypeSwitch('income')}
              className={`py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                type === 'income'
                  ? 'bg-emerald-600/85 text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Ingreso
            </button>
          </div>
        </div>

        {/* Vincular a compromiso (Deudas activas o Mensualidades) cuando es Gasto */}
        {type === 'expense' && (activeDebts.length > 0 || activeSubscriptions.length > 0) && (
          <div className="rounded-xl bg-[#0b0a12] border border-purple-500/20 p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <label className="text-xs font-semibold text-purple-200 inline-flex items-center gap-1.5">
                <Link2 className="w-3.5 h-3.5 text-purple-400" />
                Vincular a deuda o mensualidad (opcional · Abono a deuda)
              </label>
              {linkedTarget && (
                <button
                  type="button"
                  onClick={() => setLinkedTarget('')}
                  className="text-[11px] text-zinc-400 hover:text-zinc-200 cursor-pointer"
                >
                  Desvincular
                </button>
              )}
            </div>
            <select
              value={linkedTarget}
              onChange={(e) => handleLinkedTargetChange(e.target.value)}
              className="vault-input w-full rounded-xl px-3.5 py-2.5 text-sm cursor-pointer"
            >
              <option value="" className="bg-[#12101c] text-zinc-300">
                Movimiento libre (sin vincular)
              </option>
              {activeDebts.length > 0 && (
                <optgroup label="Deudas activas (Abono / Cuota)" className="bg-[#12101c] text-white">
                  {activeDebts.map((debt) => (
                    <option key={debt.id} value={`debt:${debt.id}`} className="bg-[#12101c] text-white">
                      {debt.name} ({debt.creditor}) · Saldo: {formatCOP(debt.remaining_amount, false)}
                    </option>
                  ))}
                </optgroup>
              )}
              {activeSubscriptions.length > 0 && (
                <optgroup
                  label="Mensualidades / Casa / Conectividad"
                  className="bg-[#12101c] text-white"
                >
                  {activeSubscriptions.map((sub) => (
                    <option key={sub.id} value={`sub:${sub.id}`} className="bg-[#12101c] text-white">
                      {sub.name} ({sub.category}) · {formatCOP(getEffectiveSubscriptionAmount(sub, date || getTodayISO()), false)}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
            {linkedTarget.startsWith('debt:') && (
              <p className="text-[11px] text-emerald-300">
                Modo Abono a Deuda activo: descontará automáticamente el monto del saldo pendiente y
                actualizará el calendario de cuotas en la fecha elegida.
              </p>
            )}
            {linkedTarget.startsWith('sub:') && (
              <p className="text-[11px] text-purple-300">
                Se sincronizará automáticamente como pago de esta mensualidad en la fecha elegida.
              </p>
            )}
          </div>
        )}

        {/* Category pills */}
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-zinc-400">Categoría</label>
          <div className="flex flex-wrap gap-2">
            {availableCategories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`min-h-[44px] sm:min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors cursor-pointer ${
                  category === cat
                    ? 'bg-purple-600/30 border-purple-400 text-white'
                    : 'bg-[#0b0a12] border-zinc-800 text-zinc-400 hover:border-purple-500/40 hover:text-zinc-200'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-zinc-300">Monto (COP) *</label>
            <input
              type="text"
              inputMode="numeric"
              required
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              placeholder="Ej. 45000"
              className="vault-input w-full rounded-xl px-3.5 py-2.5 text-sm"
            />
            {amountInput && (
              <p className="text-[11px] text-purple-300">{formatCOP(parseCOPInput(amountInput))}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-zinc-300">Descripción</label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ej. Almuerzo, gasolina, arena gato"
              className="vault-input w-full rounded-xl px-3.5 py-2.5 text-sm"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-zinc-300">Fecha</label>
            <input
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="vault-input w-full rounded-xl px-3.5 py-2.5 text-sm"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={submitting}
            className="neon-button w-full sm:w-auto px-6 py-2.5 rounded-xl text-sm font-semibold text-white disabled:opacity-50"
          >
            {submitting
              ? 'Guardando...'
              : type === 'expense'
                ? 'Registrar Gasto'
                : 'Registrar Ingreso'}
          </button>
        </div>
      </form>

      {/* Filters bar */}
      <div className="vault-card rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-zinc-400">
            <Filter className="w-3.5 h-3.5 text-purple-400" />
            Filtros del Historial
          </div>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearAllFilters}
              className="inline-flex items-center gap-1 text-xs font-medium text-purple-300 hover:text-purple-200 px-2.5 py-1 rounded-lg bg-purple-500/15 border border-purple-500/30 cursor-pointer"
            >
              <X className="w-3 h-3" />
              Limpiar filtros
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <input
            type="month"
            value={selectedMonth}
            onChange={(e) => onMonthChange(e.target.value)}
            className="vault-input rounded-xl px-3 py-2 text-sm"
          />

          <select
            value={filterType}
            onChange={(e) => setFilterType(e.target.value as 'all' | TransactionType)}
            className="vault-input rounded-xl px-3 py-2 text-sm"
          >
            <option value="all">Todos los tipos</option>
            <option value="expense">Solo egresos</option>
            <option value="income">Solo ingresos</option>
          </select>

          <select
            value={filterCategory}
            onChange={(e) => setFilterCategory(e.target.value)}
            className="vault-input rounded-xl px-3 py-2 text-sm"
          >
            <option value="all">Todas las categorías</option>
            {allFilterCategories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          <div className="relative">
            <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar movimiento..."
              className="vault-input w-full rounded-xl pl-9 pr-3 py-2 text-sm"
            />
          </div>
        </div>

        {/* Filtered summary */}
        <div className="flex flex-wrap items-center gap-4 pt-2 border-t border-zinc-800/80 text-xs">
          <span className="text-zinc-400">
            Mostrando <strong className="text-white">{filteredTransactions.length}</strong>{' '}
            movimientos
          </span>
          <span className="text-emerald-400">
            Ingresos: <strong className="tabular-nums">{formatMoney(filteredSummary.income, hideBalances)}</strong>
          </span>
          <span className="text-rose-400">
            Egresos: <strong className="tabular-nums">{formatMoney(filteredSummary.expense, hideBalances)}</strong>
          </span>
          <span className="text-purple-300">
            Neto: <strong className="tabular-nums">{formatMoney(filteredSummary.net, hideBalances)}</strong>
          </span>
        </div>
      </div>

      {/* Transactions List */}
      <div className="vault-card rounded-2xl overflow-hidden">
        {filteredTransactions.length === 0 ? (
          <div className="p-10 text-center text-sm text-zinc-500">
            No se encontraron movimientos con los filtros seleccionados.
          </div>
        ) : (
          <div className="divide-y divide-zinc-800/70">
            {filteredTransactions.map((tx) => {
              const isIncome = tx.type === 'income';
              const isEditingRow = editingTxId === tx.id;
              const isUpdatingRow = updatingTxId === tx.id;
              const linkedDebt = tx.debt_id ? debtById.get(tx.debt_id) : null;
              const rowCategoryOptions = Array.from(
                new Set<string>([
                  ...(isIncome ? INCOME_CATEGORIES : [...EXPENSE_CATEGORIES, ...SUBSCRIPTION_CATEGORIES]),
                  tx.category,
                ])
              );

              return (
                <div
                  key={tx.id}
                  className="p-4 space-y-3 hover:bg-purple-500/[0.04] transition-colors"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div
                        className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                          isIncome
                            ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/25'
                            : 'bg-purple-500/15 text-purple-300 border border-purple-500/25'
                        }`}
                      >
                        {isIncome ? (
                          <ArrowUpCircle className="w-5 h-5" />
                        ) : (
                          <ArrowDownCircle className="w-5 h-5" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-white truncate">
                          {tx.description || tx.category}
                        </p>
                        <div className="flex items-center gap-2 text-xs text-zinc-400 mt-1 flex-wrap">
                          <button
                            type="button"
                            onClick={() => openInlineEdit(tx)}
                            title="Editar movimiento o categoría"
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-zinc-900 border border-zinc-800 hover:border-purple-500/50 text-zinc-300 hover:text-purple-200 transition-colors cursor-pointer"
                          >
                            <span>{tx.category}</span>
                            <Pencil className="w-2.5 h-2.5 opacity-70" />
                          </button>
                          {linkedDebt && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-purple-600/20 border border-purple-500/35 text-purple-200 text-[11px]">
                              <Link2 className="w-2.5 h-2.5" />
                              {linkedDebt.name}
                            </span>
                          )}
                          <span>{formatShortDate(tx.date)}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 sm:gap-2 shrink-0">
                      <span
                        className={`text-sm sm:text-base font-bold tabular-nums ${
                          isIncome ? 'text-emerald-400' : 'text-zinc-100'
                        }`}
                      >
                        {hideBalances
                          ? formatMoney(tx.amount, true)
                          : `${isIncome ? '+' : '-'}${formatCOP(tx.amount)}`}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          isEditingRow ? setEditingTxId(null) : openInlineEdit(tx)
                        }
                        title="Editar movimiento"
                        className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-zinc-400 hover:text-purple-300 hover:bg-purple-500/10 transition-colors cursor-pointer"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void onDeleteTransaction(tx.id)}
                        title="Eliminar movimiento"
                        className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Panel de edición inline (monto, fecha, categoría, descripción y deuda vinculada) */}
                  {isEditingRow && (
                    <div className="rounded-xl bg-[#0b0a12] border border-purple-500/30 p-3.5 space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                        <div className="space-y-1">
                          <label className="text-[11px] font-medium text-zinc-400">Categoría</label>
                          <select
                            value={editCategory}
                            onChange={(e) => setEditCategory(e.target.value)}
                            className="vault-input w-full min-h-[44px] rounded-lg px-2.5 py-2 text-xs text-white cursor-pointer"
                          >
                            {rowCategoryOptions.map((cat) => (
                              <option key={cat} value={cat} className="bg-[#12101c] text-white">
                                {cat}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="space-y-1">
                          <label className="text-[11px] font-medium text-zinc-400">
                            Monto (COP)
                          </label>
                          <input
                            type="text"
                            inputMode="numeric"
                            value={editAmountInput}
                            onChange={(e) => setEditAmountInput(e.target.value)}
                            className="vault-input w-full min-h-[44px] rounded-lg px-2.5 py-2 text-xs text-white"
                          />
                        </div>

                        <div className="space-y-1">
                          <label className="text-[11px] font-medium text-zinc-400">Fecha</label>
                          <input
                            type="date"
                            value={editDate}
                            onChange={(e) => setEditDate(e.target.value)}
                            className="vault-input w-full min-h-[44px] rounded-lg px-2.5 py-2 text-xs text-white"
                          />
                        </div>

                        <div className="space-y-1">
                          <label className="text-[11px] font-medium text-zinc-400">
                            Descripción
                          </label>
                          <input
                            type="text"
                            value={editDescription}
                            onChange={(e) => setEditDescription(e.target.value)}
                            className="vault-input w-full min-h-[44px] rounded-lg px-2.5 py-2 text-xs text-white"
                          />
                        </div>
                      </div>

                      {!isIncome && debts.length > 0 && (
                        <div className="space-y-1">
                          <label className="text-[11px] font-medium text-zinc-400">
                            Deuda vinculada (opcional)
                          </label>
                          <select
                            value={editDebtId}
                            onChange={(e) => setEditDebtId(e.target.value)}
                            className="vault-input w-full min-h-[44px] rounded-lg px-2.5 py-2 text-xs text-white cursor-pointer"
                          >
                            <option value="" className="bg-[#12101c] text-zinc-300">
                              Sin deuda vinculada
                            </option>
                            {debts.map((d) => (
                              <option key={d.id} value={d.id} className="bg-[#12101c] text-white">
                                {d.name} ({d.creditor}) · Saldo: {formatCOP(d.remaining_amount, false)}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}

                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingTxId(null)}
                          className="min-h-[44px] px-3 py-1.5 rounded-lg text-xs text-zinc-400 hover:text-white cursor-pointer"
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          disabled={isUpdatingRow}
                          onClick={() => void handleSaveInlineEdit(tx)}
                          className="neon-button min-h-[44px] px-4 py-1.5 rounded-lg text-xs font-semibold text-white inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                          {isUpdatingRow ? 'Guardando...' : 'Guardar cambios'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
