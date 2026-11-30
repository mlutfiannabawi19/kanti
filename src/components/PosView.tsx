import { useMemo, useState } from 'react';
import {
  Coffee,
  Cookie,
  Minus,
  PackagePlus,
  Plus,
  Printer,
  Search,
  ShoppingCart,
  Trash2,
  UtensilsCrossed,
} from 'lucide-react';
import {
  PAYMENT_METHODS,
  PRODUCT_CATEGORIES,
  type CartItem,
  type PaymentMethod,
  type Product,
  type ProductCategory,
  type StoreSettings,
} from '../types/pos';
import { calculateCartTotals, calculateChange, formatRupiah } from '../utils/posCalculations';

interface PosViewProps {
  products: Product[];
  settings: StoreSettings;
  onCompleteSale: (payload: {
    items: CartItem[];
    discount: number;
    paidAmount: number;
    paymentMethod: PaymentMethod;
    customerOrTable: string;
  }) => { ok: boolean; error?: string };
  onGoToProducts: () => void;
}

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
  settings,
  onCompleteSale,
  onGoToProducts,
}: PosViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<'Semua' | ProductCategory>('Semua');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [discountInput, setDiscountInput] = useState<string>('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Tunai');
  const [cashInput, setCashInput] = useState<string>('');
  const [customerOrTable, setCustomerOrTable] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const activeProducts = useMemo(
    () => products.filter((p) => p.isActive),
    [products]
  );

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activeProducts.filter((p) => {
      const matchCat = selectedCategory === 'Semua' || p.category === selectedCategory;
      const matchSearch =
        !q || p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q);
      return matchCat && matchSearch;
    });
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
    const currentInCart = cartQtyMap.get(product.id) ?? 0;
    if (product.stock <= 0) {
      setErrorMessage(`Stok "${product.name}" sedang habis.`);
      return;
    }
    if (currentInCart + 1 > product.stock) {
      setErrorMessage(
        `Jumlah "${product.name}" di keranjang mencapai batas stok tersedia (${product.stock} ${product.unit}).`
      );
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
    setCart((prev) => {
      return prev
        .map((item) => {
          if (item.productId !== productId) return item;
          const nextQty = item.quantity + delta;
          if (nextQty <= 0) return null;
          if (product && nextQty > product.stock) {
            setErrorMessage(
              `Stok "${product.name}" tersisa ${product.stock} ${product.unit}.`
            );
            return item;
          }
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

  const handleCheckout = () => {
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

    const result = onCompleteSale({
      items: cart,
      discount: totals.discount,
      paidAmount: effectivePaidAmount,
      paymentMethod,
      customerOrTable: customerOrTable.trim(),
    });

    if (!result.ok) {
      setErrorMessage(result.error || 'Gagal memproses transaksi.');
      return;
    }

    handleClearCart();
  };

  if (products.length === 0) {
    return (
      <div className="mx-auto max-w-4xl">
        <div className="overflow-hidden rounded-xl border border-[#E2E6DF] bg-white">
          <div className="relative h-52 w-full bg-[#182820]">
            <img
              src="/src/assets/images/mountain_kantin_hero_1795724225332.jpg"
              alt="Suasana rumah makan pegunungan Kantin Aminatul Jannah"
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#13211A]/90 via-[#13211A]/45 to-transparent" />
            <div className="absolute bottom-5 left-6 right-6 text-white">
              <p className="text-xs font-medium tracking-wide text-[#B8D8C6]">
                {settings.storeName}
              </p>
              <h2 className="font-display text-2xl font-semibold text-white mt-1">
                Selamat Datang di Meja Kasir
              </h2>
            </div>
          </div>

          <div className="p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
            <div className="max-w-xl">
              <h3 className="font-display text-base font-semibold text-[#18221D]">
                Belum Ada Menu Terdaftar
              </h3>
              <p className="mt-1.5 text-sm text-[#56635B] leading-relaxed">
                Aplikasi dimulai tanpa data contoh agar seluruh pembukuan murni milik rumah makan
                Anda. Tambahkan menu makanan dan minuman pertama untuk mulai melayani transaksi kasir
                dan mencetak struk thermal.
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
        </div>
      </div>
    );
  }

  return (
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
              const isOut = product.stock <= 0;
              const isLow = product.stock > 0 && product.stock <= product.minStock;
              return (
                <button
                  key={product.id}
                  type="button"
                  onClick={() => handleAddToCart(product)}
                  disabled={isOut}
                  aria-label={`Tambah ${product.name} ke keranjang`}
                  className={`group flex flex-col justify-between rounded-xl border bg-white p-4 text-left transition-colors ${
                    isOut
                      ? 'border-[#E2E6DF] opacity-60 cursor-not-allowed'
                      : inCartQty > 0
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
                      <p
                        className={`mt-0.5 text-xs tabular-nums truncate ${
                          isOut
                            ? 'font-medium text-[#B91C1C]'
                            : isLow
                              ? 'font-medium text-[#B45309]'
                              : 'text-[#56635B]'
                        }`}
                      >
                        {isOut
                          ? 'Stok Habis'
                          : `Stok ${product.stock} ${product.unit}`}
                      </p>
                    </div>

                    {inCartQty > 0 ? (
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
              Pesanan Aktif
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
              <span className="font-display text-sm font-semibold text-[#18221D]">Total Bayar</span>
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
              disabled={cart.length === 0}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#1E4D3B] px-4 py-3 text-sm font-semibold text-white hover:bg-[#163B2D] disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
            >
              <Printer className="h-4 w-4" aria-hidden="true" />
              <span>Proses &amp; Cetak Struk</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
