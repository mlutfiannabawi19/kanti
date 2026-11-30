import { useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Printer,
  Receipt,
  RotateCcw,
} from 'lucide-react';
import {
  PAYMENT_METHODS,
  type ExpenseEntry,
  type SaleTransaction,
  type StoreSettings,
} from '../types/pos';
import {
  buildMonthlyReportCsv,
  computeMonthlyFinancialReport,
  formatDateId,
  formatDateTimeId,
  formatMonthLabelId,
  formatRupiah,
  formatRupiahCompact,
  getLocalYearMonth,
} from '../utils/posCalculations';

interface ReportsViewProps {
  transactions: SaleTransaction[];
  expenses: ExpenseEntry[];
  settings: StoreSettings;
  onViewReceipt: (tx: SaleTransaction) => void;
  onVoidTransaction: (txId: string) => void;
}

function shiftYearMonth(yearMonth: string, deltaMonths: number): string {
  const [yStr, mStr] = yearMonth.split('-');
  const d = new Date(Number(yStr), Number(mStr) - 1 + deltaMonths, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function ReportsView({
  transactions,
  expenses,
  settings,
  onViewReceipt,
  onVoidTransaction,
}: ReportsViewProps) {
  const [selectedMonth, setSelectedMonth] = useState<string>(() => getLocalYearMonth());
  const [voidConfirmId, setVoidConfirmId] = useState<string | null>(null);

  const report = useMemo(
    () => computeMonthlyFinancialReport(transactions, expenses, selectedMonth),
    [transactions, expenses, selectedMonth]
  );

  const maxChartVal = useMemo(() => {
    let max = 0;
    for (const pt of report.dailySeries) {
      if (pt.revenue > max) max = pt.revenue;
      if (pt.expenses > max) max = pt.expenses;
    }
    return max || 100000;
  }, [report.dailySeries]);

  const handleDownloadCsv = () => {
    const csv = buildMonthlyReportCsv(report, settings.storeName);
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Laporan_Keuangan_${selectedMonth}_Kantin_Aminatul_Jannah.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handlePrintReport = () => {
    window.print();
  };

  return (
    <div id="monthly-report-print-area" className="space-y-6">
      {/* Header Controls */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="font-display text-lg font-semibold text-[#18221D]">
            Laporan Keuangan Bulanan · {formatMonthLabelId(selectedMonth)}
          </h2>
          <p className="text-xs text-[#56635B]">
            Rekapitulasi akurat omzet penjualan POS, modal HPP, pengeluaran belanja, dan laba bersih
          </p>
        </div>

        <div className="no-print flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-lg border border-[#E2E6DF] bg-white p-0.5">
            <button
              type="button"
              onClick={() => setSelectedMonth((m) => shiftYearMonth(m, -1))}
              aria-label="Bulan sebelumnya"
              className="rounded-md p-1.5 text-[#56635B] hover:bg-[#F2F4F0] hover:text-[#18221D]"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <input
              type="month"
              value={selectedMonth}
              onChange={(e) => e.target.value && setSelectedMonth(e.target.value)}
              aria-label="Pilih bulan laporan"
              className="px-2 py-1 font-mono text-xs text-[#18221D] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setSelectedMonth((m) => shiftYearMonth(m, 1))}
              aria-label="Bulan berikutnya"
              className="rounded-md p-1.5 text-[#56635B] hover:bg-[#F2F4F0] hover:text-[#18221D]"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={handleDownloadCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E6DF] bg-white px-3.5 py-2 text-xs font-medium text-[#18221D] hover:bg-[#F2F4F0] whitespace-nowrap"
          >
            <Download className="h-4 w-4 text-[#1E4D3B]" aria-hidden="true" />
            <span>Unduh CSV</span>
          </button>

          <button
            type="button"
            onClick={handlePrintReport}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#1E4D3B] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#163B2D] whitespace-nowrap"
          >
            <Printer className="h-4 w-4" aria-hidden="true" />
            <span>Cetak Laporan</span>
          </button>
        </div>
      </div>

      {/* 4 Primary KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-[#E2E6DF] bg-white p-5">
          <p className="text-xs font-medium text-[#56635B]">Pendapatan Bersih (Net Sales)</p>
          <p
            data-testid="report-net-sales"
            className="mt-2 font-mono text-2xl font-bold text-[#18221D] tabular-nums"
          >
            {formatRupiah(report.netSales)}
          </p>
          <p className="mt-1.5 text-xs text-[#56635B] tabular-nums">
            {report.transactionCount} transaksi · Rata-rata {formatRupiah(report.averageOrderValue)}
          </p>
        </div>

        <div className="rounded-xl border border-[#E2E6DF] bg-white p-5">
          <p className="text-xs font-medium text-[#56635B]">Total Pengeluaran Belanja</p>
          <p
            data-testid="report-total-expenses"
            className="mt-2 font-mono text-2xl font-bold text-[#B91C1C] tabular-nums"
          >
            {formatRupiah(report.totalExpenses)}
          </p>
          <p className="mt-1.5 text-xs text-[#56635B] tabular-nums">
            {report.monthExpenses.length} catatan belanja bulan ini
          </p>
        </div>

        <div className="rounded-xl border border-[#E2E6DF] bg-white p-5">
          <p className="text-xs font-medium text-[#56635B]">Laba Bersih Kas (Omzet − Belanja)</p>
          <p
            data-testid="report-net-profit"
            className={`mt-2 font-mono text-2xl font-bold tabular-nums ${
              report.netCashProfit >= 0 ? 'text-[#15803D]' : 'text-[#B91C1C]'
            }`}
          >
            {formatRupiah(report.netCashProfit)}
          </p>
          <p className="mt-1.5 text-xs text-[#56635B] tabular-nums">
            Margin bersih {report.profitMarginPercent}%
          </p>
        </div>

        <div className="rounded-xl border border-[#E2E6DF] bg-white p-5">
          <p className="text-xs font-medium text-[#56635B]">Laba Kotor Produk (Omzet − HPP)</p>
          <p className="mt-2 font-mono text-2xl font-bold text-[#1E4D3B] tabular-nums">
            {formatRupiah(report.grossProfit)}
          </p>
          <p className="mt-1.5 text-xs text-[#56635B] tabular-nums">
            Modal HPP terjual {formatRupiah(report.totalCogs)}
          </p>
        </div>
      </div>

      {/* Daily Revenue vs Expense Chart */}
      <div className="rounded-xl border border-[#E2E6DF] bg-white p-5">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between mb-4">
          <div>
            <h3 className="font-display text-sm font-semibold text-[#18221D]">
              Arus Harian Pendapatan vs Pengeluaran
            </h3>
            <p className="text-xs text-[#56635B]">
              Perbandingan omzet harian dan belanja per tanggal pada {formatMonthLabelId(selectedMonth)}
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs text-[#56635B]">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#1E4D3B]" aria-hidden="true" />
              Pendapatan
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#D97706]" aria-hidden="true" />
              Pengeluaran
            </span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <div className="min-w-[640px]">
            <div className="flex items-end gap-1.5 h-44 border-b border-[#E2E6DF] pb-1">
              {report.dailySeries.map((pt) => {
                const revH = Math.round((pt.revenue / maxChartVal) * 100);
                const expH = Math.round((pt.expenses / maxChartVal) * 100);
                return (
                  <div
                    key={pt.dateKey}
                    className="group relative flex-1 flex items-end justify-center gap-0.5 h-full"
                    title={`${formatDateId(pt.dateKey)}: Omzet ${formatRupiah(pt.revenue)} | Belanja ${formatRupiah(pt.expenses)}`}
                  >
                    <div
                      style={{ height: `${pt.revenue > 0 ? Math.max(4, revH) : 0}%` }}
                      className="w-2 rounded-t-sm bg-[#1E4D3B] transition-opacity group-hover:opacity-80"
                    />
                    <div
                      style={{ height: `${pt.expenses > 0 ? Math.max(4, expH) : 0}%` }}
                      className="w-2 rounded-t-sm bg-[#D97706] transition-opacity group-hover:opacity-80"
                    />
                  </div>
                );
              })}
            </div>
            <div className="mt-1.5 flex gap-1.5">
              {report.dailySeries.map((pt, idx) => (
                <div
                  key={pt.dateKey}
                  className="flex-1 text-center font-mono text-[10px] text-[#56635B] tabular-nums"
                >
                  {idx % 2 === 0 ? Number(pt.dayLabel) : ''}
                </div>
              ))}
            </div>
            <div className="mt-2 flex justify-between font-mono text-[10px] text-[#7A877F]">
              <span>Skala maks: {formatRupiahCompact(maxChartVal)}</span>
              <span>Arahkan kursor ke batang grafik untuk nominal detail per tanggal</span>
            </div>
          </div>
        </div>
      </div>

      {/* Breakdowns: Payment Method + Expense Categories + Top Products */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div className="rounded-xl border border-[#E2E6DF] bg-white p-5">
          <h3 className="font-display text-sm font-semibold text-[#18221D] mb-3">
            Rincian Metode Pembayaran
          </h3>
          <div className="space-y-3">
            {PAYMENT_METHODS.map((method) => {
              const stat = report.paymentBreakdown[method];
              return (
                <div
                  key={method}
                  className="flex items-center justify-between border-b border-[#EDF0EA] pb-2.5 last:border-b-0 last:pb-0 text-xs"
                >
                  <div>
                    <p className="font-medium text-[#18221D]">{method}</p>
                    <p className="text-[#56635B] tabular-nums">{stat.count} transaksi</p>
                  </div>
                  <p className="font-mono font-semibold text-[#18221D] tabular-nums">
                    {formatRupiah(stat.total)}
                  </p>
                </div>
              );
            })}
            {report.totalTax > 0 && (
              <div className="flex items-center justify-between pt-2 border-t border-[#E2E6DF] text-xs">
                <span className="text-[#56635B]">Total Pajak Terkumpul</span>
                <span className="font-mono font-semibold text-[#18221D] tabular-nums">
                  {formatRupiah(report.totalTax)}
                </span>
              </div>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-[#E2E6DF] bg-white p-5">
          <h3 className="font-display text-sm font-semibold text-[#18221D] mb-3">
            Pengeluaran per Kategori
          </h3>
          {report.expenseByCategory.length === 0 ? (
            <p className="text-xs text-[#56635B] py-4">Belum ada pengeluaran di bulan ini.</p>
          ) : (
            <div className="space-y-3">
              {report.expenseByCategory.map((item) => (
                <div key={item.category} className="space-y-1 text-xs">
                  <div className="flex justify-between tabular-nums">
                    <span className="font-medium text-[#18221D]">{item.category}</span>
                    <span className="font-mono font-semibold text-[#18221D]">
                      {formatRupiah(item.total)} ({item.percentage}%)
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#EDF0EA]">
                    <div
                      className="h-full bg-[#D97706]"
                      style={{ width: `${Math.min(100, item.percentage)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-[#E2E6DF] bg-white p-5">
          <h3 className="font-display text-sm font-semibold text-[#18221D] mb-3">
            Menu Terlaris Bulan Ini
          </h3>
          {report.topProducts.length === 0 ? (
            <p className="text-xs text-[#56635B] py-4">Belum ada penjualan menu di bulan ini.</p>
          ) : (
            <div className="space-y-2.5">
              {report.topProducts.slice(0, 6).map((prod, idx) => (
                <div
                  key={prod.productId}
                  className="flex items-center justify-between gap-2 border-b border-[#EDF0EA] pb-2 last:border-b-0 last:pb-0 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-[#18221D] truncate">
                      {idx + 1}. {prod.name}
                    </p>
                    <p className="font-mono text-[#56635B] tabular-nums">
                      Terjual {prod.quantitySold} {prod.unit}
                    </p>
                  </div>
                  <p className="font-mono font-semibold text-[#1E4D3B] tabular-nums shrink-0">
                    {formatRupiah(prod.revenue)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Transaction Ledger for Selected Month */}
      <div className="overflow-hidden rounded-xl border border-[#E2E6DF] bg-white">
        <div className="border-b border-[#E2E6DF] px-5 py-3.5">
          <h3 className="font-display text-sm font-semibold text-[#18221D]">
            Riwayat Transaksi POS ({formatMonthLabelId(selectedMonth)})
          </h3>
          <p className="text-xs text-[#56635B]">
            Klik &quot;Struk&quot; untuk melihat atau mencetak ulang struk thermal
          </p>
        </div>

        {report.monthTransactions.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#56635B]">
            Belum ada transaksi penjualan pada bulan {formatMonthLabelId(selectedMonth)}.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E2E6DF] bg-[#F6F7F4] font-semibold text-[#56635B]">
                  <th className="px-4 py-3">No. Struk</th>
                  <th className="px-4 py-3">Waktu</th>
                  <th className="px-4 py-3">Pelanggan / Meja</th>
                  <th className="px-4 py-3">Metode</th>
                  <th className="px-4 py-3 text-right">Total</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="no-print px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EDF0EA]">
                {report.monthTransactions.map((tx) => (
                  <tr key={tx.id} className="hover:bg-[#FAFBF9]">
                    <td className="px-4 py-3 font-mono font-semibold text-[#18221D]">
                      {tx.invoiceNumber}
                    </td>
                    <td className="px-4 py-3 font-mono text-[#56635B] tabular-nums whitespace-nowrap">
                      {formatDateTimeId(tx.createdAt)}
                    </td>
                    <td className="px-4 py-3 text-[#18221D]">
                      {tx.customerOrTable || 'Umum'}
                    </td>
                    <td className="px-4 py-3 text-[#56635B]">{tx.paymentMethod}</td>
                    <td className="px-4 py-3 text-right font-mono font-semibold text-[#18221D] tabular-nums">
                      {formatRupiah(tx.total)}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={
                          tx.status === 'completed'
                            ? 'font-medium text-[#15803D]'
                            : 'font-medium text-[#B91C1C]'
                        }
                      >
                        {tx.status === 'completed' ? 'Selesai' : 'Dibatalkan'}
                      </span>
                    </td>
                    <td className="no-print px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onViewReceipt(tx)}
                          aria-label={`Lihat dan cetak struk ${tx.invoiceNumber}`}
                          className="inline-flex items-center gap-1 rounded-md border border-[#E2E6DF] bg-white px-2.5 py-1 text-xs font-medium text-[#18221D] hover:bg-[#F2F4F0]"
                        >
                          <Receipt className="h-3.5 w-3.5 text-[#1E4D3B]" aria-hidden="true" />
                          <span>Struk</span>
                        </button>

                        {tx.status === 'completed' && (
                          voidConfirmId === tx.id ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  onVoidTransaction(tx.id);
                                  setVoidConfirmId(null);
                                }}
                                className="rounded px-2 py-1 text-xs font-semibold bg-[#B91C1C] text-white"
                              >
                                Ya, Batalkan
                              </button>
                              <button
                                type="button"
                                onClick={() => setVoidConfirmId(null)}
                                className="rounded px-2 py-1 text-xs text-[#56635B] hover:bg-[#EDF0EA]"
                              >
                                Tidak
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setVoidConfirmId(tx.id)}
                              aria-label={`Batalkan transaksi ${tx.invoiceNumber}`}
                              className="inline-flex items-center gap-1 rounded-md border border-[#E2E6DF] bg-white px-2.5 py-1 text-xs font-medium text-[#B91C1C] hover:bg-[#FEE2E2]"
                            >
                              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Batalkan</span>
                            </button>
                          )
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
