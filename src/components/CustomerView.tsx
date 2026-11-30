import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Banknote,
  CheckCircle2,
  ChefHat,
  Clock,
  Coffee,
  Cookie,
  Landmark,
  Lock,
  MapPin,
  Minus,
  Mountain,
  Plus,
  QrCode,
  Search,
  Send,
  ShoppingCart,
  Trash2,
  UtensilsCrossed,
} from 'lucide-react';
import {
  PRODUCT_CATEGORIES,
  type CartItem,
  type CustomerOrder,
  type CustomerOrderStatus,
  type PaymentMethod,
  type Product,
  type ProductCategory,
  type StoreSettings,
} from '../types/pos';
import {
  calculateCartTotals,
  DEFAULT_BANNER_URL,
  formatDateTimeId,
  formatRupiah,
} from '../utils/posCalculations';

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
    paymentMethod: PaymentMethod;
    paymentConfirmedByCustomer: boolean;
    items: CartItem[];
    total: number;
  }) => Promise<{ ok: boolean; order?: CustomerOrder; error?: string }>;
  onOpenPinModal: () => void;
}

const CATEGORY_TABS: Array<'Semua' | ProductCategory> = ['Semua', ...PRODUCT_CATEGORIES];

const CUSTOMER_PAYMENT_OPTIONS: Array<{
  method: PaymentMethod;
  label: string;
  icon: typeof QrCode;
}> = [
  { method: 'QRIS', label: 'QRIS', icon: QrCode },
  { method: 'Transfer', label: 'Transfer Bank', icon: Landmark },
  { method: 'Tunai', label: 'Cash di Kasir', icon: Banknote },
];

function CategoryGlyph({ category }: { category: ProductCategory }) {
  switch (category) {
    case 'Minuman':
      return <Coffee className="h-5 w-5 text-[#1E4D3B]" aria-hidden="true" />;
    case 'Camilan':
      return <Cookie className="h-5 w-5 text-[#1E4D3B]" aria-hidden="true" />;
    default:
      return <UtensilsCrossed className="h-5 w-5 text-[#1E4D3B]" aria-hidden="true" />;
  }
}

function getOrderStatusMeta(status: CustomerOrderStatus) {
  switch (status) {
    case 'processing':
      return {
        label: 'Sedang Diproses / Dimasak',
        textClass: 'text-[#1E4D3B]',
        icon: ChefHat,
      };
    case 'completed':
      return {
        label: 'Selesai',
        textClass: 'text-[#15803D]',
        icon: CheckCircle2,
      };
    case 'cancelled':
      return {
        label: 'Dibatalkan',
        textClass: 'text-[#B91C1C]',
        icon: Clock,
      };
    default:
      return {
        label: 'Menunggu Konfirmasi Kasir',
        textClass: 'text-[#B45309]',
        icon: Clock,
      };
  }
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
  onOpenPinModal,
}: CustomerViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<'Semua' | ProductCategory>('Semua');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [customerName, setCustomerName] = useState('');
  const [tableNumber, setTableNumber] = useState(tableFromQr);
  const [orderNote, setOrderNote] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('QRIS');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lastSubmittedOrder, setLastSubmittedOrder] = useState<CustomerOrder | null>(null);

  useEffect(() => {
    if (isTableLockedFromQr && tableFromQr) {
      setTableNumber(tableFromQr);
    }
  }, [isTableLockedFromQr, tableFromQr]);

  const activeProducts = useMemo(() => products.filter((p) => p.isActive), [products]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activeProducts.filter((p) => {
      const matchCat = selectedCategory === 'Semua' || p.category === selectedCategory;
      const matchSearch = !q || p.name.toLowerCase().includes(q);
      return matchCat && matchSearch;
    });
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

  const handleAdd = (product: Product) => {
    setErrorMessage(null);
    setLastSubmittedOrder(null);
    const inCart = cartQtyMap.get(product.id) ?? 0;
    if (product.stock <= 0) {
      setErrorMessage(`Maaf, "${product.name}" sedang habis.`);
      return;
    }
    if (inCart + 1 > product.stock) {
      setErrorMessage(`Stok "${product.name}" tersisa ${product.stock} ${product.unit}.`);
      return;
    }
    setCart((prev) => {
      const existing = prev.find((i) => i.productId === product.id);
      if (existing) {
        return prev.map((i) =>
          i.productId === product.id ? { ...i, quantity: i.quantity + 1 } : i
        );
      }
      return [
        ...prev,
        {
          productId: product.id,
          sku: product.sku,
          name: product.name,
          category: product.category,
          price: product.price,
          costPrice: product.costPrice,
          unit: product.unit,
          quantity: 1,
        },
      ];
    });
  };

  const handleUpdateQty = (productId: string, delta: number) => {
    setErrorMessage(null);
    const product = products.find((p) => p.id === productId);
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.productId !== productId) return item;
          const next = item.quantity + delta;
          if (next <= 0) return null;
          if (product && next > product.stock) {
            setErrorMessage(`Stok "${product.name}" tersisa ${product.stock} ${product.unit}.`);
            return item;
          }
          return { ...item, quantity: next };
        })
        .filter((i): i is CartItem => i !== null)
    );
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
      paymentConfirmedByCustomer: paymentMethod !== 'Tunai',
      items: cart,
      total: totals.total,
    });
    setSubmitting(false);

    if (!res.ok) {
      setErrorMessage(res.error || 'Gagal mengirim pesanan. Silakan coba lagi.');
      return;
    }

    setLastSubmittedOrder(res.order ?? null);
    setCart([]);
    setOrderNote('');
  };

  const bannerSrc = settings.bannerDataUrl || DEFAULT_BANNER_URL;
  const hasBankInfo = Boolean(settings.bankName.trim() || settings.bankAccountNumber.trim());

  return (
    <div className="min-h-screen bg-[#F6F7F4] text-[#18221D]">
      {/* Clean Top Bar Contract */}
      <header className="sticky top-0 z-30 border-b border-[#E2E6DF] bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#1E4D3B] text-white">
              <Mountain className="h-4 w-4" aria-hidden="true" />
            </div>
            <span className="font-display text-base font-semibold tracking-tight text-[#18221D] truncate">
              {settings.storeName}
            </span>
          </div>

          <button
            type="button"
            onClick={onOpenPinModal}
            className="inline-flex items-center gap-2 rounded-lg border border-[#E2E6DF] bg-[#FAFBF9] px-3.5 py-2 text-xs font-semibold text-[#18221D] hover:bg-[#1E4D3B] hover:border-[#1E4D3B] hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            <Lock className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Masuk Kasir / Admin</span>
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-5 sm:px-6 sm:py-7 space-y-6">
        {syncError && (
          <div
            role="alert"
            className="rounded-xl border border-[#B91C1C]/25 bg-[#B91C1C]/10 px-4 py-3 text-xs font-medium text-[#7F1D1D]"
          >
            {syncError}
          </div>
        )}

        {/* Dynamic Restaurant Banner Hero */}
        <section className="overflow-hidden rounded-xl border border-[#E2E6DF] bg-[#182820]">
          <div className="relative h-44 sm:h-56 w-full">
            <img
              src={bannerSrc}
              alt={`Banner ${settings.storeName}`}
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#13211A]/90 via-[#13211A]/45 to-transparent" />
            <div className="absolute bottom-5 left-5 right-5 sm:bottom-6 sm:left-7 sm:right-7 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between text-white">
              <div className="min-w-0">
                <p className="text-xs font-medium text-[#B8D8C6]">
                  Pemesanan Mandiri QR Meja
                </p>
                <h1 className="font-display text-2xl sm:text-3xl font-semibold text-white mt-0.5">
                  {settings.storeName}
                </h1>
                <p className="mt-1 text-xs sm:text-sm text-[#DCE7E0]">
                  {[settings.tagline, settings.address].filter(Boolean).join(' · ')}
                </p>
              </div>

              {isTableLockedFromQr && (
                <div
                  data-testid="qr-table-badge"
                  className="inline-flex items-center gap-1.5 self-start sm:self-end rounded-lg border border-white/25 bg-[#1E4D3B]/90 px-3.5 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0"
                >
                  <MapPin className="h-3.5 w-3.5 text-[#B8D8C6]" aria-hidden="true" />
                  <span>{tableFromQr}</span>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Real-Time Order Queue Status Tracker */}
        {recentSessionOrders.length > 0 && (
          <section
            aria-label="Status antrian pesanan Anda"
            className="rounded-xl border border-[#E2E6DF] bg-white p-4 sm:p-5 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-sm font-semibold text-[#18221D]">
                Antrian &amp; Status Pesanan Anda
              </h2>
              <span className="text-xs text-[#56635B]">
                Diperbarui otomatis secara real-time
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {recentSessionOrders.map((ord) => {
                const statusMeta = getOrderStatusMeta(ord.status);
                const StatusIcon = statusMeta.icon;
                return (
                  <div
                    key={ord.id}
                    data-testid={`customer-order-status-${ord.id}`}
                    className="flex flex-col justify-between gap-2.5 rounded-lg border border-[#E2E6DF] bg-[#FAFBF9] p-3.5 text-xs"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-mono text-sm font-bold text-[#18221D] tabular-nums">
                          Antrian {ord.queueNumber || ord.orderCode} · {ord.tableNumber}
                        </p>
                        <p className="mt-0.5 text-[#56635B] truncate">
                          Atas Nama {ord.customerName} · {ord.paymentMethod} ·{' '}
                          {formatRupiah(ord.total)}
                        </p>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1.5 font-semibold whitespace-nowrap shrink-0 ${statusMeta.textClass}`}
                      >
                        <StatusIcon className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{statusMeta.label}</span>
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EDF0EA] pt-2 text-[11px] text-[#56635B]">
                      <span>
                        {ord.items.map((i) => `${i.quantity}x ${i.name}`).join(', ')}
                      </span>
                      <span className="font-mono tabular-nums shrink-0">
                        {formatDateTimeId(ord.createdAt)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Menu & Self-Order Checkout Split */}
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-12 items-start">
          {/* Left: Public Menu Showcase */}
          <div className="xl:col-span-7 2xl:col-span-8 space-y-4">
            <div className="flex flex-col gap-3">
              <div className="relative w-full">
                <Search
                  className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#56635B]"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari menu makanan atau minuman..."
                  aria-label="Cari menu pelanggan"
                  className="w-full rounded-lg border border-[#E2E6DF] bg-white py-2.5 pl-10 pr-4 text-sm text-[#18221D] placeholder:text-[#7A877F] focus:border-[#1E4D3B] focus:outline-none"
                />
              </div>

              <div
                role="tablist"
                aria-label="Kategori menu"
                className="flex items-center gap-1 overflow-x-auto rounded-lg border border-[#E2E6DF] bg-white p-1 w-fit max-w-full"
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
                      className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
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

            {isLoading ? (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {[1, 2, 3].map((n) => (
                  <div
                    key={n}
                    className="h-36 animate-pulse rounded-xl border border-[#E2E6DF] bg-white p-4"
                  />
                ))}
              </div>
            ) : activeProducts.length === 0 ? (
              <div className="rounded-xl border border-[#E2E6DF] bg-white p-10 text-center">
                <p className="font-display text-sm font-semibold text-[#18221D]">
                  Daftar Menu Belum Tersedia
                </p>
                <p className="mt-1 text-xs text-[#56635B]">
                  Menu sedang disiapkan oleh pengelola {settings.storeName}. Silakan hubungi kasir.
                </p>
              </div>
            ) : filteredProducts.length === 0 ? (
              <div className="rounded-xl border border-[#E2E6DF] bg-white p-10 text-center">
                <p className="text-sm font-medium text-[#18221D]">Menu tidak ditemukan</p>
                <p className="mt-1 text-xs text-[#56635B]">
                  Coba kata kunci atau kategori lain.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {filteredProducts.map((product) => {
                  const inCart = cartQtyMap.get(product.id) ?? 0;
                  const isOut = product.stock <= 0;
                  return (
                    <button
                      key={product.id}
                      type="button"
                      onClick={() => handleAdd(product)}
                      disabled={isOut}
                      aria-label={`Pesan ${product.name}`}
                      className={`group flex flex-col justify-between rounded-xl border bg-white p-4 text-left transition-colors ${
                        isOut
                          ? 'border-[#E2E6DF] opacity-60 cursor-not-allowed'
                          : inCart > 0
                            ? 'border-[#1E4D3B] ring-1 ring-[#1E4D3B]/20 hover:bg-[#FAFBF9]'
                            : 'border-[#E2E6DF] hover:border-[#B8C4BC] hover:bg-[#FAFBF9]'
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        {product.imageDataUrl ? (
                          <img
                            src={product.imageDataUrl}
                            alt={product.name}
                            referrerPolicy="no-referrer"
                            className="h-16 w-16 shrink-0 rounded-lg object-cover border border-[#E2E6DF]"
                          />
                        ) : (
                          <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-lg bg-[#EDF2EE]">
                            <CategoryGlyph category={product.category} />
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="font-display text-sm font-semibold text-[#18221D] line-clamp-2">
                            {product.name}
                          </p>
                          <p className="mt-0.5 text-xs text-[#56635B] truncate">
                            {product.category} · per {product.unit}
                          </p>
                        </div>
                      </div>

                      <div className="mt-4 flex items-end justify-between gap-2 border-t border-[#EDF0EA] pt-3">
                        <div className="min-w-0">
                          <p className="font-mono text-sm font-semibold text-[#18221D] tabular-nums whitespace-nowrap">
                            {formatRupiah(product.price)}
                          </p>
                          <p
                            className={`mt-0.5 text-xs tabular-nums ${
                              isOut ? 'font-medium text-[#B91C1C]' : 'text-[#56635B]'
                            }`}
                          >
                            {isOut ? 'Habis' : `Tersedia (${product.stock})`}
                          </p>
                        </div>

                        {inCart > 0 ? (
                          <span className="inline-flex h-8 min-w-8 items-center justify-center rounded-lg bg-[#1E4D3B] px-2.5 font-mono text-xs font-semibold text-white tabular-nums whitespace-nowrap shrink-0">
                            {inCart}x
                          </span>
                        ) : (
                          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#EDF2EE] text-[#1E4D3B] group-hover:bg-[#1E4D3B] group-hover:text-white transition-colors">
                            <Plus className="h-4 w-4" aria-hidden="true" />
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right: Self-Order Cart & Payment Checkout */}
          <div className="xl:col-span-5 2xl:col-span-4 rounded-xl border border-[#E2E6DF] bg-white">
            <div className="flex items-center justify-between border-b border-[#E2E6DF] px-5 py-4">
              <div className="flex items-center gap-2.5">
                <ShoppingCart className="h-4 w-4 text-[#1E4D3B]" aria-hidden="true" />
                <h2 className="font-display text-base font-semibold text-[#18221D]">
                  Keranjang Pesanan
                </h2>
              </div>
              {cart.length > 0 && (
                <button
                  type="button"
                  onClick={() => setCart([])}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#B91C1C] hover:underline whitespace-nowrap"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Hapus Semua</span>
                </button>
              )}
            </div>

            <form onSubmit={handleSubmitOrder} className="p-5 space-y-4">
              {lastSubmittedOrder && (
                <div
                  role="status"
                  className="rounded-xl border border-[#15803D]/30 bg-[#15803D]/10 p-4 text-xs text-[#14532D] space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold">Pesanan Berhasil Dikirim</span>
                    <span className="font-mono text-sm font-bold text-[#1E4D3B] tabular-nums">
                      Antrian {lastSubmittedOrder.queueNumber}
                    </span>
                  </div>
                  <p>
                    Atas Nama <strong>{lastSubmittedOrder.customerName}</strong> ({lastSubmittedOrder.tableNumber}) · Metode{' '}
                    <strong>{lastSubmittedOrder.paymentMethod}</strong>.
                  </p>
                  <p className="text-[#166534]">
                    Pantau status pesanan Anda pada panel di atas secara real-time.
                  </p>
                </div>
              )}

              {errorMessage && (
                <div
                  role="alert"
                  className="rounded-lg border border-[#B91C1C]/25 bg-[#B91C1C]/10 px-3.5 py-2.5 text-xs font-medium text-[#7F1D1D]"
                >
                  {errorMessage}
                </div>
              )}

              {cart.length === 0 ? (
                <div className="rounded-lg border border-dashed border-[#D5DCD2] bg-[#FAFBF9] py-7 px-4 text-center">
                  <p className="text-sm font-medium text-[#18221D]">Keranjang masih kosong</p>
                  <p className="mt-1 text-xs text-[#56635B]">
                    Ketuk menu yang ingin dipesan untuk memasukkannya ke keranjang.
                  </p>
                </div>
              ) : (
                <div className="max-h-56 space-y-2.5 overflow-y-auto pr-1">
                  {cart.map((item) => (
                    <div
                      key={item.productId}
                      className="flex items-center justify-between gap-2.5 border-b border-[#EDF0EA] pb-2.5 last:border-b-0 last:pb-0"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-[#18221D] truncate">{item.name}</p>
                        <p className="font-mono text-xs text-[#56635B] tabular-nums">
                          {formatRupiah(item.price)}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleUpdateQty(item.productId, -1)}
                          aria-label={`Kurangi ${item.name}`}
                          className="flex h-7 w-7 items-center justify-center rounded-md border border-[#E2E6DF] bg-white text-[#18221D] hover:bg-[#F2F4F0]"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="w-6 text-center font-mono text-sm font-semibold tabular-nums">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleUpdateQty(item.productId, 1)}
                          aria-label={`Tambah ${item.name}`}
                          className="flex h-7 w-7 items-center justify-center rounded-md border border-[#E2E6DF] bg-white text-[#18221D] hover:bg-[#F2F4F0]"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <p className="w-20 text-right font-mono text-xs font-semibold text-[#18221D] tabular-nums shrink-0">
                        {formatRupiah(item.price * item.quantity)}
                      </p>
                    </div>
                  ))}
                </div>
              )}

              {/* Identity & Table Input */}
              <div className="space-y-3 border-t border-[#E2E6DF] pt-3.5">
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
                    className="w-full rounded-lg border border-[#E2E6DF] bg-[#FAFBF9] px-3 py-2 text-sm text-[#18221D] focus:border-[#1E4D3B] focus:bg-white focus:outline-none"
                  />
                </div>

                {isTableLockedFromQr ? (
                  <div className="flex items-center justify-between rounded-lg border border-[#1E4D3B]/25 bg-[#EDF2EE] px-3.5 py-2.5 text-xs">
                    <span className="font-medium text-[#56635B]">Nomor Meja (QR Otomatis)</span>
                    <span className="inline-flex items-center gap-1.5 font-mono font-bold text-[#1E4D3B]">
                      <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{tableFromQr}</span>
                    </span>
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
                      className="w-full rounded-lg border border-[#E2E6DF] bg-[#FAFBF9] px-3 py-2 text-sm text-[#18221D] focus:border-[#1E4D3B] focus:bg-white focus:outline-none"
                    />
                  </div>
                )}

                <div>
                  <label
                    htmlFor="cust-note-input"
                    className="block text-xs font-medium text-[#56635B] mb-1"
                  >
                    Catatan Pesanan (Opsional)
                  </label>
                  <input
                    id="cust-note-input"
                    type="text"
                    value={orderNote}
                    onChange={(e) => setOrderNote(e.target.value)}
                    placeholder="Contoh: Pedas sedang, es dipisah"
                    className="w-full rounded-lg border border-[#E2E6DF] bg-[#FAFBF9] px-3 py-2 text-sm text-[#18221D] focus:border-[#1E4D3B] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              {/* Order Total */}
              <div className="space-y-1.5 border-t border-[#E2E6DF] pt-3.5 text-sm">
                <div className="flex justify-between text-xs text-[#56635B] tabular-nums">
                  <span>Total Item</span>
                  <span className="font-mono">{totals.totalItems} item</span>
                </div>
                {settings.taxRatePercent > 0 && (
                  <div className="flex justify-between text-xs text-[#56635B] tabular-nums">
                    <span>Pajak ({settings.taxRatePercent}%)</span>
                    <span className="font-mono">{formatRupiah(totals.taxAmount)}</span>
                  </div>
                )}
                <div className="flex items-baseline justify-between pt-1">
                  <span className="font-display text-sm font-semibold text-[#18221D]">
                    Total Pembayaran
                  </span>
                  <span
                    data-testid="customer-order-total"
                    className="font-mono text-xl font-bold text-[#1E4D3B] tabular-nums"
                  >
                    {formatRupiah(totals.total)}
                  </span>
                </div>
              </div>

              {/* Payment Method Selector */}
              <div className="space-y-3 border-t border-[#E2E6DF] pt-3.5">
                <span className="block text-xs font-semibold text-[#18221D]">
                  Pilih Metode Pembayaran
                </span>

                <div className="grid grid-cols-3 gap-1.5">
                  {CUSTOMER_PAYMENT_OPTIONS.map((opt) => {
                    const active = paymentMethod === opt.method;
                    const Icon = opt.icon;
                    return (
                      <button
                        key={opt.method}
                        type="button"
                        onClick={() => setPaymentMethod(opt.method)}
                        className={`flex flex-col items-center justify-center gap-1 rounded-lg border px-2 py-2.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${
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

                {/* Dynamic Payment Instructions */}
                {paymentMethod === 'QRIS' && (
                  <div className="rounded-lg border border-[#E2E6DF] bg-[#FAFBF9] p-3.5 text-center space-y-2.5">
                    <p className="text-xs font-semibold text-[#18221D]">
                      Scan QRIS {settings.storeName}
                    </p>
                    {settings.qrisImageDataUrl ? (
                      <img
                        src={settings.qrisImageDataUrl}
                        alt={`QRIS Pembayaran ${settings.storeName}`}
                        referrerPolicy="no-referrer"
                        className="mx-auto max-h-56 w-auto rounded-lg border border-[#E2E6DF] bg-white p-1.5 object-contain"
                      />
                    ) : (
                      <div className="rounded-lg border border-dashed border-[#CBD5CC] bg-white py-5 px-3 text-xs text-[#56635B]">
                        Gambar QRIS belum diunggah oleh admin di Pengaturan. Silakan scan QRIS meja kasir atau pilih metode bayar lain.
                      </div>
                    )}
                    <p className="text-[11px] text-[#56635B]">
                      Nominal bayar:{' '}
                      <strong className="font-mono text-[#1E4D3B] tabular-nums">
                        {formatRupiah(totals.total)}
                      </strong>
                    </p>
                  </div>
                )}

                {paymentMethod === 'Transfer' && (
                  <div className="rounded-lg border border-[#E2E6DF] bg-[#FAFBF9] p-3.5 text-xs space-y-1.5">
                    <p className="font-semibold text-[#18221D]">Rekening Transfer Bank</p>
                    {hasBankInfo ? (
                      <div className="space-y-1 pt-0.5 text-[#18221D]">
                        <div className="flex justify-between gap-2">
                          <span className="text-[#56635B]">Bank</span>
                          <span className="font-semibold">{settings.bankName || '-'}</span>
                        </div>
                        <div className="flex justify-between gap-2">
                          <span className="text-[#56635B]">No. Rekening</span>
                          <span className="font-mono font-bold tabular-nums">
                            {settings.bankAccountNumber || '-'}
                          </span>
                        </div>
                        <div className="flex justify-between gap-2">
                          <span className="text-[#56635B]">Atas Nama</span>
                          <span className="font-semibold">
                            {settings.bankAccountHolder || settings.storeName}
                          </span>
                        </div>
                        <div className="flex justify-between gap-2 border-t border-[#E2E6DF] pt-1.5">
                          <span className="text-[#56635B]">Nominal Transfer</span>
                          <span className="font-mono font-bold text-[#1E4D3B] tabular-nums">
                            {formatRupiah(totals.total)}
                          </span>
                        </div>
                      </div>
                    ) : (
                      <p className="text-[#56635B]">
                        Nomor rekening transfer belum diatur oleh admin di Pengaturan.
                      </p>
                    )}
                  </div>
                )}

                {paymentMethod === 'Tunai' && (
                  <div className="rounded-lg border border-[#E2E6DF] bg-[#FAFBF9] p-3.5 text-xs text-[#56635B] space-y-1">
                    <p className="font-semibold text-[#18221D]">Bayar Tunai di Meja Kasir</p>
                    <p>
                      Kirim pesanan terlebih dahulu untuk mendapatkan nomor antrian, lalu lakukan
                      pembayaran tunai sebesar{' '}
                      <strong className="font-mono text-[#18221D] tabular-nums">
                        {formatRupiah(totals.total)}
                      </strong>{' '}
                      di kasir.
                    </p>
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={cart.length === 0 || submitting}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#1E4D3B] px-4 py-3 text-sm font-semibold text-white hover:bg-[#163B2D] disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
              >
                <Send className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="whitespace-nowrap">
                  {submitting
                    ? 'Mengirim Pesanan...'
                    : paymentMethod === 'Tunai'
                      ? 'Kirim Pesanan ke Kasir'
                      : 'Saya Sudah Bayar & Kirim Pesanan'}
                </span>
              </button>
            </form>
          </div>
        </div>
      </main>
    </div>
  );
}
