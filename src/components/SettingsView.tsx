import { useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Bluetooth,
  Check,
  Download,
  Printer,
  RotateCcw,
  Upload,
  Usb,
} from 'lucide-react';
import type { PaperWidth, SaleTransaction, StoreSettings } from '../types/pos';
import {
  buildEscPosReceiptBytes,
  connectBluetoothPrinter,
  connectSerialPrinter,
  disconnectThermalPrinter,
  isWebBluetoothSupported,
  isWebSerialSupported,
  sendBytesToPrinter,
  type ThermalPrinterConnection,
} from '../utils/thermalPrinter';
import type { PersistedPosData } from '../utils/storage';

interface SettingsViewProps {
  settings: StoreSettings;
  onSaveSettings: (next: StoreSettings) => void;
  printerConnection: ThermalPrinterConnection | null;
  onSetPrinterConnection: (conn: ThermalPrinterConnection | null) => void;
  allData: PersistedPosData;
  onImportBackup: (rawJson: string) => { ok: boolean; error?: string };
  onClearAllData: () => void;
}

export function SettingsView({
  settings,
  onSaveSettings,
  printerConnection,
  onSetPrinterConnection,
  allData,
  onImportBackup,
  onClearAllData,
}: SettingsViewProps) {
  const [form, setForm] = useState<StoreSettings>(settings);
  const [savedNotice, setSavedNotice] = useState(false);
  const [printerNotice, setPrinterNotice] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [backupNotice, setBackupNotice] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const handleSave = (e: FormEvent) => {
    e.preventDefault();
    onSaveSettings({
      ...form,
      storeName: form.storeName.trim() || 'Kantin Aminatul Jannah',
      taxRatePercent: Math.max(0, Math.min(100, Number(form.taxRatePercent) || 0)),
    });
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2500);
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
      const res = onImportBackup(text);
      if (res.ok) {
        setBackupNotice({ type: 'success', message: 'Data cadangan berhasil dipulihkan.' });
      } else {
        setBackupNotice({ type: 'error', message: res.error || 'Gagal mengimpor cadangan.' });
      }
    } catch {
      setBackupNotice({ type: 'error', message: 'File JSON tidak dapat dibaca.' });
    }
    e.target.value = '';
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      {/* Mountain Eatery Profile Card */}
      <div className="overflow-hidden rounded-xl border border-[#E2E6DF] bg-white">
        <div className="relative h-36 w-full bg-[#182820]">
          <img
            src="/src/assets/images/mountain_kantin_hero_1795724225332.jpg"
            alt="Kantin Aminatul Jannah"
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#13211A]/85 via-[#13211A]/35 to-transparent" />
          <div className="absolute bottom-4 left-5 right-5 text-white">
            <h2 className="font-display text-lg font-semibold">{form.storeName}</h2>
            <p className="text-xs text-[#C7D9CE]">{form.tagline}</p>
          </div>
        </div>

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
            Cadangan &amp; Penyimpanan Lokal (localStorage)
          </h3>
          <p className="mt-1 text-xs text-[#56635B]">
            Seluruh data produk, stok, transaksi, dan belanja tersimpan lokal di browser perangkat
            ini. Lakukan ekspor cadangan secara berkala.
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
              <span>Pulihkan Cadangan (.json)</span>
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
                onClick={() => {
                  onClearAllData();
                  setConfirmClear(false);
                  setBackupNotice({ type: 'success', message: 'Seluruh data lokal telah dikosongkan.' });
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
