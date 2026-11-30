import { useMemo, useState } from 'react';
import {
  BellRing,
  CheckCircle2,
  ChefHat,
  Clock,
  Coffee,
  Cookie,
  Eye,
  Minus,
  PackagePlus,
  Plus,
  Printer,
  Receipt,
  Search,
  ShoppingCart,
  Trash2,
  UtensilsCrossed,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  PAYMENT_METHODS,
  PRODUCT_CATEGORIES,
  type CartItem,
  type CustomerOrder,
  type PaymentMethod,
  type Product,
  type ProductCategory,
  type StoreSettings,
} from '../types/pos';
import {
  calculateCartTotals,
  calculateChange,
  DEFAULT_BANNER_URL,
  formatClockTimeId,
  formatRupiah,
  isCustomerOrderWaitingCashier,
  isProductAvailable,
  sortProductsByAvailability,
  splitItemsByKitchenStation,
} from '../utils/posCalculations';

interface PosViewProps {
  products: Product[];
  queueOrders: CustomerOrder[];
  settings: StoreSettings;
  soundEnabled: boolean;
  onToggleSound: () => void;
  onTestSound: () => void;
  onCompleteSale: (payload: {
    items: CartItem[];
    discount: number;
    paidAmount: number;
    paymentMethod: PaymentMethod;
    customerOrTable: string;
    linkedCustomerOrderId?: string;
  }) => Promise<{ ok: boolean; error?: string }> | { ok: boolean; error?: string };
  onConfirmQueueOrder: (order: CustomerOrder) => Promise<{ ok: boolean; error?: string }>;
  onCompleteQueueOrder: (orderId: string) => void;
  onCancelCustomerOrder: (orderId: string) => void;
  onReprintQueueTickets: (order: CustomerOrder) => void;
  onViewQueueReceipt: (order: CustomerOrder) => void;
  onGoToProducts: () => void;
}

type PosWorkspaceTab = 'queue' | 'manual';

const CATEGORY_TABS: Array<'Semua' | ProductCategory> = ['Semua', ...PRODUCT_CATEGORIES];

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

export function PosView({
  products,
  queueOrders,
  settings,
  soundEnabled,
  onToggleSound,
  onTestSound,
  onCompleteSale,
  onConfirmQueueOrder,
  onCompleteQueueOrder,
  onCancelCustomerOrder,
  onReprintQueueTickets,
  onViewQueueReceipt,
  onGoToProducts,
}: PosViewProps) {
  const awaitingPaymentOrders = useMemo(
    () =>
      queueOrders.filter(
        (o) => o.status === 'awaiting_payment' && o.paymentStatus !== 'paid'
      ),
    [queueOrders]
  );
  const pendingOrders = useMemo(
    () => queueOrders.filter((o) => isCustomerOrderWaitingCashier(o)),
    [queueOrders]
  );
  const processingOrders = useMemo(
    () => queueOrders.filter((o) => o.status === 'processing'),
    [queueOrders]
  );

  const [posMode, setPosMode] = useState<PosWorkspaceTab>(() =>
    pendingOrders.length > 0 ? 'queue' : 'manual'
  );
  const [confirmingOrderId, setConfirmingOrderId] = useState<string | null>(null);
  const [queueError, setQueueError] = useState<string | null>(null);
  const [proofModalOrder, setProofModalOrder] = useState<CustomerOrder | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<'Semua' | ProductCategory>('Semua');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [discountInput, setDiscountInput] = useState<string>('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Tunai');
  const [cashInput, setCashInput] = useState<string>('');
  const [customerOrTable, setCustomerOrTable] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const bannerSrc = settings.bannerDataUrl || DEFAULT_BANNER_URL;

  const activeProducts = useMemo(
    () => sortProductsByAvailability(products.filter((p) => p.isActive)),
    [products]
  );

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const matched = activeProducts.filter((p) => {
      const matchCat = selectedCategory === 'Semua' || p.category === selectedCategory;
      const matchSearch =
        !q || p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q);
      return matchCat && matchSearch;
    });
    return sortProductsByAvailability(matched);
  }, [activeProducts, searchQuery, selectedCategory]);

  const parsedDiscount = Number(discountInput) || 0;
  const totals = useMemo(
    () => calculateCartTotals(cart, parsedDiscount, settings.taxRatePercent),
    [cart, parsedDiscount, settings.taxRatePercent]
  );

  const effectivePaidAmount =
    paymentMethod === 'Tunai' ? Number(cashInput) || 0 : totals.total;
  const changeState = useMemo(
    () => calculateChange(totals.total, effectivePaidAmount),
    [totals.total, effectivePaidAmount]
  );

  const cartQtyMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of cart) {
      map.set(item.productId, item.quantity);
    }
    return map;
  }, [cart]);

  const handleAddToCart = (product: Product) => {
    setErrorMessage(null);
    if (!isProductAvailable(product)) {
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
    setCart((prev) => {
      return prev
        .map((item) => {
          if (item.productId !== productId) return item;
          const nextQty = item.quantity + delta;
          if (nextQty <= 0) return null;
          return { ...item, quantity: nextQty };
        })
        .filter((item): item is CartItem => item !== null);
    });
  };

  const handleClearCart = () => {
    setCart([]);
    setDiscountInput('');
    setCashInput('');
    setCustomerOrTable('');
    setErrorMessage(null);
  };

  const handleCheckout = async () => {
    if (cart.length === 0) {
      setErrorMessage('Keranjang pesanan masih kosong.');
      return;
    }
    if (paymentMethod === 'Tunai' && !changeState.isSufficient) {
      setErrorMessage(
        `Uang tunai kurang ${formatRupiah(changeState.shortfall)}.`
      );
      return;
    }

    setSubmitting(true);
    const result = await onCompleteSale({
      items: cart,
      discount: totals.discount,
      paidAmount: effectivePaidAmount,
      paymentMethod,
      customerOrTable: customerOrTable.trim(),
    });
    setSubmitting(false);

    if (!result.ok) {
      setErrorMessage(result.error || 'Gagal memproses transaksi.');
      return;
    }

    handleClearCart();
  };

  const handleConfirmOrder = async (order: CustomerOrder) => {
    setQueueError(null);
    setConfirmingOrderId(order.id);
    const res = await onConfirmQueueOrder(order);
    setConfirmingOrderId(null);
    if (!res.ok) {
      setQueueError(res.error || 'Gagal mengonfirmasi pesanan pelanggan.');
    }
  };

  return (
    <div className="space-y-5">
      {/* Dynamic Mountain Banner Strip */}
      <div className="relative h-28 sm:h-32 w-full overflow-hidden rounded-xl border border-[#E2E6DF] bg-[#182820]">
        <img
          src={bannerSrc}
          alt={`Banner ${settings.storeName}`}
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#13211A]/90 via-[#13211A]/55 to-transparent" />
        <div className="absolute inset-y-0 left-5 right-5 flex flex-col justify-center text-white">
          <p className="font-display text-lg sm:text-xl font-semibold leading-tight">
            {settings.storeName}
          </p>
          <p className="mt-0.5 text-xs text-[#C7D9CE] truncate">{settings.tagline}</p>
        </div>
      </div>

      {/* Mode Switcher: Antrian Pesanan Masuk (Real-Time) vs Kasir Manual */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Mode kerja kasir"
          className="flex items-center gap-1 rounded-lg border border-[#E2E6DF] bg-white p-1 max-w-full overflow-x-auto"
        >
          <button
            type="button"
            role="tab"
            aria-selected={posMode === 'queue'}
            onClick={() => setPosMode('queue')}
            className={`inline-flex items-center gap-2 rounded-md px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              posMode === 'queue'
                ? 'bg-[#1E4D3B] text-white'
                : 'text-[#56635B] hover:bg-[#F2F4F0] hover:text-[#18221D]'
            }`}
          >
            <BellRing className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              Antrian Pesanan Masuk ({pendingOrders.length + processingOrders.length})
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={posMode === 'manual'}
            onClick={() => setPosMode('manual')}
            className={`inline-flex items-center gap-2 rounded-md px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              posMode === 'manual'
                ? 'bg-[#1E4D3B] text-white'
                : 'text-[#56635B] hover:bg-[#F2F4F0] hover:text-[#18221D]'
            }`}
          >
            <ShoppingCart className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Kasir Manual / Menu</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleSound}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E6DF] bg-white px-3 py-2 text-xs font-medium text-[#18221D] hover:bg-[#F2F4F0] whitespace-nowrap"
          >
            {soundEnabled ? (
              <Volume2 className="h-3.5 w-3.5 text-[#1E4D3B]" aria-hidden="true" />
            ) : (
              <VolumeX className="h-3.5 w-3.5 text-[#56635B]" aria-hidden="true" />
            )}
            <span>{soundEnabled ? 'Suara Bel Aktif' : 'Suara Bel Mati'}</span>
          </button>
          <button
            type="button"
            onClick={onTestSound}
            className="rounded-lg border border-[#E2E6DF] bg-white px-3 py-2 text-xs font-medium text-[#56635B] hover:bg-[#F2F4F0] hover:text-[#18221D] whitespace-nowrap"
          >
            Tes Bel
          </button>
        </div>
      </div>

      {/* PANEL 1: Real-Time Self-Order Queue */}
      {posMode === 'queue' && (
        <div className="space-y-6">
          {queueError && (
            <div
              role="alert"
              className="rounded-xl border border-[#B91C1C]/25 bg-[#B91C1C]/10 px-4 py-3 text-xs font-medium text-[#7F1D1D]"
            >
              {queueError}
            </div>
          )}

          {/* Pending Payment & Kitchen Confirmation */}
          <section
            aria-label="Pesanan menunggu konfirmasi"
            className="rounded-xl border border-[#E2E6DF] bg-white p-5 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EDF0EA] pb-3">
              <div>
                <h2 className="font-display text-sm font-semibold text-[#18221D]">
                  Antrian Lunas — Menunggu Konfirmasi Dapur ({pendingOrders.length})
                </h2>
                <p className="text-xs text-[#56635B]">
                  Pesanan yang sudah dibayar otomatis via Midtrans akan tampil di sini. Tekan
                  konfirmasi untuk mencetak tiket Dapur Makanan dan Station Minuman.
                </p>
              </div>
            </div>

            {pendingOrders.length === 0 ? (
              <div className="rounded-lg border border-dashed border-[#D5DCD2] bg-[#FAFBF9] py-8 px-4 text-center">
                <p className="text-sm font-medium text-[#18221D]">
                  Belum ada pesanan lunas menunggu konfirmasi
                </p>
                <p className="mt-1 text-xs text-[#56635B]">
                  Pesanan QRIS / Virtual Account yang lunas otomatis via Midtrans akan langsung
                  muncul di sini dengan notifikasi suara.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                {pendingOrders.map((ord) => {
                  const split = splitItemsByKitchenStation(ord.items, products);
                  const isConfirming = confirmingOrderId === ord.id;
                  const isAutoPaid = ord.paymentStatus === 'paid';
                  return (
                    <div
                      key={ord.id}
                      data-testid={`queue-pending-${ord.id}`}
                      className="flex flex-col justify-between rounded-xl border border-[#E2E6DF] bg-[#FAFBF9] p-4 space-y-3.5"
                    >
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="font-mono text-base font-bold text-[#1E4D3B] tabular-nums">
                                Antrian {ord.queueNumber || ord.orderCode} · {ord.tableNumber}
                              </p>
                              {isAutoPaid && (
                                <span
                                  data-testid={`badge-lunas-midtrans-${ord.id}`}
                                  className="inline-flex items-center gap-1 rounded bg-[#15803D] px-2 py-0.5 text-[10px] font-bold tracking-wide text-white uppercase whitespace-nowrap"
                                >
                                  <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                                  <span>LUNAS OTOMATIS MIDTRANS</span>
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 text-sm font-semibold text-[#18221D] truncate">
                              Atas Nama: {ord.customerName}
                            </p>
                            <p className="mt-0.5 text-xs text-[#56635B]">
                              Jam {formatClockTimeId(ord.createdAt)} · Metode:{' '}
                              <strong className="text-[#18221D]">
                                {ord.paymentMethod}
                                {ord.midtransVaBank
                                  ? ` (${ord.midtransVaBank.toUpperCase()} VA)`
                                  : ''}
                              </strong>
                            </p>
                          </div>

                          <p className="font-mono text-base font-bold text-[#18221D] tabular-nums shrink-0">
                            {formatRupiah(ord.total)}
                          </p>
                        </div>

                        {/* Station Split Preview */}
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 border-t border-[#E2E6DF] pt-3 text-xs">
                          {split.kitchenItems.length > 0 && (
                            <div className="rounded-lg border border-[#E2E6DF] bg-white p-2.5 space-y-1">
                              <p className="inline-flex items-center gap-1.5 font-semibold text-[#1E4D3B]">
                                <UtensilsCrossed className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Printer 1: Dapur Makanan</span>
                              </p>
                              <ul className="space-y-0.5 text-[#18221D]">
                                {split.kitchenItems.map((it, i) => (
                                  <li key={`${it.productId}-k-${i}`} className="font-medium">
                                    <span>
                                      {it.quantity}x {it.name}
                                    </span>
                                    {it.note && (
                                      <span className="block pl-3 text-[11px] font-normal text-[#56635B]">
                                        Catatan: {it.note}
                                      </span>
                                    )}
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}

                          {split.drinkItems.length > 0 && (
                            <div className="rounded-lg border border-[#E2E6DF] bg-white p-2.5 space-y-1">
                              <p className="inline-flex items-center gap-1.5 font-semibold text-[#1E4D3B]">
                                <Coffee className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Printer 2: Station Minuman</span>
                              </p>
                              <ul className="space-y-0.5 text-[#18221D]">
                                {split.drinkItems.map((it, i) => (
                                  <li key={`${it.productId}-d-${i}`} className="font-medium">
                                    <span>
                                      {it.quantity}x {it.name}
                                    </span>
                                    {it.note && (
                                      <span className="block pl-3 text-[11px] font-normal text-[#56635B]">
                                        Catatan: {it.note}
                                      </span>
                                    )}
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}
                        </div>

                        {ord.note && (
                          <p className="rounded-md bg-white px-3 py-1.5 text-xs text-[#56635B] border border-[#EDF0EA]">
                            Catatan: <strong className="text-[#18221D]">{ord.note}</strong>
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E6DF] pt-3">
                        <div className="flex items-center gap-2">
                          {ord.paymentProofDataUrl && (
                            <button
                              type="button"
                              data-testid={`view-proof-${ord.id}`}
                              onClick={() => setProofModalOrder(ord)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-[#1E4D3B]/30 bg-white px-3 py-2 text-xs font-semibold text-[#1E4D3B] hover:bg-[#EDF2EE] whitespace-nowrap"
                            >
                              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Lihat Bukti Bayar</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onCancelCustomerOrder(ord.id)}
                            disabled={isConfirming}
                            aria-label={`Tolak pesanan ${ord.queueNumber || ord.orderCode}`}
                            className="rounded-lg border border-[#B91C1C]/30 bg-white px-3.5 py-2 text-xs font-medium text-[#B91C1C] hover:bg-[#FEE2E2] whitespace-nowrap"
                          >
                            Tolak
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleConfirmOrder(ord)}
                          disabled={isConfirming}
                          className="inline-flex items-center gap-2 rounded-lg bg-[#1E4D3B] px-4 py-2 text-xs font-semibold text-white hover:bg-[#163B2D] disabled:opacity-50 whitespace-nowrap"
                        >
                          <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>
                            {isConfirming
                              ? 'Memproses...'
                              : 'Konfirmasi & Cetak ke Dapur/Minuman'}
                          </span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {awaitingPaymentOrders.length > 0 && (
            <section
              aria-label="Pelanggan sedang menyelesaikan pembayaran"
              className="rounded-xl border border-[#E2E6DF] bg-white p-5 space-y-3"
            >
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-[#B45309]" aria-hidden="true" />
                <h2 className="font-display text-sm font-semibold text-[#18221D]">
                  Sedang Menunggu Pembayaran Pelanggan ({awaitingPaymentOrders.length})
                </h2>
              </div>
              <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:grid-cols-3">
                {awaitingPaymentOrders.map((ord) => (
                  <div
                    key={ord.id}
                    className="rounded-lg border border-[#E2E6DF] bg-[#FAFBF9] p-3 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-bold text-[#18221D] tabular-nums">
                        {ord.queueNumber} · {ord.tableNumber}
                      </span>
                      <span className="font-mono font-semibold text-[#1E4D3B] tabular-nums">
                        {formatRupiah(ord.total)}
                      </span>
                    </div>
                    <p className="text-[#56635B]">
                      {ord.customerName} · {ord.paymentMethod}
                      {ord.midtransVaBank ? ` (${ord.midtransVaBank.toUpperCase()} VA)` : ''} ·
                      Menunggu pembayaran otomatis Midtrans
                    </p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Processing Orders: Currently being cooked/brewed */}
          <section
            aria-label="Pesanan sedang diproses"
            className="rounded-xl border border-[#E2E6DF] bg-white p-5 space-y-4"
          >
            <div>
              <h2 className="font-display text-sm font-semibold text-[#18221D]">
                Sedang Diproses / Dimasak ({processingOrders.length})
              </h2>
              <p className="text-xs text-[#56635B]">
                Tandai selesai setelah makanan &amp; minuman diantar ke meja pelanggan.
              </p>
            </div>

            {processingOrders.length === 0 ? (
              <p className="text-xs text-[#56635B] py-3">
                Tidak ada pesanan yang sedang dimasak saat ini.
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
                {processingOrders.map((ord) => (
                  <div
                    key={ord.id}
                    data-testid={`queue-processing-${ord.id}`}
                    className="flex flex-col justify-between rounded-xl border border-[#E2E6DF] bg-[#FAFBF9] p-4 space-y-3 text-xs"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-mono text-sm font-bold text-[#18221D] tabular-nums">
                            Antrian {ord.queueNumber || ord.orderCode} · {ord.tableNumber}
                          </p>
                          <p className="text-[#56635B]">
                            {ord.customerName} · {ord.paymentMethod}
                          </p>
                        </div>
                        <span className="inline-flex items-center gap-1 font-semibold text-[#1E4D3B] whitespace-nowrap">
                          <ChefHat className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Dimasak</span>
                        </span>
                      </div>

                      <ul className="mt-2.5 space-y-0.5 border-t border-[#EDF0EA] pt-2 text-[#18221D]">
                        {ord.items.map((it, idx) => (
                          <li key={`${it.productId}-p-${idx}`}>
                            {it.quantity}x {it.name}
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EDF0EA] pt-2.5">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onReprintQueueTickets(ord)}
                          className="inline-flex items-center gap-1 rounded-md border border-[#E2E6DF] bg-white px-2.5 py-1.5 text-[11px] font-medium text-[#18221D] hover:bg-[#EDF0EA] whitespace-nowrap"
                        >
                          <Printer className="h-3 w-3" aria-hidden="true" />
                          <span>Cetak Tiket</span>
                        </button>
                        {ord.processedTransactionId && (
                          <button
                            type="button"
                            onClick={() => onViewQueueReceipt(ord)}
                            className="inline-flex items-center gap-1 rounded-md border border-[#E2E6DF] bg-white px-2.5 py-1.5 text-[11px] font-medium text-[#18221D] hover:bg-[#EDF0EA] whitespace-nowrap"
                          >
                            <Receipt className="h-3 w-3" aria-hidden="true" />
                            <span>Struk</span>
                          </button>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => onCompleteQueueOrder(ord.id)}
                        className="inline-flex items-center gap-1 rounded-md bg-[#15803D] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#166534] whitespace-nowrap"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Tandai Selesai</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* PANEL 2: Direct Manual POS Catalog */}
      {posMode === 'manual' && products.length === 0 && (
        <div className="rounded-xl border border-[#E2E6DF] bg-white p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
          <div className="max-w-xl">
            <h3 className="font-display text-base font-semibold text-[#18221D]">
              Belum Ada Menu Terdaftar
            </h3>
            <p className="mt-1.5 text-sm text-[#56635B] leading-relaxed">
              Tambahkan menu makanan dan minuman pertama untuk mulai menerima pesanan self-order
              QR pelanggan, membagi tiket dapur &amp; minuman, dan mencatat laporan keuangan.
            </p>
          </div>
          <button
            type="button"
            onClick={onGoToProducts}
            className="inline-flex shrink-0 items-center gap-2 rounded-lg bg-[#1E4D3B] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#163B2D] transition-colors whitespace-nowrap"
          >
            <PackagePlus className="h-4 w-4" aria-hidden="true" />
            <span>Tambah Produk Pertama</span>
          </button>
        </div>
      )}

      {posMode === 'manual' && products.length > 0 && (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-12 items-start">
          {/* Left: Catalog */}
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
                  placeholder="Cari nama menu atau kode SKU..."
                  aria-label="Cari menu"
                  className="w-full rounded-lg border border-[#E2E6DF] bg-white py-2.5 pl-10 pr-4 text-sm text-[#18221D] placeholder:text-[#7A877F] focus:border-[#1E4D3B] focus:outline-none"
                />
              </div>

              <div
                role="tablist"
                aria-label="Filter kategori menu"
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

            {filteredProducts.length === 0 ? (
              <div className="rounded-xl border border-[#E2E6DF] bg-white p-10 text-center">
                <p className="text-sm font-medium text-[#18221D]">Menu tidak ditemukan</p>
                <p className="mt-1 text-xs text-[#56635B]">
                  Coba kata kunci lain atau ubah filter kategori di atas.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {filteredProducts.map((product) => {
                  const inCartQty = cartQtyMap.get(product.id) ?? 0;
                  const available = isProductAvailable(product);
                  return (
                    <button
                      key={product.id}
                      type="button"
                      data-testid={`pos-menu-card-${product.id}`}
                      onClick={() => handleAddToCart(product)}
                      disabled={!available}
                      aria-label={
                        available
                          ? `Tambah ${product.name} ke keranjang`
                          : `${product.name} habis atau kosong`
                      }
                      className={`group flex flex-col justify-between rounded-xl border p-4 text-left transition-colors ${
                        !available
                          ? 'border-[#D5DCD2] bg-[#F2F3F0] grayscale opacity-60 cursor-not-allowed'
                          : inCartQty > 0
                            ? 'border-[#1E4D3B] bg-white ring-1 ring-[#1E4D3B]/20 hover:bg-[#FAFBF9]'
                            : 'border-[#E2E6DF] bg-white hover:border-[#B8C4BC] hover:bg-[#FAFBF9]'
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        {product.imageDataUrl ? (
                          <img
                            src={product.imageDataUrl}
                            alt={product.name}
                            referrerPolicy="no-referrer"
                            className="h-14 w-14 shrink-0 rounded-lg object-cover border border-[#E2E6DF]"
                          />
                        ) : (
                          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg bg-[#EDF2EE]">
                            <CategoryGlyph category={product.category} />
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="font-display text-sm font-semibold text-[#18221D] line-clamp-2">
                            {product.name}
                          </p>
                          <p className="mt-0.5 text-xs text-[#56635B] truncate">
                            {product.category} · {product.sku}
                          </p>
                        </div>
                      </div>

                      <div className="mt-4 flex items-end justify-between gap-2 border-t border-[#EDF0EA] pt-3">
                        <div className="min-w-0">
                          <p className="font-mono text-sm font-semibold text-[#18221D] tabular-nums whitespace-nowrap">
                            {formatRupiah(product.price)}
                          </p>
                          {available ? (
                            <p className="mt-0.5 text-xs font-medium text-[#15803D]">
                              Tersedia · {product.unit}
                            </p>
                          ) : (
                            <span className="mt-1 inline-block rounded bg-[#B91C1C] px-2 py-0.5 text-[10px] font-bold tracking-wider text-white uppercase">
                              HABIS / KOSONG
                            </span>
                          )}
                        </div>

                        {!available ? null : inCartQty > 0 ? (
                          <span className="inline-flex h-8 min-w-8 items-center justify-center rounded-lg bg-[#1E4D3B] px-2.5 font-mono text-xs font-semibold text-white tabular-nums whitespace-nowrap shrink-0">
                            {inCartQty}x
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

          {/* Right: Order Cart & Payment */}
          <div className="xl:col-span-5 2xl:col-span-4 rounded-xl border border-[#E2E6DF] bg-white">
            <div className="flex items-center justify-between border-b border-[#E2E6DF] px-5 py-4">
              <div className="flex items-center gap-2.5">
                <ShoppingCart className="h-4 w-4 text-[#1E4D3B]" aria-hidden="true" />
                <h2 className="font-display text-base font-semibold text-[#18221D]">
                  Pesanan Manual
                </h2>
              </div>
              {cart.length > 0 && (
                <button
                  type="button"
                  onClick={handleClearCart}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#B91C1C] hover:underline whitespace-nowrap"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Kosongkan</span>
                </button>
              )}
            </div>

            <div className="p-5 space-y-4">
              {errorMessage && (
                <div
                  role="alert"
                  className="rounded-lg border border-[#B91C1C]/25 bg-[#B91C1C]/10 px-3.5 py-2.5 text-xs font-medium text-[#7F1D1D]"
                >
                  {errorMessage}
                </div>
              )}

              <div>
                <label
                  htmlFor="pos-customer-table"
                  className="block text-xs font-medium text-[#56635B] mb-1"
                >
                  Meja / Nama Pelanggan (Opsional)
                </label>
                <input
                  id="pos-customer-table"
                  type="text"
                  value={customerOrTable}
                  onChange={(e) => setCustomerOrTable(e.target.value)}
                  placeholder="Contoh: Meja 4 / Pak Budi"
                  className="w-full rounded-lg border border-[#E2E6DF] bg-[#FAFBF9] px-3 py-2 text-sm text-[#18221D] placeholder:text-[#8A978E] focus:border-[#1E4D3B] focus:bg-white focus:outline-none"
                />
              </div>

              {cart.length === 0 ? (
                <div className="rounded-lg border border-dashed border-[#D5DCD2] bg-[#FAFBF9] py-10 px-4 text-center">
                  <p className="text-sm font-medium text-[#18221D]">Keranjang masih kosong</p>
                  <p className="mt-1 text-xs text-[#56635B]">
                    Pilih menu di sebelah kiri untuk menambahkan item pesanan.
                  </p>
                </div>
              ) : (
                <div className="max-h-64 space-y-2.5 overflow-y-auto pr-1">
                  {cart.map((item) => (
                    <div
                      key={item.productId}
                      className="flex items-center justify-between gap-3 border-b border-[#EDF0EA] pb-2.5 last:border-b-0 last:pb-0"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-[#18221D] truncate">{item.name}</p>
                        <p className="font-mono text-xs text-[#56635B] tabular-nums">
                          {formatRupiah(item.price)} / {item.unit}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleUpdateQty(item.productId, -1)}
                          aria-label={`Kurangi jumlah ${item.name}`}
                          className="flex h-7 w-7 items-center justify-center rounded-md border border-[#E2E6DF] bg-white text-[#18221D] hover:bg-[#F2F4F0]"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="w-7 text-center font-mono text-sm font-semibold tabular-nums">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleUpdateQty(item.productId, 1)}
                          aria-label={`Tambah jumlah ${item.name}`}
                          className="flex h-7 w-7 items-center justify-center rounded-md border border-[#E2E6DF] bg-white text-[#18221D] hover:bg-[#F2F4F0]"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <p className="w-24 text-right font-mono text-sm font-semibold text-[#18221D] tabular-nums shrink-0">
                        {formatRupiah(item.price * item.quantity)}
                      </p>
                    </div>
                  ))}
                </div>
              )}

              {/* Discount & Totals */}
              <div className="space-y-2 border-t border-[#E2E6DF] pt-3.5 text-sm">
                <div className="flex items-center justify-between gap-3">
                  <label htmlFor="pos-discount-input" className="text-xs font-medium text-[#56635B]">
                    Diskon (Rp)
                  </label>
                  <input
                    id="pos-discount-input"
                    type="number"
                    min={0}
                    value={discountInput}
                    onChange={(e) => setDiscountInput(e.target.value)}
                    placeholder="0"
                    className="w-32 rounded-lg border border-[#E2E6DF] bg-[#FAFBF9] px-2.5 py-1 text-right font-mono text-xs text-[#18221D] tabular-nums focus:border-[#1E4D3B] focus:bg-white focus:outline-none"
                  />
                </div>

                <div className="flex justify-between text-xs text-[#56635B] tabular-nums">
                  <span>Subtotal ({totals.totalItems} item)</span>
                  <span className="font-mono">{formatRupiah(totals.subtotal)}</span>
                </div>

                {totals.discount > 0 && (
                  <div className="flex justify-between text-xs text-[#15803D] tabular-nums">
                    <span>Diskon</span>
                    <span className="font-mono">-{formatRupiah(totals.discount)}</span>
                  </div>
                )}

                {settings.taxRatePercent > 0 && (
                  <div className="flex justify-between text-xs text-[#56635B] tabular-nums">
                    <span>Pajak ({settings.taxRatePercent}%)</span>
                    <span className="font-mono">{formatRupiah(totals.taxAmount)}</span>
                  </div>
                )}

                <div className="flex items-baseline justify-between border-t border-[#E2E6DF] pt-2.5">
                  <span className="font-display text-sm font-semibold text-[#18221D]">
                    Total Bayar
                  </span>
                  <span
                    data-testid="pos-grand-total"
                    className="font-mono text-xl font-bold text-[#1E4D3B] tabular-nums"
                  >
                    {formatRupiah(totals.total)}
                  </span>
                </div>
              </div>

              {/* Payment Method */}
              <div className="space-y-3 border-t border-[#E2E6DF] pt-3.5">
                <div>
                  <span className="block text-xs font-medium text-[#56635B] mb-1.5">
                    Metode Pembayaran
                  </span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {PAYMENT_METHODS.map((method) => {
                      const active = paymentMethod === method;
                      return (
                        <button
                          key={method}
                          type="button"
                          onClick={() => setPaymentMethod(method)}
                          className={`rounded-lg border py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                            active
                              ? 'border-[#1E4D3B] bg-[#1E4D3B] text-white'
                              : 'border-[#E2E6DF] bg-white text-[#18221D] hover:bg-[#F6F7F4]'
                          }`}
                        >
                          {method}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {paymentMethod === 'Tunai' && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <label htmlFor="pos-cash-input" className="text-xs font-medium text-[#56635B]">
                        Uang Diterima (Rp)
                      </label>
                      <button
                        type="button"
                        onClick={() => setCashInput(String(totals.total))}
                        className="text-xs font-medium text-[#1E4D3B] hover:underline"
                      >
                        Uang Pas
                      </button>
                    </div>
                    <input
                      id="pos-cash-input"
                      type="number"
                      min={0}
                      value={cashInput}
                      onChange={(e) => setCashInput(e.target.value)}
                      placeholder="Masukkan nominal tunai..."
                      className="w-full rounded-lg border border-[#E2E6DF] bg-[#FAFBF9] px-3 py-2 font-mono text-sm font-semibold text-[#18221D] tabular-nums focus:border-[#1E4D3B] focus:bg-white focus:outline-none"
                    />
                    <div className="grid grid-cols-4 gap-1.5">
                      {[10000, 20000, 50000, 100000].map((nominal) => (
                        <button
                          key={nominal}
                          type="button"
                          onClick={() => setCashInput(String(nominal))}
                          className="rounded-md border border-[#E2E6DF] bg-[#FAFBF9] py-1.5 font-mono text-[11px] font-medium text-[#18221D] hover:bg-[#EDF0EA] tabular-nums whitespace-nowrap"
                        >
                          {nominal / 1000}rb
                        </button>
                      ))}
                    </div>
                    <div className="flex items-center justify-between rounded-lg bg-[#F6F7F4] px-3 py-2 text-xs tabular-nums">
                      <span className="font-medium text-[#56635B]">
                        {changeState.isSufficient ? 'Kembalian' : 'Kurang Bayar'}
                      </span>
                      <span
                        data-testid="pos-change-amount"
                        className={`font-mono text-sm font-bold ${
                          changeState.isSufficient ? 'text-[#15803D]' : 'text-[#B91C1C]'
                        }`}
                      >
                        {formatRupiah(
                          changeState.isSufficient ? changeState.changeAmount : changeState.shortfall
                        )}
                      </span>
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleCheckout}
                  disabled={cart.length === 0 || submitting}
                  className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#1E4D3B] px-4 py-3 text-sm font-semibold text-white hover:bg-[#163B2D] disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
                >
                  <Printer className="h-4 w-4" aria-hidden="true" />
                  <span>{submitting ? 'Memproses...' : 'Proses & Cetak Struk'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Preview Bukti Pembayaran Pelanggan */}
      {proofModalOrder && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="proof-modal-title"
        >
          <div className="w-full max-w-md max-h-[92vh] overflow-y-auto rounded-xl border border-[#E2E6DF] bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-[#E2E6DF] px-5 py-3.5">
              <div className="min-w-0">
                <h3
                  id="proof-modal-title"
                  className="font-display text-sm font-semibold text-[#18221D] truncate"
                >
                  Bukti Pembayaran · Antrian {proofModalOrder.queueNumber}
                </h3>
                <p className="text-xs text-[#56635B] truncate">
                  {proofModalOrder.customerName} ({proofModalOrder.tableNumber}) ·{' '}
                  {proofModalOrder.paymentMethod} · {formatRupiah(proofModalOrder.total)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setProofModalOrder(null)}
                aria-label="Tutup bukti pembayaran"
                className="rounded-lg p-1.5 text-[#56635B] hover:bg-[#F2F4F0]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {proofModalOrder.paymentProofDataUrl ? (
                <img
                  src={proofModalOrder.paymentProofDataUrl}
                  alt={`Bukti pembayaran ${proofModalOrder.customerName}`}
                  className="mx-auto max-h-[60vh] w-auto rounded-lg border border-[#E2E6DF] object-contain"
                />
              ) : (
                <p className="text-center text-xs text-[#56635B] py-8">
                  Tidak ada gambar bukti pembayaran terlampir.
                </p>
              )}

              <div className="flex items-center justify-end gap-2 border-t border-[#E2E6DF] pt-3">
                <button
                  type="button"
                  onClick={() => setProofModalOrder(null)}
                  className="rounded-lg border border-[#E2E6DF] px-4 py-2 text-xs font-medium text-[#56635B] hover:bg-[#F6F7F4]"
                >
                  Tutup
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const target = proofModalOrder;
                    setProofModalOrder(null);
                    await handleConfirmOrder(target);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#1E4D3B] px-4 py-2 text-xs font-semibold text-white hover:bg-[#163B2D]"
                >
                  <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Konfirmasi &amp; Cetak Tiket</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
