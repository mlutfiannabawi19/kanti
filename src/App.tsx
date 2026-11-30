import { useEffect, useMemo, useRef, useState } from 'react';
import { LogOut, Menu, Printer } from 'lucide-react';
import { CustomerView } from './components/CustomerView';
import { ExpensesView } from './components/ExpensesView';
import { PinLoginModal } from './components/PinLoginModal';
import { PosView } from './components/PosView';
import { ProductionTicketsModal } from './components/ProductionTicketsModal';
import { ProductsView } from './components/ProductsView';
import { ReceiptModal } from './components/ReceiptModal';
import { ReportsView } from './components/ReportsView';
import { SettingsView } from './components/SettingsView';
import { Sidebar } from './components/Sidebar';
import { StockView } from './components/StockView';
import type {
  CartItem,
  CustomerOrder,
  ExpenseEntry,
  NavTab,
  PaymentMethod,
  Product,
  SaleTransaction,
  StockMovement,
  StoreSettings,
} from './types/pos';
import {
  clearAllFirestoreData,
  completeSaleInFirestore,
  createCustomerOrderInFirestore,
  deleteExpenseFromFirestore,
  deleteProductFromFirestore,
  importBackupToFirestore,
  saveExpenseToFirestore,
  saveProductToFirestore,
  saveStockAdjustmentToFirestore,
  saveStoreSettingsToFirestore,
  subscribeToFirestoreData,
  updateCustomerOrderStatusInFirestore,
  voidTransactionInFirestore,
} from './utils/firebase';
import {
  applyManualStockAdjustment,
  applySaleStockDeduction,
  applyVoidStockRestore,
  calculateCartTotals,
  calculateChange,
  formatDateId,
  generateCustomerOrderCode,
  generateId,
  generateInvoiceNumber,
  generateQueueNumber,
  getLocalDateKey,
  parseTableFromSearch,
} from './utils/posCalculations';
import { playNewOrderChime } from './utils/soundAlert';
import { DEFAULT_STORE_SETTINGS, parseImportedBackup } from './utils/storage';
import {
  buildEscPosReceiptBytes,
  buildProductionTickets,
  dispatchStationTicket,
  sendBytesToPrinter,
  type ProductionTicketData,
  type StationDispatchResult,
  type ThermalPrinterConnection,
} from './utils/thermalPrinter';

const CASHIER_SESSION_KEY = 'kaj_cashier_unlocked_v1';
const SESSION_ORDERS_KEY = 'kaj_customer_order_ids_v1';

const TAB_TITLES: Record<NavTab, { title: string; subtitle: string }> = {
  pos: { title: 'Kasir POS', subtitle: 'Layanan pemesanan & pembayaran cepat' },
  products: { title: 'Manajemen Produk', subtitle: 'Daftar menu, harga jual, dan modal HPP' },
  stock: { title: 'Atur Stok', subtitle: 'Kontrol persediaan, restock, dan stok opname' },
  expenses: { title: 'Belanja & Pengeluaran', subtitle: 'Catat belanja bahan dan biaya operasional' },
  reports: { title: 'Laporan Keuangan Bulanan', subtitle: 'Ringkasan omzet, pengeluaran, dan laba bersih admin' },
  settings: { title: 'Pengaturan Toko & Printer', subtitle: 'Banner toko, PIN kasir, thermal printer, dan Firestore' },
};

function readSessionCashierUnlocked(): boolean {
  if (typeof window === 'undefined' || !window.sessionStorage) return false;
  return window.sessionStorage.getItem(CASHIER_SESSION_KEY) === '1';
}

function readSessionOrderIds(): string[] {
  if (typeof window === 'undefined' || !window.sessionStorage) return [];
  try {
    const raw = window.sessionStorage.getItem(SESSION_ORDERS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export default function App() {
  const [isCashierMode, setIsCashierMode] = useState<boolean>(() => readSessionCashierUnlocked());
  const [isPinModalOpen, setIsPinModalOpen] = useState(false);

  const [activeTab, setActiveTab] = useState<NavTab>('pos');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [products, setProducts] = useState<Product[]>([]);
  const [transactions, setTransactions] = useState<SaleTransaction[]>([]);
  const [expenses, setExpenses] = useState<ExpenseEntry[]>([]);
  const [stockMovements, setStockMovements] = useState<StockMovement[]>([]);
  const [customerOrders, setCustomerOrders] = useState<CustomerOrder[]>([]);
  const [settings, setSettings] = useState<StoreSettings>(DEFAULT_STORE_SETTINGS);

  const [isLoadingFirestore, setIsLoadingFirestore] = useState(true);
  const [firestoreError, setFirestoreError] = useState<string | null>(null);
  const [sessionOrderIds, setSessionOrderIds] = useState<string[]>(() => readSessionOrderIds());

  const [soundEnabled, setSoundEnabled] = useState(true);
  const prevPendingIdsRef = useRef<Set<string> | null>(null);

  const qrTableState = useMemo(
    () =>
      parseTableFromSearch(typeof window !== 'undefined' ? window.location.search : ''),
    []
  );

  const [printerConnection, setPrinterConnection] = useState<ThermalPrinterConnection | null>(null);
  const [receiptTx, setReceiptTx] = useState<SaleTransaction | null>(null);
  const [productionPrintJob, setProductionPrintJob] = useState<{
    tickets: ProductionTicketData[];
    dispatchResults: StationDispatchResult[];
    linkedTransaction: SaleTransaction | null;
  } | null>(null);

  useEffect(() => {
    const unsubscribe = subscribeToFirestoreData({
      onProducts: (items) => {
        setProducts(items);
        setFirestoreError(null);
      },
      onTransactions: setTransactions,
      onExpenses: setExpenses,
      onStockMovements: setStockMovements,
      onCustomerOrders: setCustomerOrders,
      onSettings: setSettings,
      onReady: () => setIsLoadingFirestore(false),
      onError: (msg) => {
        setIsLoadingFirestore(false);
        setFirestoreError(msg);
      },
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    const pendingIds = new Set(
      customerOrders.filter((o) => o.status === 'pending').map((o) => o.id)
    );
    if (prevPendingIdsRef.current === null) {
      if (!isLoadingFirestore) {
        prevPendingIdsRef.current = pendingIds;
      }
      return;
    }

    let hasNewPending = false;
    for (const id of pendingIds) {
      if (!prevPendingIdsRef.current.has(id)) {
        hasNewPending = true;
        break;
      }
    }
    prevPendingIdsRef.current = pendingIds;

    if (hasNewPending && isCashierMode && soundEnabled) {
      playNewOrderChime();
    }
  }, [customerOrders, isCashierMode, soundEnabled, isLoadingFirestore]);

  const handleUnlockCashier = () => {
    setIsCashierMode(true);
    setIsPinModalOpen(false);
    if (typeof window !== 'undefined' && window.sessionStorage) {
      window.sessionStorage.setItem(CASHIER_SESSION_KEY, '1');
    }
  };

  const handleLockCashier = () => {
    setIsCashierMode(false);
    setActiveTab('pos');
    setMobileMenuOpen(false);
    if (typeof window !== 'undefined' && window.sessionStorage) {
      window.sessionStorage.removeItem(CASHIER_SESSION_KEY);
    }
  };

  const lowStockCount = useMemo(
    () => products.filter((p) => p.isActive && p.stock <= p.minStock).length,
    [products]
  );

  const pendingCustomerOrders = useMemo(
    () => customerOrders.filter((o) => o.status === 'pending'),
    [customerOrders]
  );

  const activeQueueOrders = useMemo(
    () => customerOrders.filter((o) => o.status === 'pending' || o.status === 'processing'),
    [customerOrders]
  );

  const recentSessionOrders = useMemo(() => {
    if (sessionOrderIds.length === 0) return [];
    const idSet = new Set(sessionOrderIds);
    return customerOrders.filter((o) => idSet.has(o.id));
  }, [customerOrders, sessionOrderIds]);

  const handleSubmitCustomerOrder = async (payload: {
    customerName: string;
    tableNumber: string;
    note: string;
    paymentMethod: PaymentMethod;
    paymentConfirmedByCustomer: boolean;
    items: CartItem[];
    total: number;
  }): Promise<{ ok: boolean; order?: CustomerOrder; error?: string }> => {
    const now = new Date();
    const nowIso = now.toISOString();
    const todayKey = getLocalDateKey(now);
    const todayCount = customerOrders.filter((o) => getLocalDateKey(o.createdAt) === todayKey).length;

    const order: CustomerOrder = {
      id: generateId('ord'),
      orderCode: generateCustomerOrderCode(now, todayCount),
      queueNumber: generateQueueNumber(todayCount),
      customerName: payload.customerName,
      tableNumber: payload.tableNumber,
      note: payload.note,
      paymentMethod: payload.paymentMethod,
      paymentConfirmedByCustomer: payload.paymentConfirmedByCustomer,
      items: payload.items,
      total: payload.total,
      status: 'pending',
      createdAt: nowIso,
    };

    try {
      await createCustomerOrderInFirestore(order);
      setSessionOrderIds((prev) => {
        const next = [order.id, ...prev].slice(0, 10);
        if (typeof window !== 'undefined' && window.sessionStorage) {
          window.sessionStorage.setItem(SESSION_ORDERS_KEY, JSON.stringify(next));
        }
        return next;
      });
      return { ok: true, order };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Gagal mengirim pesanan ke Firestore.',
      };
    }
  };

  const handleCancelCustomerOrder = async (orderId: string) => {
    try {
      await updateCustomerOrderStatusInFirestore(orderId, 'cancelled');
    } catch (err) {
      setFirestoreError(
        err instanceof Error ? err.message : 'Gagal membatalkan pesanan pelanggan.'
      );
    }
  };

  const handleCompleteQueueOrder = async (orderId: string) => {
    try {
      await updateCustomerOrderStatusInFirestore(orderId, 'completed');
    } catch (err) {
      setFirestoreError(
        err instanceof Error ? err.message : 'Gagal menandai pesanan selesai.'
      );
    }
  };

  const handleConfirmQueueOrder = async (
    order: CustomerOrder
  ): Promise<{ ok: boolean; error?: string }> => {
    const nowDate = new Date();
    const nowIso = nowDate.toISOString();
    const todayKey = getLocalDateKey(nowDate);
    const todayCount = transactions.filter((t) => getLocalDateKey(t.createdAt) === todayKey).length;
    const invoiceNumber = generateInvoiceNumber(nowDate, todayCount);

    const totals = calculateCartTotals(order.items, 0, settings.taxRatePercent);
    const stockRes = applySaleStockDeduction(products, order.items, nowIso, invoiceNumber);
    if (stockRes.error) {
      return { ok: false, error: stockRes.error };
    }

    const tx: SaleTransaction = {
      id: generateId('trx'),
      invoiceNumber,
      items: order.items,
      subtotal: totals.subtotal,
      discount: 0,
      taxRate: settings.taxRatePercent,
      taxAmount: totals.taxAmount,
      total: totals.total,
      paidAmount: totals.total,
      changeAmount: 0,
      paymentMethod: order.paymentMethod || 'Tunai',
      customerOrTable: `${order.tableNumber} · ${order.customerName} (${order.queueNumber || order.orderCode})`,
      cashierName: settings.cashierDefault || 'Admin Kasir',
      createdAt: nowIso,
      status: 'completed',
    };

    const touchedIds = new Set(order.items.map((i) => i.productId));
    const changedProducts = stockRes.updatedProducts.filter((p) => touchedIds.has(p.id));

    try {
      await completeSaleInFirestore(tx, changedProducts, stockRes.movements, order.id);
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Gagal mengonfirmasi pesanan ke Firestore.',
      };
    }

    const tickets = buildProductionTickets(
      {
        queueNumber: order.queueNumber || order.orderCode,
        tableNumber: order.tableNumber,
        customerName: order.customerName,
        createdAt: order.createdAt || nowIso,
        note: order.note,
        items: order.items,
      },
      products
    );

    const dispatchResults = await Promise.all(
      tickets.map((ticket) => dispatchStationTicket(ticket, settings, printerConnection))
    );

    if (tickets.length > 0) {
      setReceiptTx(null);
      setProductionPrintJob({
        tickets,
        dispatchResults,
        linkedTransaction: tx,
      });
    } else if (settings.autoOpenReceipt) {
      setReceiptTx(tx);
    }

    return { ok: true };
  };

  const handleReprintQueueTickets = async (order: CustomerOrder) => {
    const tickets = buildProductionTickets(
      {
        queueNumber: order.queueNumber || order.orderCode,
        tableNumber: order.tableNumber,
        customerName: order.customerName,
        createdAt: order.createdAt,
        note: order.note,
        items: order.items,
      },
      products
    );
    if (tickets.length === 0) return;

    const dispatchResults = await Promise.all(
      tickets.map((ticket) => dispatchStationTicket(ticket, settings, printerConnection))
    );
    const linkedTx = order.processedTransactionId
      ? transactions.find((t) => t.id === order.processedTransactionId) ?? null
      : null;

    setReceiptTx(null);
    setProductionPrintJob({
      tickets,
      dispatchResults,
      linkedTransaction: linkedTx,
    });
  };

  const handleViewQueueReceipt = (order: CustomerOrder) => {
    if (!order.processedTransactionId) return;
    const found = transactions.find((t) => t.id === order.processedTransactionId);
    if (found) {
      setProductionPrintJob(null);
      setReceiptTx(found);
    }
  };

  const handleSaveProduct = async (
    data: Omit<Product, 'id' | 'createdAt' | 'updatedAt'>,
    editingId?: string
  ) => {
    const now = new Date().toISOString();
    try {
      if (editingId) {
        const existing = products.find((p) => p.id === editingId);
        if (!existing) return;
        const updated: Product = { ...existing, ...data, updatedAt: now };
        await saveProductToFirestore(updated);
      } else {
        const created: Product = {
          ...data,
          id: generateId('prd'),
          createdAt: now,
          updatedAt: now,
        };
        const initialMovement: StockMovement | undefined =
          created.stock > 0
            ? {
                id: generateId('stk'),
                productId: created.id,
                productName: created.name,
                type: 'restock',
                delta: created.stock,
                stockBefore: 0,
                stockAfter: created.stock,
                note: 'Stok awal produk baru',
                createdAt: now,
              }
            : undefined;
        await saveProductToFirestore(created, initialMovement);
      }
    } catch (err) {
      setFirestoreError(err instanceof Error ? err.message : 'Gagal menyimpan produk ke Firestore.');
    }
  };

  const handleDeleteProduct = async (id: string) => {
    try {
      await deleteProductFromFirestore(id);
    } catch (err) {
      setFirestoreError(err instanceof Error ? err.message : 'Gagal menghapus produk.');
    }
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
    const updatedProduct = res.updatedProducts.find((p) => p.id === productId);
    if (!updatedProduct) {
      return { ok: false, error: 'Produk tidak ditemukan.' };
    }
    saveStockAdjustmentToFirestore(updatedProduct, res.movement).catch((err) => {
      setFirestoreError(err instanceof Error ? err.message : 'Gagal menyimpan perubahan stok.');
    });
    return { ok: true };
  };

  const handleCompleteSale = async (payload: {
    items: CartItem[];
    discount: number;
    paidAmount: number;
    paymentMethod: PaymentMethod;
    customerOrTable: string;
    linkedCustomerOrderId?: string;
  }): Promise<{ ok: boolean; error?: string }> => {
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

    const touchedIds = new Set(payload.items.map((i) => i.productId));
    const changedProducts = stockRes.updatedProducts.filter((p) => touchedIds.has(p.id));

    try {
      await completeSaleInFirestore(
        tx,
        changedProducts,
        stockRes.movements,
        payload.linkedCustomerOrderId
      );
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Gagal menyimpan transaksi ke Firestore.',
      };
    }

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

  const handleVoidTransaction = async (txId: string) => {
    const target = transactions.find((t) => t.id === txId);
    if (!target || target.status === 'voided') return;
    const nowIso = new Date().toISOString();
    const restored = applyVoidStockRestore(products, target, nowIso);
    const touchedIds = new Set(target.items.map((i) => i.productId));
    const changedProducts = restored.updatedProducts.filter((p) => touchedIds.has(p.id));

    try {
      await voidTransactionInFirestore(txId, changedProducts, restored.movements);
    } catch (err) {
      setFirestoreError(err instanceof Error ? err.message : 'Gagal membatalkan transaksi.');
    }
  };

  const handleSaveExpense = async (
    data: Omit<ExpenseEntry, 'id' | 'createdAt'>,
    editingId?: string,
    restockProductQty?: { productId: string; quantity: number }
  ) => {
    const nowIso = new Date().toISOString();
    try {
      if (editingId) {
        const existing = expenses.find((e) => e.id === editingId);
        if (!existing) return;
        await saveExpenseToFirestore({ ...existing, ...data });
        return;
      }

      const entry: ExpenseEntry = {
        ...data,
        id: generateId('exp'),
        createdAt: nowIso,
      };

      if (restockProductQty && restockProductQty.quantity > 0) {
        const res = applyManualStockAdjustment(
          products,
          restockProductQty.productId,
          'restock',
          restockProductQty.quantity,
          `Belanja: ${data.title}`,
          nowIso
        );
        const updatedProd = res.updatedProducts.find((p) => p.id === restockProductQty.productId);
        if (!res.error && res.movement && updatedProd) {
          await saveExpenseToFirestore(entry, { product: updatedProd, movement: res.movement });
          return;
        }
      }

      await saveExpenseToFirestore(entry);
    } catch (err) {
      setFirestoreError(err instanceof Error ? err.message : 'Gagal menyimpan pengeluaran.');
    }
  };

  const handleDeleteExpense = async (id: string) => {
    try {
      await deleteExpenseFromFirestore(id);
    } catch (err) {
      setFirestoreError(err instanceof Error ? err.message : 'Gagal menghapus pengeluaran.');
    }
  };

  const handleSaveSettings = async (next: StoreSettings) => {
    try {
      await saveStoreSettingsToFirestore(next);
    } catch (err) {
      setFirestoreError(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan toko.');
    }
  };

  const handleImportBackup = async (rawJson: string): Promise<{ ok: boolean; error?: string }> => {
    try {
      const parsed = parseImportedBackup(rawJson);
      await importBackupToFirestore(parsed);
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Format cadangan tidak valid.',
      };
    }
  };

  const handleClearAllData = async () => {
    try {
      await clearAllFirestoreData();
    } catch (err) {
      setFirestoreError(err instanceof Error ? err.message : 'Gagal mengosongkan data Firestore.');
    }
  };

  // Mode Pelanggan (Halaman Utama Scan QR)
  if (!isCashierMode) {
    return (
      <>
        <CustomerView
          products={products}
          settings={settings}
          recentSessionOrders={recentSessionOrders}
          tableFromQr={qrTableState.tableNumber}
          isTableLockedFromQr={qrTableState.isLockedFromQr}
          isLoading={isLoadingFirestore}
          syncError={firestoreError}
          onSubmitCustomerOrder={handleSubmitCustomerOrder}
          onOpenPinModal={() => setIsPinModalOpen(true)}
        />

        {isPinModalOpen && (
          <PinLoginModal
            configuredPin={settings.cashierPin || '1234'}
            onSuccess={handleUnlockCashier}
            onClose={() => setIsPinModalOpen(false)}
          />
        )}
      </>
    );
  }

  // Mode Kasir / Admin
  const activeMeta = TAB_TITLES[activeTab];
  const latestTransaction = transactions[0] ?? null;
  const isModalPrinting = Boolean(receiptTx || productionPrintJob);

  return (
    <div className="min-h-screen bg-[#F6F7F4] text-[#18221D]">
      <div className={`flex min-h-screen ${isModalPrinting ? 'no-print' : ''}`}>
        <Sidebar
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          lowStockCount={lowStockCount}
          pendingOrdersCount={pendingCustomerOrders.length}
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
                  onClick={() => {
                    setProductionPrintJob(null);
                    setReceiptTx(latestTransaction);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E6DF] bg-[#FAFBF9] px-3 py-2 text-xs font-medium text-[#18221D] hover:bg-[#EDF0EA] whitespace-nowrap"
                >
                  <Printer className="h-3.5 w-3.5 text-[#1E4D3B]" aria-hidden="true" />
                  <span>Struk Terakhir</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleLockCashier}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E6DF] bg-white px-3 py-2 text-xs font-medium text-[#56635B] hover:bg-[#F2F4F0] hover:text-[#18221D] whitespace-nowrap"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Etalase Pelanggan</span>
              </button>
            </div>
          </header>

          <main className="flex-1 p-4 sm:p-6 lg:p-8 space-y-4">
            {firestoreError && (
              <div
                role="alert"
                className="no-print rounded-xl border border-[#B91C1C]/25 bg-[#B91C1C]/10 px-4 py-3 text-xs font-medium text-[#7F1D1D]"
              >
                {firestoreError}
              </div>
            )}

            {isLoadingFirestore ? (
              <div className="rounded-xl border border-[#E2E6DF] bg-white p-10 text-center text-sm text-[#56635B]">
                Menghubungkan ke database real-time Firestore...
              </div>
            ) : (
              <>
                {activeTab === 'pos' && (
                  <PosView
                    products={products}
                    queueOrders={activeQueueOrders}
                    settings={settings}
                    soundEnabled={soundEnabled}
                    onToggleSound={() => setSoundEnabled((prev) => !prev)}
                    onTestSound={() => playNewOrderChime()}
                    onCompleteSale={handleCompleteSale}
                    onConfirmQueueOrder={handleConfirmQueueOrder}
                    onCompleteQueueOrder={handleCompleteQueueOrder}
                    onCancelCustomerOrder={handleCancelCustomerOrder}
                    onReprintQueueTickets={handleReprintQueueTickets}
                    onViewQueueReceipt={handleViewQueueReceipt}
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
                    onViewReceipt={(tx) => {
                      setProductionPrintJob(null);
                      setReceiptTx(tx);
                    }}
                    onVoidTransaction={handleVoidTransaction}
                  />
                )}

                {activeTab === 'settings' && (
                  <SettingsView
                    settings={settings}
                    onSaveSettings={handleSaveSettings}
                    printerConnection={printerConnection}
                    onSetPrinterConnection={setPrinterConnection}
                    onTestProductionTicket={(ticket) => {
                      setReceiptTx(null);
                      setProductionPrintJob({
                        tickets: [ticket],
                        dispatchResults: [],
                        linkedTransaction: null,
                      });
                    }}
                    allData={{ products, transactions, expenses, stockMovements, settings }}
                    onImportBackup={handleImportBackup}
                    onClearAllData={handleClearAllData}
                  />
                )}
              </>
            )}
          </main>
        </div>
      </div>

      {productionPrintJob && (
        <ProductionTicketsModal
          tickets={productionPrintJob.tickets}
          initialDispatchResults={productionPrintJob.dispatchResults}
          settings={settings}
          printerConnection={printerConnection}
          linkedTransaction={productionPrintJob.linkedTransaction}
          onViewCustomerReceipt={(tx) => {
            setProductionPrintJob(null);
            setReceiptTx(tx);
          }}
          onClose={() => setProductionPrintJob(null)}
        />
      )}

      {receiptTx && (
        <ReceiptModal
          transaction={receiptTx}
          settings={settings}
          printerConnection={printerConnection}
          onOpenPrinterSettings={() => {
            setReceiptTx(null);
            setActiveTab('settings');
          }}
          onClose={() => setReceiptTx(null)}
        />
      )}
    </div>
  );
}
