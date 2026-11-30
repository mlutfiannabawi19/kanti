import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Bluetooth,
  Check,
  Coffee,
  Download,
  ImagePlus,
  Landmark,
  Printer,
  QrCode,
  RotateCcw,
  Trash2,
  Upload,
  Usb,
  UtensilsCrossed,
} from 'lucide-react';
import type {
  PaperWidth,
  SaleTransaction,
  StationPrinterMode,
  StoreSettings,
} from '../types/pos';
import { compressBannerImage, compressQrisImage } from '../utils/imageCompression';
import { clampPaymentTimeoutMinutes, DEFAULT_BANNER_URL } from '../utils/posCalculations';
import {
  buildEscPosReceiptBytes,
  connectBluetoothPrinter,
  connectSerialPrinter,
  disconnectThermalPrinter,
  dispatchStationTicket,
  isWebBluetoothSupported,
  isWebSerialSupported,
  sendBytesToPrinter,
  type ProductionTicketData,
  type ProductionTicketStation,
  type ThermalPrinterConnection,
} from '../utils/thermalPrinter';
import type { PersistedPosData } from '../utils/storage';

interface SettingsViewProps {
  settings: StoreSettings;
  onSaveSettings: (next: StoreSettings) => Promise<void> | void;
  printerConnection: ThermalPrinterConnection | null;
  onSetPrinterConnection: (conn: ThermalPrinterConnection | null) => void;
  onTestProductionTicket?: (ticket: ProductionTicketData) => void;
  allData: PersistedPosData;
  onImportBackup: (rawJson: string) => Promise<{ ok: boolean; error?: string }> | { ok: boolean; error?: string };
  onClearAllData: () => Promise<void> | void;
}

export function SettingsView({
  settings,
  onSaveSettings,
  printerConnection,
  onSetPrinterConnection,
  onTestProductionTicket,
  allData,
  onImportBackup,
  onClearAllData,
}: SettingsViewProps) {
  const [form, setForm] = useState<StoreSettings>(settings);
  const [savedNotice, setSavedNotice] = useState(false);
  const [bannerNotice, setBannerNotice] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [qrisNotice, setQrisNotice] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [compressingBanner, setCompressingBanner] = useState(false);
  const [compressingQris, setCompressingQris] = useState(false);
  const [printerNotice, setPrinterNotice] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [stationNotice, setStationNotice] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [backupNotice, setBackupNotice] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    const cleanPin = (form.cashierPin || '1234').trim() || '1234';
    const nextSettings: StoreSettings = {
      ...form,
      storeName: form.storeName.trim() || 'Kantin Aminatul Jannah',
      taxRatePercent: Math.max(0, Math.min(100, Number(form.taxRatePercent) || 0)),
      paymentTimeoutMinutes: clampPaymentTimeoutMinutes(form.paymentTimeoutMinutes),
      cashierPin: cleanPin,
    };
    await onSaveSettings(nextSettings);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2500);
  };

  const handleBannerUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBannerNotice(null);
    setCompressingBanner(true);
    try {
      const compressedDataUrl = await compressBannerImage(file);
      const nextSettings: StoreSettings = {
        ...form,
        bannerDataUrl: compressedDataUrl,
      };
      setForm(nextSettings);
      await onSaveSettings(nextSettings);
      setBannerNotice({
        type: 'success',
        message: 'Foto banner dikompres (maks 800px) & disinkronkan ke semua perangkat.',
      });
    } catch (err) {
      setBannerNotice({
        type: 'error',
        message: err instanceof Error ? err.message : 'Gagal mengunggah foto banner.',
      });
    } finally {
      setCompressingBanner(false);
      e.target.value = '';
    }
  };

  const handleResetBanner = async () => {
    setBannerNotice(null);
    const nextSettings: StoreSettings = {
      ...form,
      bannerDataUrl: '',
    };
    setForm(nextSettings);
    await onSaveSettings(nextSettings);
    setBannerNotice({
      type: 'success',
      message: 'Foto banner dikembalikan ke banner bawaan.',
    });
  };

  const handleQrisUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setQrisNotice(null);
    setCompressingQris(true);
    try {
      const compressedQris = await compressQrisImage(file);
      const nextSettings: StoreSettings = {
        ...form,
        qrisImageDataUrl: compressedQris,
      };
      setForm(nextSettings);
      await onSaveSettings(nextSettings);
      setQrisNotice({
        type: 'success',
        message: 'Gambar QRIS berhasil diunggah & disinkronkan ke etalase pelanggan.',
      });
    } catch (err) {
      setQrisNotice({
        type: 'error',
        message: err instanceof Error ? err.message : 'Gagal mengunggah gambar QRIS.',
      });
    } finally {
      setCompressingQris(false);
      e.target.value = '';
    }
  };

  const handleRemoveQris = async () => {
    setQrisNotice(null);
    const nextSettings: StoreSettings = {
      ...form,
      qrisImageDataUrl: '',
    };
    setForm(nextSettings);
    await onSaveSettings(nextSettings);
    setQrisNotice({
      type: 'success',
      message: 'Gambar QRIS dihapus dari etalase pelanggan.',
    });
  };

  const handleTestStationPrinter = async (station: ProductionTicketStation) => {
    setStationNotice(null);
    const sampleTicket: ProductionTicketData =
      station === 'kitchen'
        ? {
            station: 'kitchen',
            title: 'TIKET DAPUR - MAKANAN',
            queueNumber: 'A-001',
            tableNumber: 'Meja Uji',
            customerName: 'Uji Dapur',
            createdAt: new Date().toISOString(),
            orderNote: 'Tes printer dapur makanan',
            items: [
              {
                productId: 'test-food',
                sku: 'TEST-MKN',
                name: 'Mie Goreng Pegunungan (Uji)',
                category: 'Makanan',
                price: 0,
                costPrice: 0,
                unit: 'Porsi',
                quantity: 1,
              },
            ],
          }
        : {
            station: 'drink',
            title: 'TIKET BAR - MINUMAN',
            queueNumber: 'A-001',
            tableNumber: 'Meja Uji',
            customerName: 'Uji Barista',
            createdAt: new Date().toISOString(),
            orderNote: 'Tes printer station minuman',
            items: [
              {
                productId: 'test-drink',
                sku: 'TEST-MNM',
                name: 'Es Teh Pegunungan (Uji)',
                category: 'Minuman',
                price: 0,
                costPrice: 0,
                unit: 'Gelas',
                quantity: 1,
              },
            ],
          };

    await onSaveSettings(form);
    if (form.stationPrinterMode === 'browser' && onTestProductionTicket) {
      onTestProductionTicket(sampleTicket);
      return;
    }

    const result = await dispatchStationTicket(sampleTicket, form, printerConnection);
    setStationNotice({
      type: result.ok ? 'success' : 'error',
      message: result.message,
    });
    if (onTestProductionTicket) {
      onTestProductionTicket(sampleTicket);
    }
  };

  const handleConnectSerial = async () => {
    setPrinterNotice(null);
    try {
      const conn = await connectSerialPrinter(9600);
      onSetPrinterConnection(conn);
      setPrinterNotice({
        type: 'success',
        message: `Berhasil terhubung ke ${conn.label}.`,
      });
    } catch (err) {
      setPrinterNotice({
        type: 'error',
        message: err instanceof Error ? err.message : 'Gagal menghubungkan printer USB/Serial.',
      });
    }
  };

  const handleConnectBluetooth = async () => {
    setPrinterNotice(null);
    try {
      const conn = await connectBluetoothPrinter();
      onSetPrinterConnection(conn);
      setPrinterNotice({
        type: 'success',
        message: `Berhasil terhubung ke ${conn.label}.`,
      });
    } catch (err) {
      setPrinterNotice({
        type: 'error',
        message: err instanceof Error ? err.message : 'Gagal menghubungkan printer Bluetooth.',
      });
    }
  };

  const handleDisconnectPrinter = async () => {
    await disconnectThermalPrinter(printerConnection);
    onSetPrinterConnection(null);
    setPrinterNotice({ type: 'success', message: 'Koneksi printer diputus.' });
  };

  const handleTestThermalPrint = async () => {
    if (!printerConnection) return;
    setPrinterNotice(null);
    const sampleTx: SaleTransaction = {
      id: 'test',
      invoiceNumber: 'TEST-PRINT-001',
      items: [
        {
          productId: 'test',
          sku: 'TEST-01',
          name: 'Uji Cetak Thermal',
          price: 15000,
          costPrice: 0,
          unit: 'Porsi',
          quantity: 1,
        },
      ],
      subtotal: 15000,
      discount: 0,
      taxRate: 0,
      taxAmount: 0,
      total: 15000,
      paidAmount: 20000,
      changeAmount: 5000,
      paymentMethod: 'Tunai',
      customerOrTable: 'Meja Uji',
      cashierName: form.cashierDefault || 'Admin',
      createdAt: new Date().toISOString(),
      status: 'completed',
    };
    try {
      const bytes = buildEscPosReceiptBytes(sampleTx, form);
      await sendBytesToPrinter(printerConnection, bytes);
      setPrinterNotice({ type: 'success', message: 'Struk uji berhasil dikirim ke printer.' });
    } catch (err) {
      setPrinterNotice({
        type: 'error',
        message: err instanceof Error ? err.message : 'Gagal melakukan uji cetak.',
      });
    }
  };

  const handleExportJson = () => {
    const json = JSON.stringify(allData, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Cadangan_Kantin_Aminatul_Jannah_${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleImportJson = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBackupNotice(null);
    try {
      const text = await file.text();
      const res = await onImportBackup(text);
      if (res.ok) {
        setBackupNotice({ type: 'success', message: 'Data cadangan berhasil dipulihkan ke Firestore.' });
      } else {
        setBackupNotice({ type: 'error', message: res.error || 'Gagal mengimpor cadangan.' });
      }
    } catch {
      setBackupNotice({ type: 'error', message: 'File JSON tidak dapat dibaca.' });
    }
    e.target.value = '';
  };

  const activeBannerUrl = form.bannerDataUrl || DEFAULT_BANNER_URL;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      {/* Mountain Eatery Profile & Banner Card */}
      <div className="overflow-hidden rounded-xl border border-[#E2E6DF] bg-white">
        <div className="relative h-44 sm:h-48 w-full bg-[#182820]">
          <img
            src={activeBannerUrl}
            alt={form.storeName}
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#13211A]/90 via-[#13211A]/40 to-transparent" />
          <div className="absolute bottom-4 left-5 right-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between text-white">
            <div className="min-w-0">
              <h2 className="font-display text-lg font-semibold truncate">{form.storeName}</h2>
              <p className="text-xs text-[#C7D9CE] truncate">{form.tagline}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-white/95 px-3 py-1.5 text-xs font-semibold text-[#18221D] hover:bg-white transition-colors whitespace-nowrap">
                <ImagePlus className="h-3.5 w-3.5 text-[#1E4D3B]" aria-hidden="true" />
                <span>{compressingBanner ? 'Mengompres...' : 'Ganti Foto Banner'}</span>
                <input
                  type="file"
                  accept="image/*"
                  disabled={compressingBanner}
                  onChange={handleBannerUpload}
                  aria-label="Unggah foto banner baru"
                  className="sr-only"
                />
              </label>
              {form.bannerDataUrl && (
                <button
                  type="button"
                  onClick={handleResetBanner}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/30 bg-[#182820]/80 px-3 py-1.5 text-xs font-medium text-white hover:bg-[#182820] whitespace-nowrap"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Reset Bawaan</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {bannerNotice && (
          <div
            role="status"
            className={`mx-5 mt-4 rounded-lg border px-3.5 py-2.5 text-xs font-medium sm:mx-6 ${
              bannerNotice.type === 'success'
                ? 'border-[#15803D]/25 bg-[#15803D]/10 text-[#14532D]'
                : 'border-[#B91C1C]/25 bg-[#B91C1C]/10 text-[#7F1D1D]'
            }`}
          >
            {bannerNotice.message}
          </div>
        )}

        <form onSubmit={handleSave} className="p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-semibold text-[#18221D]">
              Identitas Rumah Makan &amp; Format Struk
            </h3>
            {savedNotice && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-[#15803D]">
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                Pengaturan tersimpan
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="set-store-name" className="block text-xs font-medium text-[#18221D] mb-1">
                Nama Rumah Makan (Header Struk)
              </label>
              <input
                id="set-store-name"
                type="text"
                value={form.storeName}
                onChange={(e) => setForm((f) => ({ ...f, storeName: e.target.value }))}
                className="w-full rounded-lg border border-[#E2E6DF] px-3 py-2 text-sm focus:border-[#1E4D3B] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="set-tagline" className="block text-xs font-medium text-[#18221D] mb-1">
                Subjudul / Slogan
              </label>
              <input
                id="set-tagline"
                type="text"
                value={form.tagline}
                onChange={(e) => setForm((f) => ({ ...f, tagline: e.target.value }))}
                className="w-full rounded-lg border border-[#E2E6DF] px-3 py-2 text-sm focus:border-[#1E4D3B] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="set-address" className="block text-xs font-medium text-[#18221D] mb-1">
                Alamat Lengkap
              </label>
              <input
                id="set-address"
                type="text"
                value={form.address}
                onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))}
                className="w-full rounded-lg border border-[#E2E6DF] px-3 py-2 text-sm focus:border-[#1E4D3B] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="set-phone" className="block text-xs font-medium text-[#18221D] mb-1">
                Nomor Telepon / WhatsApp
              </label>
              <input
                id="set-phone"
                type="text"
                value={form.phone}
                onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                placeholder="08xx-xxxx-xxxx"
                className="w-full rounded-lg border border-[#E2E6DF] px-3 py-2 text-sm focus:border-[#1E4D3B] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="set-cashier" className="block text-xs font-medium text-[#18221D] mb-1">
                Nama Kasir Default
              </label>
              <input
                id="set-cashier"
                type="text"
                value={form.cashierDefault}
                onChange={(e) => setForm((f) => ({ ...f, cashierDefault: e.target.value }))}
                className="w-full rounded-lg border border-[#E2E6DF] px-3 py-2 text-sm focus:border-[#1E4D3B] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="set-tax" className="block text-xs font-medium text-[#18221D] mb-1">
                  Pajak / PB1 (%)
                </label>
                <input
                  id="set-tax"
                  type="number"
                  min={0}
                  max={100}
                  value={form.taxRatePercent}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, taxRatePercent: Number(e.target.value) || 0 }))
                  }
                  className="w-full rounded-lg border border-[#E2E6DF] px-3 py-2 font-mono text-sm tabular-nums focus:border-[#1E4D3B] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="set-paper" className="block text-xs font-medium text-[#18221D] mb-1">
                  Lebar Kertas Thermal
                </label>
                <select
                  id="set-paper"
                  value={form.paperWidth}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, paperWidth: e.target.value as PaperWidth }))
                  }
                  className="w-full rounded-lg border border-[#E2E6DF] bg-white px-3 py-2 text-sm focus:border-[#1E4D3B] focus:outline-none"
                >
                  <option value="58mm">58 mm</option>
                  <option value="80mm">80 mm</option>
                </select>
              </div>
            </div>
          </div>

          <div>
            <label htmlFor="set-footer" className="block text-xs font-medium text-[#18221D] mb-1">
              Pesan Penutup (Footer Struk)
            </label>
            <input
              id="set-footer"
              type="text"
              value={form.receiptFooter}
              onChange={(e) => setForm((f) => ({ ...f, receiptFooter: e.target.value }))}
              className="w-full rounded-lg border border-[#E2E6DF] px-3 py-2 text-sm focus:border-[#1E4D3B] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 items-center">
            <div>
              <label htmlFor="set-cashier-pin" className="block text-xs font-medium text-[#18221D] mb-1">
                PIN Akses Mode Kasir / Admin (Default: 1234)
              </label>
              <input
                id="set-cashier-pin"
                type="text"
                inputMode="numeric"
                minLength={4}
                maxLength={12}
                value={form.cashierPin || '1234'}
                onChange={(e) => setForm((f) => ({ ...f, cashierPin: e.target.value }))}
                placeholder="1234"
                className="w-full rounded-lg border border-[#E2E6DF] px-3 py-2 font-mono text-sm tracking-wider focus:border-[#1E4D3B] focus:outline-none"
              />
            </div>
          </div>

          <label className="flex items-center gap-2.5 text-xs font-medium text-[#18221D]">
            <input
              type="checkbox"
              checked={form.autoOpenReceipt}
              onChange={(e) => setForm((f) => ({ ...f, autoOpenReceipt: e.target.checked }))}
              className="h-4 w-4 rounded border-[#E2E6DF] accent-[#1E4D3B]"
            />
            <span>Otomatis tampilkan pratinjau cetak struk setelah transaksi selesai</span>
          </label>

          <div className="flex justify-end border-t border-[#E2E6DF] pt-4">
            <button
              type="submit"
              className="rounded-lg bg-[#1E4D3B] px-5 py-2 text-xs font-semibold text-white hover:bg-[#163B2D]"
            >
              Simpan Pengaturan
            </button>
          </div>
        </form>
      </div>

      {/* Customer Payment Settings: QRIS Image & Bank Account */}
      <form onSubmit={handleSave} className="rounded-xl border border-[#E2E6DF] bg-white p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-sm font-semibold text-[#18221D]">
              Pembayaran Pelanggan (QRIS &amp; Rekening Transfer)
            </h3>
            <p className="mt-1 text-xs text-[#56635B]">
              Ditampilkan kepada pelanggan saat checkout mandiri (Self-Order QR Meja).
            </p>
          </div>
        </div>

        {qrisNotice && (
          <div
            role="status"
            className={`rounded-lg border px-3.5 py-2.5 text-xs font-medium ${
              qrisNotice.type === 'success'
                ? 'border-[#15803D]/25 bg-[#15803D]/10 text-[#14532D]'
                : 'border-[#B91C1C]/25 bg-[#B91C1C]/10 text-[#7F1D1D]'
            }`}
          >
            {qrisNotice.message}
          </div>
        )}

        <div className="grid grid-cols-1 gap-5 md:grid-cols-12 items-start">
          <div className="md:col-span-5 rounded-xl border border-[#E2E6DF] bg-[#FAFBF9] p-4 space-y-3 text-center">
            <p className="text-xs font-semibold text-[#18221D]">Gambar QRIS Kantin</p>
            {form.qrisImageDataUrl ? (
              <img
                src={form.qrisImageDataUrl}
                alt="QRIS Kantin Aminatul Jannah"
                referrerPolicy="no-referrer"
                className="mx-auto max-h-48 w-auto rounded-lg border border-[#E2E6DF] bg-white p-1.5 object-contain"
              />
            ) : (
              <div className="flex h-36 flex-col items-center justify-center rounded-lg border border-dashed border-[#D5DCD2] bg-white text-xs text-[#56635B] px-3">
                <QrCode className="h-7 w-7 text-[#8A978E] mb-1.5" aria-hidden="true" />
                <span>Belum ada gambar QRIS diunggah</span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-center gap-2">
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#1E4D3B] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#163B2D] whitespace-nowrap">
                <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{compressingQris ? 'Memproses...' : 'Unggah Gambar QRIS'}</span>
                <input
                  type="file"
                  accept="image/*"
                  disabled={compressingQris}
                  onChange={handleQrisUpload}
                  aria-label="Unggah gambar QRIS kantin"
                  className="sr-only"
                />
              </label>

              {form.qrisImageDataUrl && (
                <button
                  type="button"
                  onClick={handleRemoveQris}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#B91C1C]/30 bg-white px-3 py-2 text-xs font-medium text-[#B91C1C] hover:bg-[#FEE2E2] whitespace-nowrap"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Hapus QRIS</span>
                </button>
              )}
            </div>
          </div>

          <div className="md:col-span-7 space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#18221D]">
              <Landmark className="h-4 w-4 text-[#1E4D3B]" aria-hidden="true" />
              <span>Informasi Rekening Transfer Bank</span>
            </div>

            <div>
              <label htmlFor="set-bank-name" className="block text-xs font-medium text-[#18221D] mb-1">
                Nama Bank
              </label>
              <input
                id="set-bank-name"
                type="text"
                value={form.bankName}
                onChange={(e) => setForm((f) => ({ ...f, bankName: e.target.value }))}
                placeholder="Contoh: Bank BRI / BCA / Mandiri"
                className="w-full rounded-lg border border-[#E2E6DF] px-3 py-2 text-sm focus:border-[#1E4D3B] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="set-bank-account" className="block text-xs font-medium text-[#18221D] mb-1">
                Nomor Rekening
              </label>
              <input
                id="set-bank-account"
                type="text"
                value={form.bankAccountNumber}
                onChange={(e) => setForm((f) => ({ ...f, bankAccountNumber: e.target.value }))}
                placeholder="Contoh: 1234-01-009876-50-1"
                className="w-full rounded-lg border border-[#E2E6DF] px-3 py-2 font-mono text-sm tabular-nums focus:border-[#1E4D3B] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="set-bank-holder" className="block text-xs font-medium text-[#18221D] mb-1">
                Atas Nama Rekening
              </label>
              <input
                id="set-bank-holder"
                type="text"
                value={form.bankAccountHolder}
                onChange={(e) => setForm((f) => ({ ...f, bankAccountHolder: e.target.value }))}
                placeholder="Contoh: Kantin Aminatul Jannah"
                className="w-full rounded-lg border border-[#E2E6DF] px-3 py-2 text-sm focus:border-[#1E4D3B] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="set-payment-timeout"
                className="block text-xs font-medium text-[#18221D] mb-1"
              >
                Batas Waktu Pembayaran QRIS &amp; Transfer (Menit)
              </label>
              <div className="flex items-center gap-3">
                <input
                  id="set-payment-timeout"
                  type="number"
                  min={1}
                  max={60}
                  value={form.paymentTimeoutMinutes ?? 5}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      paymentTimeoutMinutes: Math.max(1, Math.min(60, Number(e.target.value) || 1)),
                    }))
                  }
                  className="w-28 rounded-lg border border-[#E2E6DF] px-3 py-2 font-mono text-sm tabular-nums focus:border-[#1E4D3B] focus:outline-none"
                />
                <span className="text-xs text-[#56635B]">
                  Menit (default 5 menit, rentang 1–60 menit)
                </span>
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="submit"
                className="rounded-lg bg-[#1E4D3B] px-5 py-2 text-xs font-semibold text-white hover:bg-[#163B2D]"
              >
                Simpan Info Pembayaran
              </button>
            </div>
          </div>
        </div>
      </form>

      {/* Dual Thermal Printer Stations: Dapur Makanan & Station Minuman */}
      <form onSubmit={handleSave} className="rounded-xl border border-[#E2E6DF] bg-white p-5 sm:p-6 space-y-4">
        <div>
          <h3 className="font-display text-sm font-semibold text-[#18221D]">
            Pengaturan 2 Printer Thermal Produksi (Dapur &amp; Minuman)
          </h3>
          <p className="mt-1 text-xs text-[#56635B] leading-relaxed">
            Item pesanan otomatis dipisahkan: <strong>Makanan / Paket / Camilan</strong> dicetak ke
            Printer 1 (Dapur), sedangkan <strong>Minuman</strong> dicetak ke Printer 2 (Station
            Minuman).
          </p>
        </div>

        {stationNotice && (
          <div
            role="status"
            className={`rounded-lg border px-3.5 py-2.5 text-xs font-medium ${
              stationNotice.type === 'success'
                ? 'border-[#15803D]/25 bg-[#15803D]/10 text-[#14532D]'
                : 'border-[#B91C1C]/25 bg-[#B91C1C]/10 text-[#7F1D1D]'
            }`}
          >
            {stationNotice.message}
          </div>
        )}

        <div>
          <label htmlFor="set-station-mode" className="block text-xs font-medium text-[#18221D] mb-1">
            Mode Pengiriman Cetak Dapur &amp; Minuman
          </label>
          <select
            id="set-station-mode"
            value={form.stationPrinterMode}
            onChange={(e) =>
              setForm((f) => ({
                ...f,
                stationPrinterMode: e.target.value as StationPrinterMode,
              }))
            }
            className="w-full sm:max-w-md rounded-lg border border-[#E2E6DF] bg-white px-3 py-2 text-sm focus:border-[#1E4D3B] focus:outline-none"
          >
            <option value="browser">Cetak Browser 58mm/80mm (Pratinjau &amp; Dialog Print)</option>
            <option value="ip_lan">IP Printer LAN / Wi-Fi (ESC/POS Relay)</option>
            <option value="qz_tray">QZ Tray Lokal (Desktop Multi-Printer)</option>
            <option value="rawbt">RawBT Android ESC/POS</option>
          </select>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {/* Printer 1: Kitchen Food */}
          <div className="rounded-xl border border-[#E2E6DF] bg-[#FAFBF9] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1E4D3B]">
                <UtensilsCrossed className="h-4 w-4" aria-hidden="true" />
                <span>Printer 1 — Dapur Makanan</span>
              </span>
              <label className="inline-flex items-center gap-1.5 text-xs font-medium text-[#18221D]">
                <input
                  type="checkbox"
                  checked={form.kitchenPrinter.enabled}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      kitchenPrinter: { ...f.kitchenPrinter, enabled: e.target.checked },
                    }))
                  }
                  className="h-4 w-4 rounded border-[#E2E6DF] accent-[#1E4D3B]"
                />
                <span>Aktif</span>
              </label>
            </div>

            <div>
              <label htmlFor="set-kitchen-name" className="block text-xs font-medium text-[#18221D] mb-1">
                Nama / Alias Printer Dapur (atau Nama di QZ Tray)
              </label>
              <input
                id="set-kitchen-name"
                type="text"
                value={form.kitchenPrinter.name}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    kitchenPrinter: { ...f.kitchenPrinter, name: e.target.value },
                  }))
                }
                placeholder="Printer Dapur Makanan"
                className="w-full rounded-lg border border-[#E2E6DF] bg-white px-3 py-2 text-sm focus:border-[#1E4D3B] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-2">
                <label htmlFor="set-kitchen-ip" className="block text-xs font-medium text-[#18221D] mb-1">
                  IP Printer LAN / Wi-Fi
                </label>
                <input
                  id="set-kitchen-ip"
                  type="text"
                  value={form.kitchenPrinter.ipAddress}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      kitchenPrinter: { ...f.kitchenPrinter, ipAddress: e.target.value },
                    }))
                  }
                  placeholder="192.168.1.101"
                  className="w-full rounded-lg border border-[#E2E6DF] bg-white px-3 py-2 font-mono text-xs tabular-nums focus:border-[#1E4D3B] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="set-kitchen-port" className="block text-xs font-medium text-[#18221D] mb-1">
                  Port
                </label>
                <input
                  id="set-kitchen-port"
                  type="number"
                  min={1}
                  max={65535}
                  value={form.kitchenPrinter.port}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      kitchenPrinter: {
                        ...f.kitchenPrinter,
                        port: Number(e.target.value) || 9100,
                      },
                    }))
                  }
                  className="w-full rounded-lg border border-[#E2E6DF] bg-white px-3 py-2 font-mono text-xs tabular-nums focus:border-[#1E4D3B] focus:outline-none"
                />
              </div>
            </div>

            <button
              type="button"
              onClick={() => handleTestStationPrinter('kitchen')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E6DF] bg-white px-3 py-1.5 text-xs font-medium text-[#18221D] hover:bg-[#EDF0EA]"
            >
              <Printer className="h-3.5 w-3.5 text-[#1E4D3B]" aria-hidden="true" />
              <span>Uji Tiket Dapur Makanan</span>
            </button>
          </div>

          {/* Printer 2: Drink Station */}
          <div className="rounded-xl border border-[#E2E6DF] bg-[#FAFBF9] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1E4D3B]">
                <Coffee className="h-4 w-4" aria-hidden="true" />
                <span>Printer 2 — Station Minuman</span>
              </span>
              <label className="inline-flex items-center gap-1.5 text-xs font-medium text-[#18221D]">
                <input
                  type="checkbox"
                  checked={form.drinkPrinter.enabled}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      drinkPrinter: { ...f.drinkPrinter, enabled: e.target.checked },
                    }))
                  }
                  className="h-4 w-4 rounded border-[#E2E6DF] accent-[#1E4D3B]"
                />
                <span>Aktif</span>
              </label>
            </div>

            <div>
              <label htmlFor="set-drink-name" className="block text-xs font-medium text-[#18221D] mb-1">
                Nama / Alias Printer Minuman (atau Nama di QZ Tray)
              </label>
              <input
                id="set-drink-name"
                type="text"
                value={form.drinkPrinter.name}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    drinkPrinter: { ...f.drinkPrinter, name: e.target.value },
                  }))
                }
                placeholder="Printer Station Minuman"
                className="w-full rounded-lg border border-[#E2E6DF] bg-white px-3 py-2 text-sm focus:border-[#1E4D3B] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-2">
                <label htmlFor="set-drink-ip" className="block text-xs font-medium text-[#18221D] mb-1">
                  IP Printer LAN / Wi-Fi
                </label>
                <input
                  id="set-drink-ip"
                  type="text"
                  value={form.drinkPrinter.ipAddress}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      drinkPrinter: { ...f.drinkPrinter, ipAddress: e.target.value },
                    }))
                  }
                  placeholder="192.168.1.102"
                  className="w-full rounded-lg border border-[#E2E6DF] bg-white px-3 py-2 font-mono text-xs tabular-nums focus:border-[#1E4D3B] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="set-drink-port" className="block text-xs font-medium text-[#18221D] mb-1">
                  Port
                </label>
                <input
                  id="set-drink-port"
                  type="number"
                  min={1}
                  max={65535}
                  value={form.drinkPrinter.port}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      drinkPrinter: {
                        ...f.drinkPrinter,
                        port: Number(e.target.value) || 9100,
                      },
                    }))
                  }
                  className="w-full rounded-lg border border-[#E2E6DF] bg-white px-3 py-2 font-mono text-xs tabular-nums focus:border-[#1E4D3B] focus:outline-none"
                />
              </div>
            </div>

            <button
              type="button"
              onClick={() => handleTestStationPrinter('drink')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E6DF] bg-white px-3 py-1.5 text-xs font-medium text-[#18221D] hover:bg-[#EDF0EA]"
            >
              <Printer className="h-3.5 w-3.5 text-[#1E4D3B]" aria-hidden="true" />
              <span>Uji Tiket Station Minuman</span>
            </button>
          </div>
        </div>

        <div className="flex justify-end border-t border-[#E2E6DF] pt-3">
          <button
            type="submit"
            className="rounded-lg bg-[#1E4D3B] px-5 py-2 text-xs font-semibold text-white hover:bg-[#163B2D]"
          >
            Simpan Pengaturan Printer
          </button>
        </div>
      </form>

      {/* Thermal Printer Hardware Integration */}
      <div className="rounded-xl border border-[#E2E6DF] bg-white p-5 sm:p-6 space-y-4">
        <div>
          <h3 className="font-display text-sm font-semibold text-[#18221D]">
            Integrasi Printer Thermal Langsung (ESC/POS)
          </h3>
          <p className="mt-1 text-xs text-[#56635B] leading-relaxed">
            Hubungkan printer kasir thermal 58mm atau 80mm melalui kabel USB/Serial atau Bluetooth
            untuk cetak instan tanpa dialog, atau gunakan tombol cetak browser bawaan dari jendela
            struk.
          </p>
        </div>

        {printerNotice && (
          <div
            role="status"
            className={`rounded-lg border px-3.5 py-2.5 text-xs font-medium ${
              printerNotice.type === 'success'
                ? 'border-[#15803D]/25 bg-[#15803D]/10 text-[#14532D]'
                : 'border-[#B91C1C]/25 bg-[#B91C1C]/10 text-[#7F1D1D]'
            }`}
          >
            {printerNotice.message}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleConnectSerial}
            disabled={!isWebSerialSupported()}
            className="inline-flex items-center gap-2 rounded-lg border border-[#E2E6DF] bg-[#FAFBF9] px-4 py-2 text-xs font-medium text-[#18221D] hover:bg-[#EDF0EA] disabled:opacity-50"
          >
            <Usb className="h-4 w-4 text-[#1E4D3B]" aria-hidden="true" />
            <span>Hubungkan Printer USB / Serial</span>
          </button>

          <button
            type="button"
            onClick={handleConnectBluetooth}
            disabled={!isWebBluetoothSupported()}
            className="inline-flex items-center gap-2 rounded-lg border border-[#E2E6DF] bg-[#FAFBF9] px-4 py-2 text-xs font-medium text-[#18221D] hover:bg-[#EDF0EA] disabled:opacity-50"
          >
            <Bluetooth className="h-4 w-4 text-[#1E4D3B]" aria-hidden="true" />
            <span>Hubungkan Printer Bluetooth</span>
          </button>

          {printerConnection && (
            <>
              <button
                type="button"
                onClick={handleTestThermalPrint}
                className="inline-flex items-center gap-2 rounded-lg bg-[#1E4D3B] px-4 py-2 text-xs font-semibold text-white hover:bg-[#163B2D]"
              >
                <Printer className="h-4 w-4" aria-hidden="true" />
                <span>Test Print Struk</span>
              </button>
              <button
                type="button"
                onClick={handleDisconnectPrinter}
                className="rounded-lg border border-[#B91C1C]/30 px-3.5 py-2 text-xs font-medium text-[#B91C1C] hover:bg-[#FEE2E2]"
              >
                Putuskan Koneksi
              </button>
            </>
          )}
        </div>

        <p className="text-[11px] text-[#56635B]">
          Status saat ini:{' '}
          <span className="font-medium text-[#18221D]">
            {printerConnection ? printerConnection.label : 'Belum terhubung (Menggunakan Cetak Browser)'}
          </span>
        </p>
      </div>

      {/* Backup & Reset */}
      <div className="rounded-xl border border-[#E2E6DF] bg-white p-5 sm:p-6 space-y-4">
        <div>
          <h3 className="font-display text-sm font-semibold text-[#18221D]">
            Sinkronisasi Cloud Firestore &amp; Cadangan Data
          </h3>
          <p className="mt-1 text-xs text-[#56635B]">
            Seluruh data menu, foto, stok, banner, pesanan pelanggan, transaksi, dan pengeluaran
            tersinkronisasi otomatis secara real-time melalui Firebase Firestore di semua perangkat.
          </p>
        </div>

        {backupNotice && (
          <div
            role="status"
            className={`rounded-lg border px-3.5 py-2.5 text-xs font-medium ${
              backupNotice.type === 'success'
                ? 'border-[#15803D]/25 bg-[#15803D]/10 text-[#14532D]'
                : 'border-[#B91C1C]/25 bg-[#B91C1C]/10 text-[#7F1D1D]'
            }`}
          >
            {backupNotice.message}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleExportJson}
              className="inline-flex items-center gap-2 rounded-lg border border-[#E2E6DF] bg-white px-4 py-2 text-xs font-medium text-[#18221D] hover:bg-[#F2F4F0]"
            >
              <Download className="h-4 w-4 text-[#1E4D3B]" aria-hidden="true" />
              <span>Ekspor Cadangan (.json)</span>
            </button>

            <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-[#E2E6DF] bg-white px-4 py-2 text-xs font-medium text-[#18221D] hover:bg-[#F2F4F0]">
              <Upload className="h-4 w-4 text-[#1E4D3B]" aria-hidden="true" />
              <span>Impor ke Firestore (.json)</span>
              <input
                type="file"
                accept=".json,application/json"
                onChange={handleImportJson}
                className="sr-only"
              />
            </label>
          </div>

          {confirmClear ? (
            <div className="inline-flex items-center gap-2">
              <span className="text-xs text-[#B91C1C] font-medium">Yakin hapus semua data?</span>
              <button
                type="button"
                onClick={async () => {
                  await onClearAllData();
                  setConfirmClear(false);
                  setBackupNotice({ type: 'success', message: 'Seluruh data Firestore telah dikosongkan.' });
                }}
                className="rounded-lg bg-[#B91C1C] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#991B1B]"
              >
                Ya, Hapus
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="rounded-lg border border-[#E2E6DF] px-3 py-1.5 text-xs text-[#56635B]"
              >
                Batal
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#B91C1C]/30 px-3.5 py-2 text-xs font-medium text-[#B91C1C] hover:bg-[#FEE2E2]"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Reset Semua Data</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
