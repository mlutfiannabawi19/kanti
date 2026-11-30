import { useState } from 'react';
import { Check, Coffee, Printer, Receipt, UtensilsCrossed, X } from 'lucide-react';
import type { SaleTransaction, StoreSettings } from '../types/pos';
import { formatClockTimeId } from '../utils/posCalculations';
import {
  buildEscPosProductionTicketBytes,
  buildRawBtPrintUri,
  dispatchStationTicket,
  type ProductionTicketData,
  type ProductionTicketStation,
  type StationDispatchResult,
  type ThermalPrinterConnection,
} from '../utils/thermalPrinter';

interface ProductionTicketsModalProps {
  tickets: ProductionTicketData[];
  initialDispatchResults: StationDispatchResult[];
  settings: StoreSettings;
  printerConnection: ThermalPrinterConnection | null;
  linkedTransaction: SaleTransaction | null;
  onViewCustomerReceipt?: (tx: SaleTransaction) => void;
  onClose: () => void;
}

export function ProductionTicketsModal({
  tickets,
  initialDispatchResults,
  settings,
  printerConnection,
  linkedTransaction,
  onViewCustomerReceipt,
  onClose,
}: ProductionTicketsModalProps) {
  const [dispatchResults, setDispatchResults] =
    useState<StationDispatchResult[]>(initialDispatchResults);
  const [printTarget, setPrintTarget] = useState<'all' | ProductionTicketStation>('all');
  const [sendingStation, setSendingStation] = useState<ProductionTicketStation | null>(null);

  const is80mm = settings.paperWidth === '80mm';

  const handlePrintBrowser = (target: 'all' | ProductionTicketStation) => {
    setPrintTarget(target);
    setTimeout(() => {
      if (typeof window !== 'undefined' && typeof window.print === 'function') {
        window.print();
      }
      setPrintTarget('all');
    }, 60);
  };

  const handleDispatchStation = async (ticket: ProductionTicketData) => {
    setSendingStation(ticket.station);
    const res = await dispatchStationTicket(ticket, settings, printerConnection);
    setDispatchResults((prev) => {
      const others = prev.filter((r) => r.station !== ticket.station);
      return [...others, res];
    });
    setSendingStation(null);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 print:static print:bg-transparent print:p-0"
      role="dialog"
      aria-modal="true"
      aria-labelledby="production-tickets-title"
    >
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-[#E2E6DF] bg-white shadow-xl print:max-h-none print:border-none print:shadow-none">
        <div className="no-print flex items-center justify-between border-b border-[#E2E6DF] px-5 py-4">
          <div>
            <h2
              id="production-tickets-title"
              className="font-display text-base font-semibold text-[#18221D]"
            >
              Tiket Produksi Dapur &amp; Minuman ({tickets.length} Job)
            </h2>
            <p className="text-xs text-[#56635B]">
              Item otomatis dipisah berdasarkan kategori · Format thermal {settings.paperWidth} (tanpa harga)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup jendela tiket produksi"
            className="rounded-lg p-1.5 text-[#56635B] hover:bg-[#F2F4F0] hover:text-[#18221D]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto bg-[#F6F7F4] p-5 space-y-5 print:overflow-visible print:bg-white print:p-0 print:space-y-0">
          {dispatchResults.length > 0 && (
            <div className="no-print grid grid-cols-1 gap-2 sm:grid-cols-2">
              {dispatchResults.map((res) => (
                <div
                  key={res.station}
                  className={`flex items-center gap-2 rounded-lg border px-3.5 py-2.5 text-xs ${
                    res.ok
                      ? 'border-[#15803D]/25 bg-[#15803D]/10 text-[#14532D]'
                      : 'border-[#B45309]/30 bg-[#FEF3C7] text-[#78350F]'
                  }`}
                >
                  <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="font-medium">{res.message}</span>
                </div>
              ))}
            </div>
          )}

          <div
            className={`grid grid-cols-1 gap-5 ${
              tickets.length > 1 ? 'md:grid-cols-2' : 'max-w-sm mx-auto'
            } print:block`}
          >
            {tickets.map((ticket, index) => {
              const hiddenInPrint = printTarget !== 'all' && printTarget !== ticket.station;
              const isLast = index === tickets.length - 1;
              const printerCfg =
                ticket.station === 'kitchen' ? settings.kitchenPrinter : settings.drinkPrinter;
              const rawBtUri = buildRawBtPrintUri(
                buildEscPosProductionTicketBytes(ticket, settings.paperWidth)
              );

              return (
                <div
                  key={ticket.station}
                  className={`flex flex-col items-center space-y-3 ${
                    hiddenInPrint ? 'no-print' : ''
                  } ${!isLast && !hiddenInPrint ? 'print-page-break' : ''}`}
                >
                  <div className="no-print flex w-full items-center justify-between gap-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-[#18221D]">
                      {ticket.station === 'kitchen' ? (
                        <UtensilsCrossed className="h-3.5 w-3.5 text-[#1E4D3B]" aria-hidden="true" />
                      ) : (
                        <Coffee className="h-3.5 w-3.5 text-[#1E4D3B]" aria-hidden="true" />
                      )}
                      <span>
                        Printer {ticket.station === 'kitchen' ? '1' : '2'}: {printerCfg.name}
                      </span>
                    </span>
                    <span className="text-[11px] text-[#56635B]">
                      {ticket.items.length} item
                    </span>
                  </div>

                  {/* Thermal Ticket Paper Preview & Print Surface */}
                  <div
                    data-testid={`production-ticket-${ticket.station}`}
                    className={`print-only-container w-full bg-white p-4 font-mono text-[#111111] shadow-sm border border-[#E2E6DF] print:border-none print:shadow-none print:p-0 ${
                      is80mm
                        ? 'max-w-[320px] thermal-paper-80 text-xs'
                        : 'max-w-[260px] thermal-paper-58 text-[11px]'
                    }`}
                  >
                    <div className="border-b-2 border-dashed border-neutral-800 pb-2.5 mb-2.5 text-center">
                      <p className="text-sm font-extrabold tracking-wide uppercase">
                        {ticket.title}
                      </p>
                      <p className="mt-1 text-lg font-extrabold tracking-wider tabular-nums">
                        ANTRIAN {ticket.queueNumber}
                      </p>
                      <p className="mt-0.5 text-xs font-bold uppercase">
                        {ticket.tableNumber}
                      </p>
                    </div>

                    <div className="space-y-1 border-b border-dashed border-neutral-400 pb-2.5 mb-2.5 text-[11px]">
                      <div className="flex justify-between gap-2">
                        <span>No Antrian</span>
                        <span className="font-bold tabular-nums">{ticket.queueNumber}</span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span>Nomor Meja</span>
                        <span className="font-bold">{ticket.tableNumber}</span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span>Atas Nama</span>
                        <span className="font-bold truncate">{ticket.customerName}</span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span>Jam Pesan</span>
                        <span className="font-bold tabular-nums">
                          {formatClockTimeId(ticket.createdAt)}
                        </span>
                      </div>
                    </div>

                    <div className="space-y-2.5 border-b border-dashed border-neutral-400 pb-3 mb-2">
                      {ticket.items.map((item, idx) => (
                        <div key={`${item.productId}-${idx}`}>
                          <p className="text-sm font-extrabold leading-snug">
                            {item.quantity}x {item.name}
                          </p>
                          <p className="text-[10px] text-neutral-600">Satuan: {item.unit}</p>
                          {item.note && (
                            <p className="mt-0.5 text-xs font-bold">
                              Catatan: {item.note}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>

                    {ticket.orderNote && (
                      <div className="border-b border-dashed border-neutral-400 pb-2 mb-2 text-xs font-bold">
                        CATATAN PESANAN: {ticket.orderNote}
                      </div>
                    )}

                    <p className="text-center text-[10px] text-neutral-600">
                      {settings.storeName} · {printerCfg.name}
                    </p>
                  </div>

                  <div className="no-print flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => handlePrintBrowser(ticket.station)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E6DF] bg-white px-3 py-1.5 text-xs font-medium text-[#18221D] hover:bg-[#EDF0EA] whitespace-nowrap"
                    >
                      <Printer className="h-3.5 w-3.5 text-[#1E4D3B]" aria-hidden="true" />
                      <span>Cetak {ticket.station === 'kitchen' ? 'Dapur' : 'Minuman'}</span>
                    </button>

                    {settings.stationPrinterMode === 'rawbt' ? (
                      <a
                        href={rawBtUri}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#1E4D3B]/30 bg-[#EDF2EE] px-3 py-1.5 text-xs font-semibold text-[#1E4D3B] hover:bg-[#DCE7DF] whitespace-nowrap"
                      >
                        Kirim RawBT
                      </a>
                    ) : (
                      (settings.stationPrinterMode === 'ip_lan' ||
                        settings.stationPrinterMode === 'qz_tray') && (
                        <button
                          type="button"
                          onClick={() => handleDispatchStation(ticket)}
                          disabled={sendingStation === ticket.station}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[#1E4D3B]/30 bg-[#EDF2EE] px-3 py-1.5 text-xs font-semibold text-[#1E4D3B] hover:bg-[#DCE7DF] disabled:opacity-50 whitespace-nowrap"
                        >
                          <span>
                            {sendingStation === ticket.station
                              ? 'Mengirim...'
                              : settings.stationPrinterMode === 'ip_lan'
                                ? 'Kirim via IP LAN'
                                : 'Kirim via QZ Tray'}
                          </span>
                        </button>
                      )
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="no-print flex flex-wrap items-center justify-between gap-3 border-t border-[#E2E6DF] bg-white px-5 py-3.5">
          <div>
            {linkedTransaction && onViewCustomerReceipt && (
              <button
                type="button"
                onClick={() => onViewCustomerReceipt(linkedTransaction)}
                className="inline-flex items-center gap-2 rounded-lg border border-[#E2E6DF] bg-[#FAFBF9] px-3.5 py-2 text-xs font-medium text-[#18221D] hover:bg-[#EDF0EA] whitespace-nowrap"
              >
                <Receipt className="h-4 w-4 text-[#1E4D3B]" aria-hidden="true" />
                <span>Lihat Struk Pelanggan</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[#E2E6DF] px-4 py-2 text-xs font-medium text-[#56635B] hover:bg-[#F6F7F4] whitespace-nowrap"
            >
              Tutup
            </button>
            <button
              type="button"
              onClick={() => handlePrintBrowser('all')}
              className="inline-flex items-center gap-2 rounded-lg bg-[#1E4D3B] px-4 py-2 text-xs font-semibold text-white hover:bg-[#163B2D] whitespace-nowrap"
            >
              <Printer className="h-4 w-4" aria-hidden="true" />
              <span>
                {tickets.length > 1
                  ? 'Cetak Semua Tiket Produksi'
                  : 'Cetak Tiket Produksi'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
