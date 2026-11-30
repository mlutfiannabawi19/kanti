import { useState } from 'react';
import { Check, Printer, Usb, X } from 'lucide-react';
import type { SaleTransaction, StoreSettings } from '../types/pos';
import { formatDateTimeId, formatRupiah } from '../utils/posCalculations';
import {
  buildEscPosReceiptBytes,
  sendBytesToPrinter,
  type ThermalPrinterConnection,
} from '../utils/thermalPrinter';
import { printThermalReceipt } from '../utils/posLocalManager';

interface ReceiptModalProps {
  transaction: SaleTransaction;
  settings: StoreSettings;
  printerConnection: ThermalPrinterConnection | null;
  onOpenPrinterSettings: () => void;
  onClose: () => void;
}

export function ReceiptModal({
  transaction,
  settings,
  printerConnection,
  onOpenPrinterSettings,
  onClose,
}: ReceiptModalProps) {
  const [printingThermal, setPrintingThermal] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  );

  const handleBrowserPrint = () => {
    printThermalReceipt(transaction, settings);
  };

  const handleEscPosPrint = async () => {
    if (!printerConnection) {
      onClose();
      onOpenPrinterSettings();
      return;
    }
    setPrintingThermal(true);
    setFeedback(null);
    try {
      const bytes = buildEscPosReceiptBytes(transaction, settings);
      await sendBytesToPrinter(printerConnection, bytes);
      setFeedback({
        type: 'success',
        message: 'Struk berhasil dikirim ke printer thermal ESC/POS.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Gagal mengirim data ke printer thermal.',
      });
    } finally {
      setPrintingThermal(false);
    }
  };

  const is80mm = settings.paperWidth === '80mm';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 print:static print:bg-transparent print:p-0"
      role="dialog"
      aria-modal="true"
      aria-labelledby="receipt-modal-title"
    >
      <div className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-xl border border-[#E2E6DF] bg-white shadow-xl print:max-h-none print:border-none print:shadow-none">
        <div className="no-print flex items-center justify-between border-b border-[#E2E6DF] px-5 py-4">
          <div>
            <h2 id="receipt-modal-title" className="font-display text-base font-semibold text-[#18221D]">
              Struk Transaksi
            </h2>
            <p className="text-xs text-[#56635B]">
              Format kertas thermal {settings.paperWidth} · {transaction.invoiceNumber}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup jendela struk"
            className="rounded-lg p-1.5 text-[#56635B] hover:bg-[#F2F4F0] hover:text-[#18221D]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto bg-[#F6F7F4] p-5 print:overflow-visible print:bg-white print:p-0">
          {feedback && (
            <div
              className={`no-print mb-4 flex items-center gap-2 rounded-lg border px-3.5 py-2.5 text-xs ${
                feedback.type === 'success'
                  ? 'border-[#15803D]/25 bg-[#15803D]/10 text-[#14532D]'
                  : 'border-[#B91C1C]/25 bg-[#B91C1C]/10 text-[#7F1D1D]'
              }`}
            >
              {feedback.type === 'success' && <Check className="h-4 w-4 shrink-0" />}
              <span>{feedback.message}</span>
            </div>
          )}

          {/* Authentic Thermal Paper Preview & Print Area */}
          <div
            id="thermal-receipt-print-area"
            className={`print-only-container mx-auto bg-white p-4 font-mono text-[#111111] shadow-sm border border-[#E2E6DF] print:border-none print:shadow-none print:p-0 ${
              is80mm ? 'w-[320px] thermal-paper-80 text-xs' : 'w-[250px] thermal-paper-58 text-[11px]'
            }`}
          >
            <div className="text-center border-b border-dashed border-neutral-400 pb-2.5 mb-2.5">
              <p className="text-sm font-bold tracking-tight uppercase">
                {settings.storeName || 'Kantin Aminatul Jannah'}
              </p>
              {settings.tagline && (
                <p className="text-[10px] text-neutral-700 mt-0.5">{settings.tagline}</p>
              )}
              {settings.address && (
                <p className="text-[10px] text-neutral-700 mt-0.5">{settings.address}</p>
              )}
              {settings.phone && (
                <p className="text-[10px] text-neutral-700">Telp: {settings.phone}</p>
              )}
            </div>

            <div className="space-y-0.5 border-b border-dashed border-neutral-400 pb-2.5 mb-2.5 text-[10px]">
              <div className="flex justify-between gap-2">
                <span>No Struk</span>
                <span className="font-semibold tabular-nums">{transaction.invoiceNumber}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span>Waktu</span>
                <span className="tabular-nums">{formatDateTimeId(transaction.createdAt)}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span>Kasir</span>
                <span>{transaction.cashierName || settings.cashierDefault}</span>
              </div>
              {transaction.customerOrTable && (
                <div className="flex justify-between gap-2">
                  <span>Pelanggan</span>
                  <span>{transaction.customerOrTable}</span>
                </div>
              )}
              {transaction.status === 'voided' && (
                <div className="mt-1 text-center font-bold text-[#B91C1C]">
                  *** TRANSAKSI DIBATALKAN ***
                </div>
              )}
            </div>

            <div className="space-y-2 border-b border-dashed border-neutral-400 pb-2.5 mb-2.5">
              {transaction.items.map((item, idx) => (
                <div key={`${item.productId}-${idx}`}>
                  <p className="font-medium leading-tight">{item.name}</p>
                  <div className="flex justify-between text-[10px] text-neutral-700 tabular-nums">
                    <span>
                      {item.quantity} {item.unit} x {formatRupiah(item.price)}
                    </span>
                    <span className="font-semibold text-neutral-900">
                      {formatRupiah(item.price * item.quantity)}
                    </span>
                  </div>
                  {item.note && (
                    <p className="text-[10px] italic text-neutral-600">Catatan: {item.note}</p>
                  )}
                </div>
              ))}
            </div>

            <div className="space-y-1 border-b border-dashed border-neutral-400 pb-2.5 mb-2.5 tabular-nums">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span>{formatRupiah(transaction.subtotal)}</span>
              </div>
              {transaction.discount > 0 && (
                <div className="flex justify-between">
                  <span>Diskon</span>
                  <span>-{formatRupiah(transaction.discount)}</span>
                </div>
              )}
              {transaction.taxAmount > 0 && (
                <div className="flex justify-between">
                  <span>Pajak ({transaction.taxRate}%)</span>
                  <span>{formatRupiah(transaction.taxAmount)}</span>
                </div>
              )}
              <div className="flex justify-between pt-1 text-xs font-bold border-t border-dotted border-neutral-300">
                <span>TOTAL</span>
                <span>{formatRupiah(transaction.total)}</span>
              </div>
              <div className="flex justify-between">
                <span>Bayar ({transaction.paymentMethod})</span>
                <span>{formatRupiah(transaction.paidAmount)}</span>
              </div>
              <div className="flex justify-between">
                <span>Kembalian</span>
                <span>{formatRupiah(transaction.changeAmount)}</span>
              </div>
            </div>

            <div className="text-center text-[10px] text-neutral-700 pt-0.5">
              <p>{settings.receiptFooter || 'Terima kasih atas kunjungan Anda'}</p>
            </div>
          </div>
        </div>

        <div className="no-print flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E6DF] bg-white px-5 py-3.5">
          <button
            type="button"
            onClick={handleEscPosPrint}
            disabled={printingThermal}
            className="inline-flex items-center gap-2 rounded-lg border border-[#E2E6DF] bg-[#F6F7F4] px-3.5 py-2 text-xs font-medium text-[#18221D] hover:bg-[#EDF0EA] disabled:opacity-50 whitespace-nowrap"
          >
            <Usb className="h-4 w-4 text-[#1E4D3B]" aria-hidden="true" />
            <span>
              {printerConnection
                ? printingThermal
                  ? 'Mengirim...'
                  : 'Kirim ke Printer USB/BT'
                : 'Hubungkan Printer USB/BT'}
            </span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[#E2E6DF] px-4 py-2 text-xs font-medium text-[#56635B] hover:bg-[#F6F7F4] whitespace-nowrap"
            >
              Selesai
            </button>
            <button
              type="button"
              onClick={handleBrowserPrint}
              className="inline-flex items-center gap-2 rounded-lg bg-[#1E4D3B] px-4 py-2 text-xs font-semibold text-white hover:bg-[#163B2D] whitespace-nowrap"
            >
              <Printer className="h-4 w-4" aria-hidden="true" />
              <span>Cetak Struk Thermal</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
