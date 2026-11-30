import { useMemo, useState, type FormEvent } from 'react';
import { Edit2, Plus, ShoppingBag, Trash2, X } from 'lucide-react';
import {
  EXPENSE_CATEGORIES,
  type ExpenseCategory,
  type ExpenseEntry,
  type Product,
} from '../types/pos';
import {
  formatDateId,
  formatMonthLabelId,
  formatRupiah,
  getLocalDateKey,
  getLocalYearMonth,
} from '../utils/posCalculations';

interface ExpensesViewProps {
  expenses: ExpenseEntry[];
  products: Product[];
  onSaveExpense: (
    data: Omit<ExpenseEntry, 'id' | 'createdAt'>,
    editingId?: string,
    restockProductQty?: { productId: string; quantity: number }
  ) => void;
  onDeleteExpense: (id: string) => void;
}

interface ExpenseFormState {
  title: string;
  category: ExpenseCategory;
  quantity: string;
  unit: string;
  unitPrice: string;
  totalAmount: string;
  supplier: string;
  date: string;
  note: string;
  linkedProductId: string;
  autoRestock: boolean;
}

export function ExpensesView({
  expenses,
  products,
  onSaveExpense,
  onDeleteExpense,
}: ExpensesViewProps) {
  const [selectedMonth, setSelectedMonth] = useState<string>(() => getLocalYearMonth());
  const [showAllMonths, setShowAllMonths] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState<'Semua' | ExpenseCategory>('Semua');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<ExpenseEntry | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [manualTotalOverride, setManualTotalOverride] = useState(false);

  const [form, setForm] = useState<ExpenseFormState>({
    title: '',
    category: 'Bahan Baku',
    quantity: '1',
    unit: 'Paket',
    unitPrice: '',
    totalAmount: '',
    supplier: '',
    date: getLocalDateKey(),
    note: '',
    linkedProductId: '',
    autoRestock: false,
  });

  const filteredExpenses = useMemo(() => {
    return expenses
      .filter((exp) => {
        const matchMonth = showAllMonths || exp.date.slice(0, 7) === selectedMonth;
        const matchCat = categoryFilter === 'Semua' || exp.category === categoryFilter;
        return matchMonth && matchCat;
      })
      .sort((a, b) => (a.date === b.date ? b.createdAt.localeCompare(a.createdAt) : b.date.localeCompare(a.date)));
  }, [expenses, selectedMonth, showAllMonths, categoryFilter]);

  const summary = useMemo(() => {
    const total = filteredExpenses.reduce((sum, e) => sum + e.totalAmount, 0);
    const byCat = new Map<ExpenseCategory, number>();
    for (const e of filteredExpenses) {
      byCat.set(e.category, (byCat.get(e.category) ?? 0) + e.totalAmount);
    }
    let topCategory: { name: string; total: number } | null = null;
    for (const [name, val] of byCat.entries()) {
      if (!topCategory || val > topCategory.total) {
        topCategory = { name, total: val };
      }
    }
    return { total, count: filteredExpenses.length, topCategory };
  }, [filteredExpenses]);

  const openCreateModal = () => {
    setEditingExpense(null);
    setFormError(null);
    setManualTotalOverride(false);
    setForm({
      title: '',
      category: 'Bahan Baku',
      quantity: '1',
      unit: 'Paket',
      unitPrice: '',
      totalAmount: '',
      supplier: '',
      date: getLocalDateKey(),
      note: '',
      linkedProductId: '',
      autoRestock: false,
    });
    setIsModalOpen(true);
  };

  const openEditModal = (exp: ExpenseEntry) => {
    setEditingExpense(exp);
    setFormError(null);
    setManualTotalOverride(true);
    setForm({
      title: exp.title,
      category: exp.category,
      quantity: String(exp.quantity),
      unit: exp.unit,
      unitPrice: String(exp.unitPrice),
      totalAmount: String(exp.totalAmount),
      supplier: exp.supplier,
      date: exp.date,
      note: exp.note,
      linkedProductId: exp.linkedProductId || '',
      autoRestock: false,
    });
    setIsModalOpen(true);
  };

  const updateQtyOrPrice = (nextQty: string, nextUnitPrice: string) => {
    const q = Number(nextQty) || 0;
    const p = Number(nextUnitPrice) || 0;
    setForm((prev) => ({
      ...prev,
      quantity: nextQty,
      unitPrice: nextUnitPrice,
      totalAmount: !manualTotalOverride && q > 0 && p > 0 ? String(Math.round(q * p)) : prev.totalAmount,
    }));
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const title = form.title.trim();
    const quantity = Number(form.quantity) || 1;
    const unitPrice = Number(form.unitPrice) || 0;
    const computedTotal =
      Number(form.totalAmount) || Math.round(quantity * unitPrice);

    if (!title) {
      setFormError('Nama / keterangan belanja wajib diisi.');
      return;
    }
    if (!form.date) {
      setFormError('Tanggal belanja wajib diisi.');
      return;
    }
    if (Number.isNaN(computedTotal) || computedTotal <= 0) {
      setFormError('Total pengeluaran harus lebih dari Rp 0.');
      return;
    }

    const finalUnitPrice =
      unitPrice > 0 ? Math.round(unitPrice) : Math.round(computedTotal / Math.max(1, quantity));

    const restockInfo =
      !editingExpense && form.autoRestock && form.linkedProductId
        ? { productId: form.linkedProductId, quantity: Math.max(1, Math.round(quantity)) }
        : undefined;

    onSaveExpense(
      {
        title,
        category: form.category,
        quantity: Math.max(1, quantity),
        unit: form.unit.trim() || 'Paket',
        unitPrice: finalUnitPrice,
        totalAmount: Math.round(computedTotal),
        supplier: form.supplier.trim(),
        date: form.date,
        note: form.note.trim(),
        linkedProductId: form.linkedProductId || undefined,
      },
      editingExpense?.id,
      restockInfo
    );

    setIsModalOpen(false);
  };

  return (
    <div className="space-y-6">
      {/* Header + Primary Action */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-lg font-semibold text-[#18221D]">
            Belanja &amp; Pengeluaran Operasional
          </h2>
          <p className="text-xs text-[#56635B]">
            Catat seluruh belanja bahan baku, bumbu, gas, dan biaya operasional rumah makan
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center gap-2 rounded-lg bg-[#1E4D3B] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#163B2D] transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Catat Belanja</span>
        </button>
      </div>

      {/* Total Pengeluaran Summary Strip */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="rounded-xl border border-[#E2E6DF] bg-white p-5">
          <p className="text-xs font-medium text-[#56635B]">
            Total Pengeluaran ({showAllMonths ? 'Semua Waktu' : formatMonthLabelId(selectedMonth)})
          </p>
          <p
            data-testid="expenses-total-amount"
            className="mt-2 font-mono text-2xl font-bold text-[#B91C1C] tabular-nums"
          >
            {formatRupiah(summary.total)}
          </p>
        </div>

        <div className="rounded-xl border border-[#E2E6DF] bg-white p-5">
          <p className="text-xs font-medium text-[#56635B]">Jumlah Catatan Belanja</p>
          <p className="mt-2 font-mono text-2xl font-bold text-[#18221D] tabular-nums">
            {summary.count}
          </p>
        </div>

        <div className="rounded-xl border border-[#E2E6DF] bg-white p-5">
          <p className="text-xs font-medium text-[#56635B]">Pos Pengeluaran Terbesar</p>
          <p className="mt-2 font-display text-base font-semibold text-[#18221D] truncate">
            {summary.topCategory ? summary.topCategory.name : '—'}
          </p>
          {summary.topCategory && (
            <p className="mt-0.5 font-mono text-xs text-[#56635B] tabular-nums">
              {formatRupiah(summary.topCategory.total)}
            </p>
          )}
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="expense-month-filter" className="text-xs font-medium text-[#56635B]">
            Periode:
          </label>
          <input
            id="expense-month-filter"
            type="month"
            value={selectedMonth}
            disabled={showAllMonths}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="rounded-lg border border-[#E2E6DF] bg-white px-3 py-1.5 font-mono text-xs text-[#18221D] disabled:opacity-50 focus:border-[#1E4D3B] focus:outline-none"
          />
          <button
            type="button"
            onClick={() => setShowAllMonths((v) => !v)}
            className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              showAllMonths
                ? 'border-[#1E4D3B] bg-[#1E4D3B] text-white'
                : 'border-[#E2E6DF] bg-white text-[#56635B] hover:bg-[#F2F4F0]'
            }`}
          >
            Semua Bulan
          </button>
        </div>

        <div className="flex items-center gap-1 overflow-x-auto rounded-lg border border-[#E2E6DF] bg-white p-1">
          {(['Semua', ...EXPENSE_CATEGORIES] as const).map((cat) => (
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

      {/* Expense List */}
      {expenses.length === 0 ? (
        <div className="rounded-xl border border-[#E2E6DF] bg-white p-12 text-center">
          <ShoppingBag className="mx-auto h-10 w-10 text-[#56635B]" aria-hidden="true" />
          <h3 className="mt-3 font-display text-base font-semibold text-[#18221D]">
            Belum Ada Catatan Belanja
          </h3>
          <p className="mx-auto mt-1.5 max-w-md text-xs text-[#56635B]">
            Mulai catat pembelian bahan makanan, sayur, gas, atau biaya operasional agar laporan
            laba rugi bulanan terhitung akurat.
          </p>
          <button
            type="button"
            onClick={openCreateModal}
            className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[#1E4D3B] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#163B2D]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Catat Belanja Pertama</span>
          </button>
        </div>
      ) : filteredExpenses.length === 0 ? (
        <div className="rounded-xl border border-[#E2E6DF] bg-white p-10 text-center text-xs text-[#56635B]">
          Tidak ada catatan belanja pada periode atau kategori yang dipilih.
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-[#E2E6DF] bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#E2E6DF] bg-[#F6F7F4] text-xs font-semibold text-[#56635B]">
                  <th className="px-4 py-3">Tanggal</th>
                  <th className="px-4 py-3">Keterangan Belanja</th>
                  <th className="px-4 py-3">Kategori</th>
                  <th className="px-4 py-3 text-right">Jumlah</th>
                  <th className="px-4 py-3 text-right">Total Pengeluaran</th>
                  <th className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EDF0EA]">
                {filteredExpenses.map((exp) => (
                  <tr key={exp.id} className="hover:bg-[#FAFBF9]">
                    <td className="px-4 py-3 font-mono text-xs text-[#56635B] tabular-nums whitespace-nowrap">
                      {formatDateId(exp.date)}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-[#18221D]">{exp.title}</p>
                      {(exp.supplier || exp.note) && (
                        <p className="text-xs text-[#56635B]">
                          {[exp.supplier, exp.note].filter(Boolean).join(' · ')}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-[#56635B]">{exp.category}</td>
                    <td className="px-4 py-3 text-right font-mono text-xs text-[#18221D] tabular-nums whitespace-nowrap">
                      {exp.quantity} {exp.unit}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold text-[#B91C1C] tabular-nums whitespace-nowrap">
                      {formatRupiah(exp.totalAmount)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {deleteConfirmId === exp.id ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteExpense(exp.id);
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
                            onClick={() => openEditModal(exp)}
                            aria-label={`Edit belanja ${exp.title}`}
                            className="rounded-md p-1.5 text-[#56635B] hover:bg-[#EDF0EA] hover:text-[#18221D]"
                          >
                            <Edit2 className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteConfirmId(exp.id)}
                            aria-label={`Hapus belanja ${exp.title}`}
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

      {/* Expense Form Modal */}
      {isModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="expense-modal-title"
        >
          <div className="w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-xl border border-[#E2E6DF] bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-[#E2E6DF] px-5 py-4">
              <h3 id="expense-modal-title" className="font-display text-base font-semibold text-[#18221D]">
                {editingExpense ? 'Edit Catatan Belanja' : 'Catat Belanja / Pengeluaran'}
              </h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                aria-label="Tutup form belanja"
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
                <label htmlFor="exp-title" className="block text-xs font-medium text-[#18221D] mb-1">
                  Keterangan Belanja *
                </label>
                <input
                  id="exp-title"
                  type="text"
                  required
                  value={form.title}
                  onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                  placeholder="Contoh: Belanja Ayam & Beras"
                  className="w-full rounded-lg border border-[#E2E6DF] px-3 py-2 text-sm focus:border-[#1E4D3B] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="exp-date" className="block text-xs font-medium text-[#18221D] mb-1">
                    Tanggal *
                  </label>
                  <input
                    id="exp-date"
                    type="date"
                    required
                    value={form.date}
                    onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))}
                    className="w-full rounded-lg border border-[#E2E6DF] px-3 py-2 font-mono text-sm focus:border-[#1E4D3B] focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="exp-category" className="block text-xs font-medium text-[#18221D] mb-1">
                    Kategori Pengeluaran
                  </label>
                  <select
                    id="exp-category"
                    value={form.category}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, category: e.target.value as ExpenseCategory }))
                    }
                    className="w-full rounded-lg border border-[#E2E6DF] bg-white px-3 py-2 text-sm focus:border-[#1E4D3B] focus:outline-none"
                  >
                    {EXPENSE_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label htmlFor="exp-qty" className="block text-xs font-medium text-[#18221D] mb-1">
                    Jumlah
                  </label>
                  <input
                    id="exp-qty"
                    type="number"
                    min={1}
                    value={form.quantity}
                    onChange={(e) => updateQtyOrPrice(e.target.value, form.unitPrice)}
                    className="w-full rounded-lg border border-[#E2E6DF] px-3 py-2 font-mono text-sm tabular-nums focus:border-[#1E4D3B] focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="exp-unit" className="block text-xs font-medium text-[#18221D] mb-1">
                    Satuan
                  </label>
                  <input
                    id="exp-unit"
                    type="text"
                    value={form.unit}
                    onChange={(e) => setForm((f) => ({ ...f, unit: e.target.value }))}
                    placeholder="Kg / Paket / Dus"
                    className="w-full rounded-lg border border-[#E2E6DF] px-3 py-2 text-sm focus:border-[#1E4D3B] focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="exp-unit-price" className="block text-xs font-medium text-[#18221D] mb-1">
                    Harga Satuan (Rp)
                  </label>
                  <input
                    id="exp-unit-price"
                    type="number"
                    min={0}
                    value={form.unitPrice}
                    onChange={(e) => updateQtyOrPrice(form.quantity, e.target.value)}
                    placeholder="Opsional"
                    className="w-full rounded-lg border border-[#E2E6DF] px-3 py-2 font-mono text-sm tabular-nums focus:border-[#1E4D3B] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="exp-total" className="block text-xs font-medium text-[#18221D] mb-1">
                  Total Pengeluaran (Rp) *
                </label>
                <input
                  id="exp-total"
                  type="number"
                  min={1}
                  required
                  value={form.totalAmount}
                  onChange={(e) => {
                    setManualTotalOverride(true);
                    setForm((f) => ({ ...f, totalAmount: e.target.value }));
                  }}
                  placeholder="35000"
                  className="w-full rounded-lg border border-[#E2E6DF] px-3 py-2 font-mono text-base font-bold text-[#B91C1C] tabular-nums focus:border-[#1E4D3B] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="exp-supplier" className="block text-xs font-medium text-[#18221D] mb-1">
                    Toko / Pemasok (Opsional)
                  </label>
                  <input
                    id="exp-supplier"
                    type="text"
                    value={form.supplier}
                    onChange={(e) => setForm((f) => ({ ...f, supplier: e.target.value }))}
                    placeholder="Contoh: Pasar Tradisional"
                    className="w-full rounded-lg border border-[#E2E6DF] px-3 py-2 text-sm focus:border-[#1E4D3B] focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="exp-note" className="block text-xs font-medium text-[#18221D] mb-1">
                    Catatan (Opsional)
                  </label>
                  <input
                    id="exp-note"
                    type="text"
                    value={form.note}
                    onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))}
                    placeholder="Nota / keterangan tambahan"
                    className="w-full rounded-lg border border-[#E2E6DF] px-3 py-2 text-sm focus:border-[#1E4D3B] focus:outline-none"
                  />
                </div>
              </div>

              {!editingExpense && products.length > 0 && (
                <div className="rounded-lg border border-[#E2E6DF] bg-[#FAFBF9] p-3 space-y-2">
                  <label className="flex items-center gap-2 text-xs font-medium text-[#18221D]">
                    <input
                      type="checkbox"
                      checked={form.autoRestock}
                      onChange={(e) =>
                        setForm((f) => ({ ...f, autoRestock: e.target.checked }))
                      }
                      className="h-4 w-4 rounded border-[#E2E6DF] accent-[#1E4D3B]"
                    />
                    <span>Sekaligus tambah stok produk di POS sebanyak jumlah belanja</span>
                  </label>

                  {form.autoRestock && (
                    <select
                      value={form.linkedProductId}
                      onChange={(e) =>
                        setForm((f) => ({ ...f, linkedProductId: e.target.value }))
                      }
                      aria-label="Pilih produk untuk ditambah stoknya"
                      className="w-full rounded-lg border border-[#E2E6DF] bg-white px-3 py-2 text-xs focus:border-[#1E4D3B] focus:outline-none"
                    >
                      <option value="">-- Pilih produk --</option>
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} (Stok saat ini: {p.stock} {p.unit})
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              )}

              <div className="flex justify-end gap-2 border-t border-[#E2E6DF] pt-4">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="rounded-lg border border-[#E2E6DF] px-4 py-2 text-xs font-medium text-[#56635B] hover:bg-[#F6F7F4]"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-[#1E4D3B] px-5 py-2 text-xs font-semibold text-white hover:bg-[#163B2D]"
                >
                  {editingExpense ? 'Simpan Perubahan' : 'Simpan Pengeluaran'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
