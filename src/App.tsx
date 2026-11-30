import { useEffect, useMemo, useState } from 'react';
import { Menu, Printer } from 'lucide-react';
import { ExpensesView } from './components/ExpensesView';
import { PosView } from './components/PosView';
import { ProductsView } from './components/ProductsView';
import { ReceiptModal } from './components/ReceiptModal';
import { ReportsView } from './components/ReportsView';
import { SettingsView } from './components/SettingsView';
import { Sidebar } from './components/Sidebar';
import { StockView } from './components/StockView';
import type {
  CartItem,
  ExpenseEntry,
  NavTab,
  PaymentMethod,
  Product,
  SaleTransaction,
  StockMovement,
  StoreSettings,
} from './types/pos';
import {
  applyManualStockAdjustment,
  applySaleStockDeduction,
  applyVoidStockRestore,
  calculateCartTotals,
  calculateChange,
  formatDateId,
  generateId,
  generateInvoiceNumber,
  getLocalDateKey,
} from './utils/posCalculations';
import {
  clearAllPosData,
  DEFAULT_STORE_SETTINGS,
  loadAllPosData,
  parseImportedBackup,
  saveExpenses,
  saveProducts,
  saveSettings,
  saveStockMovements,
  saveTransactions,
} from './utils/storage';
import {
  buildEscPosReceiptBytes,
  sendBytesToPrinter,
  type ThermalPrinterConnection,
} from './utils/thermalPrinter';

const TAB_TITLES: Record<NavTab, { title: string; subtitle: string }> = {
  pos: { title: 'Kasir POS', subtitle: 'Layanan pemesanan & pembayaran cepat' },
  products: { title: 'Manajemen Produk', subtitle: 'Daftar menu, harga jual, dan modal HPP' },
  stock: { title: 'Atur Stok', subtitle: 'Kontrol persediaan, restock, dan stok opname' },
  expenses: { title: 'Belanja & Pengeluaran', subtitle: 'Catat belanja bahan dan biaya operasional' },
  reports: { title: 'Laporan Keuangan Bulanan', subtitle: 'Ringkasan omzet, pengeluaran, dan laba bersih admin' },
  settings: { title: 'Pengaturan Toko & Printer', subtitle: 'Profil rumah makan, thermal printer, dan cadangan data' },
};

export default function App() {
  const [initialData] = useState(() => loadAllPosData());
  const [activeTab, setActiveTab] = useState<NavTab>('pos');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [products, setProducts] = useState<Product[]>(initialData.products);
  const [transactions, setTransactions] = useState<SaleTransaction[]>(initialData.transactions);
  const [expenses, setExpenses] = useState<ExpenseEntry[]>(initialData.expenses);
  const [stockMovements, setStockMovements] = useState<StockMovement[]>(initialData.stockMovements);
  const [settings, setSettings] = useState<StoreSettings>(initialData.settings);

  const [printerConnection, setPrinterConnection] = useState<ThermalPrinterConnection | null>(null);
  const [receiptTx, setReceiptTx] = useState<SaleTransaction | null>(null);

  useEffect(() => {
    saveProducts(products);
  }, [products]);

  useEffect(() => {
    saveTransactions(transactions);
  }, [transactions]);

  useEffect(() => {
    saveExpenses(expenses);
  }, [expenses]);

  useEffect(() => {
    saveStockMovements(stockMovements);
  }, [stockMovements]);

  useEffect(() => {
    saveSettings(settings);
  }, [settings]);

  const lowStockCount = useMemo(
    () => products.filter((p) => p.isActive && p.stock <= p.minStock).length,
    [products]
  );

  const handleSaveProduct = (
    data: Omit<Product, 'id' | 'createdAt' | 'updatedAt'>,
    editingId?: string
  ) => {
    const now = new Date().toISOString();
    if (editingId) {
      setProducts((prev) =>
        prev.map((p) => (p.id === editingId ? { ...p, ...data, updatedAt: now } : p))
      );
    } else {
      const created: Product = {
        ...data,
        id: generateId('prd'),
        createdAt: now,
        updatedAt: now,
      };
      setProducts((prev) => [created, ...prev]);
      if (created.stock > 0) {
        setStockMovements((prev) => [
          {
            id: generateId('stk'),
            productId: created.id,
            productName: created.name,
            type: 'restock',
            delta: created.stock,
            stockBefore: 0,
            stockAfter: created.stock,
            note: 'Stok awal produk baru',
            createdAt: now,
          },
          ...prev,
        ]);
      }
    }
  };

  const handleDeleteProduct = (id: string) => {
    setProducts((prev) => prev.filter((p) => p.id !== id));
  };

  const handleAdjustStock = (
    productId: string,
    mode: 'restock' | 'out' | 'opname',
    amount: number,
    note: string
  ): { ok: boolean; error?: string } => {
    const now = new Date().toISOString();
    const res = applyManualStockAdjustment(products, productId, mode, amount, note, now);
    if (res.error || !res.movement) {
      return { ok: false, error: res.error || 'Gagal memperbarui stok.' };
    }
    setProducts(res.updatedProducts);
    setStockMovements((prev) => [res.movement!, ...prev]);
    return { ok: true };
  };

  const handleCompleteSale = (payload: {
    items: CartItem[];
    discount: number;
    paidAmount: number;
    paymentMethod: PaymentMethod;
    customerOrTable: string;
  }): { ok: boolean; error?: string } => {
    const nowDate = new Date();
    const nowIso = nowDate.toISOString();
    const todayKey = getLocalDateKey(nowDate);
    const todayCount = transactions.filter((t) => getLocalDateKey(t.createdAt) === todayKey).length;
    const invoiceNumber = generateInvoiceNumber(nowDate, todayCount);

    const totals = calculateCartTotals(payload.items, payload.discount, settings.taxRatePercent);
    const changeInfo = calculateChange(totals.total, payload.paidAmount);
    if (payload.paymentMethod === 'Tunai' && !changeInfo.isSufficient) {
      return { ok: false, error: 'Nominal tunai belum mencukupi.' };
    }

    const stockRes = applySaleStockDeduction(products, payload.items, nowIso, invoiceNumber);
    if (stockRes.error) {
      return { ok: false, error: stockRes.error };
    }

    const tx: SaleTransaction = {
      id: generateId('trx'),
      invoiceNumber,
      items: payload.items,
      subtotal: totals.subtotal,
      discount: totals.discount,
      taxRate: settings.taxRatePercent,
      taxAmount: totals.taxAmount,
      total: totals.total,
      paidAmount: payload.paymentMethod === 'Tunai' ? payload.paidAmount : totals.total,
      changeAmount: payload.paymentMethod === 'Tunai' ? changeInfo.changeAmount : 0,
      paymentMethod: payload.paymentMethod,
      customerOrTable: payload.customerOrTable,
      cashierName: settings.cashierDefault || 'Admin',
      createdAt: nowIso,
      status: 'completed',
    };

    setProducts(stockRes.updatedProducts);
    setStockMovements((prev) => [...stockRes.movements, ...prev]);
    setTransactions((prev) => [tx, ...prev]);

    if (printerConnection) {
      const bytes = buildEscPosReceiptBytes(tx, settings);
      sendBytesToPrinter(printerConnection, bytes).catch(() => {
        // Fallback: modal remains available for browser print if USB/BT fails
      });
    }

    if (settings.autoOpenReceipt) {
      setReceiptTx(tx);
    }

    return { ok: true };
  };

  const handleVoidTransaction = (txId: string) => {
    const target = transactions.find((t) => t.id === txId);
    if (!target || target.status === 'voided') return;
    const nowIso = new Date().toISOString();
    const restored = applyVoidStockRestore(products, target, nowIso);
    setProducts(restored.updatedProducts);
    if (restored.movements.length > 0) {
      setStockMovements((prev) => [...restored.movements, ...prev]);
    }
    setTransactions((prev) =>
      prev.map((t) => (t.id === txId ? { ...t, status: 'voided' } : t))
    );
  };

  const handleSaveExpense = (
    data: Omit<ExpenseEntry, 'id' | 'createdAt'>,
    editingId?: string,
    restockProductQty?: { productId: string; quantity: number }
  ) => {
    const nowIso = new Date().toISOString();
    if (editingId) {
      setExpenses((prev) =>
        prev.map((e) => (e.id === editingId ? { ...e, ...data } : e))
      );
      return;
    }

    const entry: ExpenseEntry = {
      ...data,
      id: generateId('exp'),
      createdAt: nowIso,
    };
    setExpenses((prev) => [entry, ...prev]);

    if (restockProductQty && restockProductQty.quantity > 0) {
      const res = applyManualStockAdjustment(
        products,
        restockProductQty.productId,
        'restock',
        restockProductQty.quantity,
        `Belanja: ${data.title}`,
        nowIso
      );
      if (!res.error && res.movement) {
        setProducts(res.updatedProducts);
        setStockMovements((prev) => [res.movement!, ...prev]);
      }
    }
  };

  const handleDeleteExpense = (id: string) => {
    setExpenses((prev) => prev.filter((e) => e.id !== id));
  };

  const handleImportBackup = (rawJson: string): { ok: boolean; error?: string } => {
    try {
      const parsed = parseImportedBackup(rawJson);
      setProducts(parsed.products);
      setTransactions(parsed.transactions);
      setExpenses(parsed.expenses);
      setStockMovements(parsed.stockMovements);
      setSettings(parsed.settings);
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Format cadangan tidak valid.',
      };
    }
  };

  const handleClearAllData = () => {
    clearAllPosData();
    setProducts([]);
    setTransactions([]);
    setExpenses([]);
    setStockMovements([]);
    setSettings(DEFAULT_STORE_SETTINGS);
  };

  const activeMeta = TAB_TITLES[activeTab];
  const latestTransaction = transactions[0] ?? null;

  return (
    <div className="min-h-screen bg-[#F6F7F4] text-[#18221D]">
      <div className={`flex min-h-screen ${receiptTx ? 'no-print' : ''}`}>
        <Sidebar
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          lowStockCount={lowStockCount}
          printerConnection={printerConnection}
          storeName={settings.storeName}
          mobileOpen={mobileMenuOpen}
          onCloseMobile={() => setMobileMenuOpen(false)}
        />

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="no-print sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-[#E2E6DF] bg-white/95 backdrop-blur-sm px-4 py-3.5 sm:px-6">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Buka menu navigasi"
                className="rounded-lg border border-[#E2E6DF] p-2 text-[#18221D] hover:bg-[#F2F4F0] lg:hidden"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div className="min-w-0">
                <h1 className="font-display text-base font-semibold text-[#18221D] truncate sm:text-lg">
                  {activeMeta.title}
                </h1>
                <p className="hidden text-xs text-[#56635B] sm:block truncate">
                  {activeMeta.subtitle} · {formatDateId(getLocalDateKey())}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {latestTransaction && activeTab === 'pos' && (
                <button
                  type="button"
                  onClick={() => setReceiptTx(latestTransaction)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E6DF] bg-[#FAFBF9] px-3 py-2 text-xs font-medium text-[#18221D] hover:bg-[#EDF0EA] whitespace-nowrap"
                >
                  <Printer className="h-3.5 w-3.5 text-[#1E4D3B]" aria-hidden="true" />
                  <span>Struk Terakhir</span>
                </button>
              )}
            </div>
          </header>

          <main className="flex-1 p-4 sm:p-6 lg:p-8">
            {activeTab === 'pos' && (
              <PosView
                products={products}
                settings={settings}
                onCompleteSale={handleCompleteSale}
                onGoToProducts={() => setActiveTab('products')}
              />
            )}

            {activeTab === 'products' && (
              <ProductsView
                products={products}
                onSaveProduct={handleSaveProduct}
                onDeleteProduct={handleDeleteProduct}
              />
            )}

            {activeTab === 'stock' && (
              <StockView
                products={products}
                movements={stockMovements}
                onAdjustStock={handleAdjustStock}
                onGoToProducts={() => setActiveTab('products')}
              />
            )}

            {activeTab === 'expenses' && (
              <ExpensesView
                expenses={expenses}
                products={products}
                onSaveExpense={handleSaveExpense}
                onDeleteExpense={handleDeleteExpense}
              />
            )}

            {activeTab === 'reports' && (
              <ReportsView
                transactions={transactions}
                expenses={expenses}
                settings={settings}
                onViewReceipt={(tx) => setReceiptTx(tx)}
                onVoidTransaction={handleVoidTransaction}
              />
            )}

            {activeTab === 'settings' && (
              <SettingsView
                settings={settings}
                onSaveSettings={setSettings}
                printerConnection={printerConnection}
                onSetPrinterConnection={setPrinterConnection}
                allData={{ products, transactions, expenses, stockMovements, settings }}
                onImportBackup={handleImportBackup}
                onClearAllData={handleClearAllData}
              />
            )}
          </main>
        </div>
      </div>

      {receiptTx && (
        <ReceiptModal
          transaction={receiptTx}
          settings={settings}
          printerConnection={printerConnection}
          onOpenPrinterSettings={() => setActiveTab('settings')}
          onClose={() => setReceiptTx(null)}
        />
      )}
    </div>
  );
}
