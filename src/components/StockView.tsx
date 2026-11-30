import { useMemo, useState, type FormEvent } from 'react';
import { AlertTriangle, ArrowDownRight, ArrowUpRight, Boxes, CheckCircle2, Search, SlidersHorizontal, X } from 'lucide-react';
import type { Product, StockMovement } from '../types/pos';
import { formatDateTimeId } from '../utils/posCalculations';

interface StockViewProps {
  products: Product[];
  movements: StockMovement[];
  onAdjustStock: (
    productId: string,
    mode: 'restock' | 'out' | 'opname',
    amount: number,
    note: string
  ) => { ok: boolean; error?: string };
  onGoToProducts: () => void;
}

export function StockView({
  products,
  movements,
  onAdjustStock,
  onGoToProducts,
}: StockViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [stockFilter, setStockFilter] = useState<'all' | 'low' | 'safe'>('all');
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [mode, setMode] = useState<'restock' | 'out' | 'opname'>('restock');
  const [amountInput, setAmountInput] = useState<string>('10');
  const [noteInput, setNoteInput] = useState<string>('');
  const [modalError, setModalError] = useState<string | null>(null);

  const summary = useMemo(() => {
    let safe = 0;
    let low = 0;
    let out = 0;
    for (const p of products) {
      if (p.stock <= 0) out += 1;
      else if (p.stock <= p.minStock) low += 1;
      else safe += 1;
    }
    return { total: products.length, safe, low, out };
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      const matchSearch =
        !q || p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q);
      const isLowOrOut = p.stock <= p.minStock;
      const matchFilter =
        stockFilter === 'all' ||
        (stockFilter === 'low' && isLowOrOut) ||
        (stockFilter === 'safe' && !isLowOrOut);
      return matchSearch && matchFilter;
    });
  }, [products, searchQuery, stockFilter]);

  const openAdjustModal = (product: Product, initialMode: 'restock' | 'out' | 'opname' = 'restock') => {
    setSelectedProduct(product);
    setMode(initialMode);
    setAmountInput(initialMode === 'opname' ? String(product.stock) : '5');
    setNoteInput('');
    setModalError(null);
  };

  const previewStockAfter = useMemo(() => {
    if (!selectedProduct) return 0;
    const val = Math.max(0, Math.round(Number(amountInput) || 0));
    if (mode === 'restock') return selectedProduct.stock + val;
    if (mode === 'out') return Math.max(0, selectedProduct.stock - val);
    return val;
  }, [selectedProduct, mode, amountInput]);

  const handleSubmitAdjustment = (e: FormEvent) => {
    e.preventDefault();
    if (!selectedProduct) return;
    setModalError(null);
    const val = Number(amountInput);
    const res = onAdjustStock(selectedProduct.id, mode, val, noteInput);
    if (!res.ok) {
      setModalError(res.error || 'Gagal memperbarui stok.');
      return;
    }
    setSelectedProduct(null);
  };

  if (products.length === 0) {
    return (
      <div className="rounded-xl border border-[#E2E6DF] bg-white p-12 text-center">
        <Boxes className="mx-auto h-10 w-10 text-[#56635B]" aria-hidden="true" />
        <h2 className="mt-3 font-display text-base font-semibold text-[#18221D]">
          Belum Ada Produk untuk Dikelola Stoknya
        </h2>
        <p className="mx-auto mt-1.5 max-w-md text-xs text-[#56635B]">
          Tambahkan menu atau produk terlebih dahulu agar Anda dapat melakukan restock, stok keluar,
          dan stok opname.
        </p>
        <button
          type="button"
          onClick={onGoToProducts}
          className="mt-5 rounded-lg bg-[#1E4D3B] px-4 py-2 text-xs font-semibold text-white hover:bg-[#163B2D]"
        >
          Ke Halaman Produk
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-[#E2E6DF] bg-white p-4">
          <p className="text-xs font-medium text-[#56635B]">Total Item Menu</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-[#18221D] tabular-nums">
            {summary.total}
          </p>
        </div>
        <div className="rounded-xl border border-[#E2E6DF] bg-white p-4">
          <p className="text-xs font-medium text-[#56635B]">Stok Aman</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-[#15803D] tabular-nums">
            {summary.safe}
          </p>
        </div>
        <div className="rounded-xl border border-[#E2E6DF] bg-white p-4">
          <p className="text-xs font-medium text-[#56635B]">Stok Menipis</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-[#B45309] tabular-nums">
            {summary.low}
          </p>
        </div>
        <div className="rounded-xl border border-[#E2E6DF] bg-white p-4">
          <p className="text-xs font-medium text-[#56635B]">Stok Habis</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-[#B91C1C] tabular-nums">
            {summary.out}
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#56635B]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari produk untuk atur stok..."
            aria-label="Cari produk stok"
            className="w-full rounded-lg border border-[#E2E6DF] bg-white py-2 pl-10 pr-4 text-sm text-[#18221D] focus:border-[#1E4D3B] focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-1 rounded-lg border border-[#E2E6DF] bg-white p-1">
          {[
            { id: 'all', label: 'Semua' },
            { id: 'low', label: 'Menipis & Habis' },
            { id: 'safe', label: 'Stok Aman' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStockFilter(tab.id as 'all' | 'low' | 'safe')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                stockFilter === tab.id
                  ? 'bg-[#1E4D3B] text-white'
                  : 'text-[#56635B] hover:bg-[#F2F4F0] hover:text-[#18221D]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Stock Table */}
      <div className="overflow-hidden rounded-xl border border-[#E2E6DF] bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[#E2E6DF] bg-[#F6F7F4] text-xs font-semibold text-[#56635B]">
                <th className="px-4 py-3">Menu / Produk</th>
                <th className="px-4 py-3">Kategori</th>
                <th className="px-4 py-3 text-right">Stok Saat Ini</th>
                <th className="px-4 py-3 text-right">Min. Stok</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Penyesuaian</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EDF0EA]">
              {filteredProducts.map((p) => {
                const isOut = p.stock <= 0;
                const isLow = p.stock > 0 && p.stock <= p.minStock;
                return (
                  <tr key={p.id} className="hover:bg-[#FAFBF9]">
                    <td className="px-4 py-3">
                      <p className="font-medium text-[#18221D]">{p.name}</p>
                      <p className="font-mono text-xs text-[#56635B]">{p.sku}</p>
                    </td>
                    <td className="px-4 py-3 text-xs text-[#56635B]">{p.category}</td>
                    <td className="px-4 py-3 text-right font-mono font-semibold text-[#18221D] tabular-nums">
                      {p.stock} {p.unit}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs text-[#56635B] tabular-nums">
                      {p.minStock} {p.unit}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {isOut ? (
                        <span className="inline-flex items-center gap-1.5 font-semibold text-[#B91C1C]">
                          <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Habis</span>
                        </span>
                      ) : isLow ? (
                        <span className="inline-flex items-center gap-1.5 font-semibold text-[#B45309]">
                          <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Menipis</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 font-medium text-[#15803D]">
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Aman</span>
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => openAdjustModal(p, 'restock')}
                        aria-label={`Atur stok ${p.name}`}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E6DF] bg-[#FAFBF9] px-3 py-1.5 text-xs font-medium text-[#18221D] hover:bg-[#1E4D3B] hover:border-[#1E4D3B] hover:text-white transition-colors whitespace-nowrap"
                      >
                        <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Atur Stok</span>
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Stock Movement Log */}
      <div className="rounded-xl border border-[#E2E6DF] bg-white overflow-hidden">
        <div className="border-b border-[#E2E6DF] px-5 py-3.5">
          <h3 className="font-display text-sm font-semibold text-[#18221D]">
            Riwayat Pergerakan Stok
          </h3>
          <p className="text-xs text-[#56635B]">
            Catatan otomatis dari transaksi kasir, restock, maupun stok opname
          </p>
        </div>

        {movements.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#56635B]">
            Belum ada pergerakan stok tercatat.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E2E6DF] bg-[#F6F7F4] font-semibold text-[#56635B]">
                  <th className="px-4 py-2.5">Waktu</th>
                  <th className="px-4 py-2.5">Produk</th>
                  <th className="px-4 py-2.5">Jenis</th>
                  <th className="px-4 py-2.5 text-right">Perubahan</th>
                  <th className="px-4 py-2.5 text-right">Stok Akhir</th>
                  <th className="px-4 py-2.5">Keterangan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EDF0EA]">
                {movements.slice(0, 50).map((mv) => {
                  const isPositive = mv.delta > 0;
                  const typeLabel =
                    mv.type === 'sale'
                      ? 'Penjualan POS'
                      : mv.type === 'restock'
                        ? 'Restock'
                        : mv.type === 'out'
                          ? 'Stok Keluar'
                          : mv.type === 'void_restore'
                            ? 'Batal Transaksi'
                            : 'Stok Opname';
                  return (
                    <tr key={mv.id} className="hover:bg-[#FAFBF9]">
                      <td className="px-4 py-2.5 font-mono text-[#56635B] tabular-nums whitespace-nowrap">
                        {formatDateTimeId(mv.createdAt)}
                      </td>
                      <td className="px-4 py-2.5 font-medium text-[#18221D]">{mv.productName}</td>
                      <td className="px-4 py-2.5 text-[#56635B]">{typeLabel}</td>
                      <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums">
                        <span
                          className={`inline-flex items-center gap-0.5 ${
                            isPositive ? 'text-[#15803D]' : mv.delta < 0 ? 'text-[#B91C1C]' : 'text-[#56635B]'
                          }`}
                        >
                          {isPositive ? (
                            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : mv.delta < 0 ? (
                            <ArrowDownRight className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : null}
                          {isPositive ? `+${mv.delta}` : mv.delta}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-[#18221D] tabular-nums">
                        {mv.stockAfter}
                      </td>
                      <td className="px-4 py-2.5 text-[#56635B]">{mv.note}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Stock Adjustment Modal */}
      {selectedProduct && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="stock-modal-title"
        >
          <div className="w-full max-w-md rounded-xl border border-[#E2E6DF] bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-[#E2E6DF] px-5 py-4">
              <div>
                <h3 id="stock-modal-title" className="font-display text-base font-semibold text-[#18221D]">
                  Atur Stok · {selectedProduct.name}
                </h3>
                <p className="text-xs text-[#56635B] tabular-nums">
                  Stok saat ini: {selectedProduct.stock} {selectedProduct.unit}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedProduct(null)}
                aria-label="Tutup pengaturan stok"
                className="rounded-lg p-1.5 text-[#56635B] hover:bg-[#F2F4F0]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitAdjustment} className="p-5 space-y-4">
              {modalError && (
                <div
                  role="alert"
                  className="rounded-lg border border-[#B91C1C]/25 bg-[#B91C1C]/10 px-3.5 py-2.5 text-xs font-medium text-[#7F1D1D]"
                >
                  {modalError}
                </div>
              )}

              <div>
                <span className="block text-xs font-medium text-[#18221D] mb-1.5">
                  Jenis Penyesuaian
                </span>
                <div className="grid grid-cols-3 gap-1.5">
                  {[
                    { id: 'restock', label: 'Stok Masuk' },
                    { id: 'out', label: 'Stok Keluar' },
                    { id: 'opname', label: 'Opname' },
                  ].map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        const m = item.id as 'restock' | 'out' | 'opname';
                        setMode(m);
                        setAmountInput(m === 'opname' ? String(selectedProduct.stock) : '5');
                        setModalError(null);
                      }}
                      className={`rounded-lg border py-2 text-xs font-semibold transition-colors ${
                        mode === item.id
                          ? 'border-[#1E4D3B] bg-[#1E4D3B] text-white'
                          : 'border-[#E2E6DF] bg-white text-[#18221D] hover:bg-[#F6F7F4]'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label htmlFor="stock-adj-amount" className="block text-xs font-medium text-[#18221D] mb-1">
                  {mode === 'restock'
                    ? `Jumlah Ditambahkan (${selectedProduct.unit})`
                    : mode === 'out'
                      ? `Jumlah Dikurangi (${selectedProduct.unit})`
                      : `Jumlah Stok Fisik Baru (${selectedProduct.unit})`}
                </label>
                <input
                  id="stock-adj-amount"
                  type="number"
                  min={mode === 'opname' ? 0 : 1}
                  required
                  value={amountInput}
                  onChange={(e) => setAmountInput(e.target.value)}
                  className="w-full rounded-lg border border-[#E2E6DF] px-3 py-2 font-mono text-sm font-semibold tabular-nums focus:border-[#1E4D3B] focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-between rounded-lg bg-[#F6F7F4] px-3.5 py-2.5 text-xs tabular-nums">
                <span className="text-[#56635B]">Perkiraan Stok Akhir</span>
                <span className="font-mono font-bold text-[#1E4D3B]">
                  {selectedProduct.stock} → {previewStockAfter} {selectedProduct.unit}
                </span>
              </div>

              <div>
                <label htmlFor="stock-adj-note" className="block text-xs font-medium text-[#18221D] mb-1">
                  Catatan / Alasan
                </label>
                <input
                  id="stock-adj-note"
                  type="text"
                  value={noteInput}
                  onChange={(e) => setNoteInput(e.target.value)}
                  placeholder="Contoh: Belanja pagi / bahan basi / hasil opname"
                  className="w-full rounded-lg border border-[#E2E6DF] px-3 py-2 text-sm focus:border-[#1E4D3B] focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 border-t border-[#E2E6DF] pt-4">
                <button
                  type="button"
                  onClick={() => setSelectedProduct(null)}
                  className="rounded-lg border border-[#E2E6DF] px-4 py-2 text-xs font-medium text-[#56635B] hover:bg-[#F6F7F4]"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-[#1E4D3B] px-5 py-2 text-xs font-semibold text-white hover:bg-[#163B2D]"
                >
                  Simpan Stok
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
