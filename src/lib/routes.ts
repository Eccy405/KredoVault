import type { ActiveTab, TransactionFilterOptions, TransactionType } from '../types/database';

export const TAB_TO_PATH: Record<ActiveTab, string> = {
  dashboard: '/dashboard',
  debts: '/deudas',
  subscriptions: '/mensualidades',
  salary: '/salario',
  transactions: '/movimientos',
  savings: '/ahorros',
};

const PATH_TO_TAB: Record<string, ActiveTab> = {
  '/': 'dashboard',
  '/dashboard': 'dashboard',
  '/deudas': 'debts',
  '/mensualidades': 'subscriptions',
  '/salario': 'salary',
  '/movimientos': 'transactions',
  '/ahorros': 'savings',
};

export interface ParsedRoute {
  tab: ActiveTab;
  txFilter: TransactionFilterOptions | null;
  needsCanonicalReplace: boolean;
}

function normalizePathname(pathname: string): string {
  const trimmed = pathname.trim().toLowerCase().replace(/\/+$/, '');
  return trimmed === '' ? '/' : trimmed;
}

export function parseCurrentRoute(): ParsedRoute {
  if (typeof window === 'undefined') {
    return { tab: 'dashboard', txFilter: null, needsCanonicalReplace: false };
  }

  const normalized = normalizePathname(window.location.pathname);
  const matchedTab = PATH_TO_TAB[normalized];
  const tab: ActiveTab = matchedTab ?? 'dashboard';
  const needsCanonicalReplace = !matchedTab || normalized === '/';

  let txFilter: TransactionFilterOptions | null = null;
  if (tab === 'transactions' && window.location.search) {
    const params = new URLSearchParams(window.location.search);
    const typeParam = params.get('type');
    const categoryParam = params.get('category');

    const validType: 'all' | TransactionType | undefined =
      typeParam === 'income' || typeParam === 'expense' || typeParam === 'all'
        ? typeParam
        : undefined;

    if (validType || categoryParam) {
      txFilter = {
        type: validType ?? 'all',
        category: categoryParam || 'all',
      };
    }
  }

  return { tab, txFilter, needsCanonicalReplace };
}

export function buildUrlForTab(tab: ActiveTab, filter?: TransactionFilterOptions | null): string {
  const basePath = TAB_TO_PATH[tab];
  if (tab !== 'transactions' || !filter) {
    return basePath;
  }

  const params = new URLSearchParams();
  if (filter.type && filter.type !== 'all') {
    params.set('type', filter.type);
  }
  if (filter.category && filter.category !== 'all') {
    params.set('category', filter.category);
  }

  const query = params.toString();
  return query ? `${basePath}?${query}` : basePath;
}
