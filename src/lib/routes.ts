import type {
  ActiveTab,
  DebtsSubTab,
  NavigateOptions,
  SubscriptionsSubTab,
  TransactionFilterOptions,
  TransactionType,
} from '../types/database';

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
  debtsSubTab: DebtsSubTab;
  subscriptionsSubTab: SubscriptionsSubTab;
  needsCanonicalReplace: boolean;
}

function normalizePathname(pathname: string): string {
  const trimmed = pathname.trim().toLowerCase().replace(/\/+$/, '');
  return trimmed === '' ? '/' : trimmed;
}

export function parseCurrentRoute(): ParsedRoute {
  if (typeof window === 'undefined') {
    return {
      tab: 'dashboard',
      txFilter: null,
      debtsSubTab: 'debo',
      subscriptionsSubTab: 'suscripciones',
      needsCanonicalReplace: false,
    };
  }

  const normalized = normalizePathname(window.location.pathname);
  const matchedTab = PATH_TO_TAB[normalized];
  const tab: ActiveTab = matchedTab ?? 'dashboard';
  const needsCanonicalReplace = !matchedTab || normalized === '/';

  let txFilter: TransactionFilterOptions | null = null;
  let debtsSubTab: DebtsSubTab = 'debo';
  let subscriptionsSubTab: SubscriptionsSubTab = 'suscripciones';

  if (window.location.search) {
    const params = new URLSearchParams(window.location.search);

    if (tab === 'transactions') {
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

    if (tab === 'debts') {
      const tabParam = params.get('tab');
      if (tabParam === 'me-deben') {
        debtsSubTab = 'me-deben';
      }
    }

    if (tab === 'subscriptions') {
      const tabParam = params.get('tab');
      if (tabParam === 'casa') {
        subscriptionsSubTab = 'casa';
      } else if (tabParam === 'conectividad') {
        subscriptionsSubTab = 'conectividad';
      } else if (tabParam === 'suscripciones') {
        subscriptionsSubTab = 'suscripciones';
      }
    }
  }

  return { tab, txFilter, debtsSubTab, subscriptionsSubTab, needsCanonicalReplace };
}

export function buildUrlForTab(tab: ActiveTab, options?: NavigateOptions | null): string {
  const basePath = TAB_TO_PATH[tab];

  if (tab === 'debts' && options?.debtsSubTab === 'me-deben') {
    return `${basePath}?tab=me-deben`;
  }

  if (tab === 'subscriptions' && options?.subscriptionsSubTab) {
    return `${basePath}?tab=${options.subscriptionsSubTab}`;
  }

  if (tab !== 'transactions' || !options) {
    return basePath;
  }

  const params = new URLSearchParams();
  if (options.type && options.type !== 'all') {
    params.set('type', options.type);
  }
  if (options.category && options.category !== 'all') {
    params.set('category', options.category);
  }

  const query = params.toString();
  return query ? `${basePath}?${query}` : basePath;
}
