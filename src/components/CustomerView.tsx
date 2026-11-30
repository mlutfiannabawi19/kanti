import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChefHat,
  Clock,
  Coffee,
  Cookie,
  Copy,
  Download,
  Landmark,
  Lock,
  MapPin,
  Minus,
  Mountain,
  Plus,
  QrCode,
  RotateCcw,
  Search,
  Send,
  ShoppingBag,
  ShoppingCart,
  Trash2,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import {
  PRODUCT_CATEGORIES,
  type CartItem,
  type CustomerOrder,
  type CustomerOrderStatus,
  type MidtransVaBank,
  type PaymentMethod,
  type Product,
  type ProductCategory,
  type StoreSettings,
} from '../types/pos';
import {
  calculateCartTotals,
  clampPaymentTimeoutMinutes,
  DEFAULT_BANNER_URL,
  formatClockTimeId,
  formatCountdownMmSs,
  formatDateTimeId,
  formatRupiah,
  getCustomerOrderStepIndex,
  getRemainingPaymentMs,
  isCustomerOrderExpired,
  isCustomerOrderPaid,
  isProductAvailable,
  sortProductsByAvailability,
  updateCartItemNote,
  upsertCartItem,
} from '../utils/posCalculations';

export type CustomerFlowStep = 'menu' | 'checkout' | 'payment' | 'success' | 'status';

interface CustomerViewProps {
  products: Product[];
  settings: StoreSettings;
  recentSessionOrders: CustomerOrder[];
  tableFromQr: string;
  isTableLockedFromQr: boolean;
  isLoading: boolean;
  syncError: string | null;
  onSubmitCustomerOrder: (payload: {
    customerName: string;
    tableNumber: string;
    note: string;
    paymentMethod: Exclude<PaymentMethod, 'Tunai'>;
    bank?: MidtransVaBank;
    items: CartItem[];
    total: number;
  }) => Promise<{ ok: boolean; order?: CustomerOrder; error?: string }>;
  onExpireCustomerOrder: (orderId: string) => Promise<void>;
  onOpenPinModal: () => void;
}

const CATEGORY_TABS: Array<'Semua' | ProductCategory> = ['Semua', ...PRODUCT_CATEGORIES];

const CUSTOMER_PAYMENT_OPTIONS: Array<{
  method: Exclude<PaymentMethod, 'Tunai'>;
  label: string;
  icon: typeof QrCode;
}> = [
  { method: 'QRIS', label: 'QRIS', icon: QrCode },
  { method: 'Transfer', label: 'Transfer Bank (VA)', icon: Landmark },
];

const VA_BANK_OPTIONS: Array<{ code: MidtransVaBank; label: string }> = [
  { code: 'bca', label: 'BCA Virtual Account' },
  { code: 'bni', label: 'BNI Virtual Account' },
  { code: 'bri', label: 'BRI Virtual Account' },
];

function CategoryGlyph({
  category,
  sizeClass = 'h-6 w-6',
}: {
  category: ProductCategory;
  sizeClass?: string;
}) {
  switch (category) {
    case 'Minuman':
      return <Coffee className={`${sizeClass} text-[#1E4D3B]`} aria-hidden="true" />;
    case 'Camilan':
      return <Cookie className={`${sizeClass} text-[#1E4D3B]`} aria-hidden="true" />;
    default:
      return <UtensilsCrossed className={`${sizeClass} text-[#1E4D3B]`} aria-hidden="true" />;
  }
}

function getOrderStatusMeta(status: CustomerOrderStatus) {
  switch (status) {
    case 'awaiting_payment':
      return {
        label: 'Menunggu Pembayaran',
        textClass: 'text-[#B45309]',
        icon: Clock,
      };
    case 'processing':
      return {
        label: 'Sedang Diproses / Dimasak',
        textClass: 'text-[#1E4D3B]',
        icon: ChefHat,
      };
    case 'completed':
      return {
        label: 'Pesanan Selesai',
        textClass: 'text-[#15803D]',
        icon: CheckCircle2,
      };
    case 'hangus':
    case 'expired':
      return {
        label: 'Hangus / Dibatalkan',
        textClass: 'text-[#B91C1C]',
        icon: AlertTriangle,
      };
    case 'cancelled':
      return {
        label: 'Dibatalkan',
        textClass: 'text-[#B91C1C]',
        icon: AlertTriangle,
      };
    case 'menunggu_konfirmasi':
    case 'pending':
    default:
      return {
        label: 'Menunggu Konfirmasi Kasir',
        textClass: 'text-[#15803D]',
        icon: CheckCircle2,
      };
  }
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  if (!text) return false;
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

async function downloadQrImageUrl(imageUrl: string, filename: string) {
  try {
    const response = await fetch(imageUrl);
    if (response.ok) {
      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
      return;
    }
  } catch {
    // Fallback to direct anchor download below if CORS restricts fetch
  }
  const link = document.createElement('a');
  link.href = imageUrl;
  link.download = filename;
  link.rel = 'noopener noreferrer';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export function CustomerView({
  products,
  settings,
  recentSessionOrders,
  tableFromQr,
  isTableLockedFromQr,
  isLoading,
  syncError,
  onSubmitCustomerOrder,
  onExpireCustomerOrder,
  onOpenPinModal,
}: CustomerViewProps) {
  const [step, setStep] = useState<CustomerFlowStep>('menu');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<'Semua' | ProductCategory>('Semua');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [customerName, setCustomerName] = useState('');
  const [tableNumber, setTableNumber] = useState(tableFromQr);
  const [orderNote, setOrderNote] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<Exclude<PaymentMethod, 'Tunai'>>('QRIS');
  const [selectedVaBank, setSelectedVaBank] = useState<MidtransVaBank>('bca');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [detailProduct, setDetailProduct] = useState<Product | null>(null);
  const [detailQty, setDetailQty] = useState(1);

  const [focusedOrderId, setFocusedOrderId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<'amount' | 'account' | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const expiredSentIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (isTableLockedFromQr && tableFromQr) {
      setTableNumber(tableFromQr);
    }
  }, [isTableLockedFromQr, tableFromQr]);

  const focusedOrder = useMemo(() => {
    if (!focusedOrderId) return null;
    return recentSessionOrders.find((o) => o.id === focusedOrderId) ?? null;
  }, [recentSessionOrders, focusedOrderId]);

  useEffect(() => {
    if (!focusedOrder) return;
    if (step === 'payment') {
      if (isCustomerOrderPaid(focusedOrder)) {
        setStep('success');
      } else if (
        focusedOrder.status === 'processing' ||
        focusedOrder.status === 'completed'
      ) {
        setStep('status');
      }
    }
  }, [step, focusedOrder]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [step]);

  const hasAwaitingOrders = useMemo(
    () => recentSessionOrders.some((o) => o.status === 'awaiting_payment'),
    [recentSessionOrders]
  );

  useEffect(() => {
    if (!hasAwaitingOrders && focusedOrder?.status !== 'awaiting_payment') {
      return;
    }
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [hasAwaitingOrders, focusedOrder?.status]);

  useEffect(() => {
    for (const ord of recentSessionOrders) {
      if (ord.status !== 'awaiting_payment' || !ord.expiredAt) continue;
      if (expiredSentIdsRef.current.has(ord.id)) continue;
      if (getRemainingPaymentMs(ord.expiredAt, nowMs) <= 0) {
        expiredSentIdsRef.current.add(ord.id);
        onExpireCustomerOrder(ord.id);
      }
    }
  }, [recentSessionOrders, nowMs, onExpireCustomerOrder]);

  const activeProducts = useMemo(() => {
    const visible = products.filter((p) => p.isActive);
    return sortProductsByAvailability(visible);
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const matched = activeProducts.filter((p) => {
      const matchCat = selectedCategory === 'Semua' || p.category === selectedCategory;
      const matchSearch =
        !q ||
        p.name.toLowerCase().includes(q) ||
        (p.description || '').toLowerCase().includes(q);
      return matchCat && matchSearch;
    });
    return sortProductsByAvailability(matched);
  }, [activeProducts, searchQuery, selectedCategory]);

  const totals = useMemo(
    () => calculateCartTotals(cart, 0, settings.taxRatePercent),
    [cart, settings.taxRatePercent]
  );

  const cartQtyMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of cart) {
      map.set(item.productId, item.quantity);
    }
    return map;
  }, [cart]);

  const handleQuickAdd = (product: Product, delta = 1) => {
    setErrorMessage(null);
    setCart((prev) => upsertCartItem(prev, product, delta));
  };

  const handleOpenDetailModal = (product: Product) => {
    if (!isProductAvailable(product)) return;
    setDetailProduct(product);
    setDetailQty(1);
  };

  const handleAddFromDetail = () => {
    if (!detailProduct || !isProductAvailable(detailProduct)) return;
    setErrorMessage(null);
    setCart((prev) => upsertCartItem(prev, detailProduct, Math.max(1, detailQty)));
    setDetailProduct(null);
  };

  const handleUpdateCheckoutQty = (productId: string, delta: number) => {
    setErrorMessage(null);
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.productId !== productId) return item;
          const next = item.quantity + delta;
          if (next <= 0) return null;
          return { ...item, quantity: next };
        })
        .filter((i): i is CartItem => i !== null)
    );
  };

  const handleItemNoteChange = (productId: string, note: string) => {
    setCart((prev) => updateCartItemNote(prev, productId, note));
  };

  const openOrderPage = (order: CustomerOrder) => {
    setFocusedOrderId(order.id);
    setNowMs(Date.now());
    if (order.status === 'processing' || order.status === 'completed') {
      setStep('status');
    } else if (isCustomerOrderPaid(order)) {
      setStep('success');
    } else {
      setStep('payment');
    }
  };

  const effectiveTableNumber = isTableLockedFromQr ? tableFromQr : tableNumber.trim();

  const handleSubmitOrder = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (cart.length === 0) {
      setErrorMessage('Pilih minimal satu menu terlebih dahulu.');
      return;
    }
    if (!customerName.trim()) {
      setErrorMessage('Mohon isi Atas Nama pemesan terlebih dahulu.');
      return;
    }
    if (!effectiveTableNumber) {
      setErrorMessage('Mohon isi nomor meja atau keterangan bungkus.');
      return;
    }

    setSubmitting(true);
    const res = await onSubmitCustomerOrder({
      customerName: customerName.trim(),
      tableNumber: effectiveTableNumber,
      note: orderNote.trim(),
      paymentMethod,
      bank: paymentMethod === 'Transfer' ? selectedVaBank : undefined,
      items: cart,
      total: totals.total,
    });
    setSubmitting(false);

    if (!res.ok || !res.order) {
      setErrorMessage(res.error || 'Gagal membuat pesanan. Silakan coba lagi.');
      return;
    }

    setCart([]);
    setOrderNote('');
    setFocusedOrderId(res.order.id);
    setNowMs(Date.now());
    setStep('payment');
  };

  const handleReorderExpired = (expiredOrder: CustomerOrder) => {
    const availableItems = expiredOrder.items.filter((item) => {
      const prod = products.find((p) => p.id === item.productId);
      return prod ? isProductAvailable(prod) && prod.isActive : false;
    });
    if (availableItems.length > 0) {
      setCart(availableItems);
    }
    setCustomerName(expiredOrder.customerName);
    if (!isTableLockedFromQr) {
      setTableNumber(expiredOrder.tableNumber);
    }
    if (expiredOrder.paymentMethod === 'QRIS' || expiredOrder.paymentMethod === 'Transfer') {
      setPaymentMethod(expiredOrder.paymentMethod);
    }
    if (
      expiredOrder.midtransVaBank === 'bca' ||
      expiredOrder.midtransVaBank === 'bni' ||
      expiredOrder.midtransVaBank === 'bri'
    ) {
      setSelectedVaBank(expiredOrder.midtransVaBank);
    }
    setFocusedOrderId(null);
    setStep(availableItems.length > 0 ? 'checkout' : 'menu');
  };

  const handleCopy = async (key: 'amount' | 'account', value: string) => {
    const ok = await copyTextToClipboard(value);
    if (ok) {
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 2000);
    }
  };

  const bannerSrc = settings.bannerDataUrl || DEFAULT_BANNER_URL;
  const timeoutMinutes = clampPaymentTimeoutMinutes(settings.paymentTimeoutMinutes);

  // ============================================================================
  // HALAMAN 2: CHECKOUT FULL-PAGE (Rincian Pesanan, Total & Metode Bayar)
  // ============================================================================
  if (step === 'checkout') {
    return (
      <div data-testid="customer-checkout-page" className="min-h-screen bg-[#F6F7F4] text-[#18221D]">
        <header className="sticky top-0 z-30 border-b border-[#E2E6DF] bg-white/95 backdrop-blur-sm">
          <div className="mx-auto flex h-14 max-w-3xl items-center justify-between gap-3 px-4 sm:px-6">
            <button
              type="button"
              data-testid="back-to-menu-btn"
              onClick={() => setStep('menu')}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-[#1E4D3B] hover:bg-[#EDF2EE] whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>Kembali</span>
            </button>

            <h1 className="font-display text-sm sm:text-base font-semibold text-[#18221D] truncate">
              Rincian Pesanan
            </h1>

            {isTableLockedFromQr ? (
              <span
                data-testid="checkout-table-badge"
                className="inline-flex items-center gap-1 rounded-lg bg-[#1E4D3B] px-2.5 py-1 text-xs font-semibold text-white whitespace-nowrap shrink-0"
              >
                <MapPin className="h-3.5 w-3.5 text-[#B8D8C6]" aria-hidden="true" />
                <span>{tableFromQr}</span>
              </span>
            ) : (
              <span className="w-16 shrink-0" aria-hidden="true" />
            )}
          </div>
        </header>

        <main className="mx-auto max-w-3xl px-4 py-5 pb-10 sm:px-6">
          {cart.length === 0 ? (
            <div className="rounded-2xl border border-[#E2E6DF] bg-white p-10 text-center space-y-3">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#EDF2EE] text-[#1E4D3B]">
                <ShoppingCart className="h-6 w-6" aria-hidden="true" />
              </div>
              <h2 className="font-display text-base font-semibold text-[#18221D]">
                Keranjang Pesanan Masih Kosong
              </h2>
              <p className="text-xs text-[#56635B] max-w-sm mx-auto">
                Silakan pilih makanan atau minuman terlebih dahulu dari daftar menu.
              </p>
              <button
                type="button"
                onClick={() => setStep('menu')}
                className="inline-flex items-center gap-2 rounded-xl bg-[#1E4D3B] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#163B2D]"
              >
                <span>Pilih Menu Sekarang</span>
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmitOrder} className="space-y-4">
              {errorMessage && (
                <div
                  role="alert"
                  className="rounded-xl border border-[#B91C1C]/25 bg-[#B91C1C]/10 px-4 py-3 text-xs font-medium text-[#7F1D1D]"
                >
                  {errorMessage}
                </div>
              )}

              {/* Locked Table Info Banner on Checkout */}
              <div className="rounded-2xl border border-[#E2E6DF] bg-white p-4 sm:p-5 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-[#18221D]">Informasi Pemesan &amp; Meja</p>
                    <p className="text-[11px] text-[#56635B]">
                      {isTableLockedFromQr
                        ? `Nomor meja otomatis terkunci dari QR (${tableFromQr}).`
                        : 'Isi nama pemesan dan nomor meja atau keterangan bungkus.'}
                    </p>
                  </div>
                  {isTableLockedFromQr && (
                    <span className="inline-flex items-center gap-1 rounded-lg border border-[#1E4D3B]/25 bg-[#EDF2EE] px-2.5 py-1 font-mono text-xs font-bold text-[#1E4D3B] whitespace-nowrap shrink-0">
                      <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{tableFromQr}</span>
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="cust-name-input"
                      className="block text-xs font-medium text-[#18221D] mb-1"
                    >
                      Atas Nama *
                    </label>
                    <input
                      id="cust-name-input"
                      type="text"
                      required
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="Contoh: Ibu Aminah"
                      className="w-full rounded-xl border border-[#E2E6DF] bg-[#FAFBF9] px-3.5 py-2.5 text-sm text-[#18221D] focus:border-[#1E4D3B] focus:bg-white focus:outline-none"
                    />
                  </div>

                  {isTableLockedFromQr ? (
                    <div>
                      <span className="block text-xs font-medium text-[#18221D] mb-1">
                        Nomor Meja (QR Terkunci)
                      </span>
                      <div className="flex h-[42px] items-center justify-between rounded-xl border border-[#1E4D3B]/25 bg-[#EDF2EE] px-3.5 text-sm font-semibold text-[#1E4D3B]">
                        <span>{tableFromQr}</span>
                        <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
                      </div>
                    </div>
                  ) : (
                    <div>
                      <label
                        htmlFor="cust-table-input"
                        className="block text-xs font-medium text-[#18221D] mb-1"
                      >
                        Nomor Meja / Bungkus *
                      </label>
                      <input
                        id="cust-table-input"
                        type="text"
                        required
                        value={tableNumber}
                        onChange={(e) => setTableNumber(e.target.value)}
                        placeholder="Contoh: Meja 4 / VIP-1 / Bungkus"
                        className="w-full rounded-xl border border-[#E2E6DF] bg-[#FAFBF9] px-3.5 py-2.5 text-sm text-[#18221D] focus:border-[#1E4D3B] focus:bg-white focus:outline-none"
                      />
                    </div>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="cust-note-input"
                    className="block text-xs font-medium text-[#56635B] mb-1"
                  >
                    Catatan Tambahan Pesanan (Opsional)
                  </label>
                  <input
                    id="cust-note-input"
                    type="text"
                    value={orderNote}
                    onChange={(e) => setOrderNote(e.target.value)}
                    placeholder="Contoh: Pesanan atas nama rombongan, antar sekaligus"
                    className="w-full rounded-xl border border-[#E2E6DF] bg-[#FAFBF9] px-3.5 py-2.5 text-sm text-[#18221D] focus:border-[#1E4D3B] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              {/* Itemized List with + / - and Per-Item Note */}
              <div className="rounded-2xl border border-[#E2E6DF] bg-white p-4 sm:p-5 space-y-3.5">
                <div className="flex items-center justify-between border-b border-[#EDF0EA] pb-3">
                  <h2 className="font-display text-sm font-semibold text-[#18221D]">
                    Daftar Menu Dipilih ({totals.totalItems} Item)
                  </h2>
                  <button
                    type="button"
                    onClick={() => setStep('menu')}
                    className="text-xs font-semibold text-[#1E4D3B] hover:underline whitespace-nowrap"
                  >
                    + Tambah Menu
                  </button>
                </div>

                <div className="divide-y divide-[#EDF0EA]">
                  {cart.map((item) => (
                    <div key={item.productId} className="py-3.5 first:pt-1 last:pb-1 space-y-2.5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <p className="font-display text-sm font-semibold text-[#18221D]">
                            {item.name}
                          </p>
                          <p className="font-mono text-xs text-[#56635B] tabular-nums mt-0.5">
                            {formatRupiah(item.price)} / {item.unit}
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleUpdateCheckoutQty(item.productId, -1)}
                              aria-label={`Kurangi ${item.name}`}
                              className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E2E6DF] bg-[#FAFBF9] text-[#18221D] hover:bg-[#EDF0EA]"
                            >
                              <Minus className="h-3.5 w-3.5" />
                            </button>
                            <span className="w-5 text-center font-mono text-sm font-semibold tabular-nums">
                              {item.quantity}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleUpdateCheckoutQty(item.productId, 1)}
                              aria-label={`Tambah ${item.name}`}
                              className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E2E6DF] bg-[#FAFBF9] text-[#18221D] hover:bg-[#EDF0EA]"
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </button>
                          </div>

                          <p className="w-20 sm:w-24 text-right font-mono text-xs sm:text-sm font-semibold text-[#18221D] tabular-nums whitespace-nowrap">
                            {formatRupiah(item.price * item.quantity)}
                          </p>

                          <button
                            type="button"
                            onClick={() => handleUpdateCheckoutQty(item.productId, -item.quantity)}
                            aria-label={`Hapus ${item.name}`}
                            className="rounded-lg p-1 text-[#7A877F] hover:bg-[#FEE2E2] hover:text-[#B91C1C]"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>

                      <input
                        type="text"
                        value={item.note || ''}
                        onChange={(e) => handleItemNoteChange(item.productId, e.target.value)}
                        placeholder={`Catatan untuk ${item.name} (opsional, cth: tidak pedas)`}
                        aria-label={`Catatan untuk ${item.name}`}
                        className="w-full rounded-lg border border-[#EDF0EA] bg-[#FAFBF9] px-3 py-1.5 text-xs text-[#18221D] placeholder:text-[#7A877F] focus:border-[#1E4D3B] focus:bg-white focus:outline-none"
                      />
                    </div>
                  ))}
                </div>
              </div>

              {/* Order Total & Payment Method Selection */}
              <div className="rounded-2xl border border-[#E2E6DF] bg-white p-4 sm:p-5 space-y-4">
                <div className="space-y-1.5 border-b border-[#EDF0EA] pb-3.5">
                  <div className="flex justify-between text-xs text-[#56635B] tabular-nums">
                    <span>Subtotal ({totals.totalItems} item)</span>
                    <span className="font-mono">{formatRupiah(totals.subtotal)}</span>
                  </div>
                  {settings.taxRatePercent > 0 && (
                    <div className="flex justify-between text-xs text-[#56635B] tabular-nums">
                      <span>Pajak ({settings.taxRatePercent}%)</span>
                      <span className="font-mono">{formatRupiah(totals.taxAmount)}</span>
                    </div>
                  )}
                  <div className="flex items-baseline justify-between pt-1">
                    <span className="font-display text-sm font-semibold text-[#18221D]">
                      Jumlah Total Pesanan
                    </span>
                    <span
                      data-testid="customer-order-total"
                      className="font-mono text-2xl font-bold text-[#1E4D3B] tabular-nums"
                    >
                      {formatRupiah(totals.total)}
                    </span>
                  </div>
                </div>

                <div className="space-y-2.5">
                  <span className="block text-xs font-semibold text-[#18221D]">
                    Pilih Metode Pembayaran
                  </span>

                  <div className="grid grid-cols-2 gap-2.5">
                    {CUSTOMER_PAYMENT_OPTIONS.map((opt) => {
                      const active = paymentMethod === opt.method;
                      const Icon = opt.icon;
                      return (
                        <button
                          key={opt.method}
                          type="button"
                          onClick={() => setPaymentMethod(opt.method)}
                          className={`flex min-h-[44px] items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                            active
                              ? 'border-[#1E4D3B] bg-[#1E4D3B] text-white'
                              : 'border-[#E2E6DF] bg-[#FAFBF9] text-[#18221D] hover:bg-[#EDF0EA]'
                          }`}
                        >
                          <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                          <span>{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {paymentMethod === 'Transfer' && (
                    <div
                      data-testid="va-bank-selector"
                      className="rounded-xl border border-[#E2E6DF] bg-[#FAFBF9] p-3 space-y-2"
                    >
                      <span className="block text-[11px] font-semibold text-[#18221D]">
                        Pilih Bank Virtual Account Otomatis
                      </span>
                      <div className="grid grid-cols-3 gap-2">
                        {VA_BANK_OPTIONS.map((bankOpt) => {
                          const selected = selectedVaBank === bankOpt.code;
                          return (
                            <button
                              key={bankOpt.code}
                              type="button"
                              data-testid={`va-bank-${bankOpt.code}`}
                              onClick={() => setSelectedVaBank(bankOpt.code)}
                              className={`min-h-[40px] rounded-lg border px-2 py-1.5 text-xs font-semibold transition-colors ${
                                selected
                                  ? 'border-[#1E4D3B] bg-[#1E4D3B] text-white'
                                  : 'border-[#E2E6DF] bg-white text-[#18221D] hover:bg-[#EDF0EA]'
                              }`}
                            >
                              {bankOpt.code.toUpperCase()} VA
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <p className="rounded-xl border border-[#E2E6DF] bg-[#FAFBF9] px-3.5 py-2.5 text-xs text-[#56635B]">
                    Ingin bayar tunai (Cash)? Silakan lakukan pemesanan langsung di meja kasir.
                  </p>
                </div>

                <button
                  type="submit"
                  data-testid="create-order-btn"
                  disabled={cart.length === 0 || submitting}
                  className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#1E4D3B] px-5 py-3 text-sm font-semibold text-white hover:bg-[#163B2D] disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
                >
                  <Send className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="whitespace-nowrap">
                    {submitting ? 'Menyiapkan Pembayaran...' : 'Buat Pesanan & Bayar'}
                  </span>
                </button>
              </div>
            </form>
          )}
        </main>
      </div>
    );
  }

  // ============================================================================
  // HALAMAN 3: PAYMENT FULL-PAGE (Midtrans QRIS / VA Otomatis + Countdown)
  // ============================================================================
  if (step === 'payment' && focusedOrder) {
    const remainingMs = getRemainingPaymentMs(focusedOrder.expiredAt, nowMs);
    const countdownStr = formatCountdownMmSs(remainingMs);
    const deadlineClock = focusedOrder.expiredAt
      ? formatClockTimeId(focusedOrder.expiredAt)
      : '-';
    const isExpired = isCustomerOrderExpired(focusedOrder) || remainingMs <= 0;
    const vaBankLabel = (focusedOrder.midtransVaBank || 'bca').toUpperCase();

    return (
      <div data-testid="customer-payment-page" className="min-h-screen bg-[#F6F7F4] text-[#18221D]">
        <header className="sticky top-0 z-30 border-b border-[#E2E6DF] bg-white/95 backdrop-blur-sm">
          <div className="mx-auto flex h-14 max-w-3xl items-center justify-between gap-3 px-4 sm:px-6">
            <button
              type="button"
              data-testid="back-from-payment-btn"
              onClick={() => setStep('menu')}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-[#1E4D3B] hover:bg-[#EDF2EE] whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>Kembali</span>
            </button>

            <h1 className="font-display text-sm sm:text-base font-semibold text-[#18221D] truncate">
              Pembayaran Otomatis
            </h1>

            <span className="inline-flex items-center gap-1 rounded-lg border border-[#E2E6DF] bg-[#FAFBF9] px-2.5 py-1 font-mono text-xs font-semibold text-[#1E4D3B] whitespace-nowrap shrink-0">
              {focusedOrder.tableNumber}
            </span>
          </div>
        </header>

        <main className="mx-auto max-w-2xl px-4 py-5 pb-10 sm:px-6">
          {!isExpired && focusedOrder.status === 'awaiting_payment' ? (
            <div
              data-testid="payment-instruction-page"
              className="overflow-hidden rounded-2xl border border-[#E2E6DF] bg-white shadow-sm"
            >
              {/* Status Header */}
              <div className="border-b border-[#E2E6DF] bg-[#FAFBF9] px-5 py-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-[#B45309]">Menunggu Pembayaran</p>
                  <h2 className="font-display text-lg font-semibold text-[#18221D] mt-0.5">
                    Antrian {focusedOrder.queueNumber} · {focusedOrder.tableNumber}
                  </h2>
                  <p className="text-xs text-[#56635B]">
                    Atas Nama {focusedOrder.customerName} · {focusedOrder.orderCode}
                  </p>
                </div>
                <span className="rounded-lg border border-[#E2E6DF] bg-white px-3 py-1.5 text-xs font-semibold text-[#1E4D3B]">
                  {focusedOrder.paymentMethod === 'QRIS'
                    ? 'QRIS Midtrans'
                    : `${vaBankLabel} Virtual Account`}
                </span>
              </div>

              <div className="p-5 space-y-5">
                {/* Countdown Banner */}
                <div
                  data-testid="payment-countdown-box"
                  className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 rounded-xl border border-[#D97706]/30 bg-[#FFFBEB] px-4 py-3.5"
                >
                  <div className="flex items-center gap-2.5 text-[#92400E]">
                    <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <div>
                      <p className="text-xs font-semibold">
                        Bayar Dalam{' '}
                        <span
                          data-testid="payment-countdown-timer"
                          className="font-mono text-sm font-bold text-[#B45309] tabular-nums"
                        >
                          {countdownStr}
                        </span>
                      </p>
                      <p className="text-[11px] text-[#B45309]">
                        Jatuh tempo pukul {deadlineClock} WIB
                      </p>
                    </div>
                  </div>
                  <span className="font-mono text-xs font-semibold text-[#92400E] tabular-nums">
                    Batas {timeoutMinutes} menit
                  </span>
                </div>

                {/* Total Nominal + Copy */}
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E2E6DF] bg-[#FAFBF9] px-4 py-3.5">
                  <div>
                    <p className="text-xs text-[#56635B]">Total Pembayaran</p>
                    <p
                      data-testid="payment-instruction-total"
                      className="font-mono text-2xl font-bold text-[#1E4D3B] tabular-nums mt-0.5"
                    >
                      {formatRupiah(focusedOrder.total)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopy('amount', String(focusedOrder.total))}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#E2E6DF] bg-white px-3.5 py-2 text-xs font-semibold text-[#18221D] hover:bg-[#EDF0EA] whitespace-nowrap"
                  >
                    {copiedKey === 'amount' ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-[#15803D]" aria-hidden="true" />
                        <span className="text-[#15803D]">Nominal Disalin</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5 text-[#1E4D3B]" aria-hidden="true" />
                        <span>Salin Nominal</span>
                      </>
                    )}
                  </button>
                </div>

                {/* Dynamic Midtrans QRIS OR Virtual Account */}
                {focusedOrder.paymentMethod === 'QRIS' ? (
                  <div className="rounded-xl border border-[#E2E6DF] bg-white p-4 space-y-4">
                    <div className="text-center space-y-3">
                      <p className="font-display text-sm font-semibold text-[#18221D]">
                        Pindai Kode QRIS Dinamis {settings.storeName}
                      </p>
                      {focusedOrder.midtransQrUrl ? (
                        <>
                          <img
                            src={focusedOrder.midtransQrUrl}
                            alt={`QRIS Dinamis ${settings.storeName}`}
                            referrerPolicy="no-referrer"
                            className="mx-auto max-h-64 w-auto rounded-lg border border-[#E2E6DF] bg-white p-2 object-contain"
                          />
                          <div>
                            <button
                              type="button"
                              onClick={() =>
                                downloadQrImageUrl(
                                  focusedOrder.midtransQrUrl!,
                                  `QRIS_${focusedOrder.orderCode}.png`
                                )
                              }
                              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-[#1E4D3B]/30 bg-[#EDF2EE] px-4 py-2 text-xs font-semibold text-[#1E4D3B] hover:bg-[#DCE7DF] whitespace-nowrap"
                            >
                              <Download className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Simpan Gambar QRIS</span>
                            </button>
                          </div>
                        </>
                      ) : (
                        <div className="rounded-lg border border-dashed border-[#CBD5CC] bg-[#FAFBF9] py-6 px-4 text-xs text-[#56635B]">
                          Kode QRIS Midtrans sedang disiapkan. Mohon tunggu beberapa saat.
                        </div>
                      )}
                    </div>

                    <ol className="space-y-1.5 border-t border-[#EDF0EA] pt-3 text-xs text-[#56635B] list-decimal list-inside">
                      <li>
                        Pindai QRIS atau simpan gambar QRIS lalu unggah dari galeri di aplikasi
                        m-Banking / e-Wallet (GoPay, OVO, DANA, ShopeePay, BCA, Mandiri, BRI).
                      </li>
                      <li>
                        Nominal{' '}
                        <strong className="text-[#18221D]">
                          {formatRupiah(focusedOrder.total)}
                        </strong>{' '}
                        sudah otomatis terpasang pada QRIS dinamis ini.
                      </li>
                      <li>
                        Jangan tutup halaman ini. Setelah pembayaran berhasil, status pesanan Anda
                        otomatis berubah dan langsung masuk antrian kasir.
                      </li>
                    </ol>
                  </div>
                ) : (
                  <div className="rounded-xl border border-[#E2E6DF] bg-white p-4 space-y-3">
                    <p className="font-display text-sm font-semibold text-[#18221D]">
                      Nomor Virtual Account ({vaBankLabel})
                    </p>
                    {focusedOrder.midtransVaNumber ? (
                      <div className="space-y-3 rounded-lg bg-[#FAFBF9] p-3.5 border border-[#EDF0EA]">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-[#56635B]">Bank Virtual Account</span>
                          <span className="font-semibold text-[#18221D]">{vaBankLabel} VA</span>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 border-y border-[#E2E6DF] py-2.5">
                          <div>
                            <p className="text-[11px] text-[#56635B]">Nomor Virtual Account</p>
                            <p
                              data-testid="bank-va-number"
                              className="font-mono text-lg font-bold tracking-wide text-[#18221D] tabular-nums"
                            >
                              {focusedOrder.midtransVaNumber}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              handleCopy('account', focusedOrder.midtransVaNumber!.trim())
                            }
                            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#E2E6DF] bg-white px-3 py-1.5 text-xs font-semibold text-[#18221D] hover:bg-[#EDF0EA] whitespace-nowrap"
                          >
                            {copiedKey === 'account' ? (
                              <>
                                <Check className="h-3.5 w-3.5 text-[#15803D]" aria-hidden="true" />
                                <span className="text-[#15803D]">No. VA Disalin</span>
                              </>
                            ) : (
                              <>
                                <Copy className="h-3.5 w-3.5 text-[#1E4D3B]" aria-hidden="true" />
                                <span>Salin No. VA</span>
                              </>
                            )}
                          </button>
                        </div>

                        <div className="flex items-center justify-between text-xs">
                          <span className="text-[#56635B]">Merchant</span>
                          <span className="font-semibold text-[#18221D]">{settings.storeName}</span>
                        </div>
                      </div>
                    ) : (
                      <p className="text-xs text-[#56635B]">
                        Nomor Virtual Account sedang dimuat...
                      </p>
                    )}

                    <p className="text-xs text-[#56635B] leading-relaxed">
                      Transfer tepat sebesar{' '}
                      <strong className="text-[#18221D]">
                        {formatRupiah(focusedOrder.total)}
                      </strong>{' '}
                      ke nomor Virtual Account di atas. Verifikasi berlangsung 100% otomatis.
                    </p>
                  </div>
                )}

                {/* Real-time automatic status listener notice */}
                <div
                  data-testid="midtrans-auto-listener-box"
                  className="flex items-center gap-3 rounded-xl border border-[#1E4D3B]/20 bg-[#EDF7F0] px-4 py-3 text-xs text-[#1E4D3B]"
                >
                  <span className="relative flex h-2.5 w-2.5 shrink-0" aria-hidden="true">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#15803D] opacity-75" />
                    <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-[#15803D]" />
                  </span>
                  <p className="font-medium leading-snug">
                    Menunggu konfirmasi otomatis dari Midtrans — tidak perlu unggah bukti bayar.
                    Halaman akan otomatis berpindah setelah pembayaran sukses.
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <div
              data-testid="payment-expired-page"
              className="rounded-2xl border border-[#B91C1C]/30 bg-white p-6 text-center space-y-4"
            >
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#FEE2E2] text-[#B91C1C]">
                <AlertTriangle className="h-6 w-6" aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <h2 className="font-display text-lg font-semibold text-[#18221D]">
                  Waktu Pembayaran Habis — Pesanan Hangus / Dibatalkan
                </h2>
                <p className="text-xs text-[#56635B] max-w-md mx-auto leading-relaxed">
                  Pesanan <strong>{focusedOrder.queueNumber}</strong> ({focusedOrder.tableNumber})
                  otomatis hangus karena melewati batas waktu pembayaran {timeoutMinutes} menit.
                </p>
              </div>

              <div className="rounded-xl border border-[#EDF0EA] bg-[#FAFBF9] p-3.5 text-xs text-[#56635B] text-left">
                <p className="font-semibold text-[#18221D] mb-1">Ringkasan Menu:</p>
                <p>{focusedOrder.items.map((i) => `${i.quantity}x ${i.name}`).join(', ')}</p>
              </div>

              <button
                type="button"
                onClick={() => handleReorderExpired(focusedOrder)}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#1E4D3B] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#163B2D]"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                <span>Pesan Ulang</span>
              </button>
            </div>
          )}
        </main>
      </div>
    );
  }

  // ============================================================================
  // HALAMAN 4a: SUCCESS FULL-PAGE (Animasi Centang Hijau Besar Otomatis)
  // ============================================================================
  if (step === 'success' && focusedOrder) {
    return (
      <div
        data-testid="customer-success-page"
        className="min-h-screen flex flex-col bg-[#F6F7F4] text-[#18221D]"
      >
        <header className="sticky top-0 z-30 border-b border-[#E2E6DF] bg-white/95 backdrop-blur-sm">
          <div className="mx-auto flex h-14 max-w-3xl items-center justify-between gap-3 px-4 sm:px-6">
            <button
              type="button"
              data-testid="back-from-success-btn"
              onClick={() => setStep('menu')}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-[#1E4D3B] hover:bg-[#EDF2EE] whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>Kembali</span>
            </button>

            <h1 className="font-display text-sm sm:text-base font-semibold text-[#18221D] truncate">
              Pembayaran Berhasil
            </h1>

            <span className="inline-flex items-center gap-1 rounded-lg border border-[#E2E6DF] bg-[#FAFBF9] px-2.5 py-1 font-mono text-xs font-semibold text-[#1E4D3B] whitespace-nowrap shrink-0">
              {focusedOrder.tableNumber}
            </span>
          </div>
        </header>

        <main className="mx-auto flex w-full max-w-xl flex-1 items-center px-4 py-8 sm:px-6">
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35 }}
            className="w-full rounded-3xl border border-[#15803D]/25 bg-white p-6 sm:p-8 text-center shadow-sm space-y-6"
          >
            <motion.div
              initial={{ scale: 0.4, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 260, damping: 18 }}
              className="mx-auto flex h-24 w-24 items-center justify-center rounded-full bg-[#15803D] text-white shadow-lg shadow-[#15803D]/25"
            >
              <Check className="h-12 w-12 stroke-[3]" aria-hidden="true" />
            </motion.div>

            <div className="space-y-2">
              <span className="inline-block rounded-lg bg-[#DCFCE7] px-3 py-1 text-[11px] font-bold tracking-wide text-[#15803D] uppercase">
                LUNAS OTOMATIS
              </span>
              <h2 className="font-display text-xl sm:text-2xl font-bold text-[#18221D] leading-snug">
                Pembayaran Selesai! Silakan Tunggu, Pesanan Anda Sudah Masuk ke Antrian Kasir
              </h2>
              <p className="text-xs sm:text-sm text-[#56635B]">
                Terima kasih, <strong>{focusedOrder.customerName}</strong>. Pesanan Anda untuk{' '}
                <strong>{focusedOrder.tableNumber}</strong> segera diproses oleh dapur kami.
              </p>
            </div>

            <div className="rounded-2xl border border-[#EDF0EA] bg-[#FAFBF9] p-4 text-xs space-y-2 text-left">
              <div className="flex items-center justify-between">
                <span className="text-[#56635B]">Nomor Antrian</span>
                <span className="font-mono text-base font-bold text-[#1E4D3B] tabular-nums">
                  {focusedOrder.queueNumber}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#56635B]">Kode Pesanan</span>
                <span className="font-mono font-semibold text-[#18221D]">
                  {focusedOrder.orderCode}
                </span>
              </div>
              <div className="flex items-center justify-between border-t border-[#E2E6DF] pt-2">
                <span className="text-[#56635B]">Total Dibayar</span>
                <span className="font-mono text-sm font-bold text-[#15803D] tabular-nums">
                  {formatRupiah(focusedOrder.total)}
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-2.5 sm:flex-row">
              <button
                type="button"
                data-testid="track-order-status-btn"
                onClick={() => setStep('status')}
                className="flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#1E4D3B] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#163B2D] whitespace-nowrap"
              >
                <span>Lacak Status Pesanan</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setStep('menu')}
                className="flex min-h-[46px] flex-1 items-center justify-center rounded-xl border border-[#E2E6DF] bg-white px-4 py-2.5 text-sm font-semibold text-[#18221D] hover:bg-[#F2F4F0] whitespace-nowrap"
              >
                Pesan Menu Lain
              </button>
            </div>
          </motion.div>
        </main>
      </div>
    );
  }

  // ============================================================================
  // HALAMAN 4b: STATUS REAL-TIME FULL-PAGE (Pelacakan Status Pesanan)
  // ============================================================================
  if (step === 'status' && focusedOrder) {
    const stepIdx = getCustomerOrderStepIndex(focusedOrder.status);
    const statusMeta = getOrderStatusMeta(focusedOrder.status);
    const StatusIcon = statusMeta.icon;

    return (
      <div data-testid="customer-status-page" className="min-h-screen bg-[#F6F7F4] text-[#18221D]">
        <header className="sticky top-0 z-30 border-b border-[#E2E6DF] bg-white/95 backdrop-blur-sm">
          <div className="mx-auto flex h-14 max-w-3xl items-center justify-between gap-3 px-4 sm:px-6">
            <button
              type="button"
              data-testid="back-from-status-btn"
              onClick={() => setStep('menu')}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-[#1E4D3B] hover:bg-[#EDF2EE] whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>Kembali</span>
            </button>

            <h1 className="font-display text-sm sm:text-base font-semibold text-[#18221D] truncate">
              Status Pesanan
            </h1>

            <span className="inline-flex items-center gap-1 rounded-lg border border-[#E2E6DF] bg-[#FAFBF9] px-2.5 py-1 font-mono text-xs font-semibold text-[#1E4D3B] whitespace-nowrap shrink-0">
              {focusedOrder.tableNumber}
            </span>
          </div>
        </header>

        <main className="mx-auto max-w-2xl px-4 py-5 pb-10 sm:px-6">
          <div
            data-testid="order-tracking-page"
            className="rounded-2xl border border-[#E2E6DF] bg-white p-5 sm:p-6 space-y-5"
          >
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#EDF0EA] pb-4">
              <div>
                <p className="text-xs text-[#56635B]">
                  {focusedOrder.orderCode} · {focusedOrder.tableNumber}
                </p>
                <h2 className="font-mono text-2xl font-bold text-[#1E4D3B] tabular-nums mt-0.5">
                  Antrian {focusedOrder.queueNumber}
                </h2>
                <p className="text-xs text-[#56635B] mt-0.5">
                  Atas Nama <strong>{focusedOrder.customerName}</strong> ·{' '}
                  {focusedOrder.paymentMethod} ·{' '}
                  <strong className="font-mono tabular-nums">
                    {formatRupiah(focusedOrder.total)}
                  </strong>
                </p>
              </div>
              <span
                className={`inline-flex items-center gap-1.5 rounded-lg bg-[#FAFBF9] border border-[#E2E6DF] px-3 py-1.5 text-xs font-semibold ${statusMeta.textClass}`}
              >
                <StatusIcon className="h-4 w-4" aria-hidden="true" />
                <span>{statusMeta.label}</span>
              </span>
            </div>

            {/* 3-Step Real-Time Progress */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {[
                {
                  step: 1,
                  title: 'Menunggu Konfirmasi Kasir',
                  desc: 'Pembayaran lunas otomatis & masuk antrian kasir',
                },
                {
                  step: 2,
                  title: 'Sedang Diproses / Dimasak',
                  desc: 'Pesanan masuk dapur & bar minuman',
                },
                {
                  step: 3,
                  title: 'Pesanan Selesai',
                  desc: 'Siap dinikmati di meja Anda',
                },
              ].map((s) => {
                const reached = stepIdx >= s.step;
                const current = stepIdx === s.step;
                return (
                  <div
                    key={s.step}
                    className={`rounded-xl border p-3.5 text-xs ${
                      current
                        ? 'border-[#1E4D3B] bg-[#EDF7F0]'
                        : reached
                          ? 'border-[#15803D]/30 bg-[#FAFBF9]'
                          : 'border-[#E2E6DF] bg-white opacity-60'
                    }`}
                  >
                    <p
                      className={`font-semibold ${
                        reached ? 'text-[#1E4D3B]' : 'text-[#56635B]'
                      }`}
                    >
                      {s.step}. {s.title}
                    </p>
                    <p className="mt-1 text-[11px] text-[#56635B]">{s.desc}</p>
                  </div>
                );
              })}
            </div>

            <div className="rounded-xl border border-[#EDF0EA] bg-[#FAFBF9] p-4 text-xs space-y-2">
              <p className="font-semibold text-[#18221D]">Daftar Pesanan</p>
              <ul className="space-y-1.5 text-[#56635B]">
                {focusedOrder.items.map((item, idx) => (
                  <li key={`${item.productId}-${idx}`} className="flex justify-between gap-3">
                    <div>
                      <span className="font-medium text-[#18221D]">
                        {item.quantity}x {item.name}
                      </span>
                      {item.note && (
                        <p className="text-[11px] text-[#56635B]">Catatan: {item.note}</p>
                      )}
                    </div>
                    <span className="font-mono tabular-nums text-[#18221D] shrink-0">
                      {formatRupiah(item.price * item.quantity)}
                    </span>
                  </li>
                ))}
              </ul>
              {focusedOrder.note && (
                <p className="pt-2 border-t border-[#E2E6DF] text-[#56635B]">
                  Catatan Meja: <strong className="text-[#18221D]">{focusedOrder.note}</strong>
                </p>
              )}
            </div>

            <button
              type="button"
              data-testid="order-more-btn"
              onClick={() => setStep('menu')}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#1E4D3B] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#163B2D]"
            >
              <span>Pesan Menu Lain</span>
            </button>
          </div>
        </main>
      </div>
    );
  }

  // ============================================================================
  // HALAMAN 1: MENU ETALASE GAYA SHOPEEFOOD (Kartu Klik Detail + Cart Icon + Bar Bawah)
  // ============================================================================
  return (
    <div data-testid="customer-menu-page" className="min-h-screen bg-[#F6F7F4] text-[#18221D]">
      {/* Clean Top Bar with ShopeeFood Cart Icon + Badge */}
      <header className="sticky top-0 z-30 border-b border-[#E2E6DF] bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#1E4D3B] text-white">
              <Mountain className="h-4 w-4" aria-hidden="true" />
            </div>
            <span className="font-display text-base font-semibold tracking-tight text-[#18221D] truncate">
              {settings.storeName}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              data-testid="header-cart-btn"
              onClick={() => setStep('checkout')}
              aria-label={`Buka keranjang pesanan (${totals.totalItems} item)`}
              className="relative inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#E2E6DF] bg-[#FAFBF9] text-[#1E4D3B] hover:bg-[#EDF2EE] transition-colors shrink-0"
            >
              <ShoppingCart className="h-5 w-5" aria-hidden="true" />
              {totals.totalItems > 0 && (
                <span
                  data-testid="header-cart-badge"
                  className="absolute -right-1.5 -top-1.5 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[#EA580C] px-1 font-mono text-[10px] font-bold text-white tabular-nums"
                >
                  {totals.totalItems}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={onOpenPinModal}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#E2E6DF] bg-[#FAFBF9] px-3 text-xs font-semibold text-[#18221D] hover:bg-[#1E4D3B] hover:border-[#1E4D3B] hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Masuk Kasir / Admin</span>
              <span className="sm:hidden">Kasir</span>
            </button>
          </div>
        </div>
      </header>

      <main
        className={`mx-auto max-w-7xl px-4 py-4 sm:px-6 sm:py-6 space-y-5 ${
          totals.totalItems > 0 ? 'pb-24' : 'pb-8'
        }`}
      >
        {syncError && (
          <div
            role="alert"
            className="rounded-xl border border-[#B91C1C]/25 bg-[#B91C1C]/10 px-4 py-3 text-xs font-medium text-[#7F1D1D]"
          >
            {syncError}
          </div>
        )}

        {/* Dynamic Restaurant Banner Hero + Locked Table Badge */}
        <section className="overflow-hidden rounded-2xl border border-[#E2E6DF] bg-[#182820]">
          <div className="relative h-40 sm:h-52 w-full">
            <img
              src={bannerSrc}
              alt={`Banner ${settings.storeName}`}
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#13211A]/90 via-[#13211A]/50 to-transparent" />
            <div className="absolute bottom-4 left-4 right-4 sm:bottom-6 sm:left-7 sm:right-7 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between text-white">
              <div className="min-w-0">
                <p className="text-xs font-medium text-[#B8D8C6]">Pemesanan Mandiri QR Meja</p>
                <h1 className="font-display text-xl sm:text-3xl font-semibold text-white mt-0.5 truncate">
                  {settings.storeName}
                </h1>
                <p className="mt-0.5 text-xs sm:text-sm text-[#DCE7E0] line-clamp-1">
                  {[settings.tagline, settings.address].filter(Boolean).join(' · ')}
                </p>
              </div>

              {isTableLockedFromQr && (
                <div
                  data-testid="qr-table-badge"
                  className="inline-flex items-center gap-1.5 self-start sm:self-end rounded-xl border border-white/25 bg-[#1E4D3B]/95 px-3.5 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0"
                >
                  <MapPin className="h-3.5 w-3.5 text-[#B8D8C6]" aria-hidden="true" />
                  <span>{tableFromQr}</span>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Active Session Orders Shortcut Bar (opens Halaman 3 or Halaman 4 directly) */}
        {recentSessionOrders.length > 0 && (
          <section
            aria-label="Pesanan aktif Anda"
            className="rounded-2xl border border-[#E2E6DF] bg-white p-4 space-y-2.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-sm font-semibold text-[#18221D]">
                Pesanan Anda ({recentSessionOrders.length})
              </h2>
              <span className="text-xs text-[#56635B]">
                Ketuk untuk buka halaman pembayaran atau status
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
              {recentSessionOrders.map((ord) => {
                const statusMeta = getOrderStatusMeta(ord.status);
                const StatusIcon = statusMeta.icon;
                const remaining =
                  ord.status === 'awaiting_payment' && ord.expiredAt
                    ? formatCountdownMmSs(getRemainingPaymentMs(ord.expiredAt, nowMs))
                    : null;
                return (
                  <button
                    key={ord.id}
                    type="button"
                    onClick={() => openOrderPage(ord)}
                    data-testid={`customer-order-status-${ord.id}`}
                    className="flex items-center justify-between gap-3 rounded-xl border border-[#E2E6DF] bg-[#FAFBF9] p-3 text-left text-xs hover:border-[#1E4D3B] transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="font-mono text-sm font-bold text-[#18221D] tabular-nums">
                        Antrian {ord.queueNumber || ord.orderCode} · {ord.tableNumber}
                      </p>
                      <p className="mt-0.5 text-[#56635B] truncate">
                        {ord.customerName} · {formatRupiah(ord.total)} ·{' '}
                        {formatDateTimeId(ord.createdAt)}
                      </p>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1.5 font-semibold whitespace-nowrap shrink-0 ${statusMeta.textClass}`}
                    >
                      <StatusIcon className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {statusMeta.label}
                        {remaining ? ` (${remaining})` : ''}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* Search & Category Tabs */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 max-w-xl">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#56635B]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari menu makanan, minuman, atau komposisi..."
              aria-label="Cari menu pelanggan"
              className="w-full rounded-xl border border-[#E2E6DF] bg-white py-2.5 pl-10 pr-4 text-sm text-[#18221D] placeholder:text-[#7A877F] focus:border-[#1E4D3B] focus:outline-none"
            />
          </div>

          <div
            role="tablist"
            aria-label="Kategori menu"
            className="flex items-center gap-1 overflow-x-auto rounded-xl border border-[#E2E6DF] bg-white p-1 w-fit max-w-full"
          >
            {CATEGORY_TABS.map((cat) => {
              const active = selectedCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSelectedCategory(cat)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-[#1E4D3B] text-white'
                      : 'text-[#56635B] hover:bg-[#F2F4F0] hover:text-[#18221D]'
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>
        </div>

        {/* Full-Width Menu Grid */}
        {isLoading ? (
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="h-36 animate-pulse rounded-2xl border border-[#E2E6DF] bg-white p-4"
              />
            ))}
          </div>
        ) : activeProducts.length === 0 ? (
          <div className="rounded-2xl border border-[#E2E6DF] bg-white p-10 text-center">
            <p className="font-display text-sm font-semibold text-[#18221D]">
              Daftar Menu Belum Tersedia
            </p>
            <p className="mt-1 text-xs text-[#56635B]">
              Menu sedang disiapkan oleh pengelola {settings.storeName}. Silakan hubungi kasir.
            </p>
          </div>
        ) : filteredProducts.length === 0 ? (
          <div className="rounded-2xl border border-[#E2E6DF] bg-white p-10 text-center">
            <p className="text-sm font-medium text-[#18221D]">Menu tidak ditemukan</p>
            <p className="mt-1 text-xs text-[#56635B]">Coba kata kunci atau kategori lain.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            {filteredProducts.map((product) => {
              const inCart = cartQtyMap.get(product.id) ?? 0;
              const available = isProductAvailable(product);
              return (
                <article
                  key={product.id}
                  data-testid={`customer-menu-card-${product.id}`}
                  className={`flex flex-col justify-between rounded-2xl border p-4 transition-colors ${
                    !available
                      ? 'border-[#D5DCD2] bg-[#F2F3F0] grayscale opacity-60'
                      : inCart > 0
                        ? 'border-[#1E4D3B] bg-white ring-1 ring-[#1E4D3B]/20'
                        : 'border-[#E2E6DF] bg-white hover:border-[#B8C4BC]'
                  }`}
                >
                  {/* Clickable Detail Trigger (Image + Title + Description Snippet) */}
                  <button
                    type="button"
                    disabled={!available}
                    onClick={() => handleOpenDetailModal(product)}
                    aria-label={
                      available
                        ? `Lihat detail ${product.name}`
                        : `${product.name} habis atau kosong`
                    }
                    className={`flex items-start gap-3.5 text-left w-full ${
                      available ? 'cursor-pointer' : 'cursor-not-allowed'
                    }`}
                  >
                    {product.imageDataUrl ? (
                      <img
                        src={product.imageDataUrl}
                        alt={product.name}
                        referrerPolicy="no-referrer"
                        className="h-20 w-20 shrink-0 rounded-xl object-cover border border-[#E2E6DF]"
                      />
                    ) : (
                      <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-xl bg-[#EDF2EE]">
                        <CategoryGlyph category={product.category} sizeClass="h-7 w-7" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <h3 className="font-display text-sm font-semibold text-[#18221D] line-clamp-2">
                        {product.name}
                      </h3>
                      <p className="mt-0.5 text-xs text-[#56635B] truncate">
                        {product.category} · per {product.unit}
                      </p>
                      {product.description && (
                        <p className="mt-1 text-xs text-[#56635B] line-clamp-2 leading-snug">
                          {product.description}
                        </p>
                      )}
                    </div>
                  </button>

                  {/* Bottom Price & Quick + / Stepper */}
                  <div className="mt-3.5 flex items-center justify-between gap-2 border-t border-[#EDF0EA] pt-3">
                    <div className="min-w-0">
                      <p className="font-mono text-sm font-bold text-[#18221D] tabular-nums whitespace-nowrap">
                        {formatRupiah(product.price)}
                      </p>
                      {available ? (
                        <p className="text-[11px] font-medium text-[#15803D]">Tersedia</p>
                      ) : (
                        <span className="mt-0.5 inline-block rounded bg-[#B91C1C] px-2 py-0.5 text-[10px] font-bold tracking-wider text-white uppercase">
                          HABIS / KOSONG
                        </span>
                      )}
                    </div>

                    {!available ? null : inCart > 0 ? (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleQuickAdd(product, -1)}
                          aria-label={`Kurangi ${product.name}`}
                          className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#E2E6DF] bg-[#FAFBF9] text-[#18221D] hover:bg-[#EDF0EA]"
                        >
                          <Minus className="h-4 w-4" />
                        </button>
                        <span
                          data-testid={`card-qty-${product.id}`}
                          className="w-6 text-center font-mono text-sm font-bold text-[#1E4D3B] tabular-nums"
                        >
                          {inCart}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleQuickAdd(product, 1)}
                          aria-label={`Tambah ${product.name}`}
                          className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#1E4D3B] text-white hover:bg-[#163B2D]"
                        >
                          <Plus className="h-4 w-4" />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        data-testid={`quick-add-${product.id}`}
                        onClick={() => handleQuickAdd(product, 1)}
                        aria-label={`Tambah cepat ${product.name}`}
                        className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#EDF2EE] text-[#1E4D3B] hover:bg-[#1E4D3B] hover:text-white transition-colors"
                      >
                        <Plus className="h-4 w-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>

      {/* FLOATING BOTTOM CART BAR (ShopeeFood Style) */}
      {totals.totalItems > 0 && (
        <div className="fixed bottom-0 left-0 right-0 z-30 border-t border-[#E2E6DF]/80 bg-gradient-to-t from-[#F6F7F4] via-[#F6F7F4]/95 to-transparent px-4 py-3 sm:px-6">
          <div className="mx-auto max-w-3xl">
            <button
              type="button"
              data-testid="floating-cart-bar"
              onClick={() => setStep('checkout')}
              className="flex min-h-[48px] w-full items-center justify-between gap-3 rounded-2xl bg-[#1E4D3B] px-4 py-3 text-white shadow-lg hover:bg-[#163B2D] active:scale-[0.99] transition-all"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <ShoppingBag className="h-5 w-5 shrink-0 text-[#B8D8C6]" aria-hidden="true" />
                <span className="text-sm font-semibold truncate">
                  Lihat Keranjang ({totals.totalItems} Item)
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="font-mono text-sm font-bold tabular-nums">
                  {formatRupiah(totals.total)}
                </span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </div>
            </button>
          </div>
        </div>
      )}

      {/* DETAIL MENU BOTTOM SHEET / MODAL */}
      {detailProduct && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-xs sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="detail-menu-title"
          data-testid="menu-detail-sheet"
          onClick={() => setDetailProduct(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg overflow-hidden rounded-t-3xl sm:rounded-2xl border border-[#E2E6DF] bg-white shadow-2xl max-h-[90vh] flex flex-col"
          >
            {/* Mobile Drag Handle */}
            <div className="flex justify-center pt-2.5 pb-1 sm:hidden">
              <div className="h-1.5 w-10 rounded-full bg-[#D5DCD2]" aria-hidden="true" />
            </div>

            <div className="relative">
              {detailProduct.imageDataUrl ? (
                <img
                  src={detailProduct.imageDataUrl}
                  alt={detailProduct.name}
                  referrerPolicy="no-referrer"
                  className="h-56 sm:h-64 w-full object-cover"
                />
              ) : (
                <div className="flex h-44 w-full items-center justify-center bg-[#EDF2EE]">
                  <CategoryGlyph category={detailProduct.category} sizeClass="h-12 w-12" />
                </div>
              )}

              <button
                type="button"
                onClick={() => setDetailProduct(null)}
                aria-label="Tutup detail menu"
                className="absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full bg-white/90 text-[#18221D] shadow-sm hover:bg-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              <div>
                <p className="text-xs font-medium text-[#56635B]">
                  {detailProduct.category} · per {detailProduct.unit}
                </p>
                <div className="mt-1 flex items-start justify-between gap-3">
                  <h2
                    id="detail-menu-title"
                    className="font-display text-lg font-semibold text-[#18221D]"
                  >
                    {detailProduct.name}
                  </h2>
                  <p className="font-mono text-lg font-bold text-[#1E4D3B] tabular-nums whitespace-nowrap shrink-0">
                    {formatRupiah(detailProduct.price)}
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-[#EDF0EA] bg-[#FAFBF9] p-3.5 space-y-1">
                <p className="text-xs font-semibold text-[#18221D]">Deskripsi Menu &amp; Komposisi</p>
                <p
                  data-testid="detail-menu-description"
                  className="text-xs leading-relaxed text-[#56635B]"
                >
                  {detailProduct.description?.trim()
                    ? detailProduct.description
                    : `Hidangan ${detailProduct.category.toLowerCase()} segar khas ${settings.storeName}, disajikan per ${detailProduct.unit}.`}
                </p>
              </div>
            </div>

            <div className="border-t border-[#E2E6DF] bg-white p-4 sm:px-5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#18221D]">Jumlah Pesanan</span>
                <div className="flex items-center gap-2 rounded-xl border border-[#E2E6DF] bg-[#FAFBF9] p-1">
                  <button
                    type="button"
                    onClick={() => setDetailQty((q) => Math.max(1, q - 1))}
                    aria-label="Kurangi jumlah"
                    className="flex h-9 w-9 items-center justify-center rounded-lg bg-white text-[#18221D] hover:bg-[#EDF0EA]"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <span className="w-7 text-center font-mono text-sm font-bold tabular-nums">
                    {detailQty}
                  </span>
                  <button
                    type="button"
                    onClick={() => setDetailQty((q) => q + 1)}
                    aria-label="Tambah jumlah"
                    className="flex h-9 w-9 items-center justify-center rounded-lg bg-white text-[#18221D] hover:bg-[#EDF0EA]"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <button
                type="button"
                data-testid="detail-add-to-cart-btn"
                onClick={handleAddFromDetail}
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#1E4D3B] px-4 py-3 text-sm font-semibold text-white hover:bg-[#163B2D] transition-colors whitespace-nowrap"
              >
                <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  Tambah ke Keranjang · {formatRupiah(detailProduct.price * detailQty)}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
