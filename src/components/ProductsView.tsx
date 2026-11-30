import { useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import { Edit2, ImagePlus, Plus, Search, Trash2, X } from 'lucide-react';
import {
  PRODUCT_CATEGORIES,
  PRODUCT_UNITS,
  type Product,
  type ProductCategory,
} from '../types/pos';
import { formatRupiah, generateSku } from '../utils/posCalculations';

interface ProductsViewProps {
  products: Product[];
  onSaveProduct: (
    data: Omit<Product, 'id' | 'createdAt' | 'updatedAt'>,
    editingId?: string
  ) => void;
  onDeleteProduct: (id: string) => void;
}

interface ProductFormState {
  name: string;
  sku: string;
  category: ProductCategory;
  price: string;
  costPrice: string;
  stock: string;
  minStock: string;
  unit: string;
  isActive: boolean;
  imageDataUrl: string;
}

function resizeImageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 320;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.78));
      };
      img.onerror = () => reject(new Error('Gagal memproses file gambar.'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.readAsDataURL(file);
  });
}

export function ProductsView({
  products,
  onSaveProduct,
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
    sku: '',
    category: 'Makanan',
    price: '',
    costPrice: '',
    stock: '0',
    minStock: '5',
    unit: 'Porsi',
    isActive: true,
    imageDataUrl: '',
  });

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      const matchCat = categoryFilter === 'Semua' || p.category === categoryFilter;
      const matchSearch =
        !q || p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q);
      return matchCat && matchSearch;
    });
  }, [products, searchQuery, categoryFilter]);

  const openCreateModal = () => {
    setEditingProduct(null);
    setFormError(null);
    setForm({
      name: '',
      sku: generateSku('Makanan', products.length),
      category: 'Makanan',
      price: '',
      costPrice: '',
      stock: '10',
      minStock: '5',
      unit: 'Porsi',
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
      sku: product.sku,
      category: product.category,
      price: String(product.price),
      costPrice: String(product.costPrice),
      stock: String(product.stock),
      minStock: String(product.minStock),
      unit: product.unit,
      isActive: product.isActive,
      imageDataUrl: product.imageDataUrl || '',
    });
    setIsFormOpen(true);
  };

  const handleImageUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await resizeImageToDataUrl(file);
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
    const stock = Number(form.stock);
    const minStock = Number(form.minStock || 0);

    if (!trimmedName) {
      setFormError('Nama produk wajib diisi.');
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
    if (Number.isNaN(stock) || stock < 0) {
      setFormError('Stok awal tidak boleh negatif.');
      return;
    }

    onSaveProduct(
      {
        name: trimmedName,
        sku: form.sku.trim() || generateSku(form.category, products.length),
        category: form.category,
        price: Math.round(price),
        costPrice: Math.round(costPrice),
        stock: Math.round(stock),
        minStock: Math.max(0, Math.round(minStock)),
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
            Katalog Menu &amp; Produk
          </h2>
          <p className="text-xs text-[#56635B]">
            Total {products.length} produk terdaftar · Kelola harga jual, modal HPP, dan stok awal
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center gap-2 rounded-lg bg-[#1E4D3B] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#163B2D] transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Tambah Produk</span>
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
            placeholder="Cari nama produk atau SKU..."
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
            Belum Ada Produk
          </h3>
          <p className="mx-auto mt-1.5 max-w-md text-xs text-[#56635B] leading-relaxed">
            Tambahkan menu makanan, minuman, atau paket rumah makan Anda. Data disimpan langsung di
            perangkat ini tanpa data contoh.
          </p>
          <button
            type="button"
            onClick={openCreateModal}
            className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[#1E4D3B] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#163B2D]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Tambah Produk Pertama</span>
          </button>
        </div>
      ) : filteredProducts.length === 0 ? (
        <div className="rounded-xl border border-[#E2E6DF] bg-white p-10 text-center text-sm text-[#56635B]">
          Tidak ada produk yang cocok dengan pencarian Anda.
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-[#E2E6DF] bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#E2E6DF] bg-[#F6F7F4] text-xs font-semibold text-[#56635B]">
                  <th className="px-4 py-3">Produk</th>
                  <th className="px-4 py-3">Kategori</th>
                  <th className="px-4 py-3 text-right">Harga Jual</th>
                  <th className="px-4 py-3 text-right">Modal (HPP)</th>
                  <th className="px-4 py-3 text-right">Stok</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EDF0EA]">
                {filteredProducts.map((product) => (
                  <tr key={product.id} className="hover:bg-[#FAFBF9]">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        {product.imageDataUrl && (
                          <img
                            src={product.imageDataUrl}
                            alt={product.name}
                            referrerPolicy="no-referrer"
                            className="h-9 w-9 shrink-0 rounded-md object-cover border border-[#E2E6DF]"
                          />
                        )}
                        <div className="min-w-0">
                          <p className="font-medium text-[#18221D] truncate">{product.name}</p>
                          <p className="font-mono text-xs text-[#56635B]">{product.sku}</p>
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
                    <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                      <span
                        className={
                          product.stock <= 0
                            ? 'font-semibold text-[#B91C1C]'
                            : product.stock <= product.minStock
                              ? 'font-semibold text-[#B45309]'
                              : 'text-[#18221D]'
                        }
                      >
                        {product.stock} {product.unit}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <span className={product.isActive ? 'text-[#15803D] font-medium' : 'text-[#7A877F]'}>
                        {product.isActive ? 'Aktif di POS' : 'Disembunyikan'}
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
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal Tambah / Edit Produk */}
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
                {editingProduct ? 'Edit Produk' : 'Tambah Produk Baru'}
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
                  Nama Menu / Produk *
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

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label htmlFor="prod-stock" className="block text-xs font-medium text-[#18221D] mb-1">
                    {editingProduct ? 'Stok Saat Ini' : 'Stok Awal'}
                  </label>
                  <input
                    id="prod-stock"
                    type="number"
                    min={0}
                    value={form.stock}
                    onChange={(e) => setForm((f) => ({ ...f, stock: e.target.value }))}
                    className="w-full rounded-lg border border-[#E2E6DF] px-3 py-2 font-mono text-sm tabular-nums focus:border-[#1E4D3B] focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="prod-min-stock" className="block text-xs font-medium text-[#18221D] mb-1">
                    Batas Min. Stok
                  </label>
                  <input
                    id="prod-min-stock"
                    type="number"
                    min={0}
                    value={form.minStock}
                    onChange={(e) => setForm((f) => ({ ...f, minStock: e.target.value }))}
                    className="w-full rounded-lg border border-[#E2E6DF] px-3 py-2 font-mono text-sm tabular-nums focus:border-[#1E4D3B] focus:outline-none"
                  />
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
                      Otomatis diperkecil agar hemat memori lokal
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
                <span>Tampilkan produk di layar Kasir POS</span>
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
                  {editingProduct ? 'Simpan Perubahan' : 'Simpan Produk'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
