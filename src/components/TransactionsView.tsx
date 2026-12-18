import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ArrowDownCircle,
  ArrowUpCircle,
  Download,
  Filter,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  formatCOP,
  formatShortDate,
  getTodayISO,
  parseCOPInput,
} from '../lib/format';
import { exportTransactionsToExcelXLSX } from '../lib/excelExport';
import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  SUBSCRIPTION_CATEGORIES,
  type KvTransaction,
  type NewKvTransactionInput,
  type TransactionFilterOptions,
  type TransactionType,
} from '../types/database';

interface TransactionsViewProps {
  transactions: KvTransaction[];
  selectedMonth: string;
  initialFilter?: TransactionFilterOptions | null;
  onClearInitialFilter?: () => void;
  onMonthChange: (month: string) => void;
  onAddTransaction: (input: NewKvTransactionInput) => Promise<unknown>;
  onUpdateTransactionCategory: (id: string, category: string) => Promise<unknown>;
  onDeleteTransaction: (id: string) => Promise<void>;
}

export function TransactionsView({
  transactions,
  selectedMonth,
  initialFilter,
  onClearInitialFilter,
  onMonthChange,
  onAddTransaction,
  onUpdateTransactionCategory,
  onDeleteTransaction,
}: TransactionsViewProps) {
  const [type, setType] = useState<TransactionType>('expense');
  const [category, setCategory] = useState<string>(EXPENSE_CATEGORIES[1]); // Comida
  const [amountInput, setAmountInput] = useState('');
  const [description, setDescription] = useState('');
  const [date, setDate] = useState(getTodayISO());
  const [submitting, setSubmitting] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);
  const [editingTxId, setEditingTxId] = useState<string | null>(null);
  const [updatingTxId, setUpdatingTxId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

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
  };

  const handleCategoryChange = async (tx: KvTransaction, nextCategory: string) => {
    setErrorMsg(null);
    if (nextCategory === tx.category) {
      setEditingTxId(null);
      return;
    }
    setUpdatingTxId(tx.id);
    try {
      await onUpdateTransactionCategory(tx.id, nextCategory);
      setEditingTxId(null);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'No se pudo actualizar la categoría del movimiento.'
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
      await onAddTransaction({
        type,
        category,
        amount: parsedAmount,
        description: description.trim() || category,
        date,
        debt_id: null,
      });
      setAmountInput('');
      setDescription('');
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

        <button
          type="button"
          onClick={() => void handleExportExcel()}
          disabled={filteredTransactions.length === 0 || exportingExcel}
          className="min-h-[44px] self-start sm:self-auto px-4 py-2 rounded-xl text-sm font-semibold border border-purple-500/40 bg-purple-500/15 hover:bg-purple-500/25 text-purple-200 transition-colors inline-flex items-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
        >
          <Download className="w-4 h-4 shrink-0" />
          {exportingExcel ? 'Generando Excel...' : 'Exportar Excel (.xlsx)'}
        </button>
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
            Ingresos: <strong>{formatCOP(filteredSummary.income)}</strong>
          </span>
          <span className="text-rose-400">
            Egresos: <strong>{formatCOP(filteredSummary.expense)}</strong>
          </span>
          <span className="text-purple-300">
            Neto: <strong>{formatCOP(filteredSummary.net)}</strong>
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
              const isEditingCat = editingTxId === tx.id;
              const isUpdatingCat = updatingTxId === tx.id;
              const rowCategoryOptions = Array.from(
                new Set<string>([
                  ...(isIncome ? INCOME_CATEGORIES : EXPENSE_CATEGORIES),
                  tx.category,
                ])
              );

              return (
                <div
                  key={tx.id}
                  className="p-4 flex items-center justify-between gap-3 hover:bg-purple-500/[0.04] transition-colors"
                >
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
                        {isEditingCat ? (
                          <div className="inline-flex items-center gap-1.5 max-w-full">
                            <select
                              aria-label="Cambiar categoría"
                              disabled={isUpdatingCat}
                              value={tx.category}
                              onChange={(e) => void handleCategoryChange(tx, e.target.value)}
                              className="vault-input min-h-[36px] rounded-lg px-2 py-1 text-xs text-white max-w-[170px] cursor-pointer"
                            >
                              {rowCategoryOptions.map((cat) => (
                                <option
                                  key={cat}
                                  value={cat}
                                  className="bg-[#12101c] text-white"
                                >
                                  {cat}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              onClick={() => setEditingTxId(null)}
                              title="Cancelar cambio"
                              className="p-1.5 rounded-lg text-zinc-400 hover:text-white cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setEditingTxId(tx.id)}
                            title="Cambiar categoría"
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-zinc-900 border border-zinc-800 hover:border-purple-500/50 text-zinc-300 hover:text-purple-200 transition-colors cursor-pointer"
                          >
                            <span>{tx.category}</span>
                            <Pencil className="w-2.5 h-2.5 opacity-70" />
                          </button>
                        )}
                        <span>{formatShortDate(tx.date)}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 sm:gap-3 shrink-0">
                    <span
                      className={`text-sm sm:text-base font-bold tabular-nums ${
                        isIncome ? 'text-emerald-400' : 'text-zinc-100'
                      }`}
                    >
                      {isIncome ? '+' : '-'}
                      {formatCOP(tx.amount)}
                    </span>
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
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
