import type {
  ExpenseEntry,
  Product,
  SaleTransaction,
  StockMovement,
  StoreSettings,
} from '../types/pos';

export const STORAGE_KEYS = {
  PRODUCTS: 'kaj_pos_products_v1',
  TRANSACTIONS: 'kaj_pos_transactions_v1',
  EXPENSES: 'kaj_pos_expenses_v1',
  STOCK_MOVEMENTS: 'kaj_pos_stock_movements_v1',
  SETTINGS: 'kaj_pos_settings_v1',
} as const;

export const DEFAULT_STORE_SETTINGS: StoreSettings = {
  storeName: 'Kantin Aminatul Jannah',
  tagline: 'Sajian Hangat Pegunungan & Masakan Rumahan',
  address: 'Kawasan Wisata Pegunungan, Indonesia',
  phone: '',
  cashierDefault: 'Admin Kasir',
  taxRatePercent: 0,
  receiptFooter: 'Terima kasih telah bersantap di Kantin Aminatul Jannah',
  paperWidth: '58mm',
  autoOpenReceipt: true,
  bannerDataUrl: '',
  cashierPin: '1234',
  qrisImageDataUrl: '',
  bankName: '',
  bankAccountNumber: '',
  bankAccountHolder: '',
  paymentTimeoutMinutes: 5,
  stationPrinterMode: 'browser',
  kitchenPrinter: {
    name: 'Printer Dapur Makanan',
    ipAddress: '',
    port: 9100,
    enabled: true,
  },
  drinkPrinter: {
    name: 'Printer Station Minuman',
    ipAddress: '',
    port: 9100,
    enabled: true,
  },
};

export interface PersistedPosData {
  products: Product[];
  transactions: SaleTransaction[];
  expenses: ExpenseEntry[];
  stockMovements: StockMovement[];
  settings: StoreSettings;
}

function safeReadJson<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined' || !window.localStorage) {
    return fallback;
  }
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed as T;
  } catch {
    return fallback;
  }
}

function safeWriteJson<T>(key: string, value: T): void {
  if (typeof window === 'undefined' || !window.localStorage) {
    return;
  }
  window.localStorage.setItem(key, JSON.stringify(value));
}

export function loadAllPosData(): PersistedPosData {
  const products = safeReadJson<Product[]>(STORAGE_KEYS.PRODUCTS, []);
  const transactions = safeReadJson<SaleTransaction[]>(STORAGE_KEYS.TRANSACTIONS, []);
  const expenses = safeReadJson<ExpenseEntry[]>(STORAGE_KEYS.EXPENSES, []);
  const stockMovements = safeReadJson<StockMovement[]>(STORAGE_KEYS.STOCK_MOVEMENTS, []);
  const savedSettings = safeReadJson<Partial<StoreSettings>>(STORAGE_KEYS.SETTINGS, {});

  return {
    products: Array.isArray(products) ? products : [],
    transactions: Array.isArray(transactions) ? transactions : [],
    expenses: Array.isArray(expenses) ? expenses : [],
    stockMovements: Array.isArray(stockMovements) ? stockMovements : [],
    settings: { ...DEFAULT_STORE_SETTINGS, ...savedSettings },
  };
}

export function saveProducts(products: Product[]): void {
  safeWriteJson(STORAGE_KEYS.PRODUCTS, products);
}

export function saveTransactions(transactions: SaleTransaction[]): void {
  safeWriteJson(STORAGE_KEYS.TRANSACTIONS, transactions);
}

export function saveExpenses(expenses: ExpenseEntry[]): void {
  safeWriteJson(STORAGE_KEYS.EXPENSES, expenses);
}

export function saveStockMovements(movements: StockMovement[]): void {
  safeWriteJson(STORAGE_KEYS.STOCK_MOVEMENTS, movements);
}

export function saveSettings(settings: StoreSettings): void {
  safeWriteJson(STORAGE_KEYS.SETTINGS, settings);
}

export function clearAllPosData(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  window.localStorage.removeItem(STORAGE_KEYS.PRODUCTS);
  window.localStorage.removeItem(STORAGE_KEYS.TRANSACTIONS);
  window.localStorage.removeItem(STORAGE_KEYS.EXPENSES);
  window.localStorage.removeItem(STORAGE_KEYS.STOCK_MOVEMENTS);
  window.localStorage.removeItem(STORAGE_KEYS.SETTINGS);
}

export function parseImportedBackup(rawJson: string): PersistedPosData {
  const parsed = JSON.parse(rawJson) as Partial<PersistedPosData>;
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Format file cadangan JSON tidak valid.');
  }
  if (
    !Array.isArray(parsed.products) ||
    !Array.isArray(parsed.transactions) ||
    !Array.isArray(parsed.expenses)
  ) {
    throw new Error('File cadangan harus berisi array products, transactions, dan expenses.');
  }
  return {
    products: parsed.products,
    transactions: parsed.transactions,
    expenses: parsed.expenses,
    stockMovements: Array.isArray(parsed.stockMovements) ? parsed.stockMovements : [],
    settings: { ...DEFAULT_STORE_SETTINGS, ...(parsed.settings ?? {}) },
  };
}
