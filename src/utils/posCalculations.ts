import type {
  CartItem,
  CustomerOrder,
  CustomerOrderStatus,
  ExpenseCategory,
  ExpenseEntry,
  PaymentMethod,
  Product,
  SaleTransaction,
  StockMovement,
} from '../types/pos';

export function formatRupiah(amount: number): string {
  const rounded = Math.round(amount);
  const abs = Math.abs(rounded);
  const formatted = abs.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return rounded < 0 ? `-Rp ${formatted}` : `Rp ${formatted}`;
}

export function formatRupiahCompact(amount: number): string {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '-' : '';
  if (abs >= 1_000_000_000) {
    return `${sign}Rp ${(abs / 1_000_000_000).toFixed(1).replace('.', ',')} M`;
  }
  if (abs >= 1_000_000) {
    return `${sign}Rp ${(abs / 1_000_000).toFixed(1).replace('.', ',')} Jt`;
  }
  if (abs >= 1_000) {
    return `${sign}Rp ${Math.round(abs / 1_000)} rb`;
  }
  return formatRupiah(amount);
}

export function getLocalDateKey(input: Date | string = new Date()): string {
  if (typeof input === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input)) {
    return input;
  }
  const d = typeof input === 'string' ? new Date(input) : input;
  if (Number.isNaN(d.getTime())) {
    return '';
  }
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getLocalYearMonth(input: Date | string = new Date()): string {
  return getLocalDateKey(input).slice(0, 7);
}

export function formatDateTimeId(isoString: string): string {
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return isoString;
  const day = String(d.getDate()).padStart(2, '0');
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const month = monthNames[d.getMonth()];
  const year = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${day} ${month} ${year}, ${hh}:${mm}`;
}

export function formatDateId(dateStr: string): string {
  const key = getLocalDateKey(dateStr);
  if (!key) return dateStr;
  const [y, m, d] = key.split('-');
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const mIdx = Math.max(0, Math.min(11, Number(m) - 1));
  return `${d} ${monthNames[mIdx]} ${y}`;
}

export function formatMonthLabelId(yearMonth: string): string {
  const [y, m] = yearMonth.split('-');
  const monthNames = [
    'Januari',
    'Februari',
    'Maret',
    'April',
    'Mei',
    'Juni',
    'Juli',
    'Agustus',
    'September',
    'Oktober',
    'November',
    'Desember',
  ];
  const idx = Number(m) - 1;
  if (idx < 0 || idx > 11 || !y) return yearMonth;
  return `${monthNames[idx]} ${y}`;
}

export function formatClockTimeId(isoString: string): string {
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return isoString;
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function generateId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function generateSku(category: string, existingCount: number): string {
  const prefixMap: Record<string, string> = {
    Makanan: 'MKN',
    Minuman: 'MNM',
    Camilan: 'CML',
    Paket: 'PKT',
    Lainnya: 'LNY',
  };
  const prefix = prefixMap[category] ?? 'PRD';
  return `${prefix}-${String(existingCount + 1).padStart(3, '0')}`;
}

export const DEFAULT_BANNER_URL = '/src/assets/images/mountain_kantin_hero_1795724225332.jpg';

export function generateInvoiceNumber(date: Date, existingCountToday: number): string {
  const dateKey = getLocalDateKey(date).replace(/-/g, '');
  const seq = String(existingCountToday + 1).padStart(4, '0');
  return `KAJ-${dateKey}-${seq}`;
}

export function generateCustomerOrderCode(date: Date, existingCountToday: number): string {
  const mmdd = getLocalDateKey(date).slice(5).replace('-', '');
  const seq = String(existingCountToday + 1).padStart(3, '0');
  return `ORD-${mmdd}-${seq}`;
}

export function generateQueueNumber(existingCountToday: number): string {
  const seq = String(Math.max(0, existingCountToday) + 1).padStart(3, '0');
  return `A-${seq}`;
}

export function parseTableFromSearch(search: string): {
  tableNumber: string;
  isLockedFromQr: boolean;
} {
  if (!search) {
    return { tableNumber: '', isLockedFromQr: false };
  }
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const raw = (params.get('meja') || '').trim();
  if (!raw) {
    return { tableNumber: '', isLockedFromQr: false };
  }
  const normalized = /^meja\b/i.test(raw) ? raw.replace(/^meja\s*/i, 'Meja ') : `Meja ${raw}`;
  return {
    tableNumber: normalized,
    isLockedFromQr: true,
  };
}

export function splitItemsByKitchenStation(
  items: CartItem[],
  products: Product[]
): { kitchenItems: CartItem[]; drinkItems: CartItem[] } {
  const categoryByProductId = new Map(products.map((p) => [p.id, p.category]));
  const kitchenItems: CartItem[] = [];
  const drinkItems: CartItem[] = [];

  for (const item of items) {
    const category = item.category ?? categoryByProductId.get(item.productId) ?? 'Makanan';
    const enriched: CartItem = { ...item, category };
    if (category === 'Minuman') {
      drinkItems.push(enriched);
    } else {
      kitchenItems.push(enriched);
    }
  }

  return { kitchenItems, drinkItems };
}

export function verifyCashierPin(inputPin: string, configuredPin?: string): boolean {
  const expected = (configuredPin ?? '1234').trim() || '1234';
  return inputPin.trim() === expected;
}

export function stripUndefined<T extends Record<string, unknown>>(obj: T): T {
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined) {
      clean[key] = value;
    }
  }
  return clean as T;
}

export interface CartTotals {
  subtotal: number;
  discount: number;
  taxableAmount: number;
  taxAmount: number;
  total: number;
  totalItems: number;
  totalCogs: number;
}

export function calculateCartTotals(
  items: CartItem[],
  discountInput: number,
  taxRatePercent: number
): CartTotals {
  const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const totalCogs = items.reduce((sum, item) => sum + (item.costPrice || 0) * item.quantity, 0);
  const totalItems = items.reduce((sum, item) => sum + item.quantity, 0);
  const clampedDiscount = Math.max(0, Math.min(subtotal, Math.round(discountInput || 0)));
  const taxableAmount = Math.max(0, subtotal - clampedDiscount);
  const validTaxRate = Math.max(0, taxRatePercent || 0);
  const taxAmount = Math.round((taxableAmount * validTaxRate) / 100);
  const total = taxableAmount + taxAmount;

  return {
    subtotal,
    discount: clampedDiscount,
    taxableAmount,
    taxAmount,
    total,
    totalItems,
    totalCogs,
  };
}

export function calculateChange(total: number, paidAmount: number): {
  changeAmount: number;
  isSufficient: boolean;
  shortfall: number;
} {
  const safeTotal = Math.max(0, Math.round(total));
  const safePaid = Math.max(0, Math.round(paidAmount || 0));
  if (safePaid >= safeTotal) {
    return {
      changeAmount: safePaid - safeTotal,
      isSufficient: true,
      shortfall: 0,
    };
  }
  return {
    changeAmount: 0,
    isSufficient: false,
    shortfall: safeTotal - safePaid,
  };
}

export function isProductAvailable(product: Pick<Product, 'isAvailable' | 'stock'>): boolean {
  if (typeof product.isAvailable === 'boolean') {
    return product.isAvailable;
  }
  if (typeof product.stock === 'number') {
    return product.stock > 0;
  }
  return true;
}

export function sortProductsByAvailability(products: Product[]): Product[] {
  const available: Product[] = [];
  const unavailable: Product[] = [];
  for (const product of products) {
    if (isProductAvailable(product)) {
      available.push(product);
    } else {
      unavailable.push(product);
    }
  }
  return [...available, ...unavailable];
}

export function validateAvailableProducts(
  products: Product[],
  items: CartItem[]
): { ok: boolean; error?: string } {
  for (const item of items) {
    const prod = products.find((p) => p.id === item.productId);
    if (!prod) {
      return { ok: false, error: `Menu "${item.name}" tidak ditemukan di katalog.` };
    }
    if (!isProductAvailable(prod)) {
      return { ok: false, error: `Menu "${prod.name}" sedang kosong / habis.` };
    }
  }
  return { ok: true };
}

export function clampPaymentTimeoutMinutes(minutes?: number): number {
  const num = Math.round(Number(minutes) || 5);
  return Math.max(1, Math.min(60, num));
}

export function computePaymentDeadline(createdAtIso: string, timeoutMinutes: number): string {
  const start = new Date(createdAtIso);
  const baseMs = Number.isNaN(start.getTime()) ? Date.now() : start.getTime();
  const safeMinutes = clampPaymentTimeoutMinutes(timeoutMinutes);
  return new Date(baseMs + safeMinutes * 60_000).toISOString();
}

export function getRemainingPaymentMs(expiredAtIso?: string, nowMs = Date.now()): number {
  if (!expiredAtIso) return 0;
  const targetMs = new Date(expiredAtIso).getTime();
  if (Number.isNaN(targetMs)) return 0;
  return Math.max(0, targetMs - nowMs);
}

export function formatCountdownMmSs(remainingMs: number): string {
  const totalSeconds = Math.max(0, Math.ceil(remainingMs / 1000));
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function upsertCartItem(
  cart: CartItem[],
  product: Product,
  delta = 1
): CartItem[] {
  if (delta > 0 && !isProductAvailable(product)) {
    return cart;
  }
  const existing = cart.find((item) => item.productId === product.id);
  if (!existing) {
    if (delta <= 0) return cart;
    return [
      ...cart,
      {
        productId: product.id,
        sku: product.sku,
        name: product.name,
        category: product.category,
        price: product.price,
        costPrice: product.costPrice,
        unit: product.unit,
        quantity: delta,
      },
    ];
  }
  const nextQty = existing.quantity + delta;
  if (nextQty <= 0) {
    return cart.filter((item) => item.productId !== product.id);
  }
  return cart.map((item) =>
    item.productId === product.id ? { ...item, quantity: nextQty } : item
  );
}

export function updateCartItemNote(
  cart: CartItem[],
  productId: string,
  note: string
): CartItem[] {
  return cart.map((item) =>
    item.productId === productId ? { ...item, note } : item
  );
}

export function getCustomerOrderStepIndex(status: CustomerOrderStatus): 1 | 2 | 3 {
  if (status === 'completed') return 3;
  if (status === 'processing') return 2;
  return 1;
}

export function isCustomerOrderPaid(
  order: Pick<CustomerOrder, 'paymentStatus' | 'status'>
): boolean {
  return (
    order.paymentStatus === 'paid' ||
    order.status === 'menunggu_konfirmasi' ||
    order.status === 'pending' ||
    order.status === 'processing' ||
    order.status === 'completed'
  );
}

export function isCustomerOrderWaitingCashier(
  order: Pick<CustomerOrder, 'paymentStatus' | 'status'>
): boolean {
  return order.status === 'menunggu_konfirmasi' || order.status === 'pending';
}

export function isCustomerOrderExpired(
  order: Pick<CustomerOrder, 'paymentStatus' | 'status'>
): boolean {
  return (
    order.paymentStatus === 'hangus' ||
    order.status === 'hangus' ||
    order.status === 'expired' ||
    order.status === 'cancelled'
  );
}

export function applySaleStockDeduction(
  products: Product[],
  items: CartItem[],
  timestamp: string,
  invoiceNumber: string
): {
  updatedProducts: Product[];
  movements: StockMovement[];
  error?: string;
} {
  const qtyByProductId = new Map<string, number>();
  for (const item of items) {
    qtyByProductId.set(item.productId, (qtyByProductId.get(item.productId) ?? 0) + item.quantity);
  }

  for (const [productId, neededQty] of qtyByProductId.entries()) {
    const prod = products.find((p) => p.id === productId);
    if (!prod) {
      return {
        updatedProducts: products,
        movements: [],
        error: `Produk dengan ID ${productId} tidak ditemukan.`,
      };
    }
    if (!isProductAvailable(prod)) {
      return {
        updatedProducts: products,
        movements: [],
        error: `Menu "${prod.name}" sedang kosong / habis.`,
      };
    }
    if (typeof prod.stock === 'number' && prod.stock < neededQty) {
      return {
        updatedProducts: products,
        movements: [],
        error: `Stok "${prod.name}" tidak mencukupi (tersisa ${prod.stock} ${prod.unit}, diminta ${neededQty}).`,
      };
    }
  }

  const movements: StockMovement[] = [];
  const updatedProducts = products.map((product) => {
    const needed = qtyByProductId.get(product.id);
    if (!needed || typeof product.stock !== 'number') return product;
    const stockBefore = product.stock;
    const stockAfter = stockBefore - needed;
    movements.push({
      id: generateId('stk'),
      productId: product.id,
      productName: product.name,
      type: 'sale',
      delta: -needed,
      stockBefore,
      stockAfter,
      note: `Penjualan ${invoiceNumber}`,
      createdAt: timestamp,
    });
    return {
      ...product,
      stock: stockAfter,
      updatedAt: timestamp,
    };
  });

  return { updatedProducts, movements };
}

export function applyVoidStockRestore(
  products: Product[],
  transaction: SaleTransaction,
  timestamp: string
): {
  updatedProducts: Product[];
  movements: StockMovement[];
} {
  const qtyByProductId = new Map<string, number>();
  for (const item of transaction.items) {
    qtyByProductId.set(item.productId, (qtyByProductId.get(item.productId) ?? 0) + item.quantity);
  }

  const movements: StockMovement[] = [];
  const updatedProducts = products.map((product) => {
    const restoreQty = qtyByProductId.get(product.id);
    if (!restoreQty || typeof product.stock !== 'number') return product;
    const stockBefore = product.stock;
    const stockAfter = stockBefore + restoreQty;
    movements.push({
      id: generateId('stk'),
      productId: product.id,
      productName: product.name,
      type: 'void_restore',
      delta: restoreQty,
      stockBefore,
      stockAfter,
      note: `Pembatalan ${transaction.invoiceNumber}`,
      createdAt: timestamp,
    });
    return {
      ...product,
      stock: stockAfter,
      updatedAt: timestamp,
    };
  });

  return { updatedProducts, movements };
}

export function applyManualStockAdjustment(
  products: Product[],
  productId: string,
  mode: 'restock' | 'out' | 'opname',
  amount: number,
  note: string,
  timestamp: string
): {
  updatedProducts: Product[];
  movement?: StockMovement;
  error?: string;
} {
  const target = products.find((p) => p.id === productId);
  if (!target) {
    return { updatedProducts: products, error: 'Produk tidak ditemukan.' };
  }
  const cleanAmount = Math.round(amount);
  if (Number.isNaN(cleanAmount) || cleanAmount < 0) {
    return { updatedProducts: products, error: 'Jumlah stok harus berupa angka 0 atau lebih.' };
  }
  if ((mode === 'restock' || mode === 'out') && cleanAmount <= 0) {
    return { updatedProducts: products, error: 'Jumlah penambahan atau pengurangan harus lebih dari 0.' };
  }

  const stockBefore = target.stock ?? 0;
  let stockAfter = stockBefore;

  if (mode === 'restock') {
    stockAfter = stockBefore + cleanAmount;
  } else if (mode === 'out') {
    if (cleanAmount > stockBefore) {
      return {
        updatedProducts: products,
        error: `Jumlah keluar (${cleanAmount}) melebihi stok tersedia (${stockBefore}).`,
      };
    }
    stockAfter = stockBefore - cleanAmount;
  } else {
    stockAfter = cleanAmount;
  }

  const delta = stockAfter - stockBefore;
  const defaultNote =
    mode === 'restock'
      ? 'Stok masuk / restock'
      : mode === 'out'
        ? 'Pengurangan stok manual'
        : 'Stok opname / koreksi';

  const movement: StockMovement = {
    id: generateId('stk'),
    productId: target.id,
    productName: target.name,
    type: mode,
    delta,
    stockBefore,
    stockAfter,
    note: note.trim() || defaultNote,
    createdAt: timestamp,
  };

  const updatedProducts = products.map((p) =>
    p.id === productId ? { ...p, stock: stockAfter, updatedAt: timestamp } : p
  );

  return { updatedProducts, movement };
}

export interface DailySeriesPoint {
  dateKey: string;
  dayLabel: string;
  revenue: number;
  expenses: number;
  net: number;
  txCount: number;
}

export interface TopProductStat {
  productId: string;
  name: string;
  unit: string;
  quantitySold: number;
  revenue: number;
  cogs: number;
  grossProfit: number;
}

export interface MonthlyFinancialReport {
  yearMonth: string;
  transactionCount: number;
  voidedCount: number;
  grossRevenue: number;
  totalDiscount: number;
  netSales: number;
  totalTax: number;
  totalCollected: number;
  totalCogs: number;
  grossProfit: number;
  totalExpenses: number;
  netCashProfit: number;
  profitMarginPercent: number;
  averageOrderValue: number;
  paymentBreakdown: Record<PaymentMethod, { count: number; total: number }>;
  expenseByCategory: Array<{ category: ExpenseCategory; total: number; percentage: number }>;
  topProducts: TopProductStat[];
  dailySeries: DailySeriesPoint[];
  monthTransactions: SaleTransaction[];
  monthExpenses: ExpenseEntry[];
}

export function getDaysInMonth(yearMonth: string): number {
  const [yStr, mStr] = yearMonth.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  if (!y || !m || m < 1 || m > 12) return 30;
  return new Date(y, m, 0).getDate();
}

export function computeMonthlyFinancialReport(
  transactions: SaleTransaction[],
  expenses: ExpenseEntry[],
  yearMonth: string
): MonthlyFinancialReport {
  const monthTransactions = transactions
    .filter((tx) => getLocalYearMonth(tx.createdAt) === yearMonth)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  const monthExpenses = expenses
    .filter((exp) => exp.date.slice(0, 7) === yearMonth)
    .sort((a, b) => (a.date === b.date ? b.createdAt.localeCompare(a.createdAt) : b.date.localeCompare(a.date)));

  const completedTxs = monthTransactions.filter((tx) => tx.status === 'completed');
  const voidedCount = monthTransactions.length - completedTxs.length;

  let grossRevenue = 0;
  let totalDiscount = 0;
  let totalTax = 0;
  let totalCollected = 0;
  let totalCogs = 0;

  const paymentBreakdown: Record<PaymentMethod, { count: number; total: number }> = {
    Tunai: { count: 0, total: 0 },
    QRIS: { count: 0, total: 0 },
    Transfer: { count: 0, total: 0 },
  };

  const productMap = new Map<string, TopProductStat>();

  const daysCount = getDaysInMonth(yearMonth);
  const dailyMap = new Map<string, DailySeriesPoint>();
  for (let d = 1; d <= daysCount; d++) {
    const dayStr = String(d).padStart(2, '0');
    const dateKey = `${yearMonth}-${dayStr}`;
    dailyMap.set(dateKey, {
      dateKey,
      dayLabel: dayStr,
      revenue: 0,
      expenses: 0,
      net: 0,
      txCount: 0,
    });
  }

  for (const tx of completedTxs) {
    grossRevenue += tx.subtotal;
    totalDiscount += tx.discount;
    totalTax += tx.taxAmount;
    totalCollected += tx.total;

    const method = tx.paymentMethod;
    if (paymentBreakdown[method]) {
      paymentBreakdown[method].count += 1;
      paymentBreakdown[method].total += tx.total;
    }

    const txNetBeforeTax = Math.max(0, tx.subtotal - tx.discount);
    const dayKey = getLocalDateKey(tx.createdAt);
    const dayPoint = dailyMap.get(dayKey);
    if (dayPoint) {
      dayPoint.revenue += txNetBeforeTax;
      dayPoint.txCount += 1;
    }

    for (const item of tx.items) {
      const lineRev = item.price * item.quantity;
      const lineCogs = (item.costPrice || 0) * item.quantity;
      totalCogs += lineCogs;

      const existing = productMap.get(item.productId);
      if (existing) {
        existing.quantitySold += item.quantity;
        existing.revenue += lineRev;
        existing.cogs += lineCogs;
        existing.grossProfit = existing.revenue - existing.cogs;
      } else {
        productMap.set(item.productId, {
          productId: item.productId,
          name: item.name,
          unit: item.unit,
          quantitySold: item.quantity,
          revenue: lineRev,
          cogs: lineCogs,
          grossProfit: lineRev - lineCogs,
        });
      }
    }
  }

  const netSales = Math.max(0, grossRevenue - totalDiscount);
  const grossProfit = netSales - totalCogs;

  let totalExpenses = 0;
  const expenseCatMap = new Map<ExpenseCategory, number>();
  for (const exp of monthExpenses) {
    totalExpenses += exp.totalAmount;
    expenseCatMap.set(exp.category, (expenseCatMap.get(exp.category) ?? 0) + exp.totalAmount);

    const dayPoint = dailyMap.get(exp.date);
    if (dayPoint) {
      dayPoint.expenses += exp.totalAmount;
    }
  }

  const dailySeries = Array.from(dailyMap.values()).map((pt) => ({
    ...pt,
    net: pt.revenue - pt.expenses,
  }));

  const netCashProfit = netSales - totalExpenses;
  const profitMarginPercent = netSales > 0 ? Math.round((netCashProfit / netSales) * 1000) / 10 : 0;
  const averageOrderValue = completedTxs.length > 0 ? Math.round(totalCollected / completedTxs.length) : 0;

  const expenseByCategory = Array.from(expenseCatMap.entries())
    .map(([category, total]) => ({
      category,
      total,
      percentage: totalExpenses > 0 ? Math.round((total / totalExpenses) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.total - a.total);

  const topProducts = Array.from(productMap.values()).sort((a, b) => {
    if (b.quantitySold !== a.quantitySold) return b.quantitySold - a.quantitySold;
    return b.revenue - a.revenue;
  });

  return {
    yearMonth,
    transactionCount: completedTxs.length,
    voidedCount,
    grossRevenue,
    totalDiscount,
    netSales,
    totalTax,
    totalCollected,
    totalCogs,
    grossProfit,
    totalExpenses,
    netCashProfit,
    profitMarginPercent,
    averageOrderValue,
    paymentBreakdown,
    expenseByCategory,
    topProducts,
    dailySeries,
    monthTransactions,
    monthExpenses,
  };
}

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildMonthlyReportCsv(report: MonthlyFinancialReport, storeName: string): string {
  const lines: string[] = [];
  lines.push(`Laporan Keuangan Bulanan,${escapeCsvCell(storeName)}`);
  lines.push(`Periode,${escapeCsvCell(formatMonthLabelId(report.yearMonth))}`);
  lines.push('');
  lines.push('RINGKASAN KEUANGAN,Nilai (Rp)');
  lines.push(`Jumlah Transaksi Berhasil,${report.transactionCount}`);
  lines.push(`Pendapatan Kotor (Subtotal),${report.grossRevenue}`);
  lines.push(`Total Diskon,${report.totalDiscount}`);
  lines.push(`Pendapatan Bersih (Net Sales),${report.netSales}`);
  lines.push(`Pajak Terkumpul,${report.totalTax}`);
  lines.push(`Total Modal HPP Terjual,${report.totalCogs}`);
  lines.push(`Estimasi Laba Kotor (Net Sales - HPP),${report.grossProfit}`);
  lines.push(`Total Pengeluaran Belanja,${report.totalExpenses}`);
  lines.push(`Arus Kas Bersih / Laba Operasional (Net Sales - Pengeluaran),${report.netCashProfit}`);
  lines.push(`Margin Laba Bersih (%),${report.profitMarginPercent}`);
  lines.push('');
  lines.push('TRANSAKSI PENJUALAN POS');
  lines.push('No Struk,Tanggal,Pelanggan/Meja,Metode,Subtotal,Diskon,Pajak,Total,Status');
  for (const tx of report.monthTransactions) {
    lines.push(
      [
        tx.invoiceNumber,
        formatDateTimeId(tx.createdAt),
        tx.customerOrTable || '-',
        tx.paymentMethod,
        tx.subtotal,
        tx.discount,
        tx.taxAmount,
        tx.total,
        tx.status === 'completed' ? 'Selesai' : 'Dibatalkan',
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }
  lines.push('');
  lines.push('PENGELUARAN / BELANJA');
  lines.push('Tanggal,Keterangan Belanja,Kategori,Qty,Satuan,Harga Satuan,Total Pengeluaran,Supplier');
  for (const exp of report.monthExpenses) {
    lines.push(
      [
        exp.date,
        exp.title,
        exp.category,
        exp.quantity,
        exp.unit,
        exp.unitPrice,
        exp.totalAmount,
        exp.supplier || '-',
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }
  return lines.join('\n');
}
