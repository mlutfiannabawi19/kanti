import { useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import { Edit2, ImagePlus, Plus, Search, Trash2, X } from 'lucide-react';
import {
  PRODUCT_CATEGORIES,
  PRODUCT_UNITS,
  type Product,
  type ProductCategory,
} from '../types/pos';
import {
  formatRupiah,
  generateSku,
  isProductAvailable,
  sortProductsByAvailability,
} from '../utils/posCalculations';
import { compressProductImage } from '../utils/imageCompression';

interface ProductsViewProps {
  products: Product[];
  onSaveProduct: (
    data: Omit<Product, 'id' | 'createdAt' | 'updatedAt'>,
    editingId?: string
  ) => void;
  onToggleAvailability: (product: Product) => void;
  onDeleteProduct: (id: string) => void;
}

interface ProductFormState {
  name: string;
  description: string;
  sku: string;
  category: ProductCategory;
  price: string;
  costPrice: string;
  unit: string;
  isAvailable: boolean;
  isActive: boolean;
  imageDataUrl: string;
}

export function ProductsView({
  products,
  onSaveProduct,
  onToggleAvailability,
  onDeleteProduct,
}: ProductsViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'Semua' | ProductCategory>('Semua');
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

  const [form, setForm] = useState<ProductFormState>({
    name: '',
    description: '',
    sku: '',
    category: 'Makanan',
    price: '',
    costPrice: '',
    unit: 'Porsi',
    isAvailable: true,
    isActive: true,
    imageDataUrl: '',
  });

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const matched = products.filter((p) => {
      const matchCat = categoryFilter === 'Semua' || p.category === categoryFilter;
      const matchSearch =
        !q || p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q);
      return matchCat && matchSearch;
    });
    return sortProductsByAvailability(matched);
  }, [products, searchQuery, categoryFilter]);

  const availableCount = useMemo(
    () => products.filter((p) => isProductAvailable(p)).length,
    [products]
  );

  const openCreateModal = () => {
    setEditingProduct(null);
    setFormError(null);
    setForm({
      name: '',
      description: '',
      sku: generateSku('Makanan', products.length),
      category: 'Makanan',
      price: '',
      costPrice: '',
      unit: 'Porsi',
      isAvailable: true,
      isActive: true,
      imageDataUrl: '',
    });
    setIsFormOpen(true);
  };

  const openEditModal = (product: Product) => {
    setEditingProduct(product);
    setFormError(null);
    setForm({
      name: product.name,
      description: product.description || '',
      sku: product.sku,
      category: product.category,
      price: String(product.price),
      costPrice: String(product.costPrice),
      unit: product.unit,
      isAvailable: isProductAvailable(product),
      isActive: product.isActive,
      imageDataUrl: product.imageDataUrl || '',
    });
    setIsFormOpen(true);
  };

  const handleImageUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressProductImage(file);
      setForm((prev) => ({ ...prev, imageDataUrl: dataUrl }));
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal memuat foto.');
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const trimmedName = form.name.trim();
    const price = Number(form.price);
    const costPrice = Number(form.costPrice || 0);

    if (!trimmedName) {
      setFormError('Nama menu wajib diisi.');
      return;
    }
    if (Number.isNaN(price) || price <= 0) {
      setFormError('Harga jual harus lebih dari Rp 0.');
      return;
    }
    if (Number.isNaN(costPrice) || costPrice < 0) {
      setFormError('Harga modal tidak boleh negatif.');
      return;
    }

    onSaveProduct(
      {
        name: trimmedName,
        description: form.description.trim() || undefined,
        sku: form.sku.trim() || generateSku(form.category, products.length),
        category: form.category,
        price: Math.round(price),
        costPrice: Math.round(costPrice),
        isAvailable: form.isAvailable,
        unit: form.unit.trim() || 'Porsi',
        isActive: form.isActive,
        imageDataUrl: form.imageDataUrl || undefined,
      },
      editingProduct?.id
    );
    setIsFormOpen(false);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-lg font-semibold text-[#18221D]">
            Katalog Menu &amp; Ketersediaan
          </h2>
          <p className="text-xs text-[#56635B]">
            Total {products.length} menu ({availableCount} Tersedia ·{' '}
            {products.length - availableCount} Kosong/Habis) · Klik sakelar ketersediaan kapan saja
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center gap-2 rounded-lg bg-[#1E4D3B] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#163B2D] transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Tambah Menu</span>
        </button>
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
            placeholder="Cari nama menu atau SKU..."
            aria-label="Cari produk"
            className="w-full rounded-lg border border-[#E2E6DF] bg-white py-2 pl-10 pr-4 text-sm text-[#18221D] focus:border-[#1E4D3B] focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-1 overflow-x-auto rounded-lg border border-[#E2E6DF] bg-white p-1">
          {(['Semua', ...PRODUCT_CATEGORIES] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                categoryFilter === cat
                  ? 'bg-[#1E4D3B] text-white'
                  : 'text-[#56635B] hover:bg-[#F2F4F0] hover:text-[#18221D]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {products.length === 0 ? (
        <div className="rounded-xl border border-[#E2E6DF] bg-white p-12 text-center">
          <h3 className="font-display text-base font-semibold text-[#18221D]">
            Belum Ada Menu Terdaftar
          </h3>
          <p className="mx-auto mt-1.5 max-w-md text-xs text-[#56635B] leading-relaxed">
            Tambahkan menu makanan, minuman, atau paket rumah makan Anda. Data tersinkronisasi
            otomatis secara real-time melalui Firebase Firestore ke semua perangkat.
          </p>
          <button
            type="button"
            onClick={openCreateModal}
            className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[#1E4D3B] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#163B2D]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Tambah Menu Pertama</span>
          </button>
        </div>
      ) : filteredProducts.length === 0 ? (
        <div className="rounded-xl border border-[#E2E6DF] bg-white p-10 text-center text-sm text-[#56635B]">
          Tidak ada menu yang cocok dengan pencarian Anda.
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-[#E2E6DF] bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#E2E6DF] bg-[#F6F7F4] text-xs font-semibold text-[#56635B]">
                  <th className="px-4 py-3">Menu</th>
                  <th className="px-4 py-3">Kategori</th>
                  <th className="px-4 py-3 text-right">Harga Jual</th>
                  <th className="px-4 py-3 text-right">Modal (HPP)</th>
                  <th className="px-4 py-3">Ketersediaan</th>
                  <th className="px-4 py-3">Tampil POS</th>
                  <th className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EDF0EA]">
                {filteredProducts.map((product) => {
                  const available = isProductAvailable(product);
                  return (
                    <tr
                      key={product.id}
                      className={available ? 'hover:bg-[#FAFBF9]' : 'bg-[#FAFBF9] opacity-75'}
                    >
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          {product.imageDataUrl && (
                            <img
                              src={product.imageDataUrl}
                              alt={product.name}
                              referrerPolicy="no-referrer"
                              className={`h-9 w-9 shrink-0 rounded-md object-cover border border-[#E2E6DF] ${
                                available ? '' : 'grayscale'
                              }`}
                            />
                          )}
                          <div className="min-w-0 max-w-xs">
                            <p className="font-medium text-[#18221D] truncate">{product.name}</p>
                            <p className="font-mono text-xs text-[#56635B]">
                              {product.sku} · per {product.unit}
                            </p>
                            {product.description && (
                              <p className="mt-0.5 text-[11px] text-[#56635B] truncate">
                                {product.description}
                              </p>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-[#56635B]">{product.category}</td>
                      <td className="px-4 py-3 text-right font-mono font-semibold text-[#18221D] tabular-nums">
                        {formatRupiah(product.price)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs text-[#56635B] tabular-nums">
                        {formatRupiah(product.costPrice)}
                      </td>
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          role="switch"
                          aria-checked={available}
                          aria-label={`Ubah ketersediaan ${product.name}`}
                          data-testid={`toggle-availability-${product.id}`}
                          onClick={() => onToggleAvailability(product)}
                          className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                            available
                              ? 'border-[#15803D]/30 bg-[#EDF7F0] text-[#15803D] hover:bg-[#DCFCE7]'
                              : 'border-[#B91C1C]/30 bg-[#FEF2F2] text-[#B91C1C] hover:bg-[#FEE2E2]'
                          }`}
                        >
                          <span
                            className={`h-2 w-4 rounded-sm transition-colors ${
                              available ? 'bg-[#15803D]' : 'bg-[#B91C1C]'
                            }`}
                          />
                          <span>{available ? 'Tersedia' : 'Habis / Kosong'}</span>
                        </button>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <span className={product.isActive ? 'text-[#1E4D3B] font-medium' : 'text-[#7A877F]'}>
                          {product.isActive ? 'Tampil' : 'Disembunyikan'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {deleteConfirmId === product.id ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteProduct(product.id);
                                setDeleteConfirmId(null);
                              }}
                              className="rounded px-2 py-1 text-xs font-semibold bg-[#B91C1C] text-white hover:bg-[#991B1B]"
                            >
                              Hapus
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteConfirmId(null)}
                              className="rounded px-2 py-1 text-xs text-[#56635B] hover:bg-[#EDF0EA]"
                            >
                              Batal
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditModal(product)}
                              aria-label={`Edit produk ${product.name}`}
                              className="rounded-md p-1.5 text-[#56635B] hover:bg-[#EDF0EA] hover:text-[#18221D]"
                            >
                              <Edit2 className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteConfirmId(product.id)}
                              aria-label={`Hapus produk ${product.name}`}
                              className="rounded-md p-1.5 text-[#56635B] hover:bg-[#FEE2E2] hover:text-[#B91C1C]"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal Tambah / Edit Menu */}
      {isFormOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="product-form-title"
        >
          <div className="w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-xl border border-[#E2E6DF] bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-[#E2E6DF] px-5 py-4">
              <h3 id="product-form-title" className="font-display text-base font-semibold text-[#18221D]">
                {editingProduct ? 'Edit Menu' : 'Tambah Menu Baru'}
              </h3>
              <button
                type="button"
                onClick={() => setIsFormOpen(false)}
                aria-label="Tutup form produk"
                className="rounded-lg p-1.5 text-[#56635B] hover:bg-[#F2F4F0]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5 space-y-4">
              {formError && (
                <div
                  role="alert"
                  className="rounded-lg border border-[#B91C1C]/25 bg-[#B91C1C]/10 px-3.5 py-2.5 text-xs font-medium text-[#7F1D1D]"
                >
                  {formError}
                </div>
              )}

              <div>
                <label htmlFor="prod-name" className="block text-xs font-medium text-[#18221D] mb-1">
                  Nama Menu *
                </label>
                <input
                  id="prod-name"
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="Contoh: Nasi Liwet Ayam Kampung"
                  className="w-full rounded-lg border border-[#E2E6DF] px-3 py-2 text-sm focus:border-[#1E4D3B] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="prod-description"
                  className="block text-xs font-medium text-[#18221D] mb-1"
                >
                  Deskripsi Menu / Komposisi
                </label>
                <textarea
                  id="prod-description"
                  rows={2}
                  value={form.description}
                  onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                  placeholder="Contoh: Nasi goreng spesial dengan suwiran ayam, telur mata sapi, kerupuk, dan acar"
                  className="w-full rounded-lg border border-[#E2E6DF] px-3 py-2 text-sm focus:border-[#1E4D3B] focus:outline-none resize-y"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label htmlFor="prod-category" className="block text-xs font-medium text-[#18221D] mb-1">
                    Kategori
                  </label>
                  <select
                    id="prod-category"
                    value={form.category}
                    onChange={(e) => {
                      const cat = e.target.value as ProductCategory;
                      setForm((f) => ({
                        ...f,
                        category: cat,
                        sku: editingProduct ? f.sku : generateSku(cat, products.length),
                      }));
                    }}
                    className="w-full rounded-lg border border-[#E2E6DF] bg-white px-3 py-2 text-sm focus:border-[#1E4D3B] focus:outline-none"
                  >
                    {PRODUCT_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="prod-unit" className="block text-xs font-medium text-[#18221D] mb-1">
                    Satuan
                  </label>
                  <select
                    id="prod-unit"
                    value={form.unit}
                    onChange={(e) => setForm((f) => ({ ...f, unit: e.target.value }))}
                    className="w-full rounded-lg border border-[#E2E6DF] bg-white px-3 py-2 text-sm focus:border-[#1E4D3B] focus:outline-none"
                  >
                    {PRODUCT_UNITS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="prod-sku" className="block text-xs font-medium text-[#18221D] mb-1">
                    Kode / SKU
                  </label>
                  <input
                    id="prod-sku"
                    type="text"
                    value={form.sku}
                    onChange={(e) => setForm((f) => ({ ...f, sku: e.target.value }))}
                    className="w-full rounded-lg border border-[#E2E6DF] px-3 py-2 font-mono text-sm focus:border-[#1E4D3B] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="prod-price" className="block text-xs font-medium text-[#18221D] mb-1">
                    Harga Jual (Rp) *
                  </label>
                  <input
                    id="prod-price"
                    type="number"
                    min={1}
                    required
                    value={form.price}
                    onChange={(e) => setForm((f) => ({ ...f, price: e.target.value }))}
                    placeholder="25000"
                    className="w-full rounded-lg border border-[#E2E6DF] px-3 py-2 font-mono text-sm tabular-nums focus:border-[#1E4D3B] focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="prod-cost" className="block text-xs font-medium text-[#18221D] mb-1">
                    Harga Modal / HPP (Rp)
                  </label>
                  <input
                    id="prod-cost"
                    type="number"
                    min={0}
                    value={form.costPrice}
                    onChange={(e) => setForm((f) => ({ ...f, costPrice: e.target.value }))}
                    placeholder="14000"
                    className="w-full rounded-lg border border-[#E2E6DF] px-3 py-2 font-mono text-sm tabular-nums focus:border-[#1E4D3B] focus:outline-none"
                  />
                </div>
              </div>

              <div className="rounded-lg border border-[#E2E6DF] bg-[#FAFBF9] p-3 flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-[#18221D]">Status Ketersediaan Menu</p>
                  <p className="text-[11px] text-[#56635B]">
                    Menu Kosong / Habis otomatis dipindah ke paling bawah &amp; tidak bisa dipesan.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={form.isAvailable}
                  onClick={() => setForm((f) => ({ ...f, isAvailable: !f.isAvailable }))}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                    form.isAvailable
                      ? 'border-[#15803D]/30 bg-[#EDF7F0] text-[#15803D]'
                      : 'border-[#B91C1C]/30 bg-[#FEF2F2] text-[#B91C1C]'
                  }`}
                >
                  {form.isAvailable ? 'Tersedia' : 'Kosong / Habis'}
                </button>
              </div>

              <div className="flex items-center justify-between gap-4 rounded-lg border border-[#E2E6DF] bg-[#FAFBF9] p-3">
                <div className="flex items-center gap-3 min-w-0">
                  {form.imageDataUrl ? (
                    <img
                      src={form.imageDataUrl}
                      alt="Pratinjau foto produk"
                      referrerPolicy="no-referrer"
                      className="h-11 w-11 rounded-md object-cover border border-[#E2E6DF]"
                    />
                  ) : (
                    <div className="flex h-11 w-11 items-center justify-center rounded-md bg-[#EDF2EE] text-[#1E4D3B]">
                      <ImagePlus className="h-5 w-5" aria-hidden="true" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[#18221D]">Foto Menu (Opsional)</p>
                    <p className="text-[11px] text-[#56635B] truncate">
                      Otomatis dikompres agar ringan di Firestore
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {form.imageDataUrl && (
                    <button
                      type="button"
                      onClick={() => setForm((f) => ({ ...f, imageDataUrl: '' }))}
                      className="text-xs text-[#B91C1C] hover:underline"
                    >
                      Hapus
                    </button>
                  )}
                  <label className="cursor-pointer rounded-lg border border-[#E2E6DF] bg-white px-3 py-1.5 text-xs font-medium text-[#18221D] hover:bg-[#F2F4F0]">
                    Pilih Foto
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleImageUpload}
                      className="sr-only"
                    />
                  </label>
                </div>
              </div>

              <label className="flex items-center gap-2.5 text-xs font-medium text-[#18221D]">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) => setForm((f) => ({ ...f, isActive: e.target.checked }))}
                  className="h-4 w-4 rounded border-[#E2E6DF] accent-[#1E4D3B]"
                />
                <span>Tampilkan menu di Etalase Pelanggan &amp; Kasir POS</span>
              </label>

              <div className="flex justify-end gap-2 border-t border-[#E2E6DF] pt-4">
                <button
                  type="button"
                  onClick={() => setIsFormOpen(false)}
                  className="rounded-lg border border-[#E2E6DF] px-4 py-2 text-xs font-medium text-[#56635B] hover:bg-[#F6F7F4]"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-[#1E4D3B] px-5 py-2 text-xs font-semibold text-white hover:bg-[#163B2D]"
                >
                  {editingProduct ? 'Simpan Perubahan' : 'Simpan Menu'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
