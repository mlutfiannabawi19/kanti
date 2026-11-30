import type { CartItem, PaperWidth, Product, SaleTransaction, StoreSettings } from '../types/pos';
import {
  formatClockTimeId,
  formatDateTimeId,
  formatRupiah,
  splitItemsByKitchenStation,
} from './posCalculations';

const ESC = 0x1b;
const GS = 0x1d;

function encodeAsciiText(text: string): number[] {
  const bytes: number[] = [];
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    // Map non-ASCII cleanly to '?' or basic ASCII equivalents
    bytes.push(code >= 32 && code <= 126 ? code : code === 10 ? 10 : 63);
  }
  return bytes;
}

function padLeftRight(left: string, right: string, width: number): string {
  const cleanLeft = left.trim();
  const cleanRight = right.trim();
  const space = width - cleanLeft.length - cleanRight.length;
  if (space >= 1) {
    return `${cleanLeft}${' '.repeat(space)}${cleanRight}`;
  }
  const maxLeft = Math.max(4, width - cleanRight.length - 1);
  return `${cleanLeft.slice(0, maxLeft)} ${cleanRight}`;
}

export function getReceiptColumnWidth(paperWidth: PaperWidth): number {
  return paperWidth === '80mm' ? 48 : 32;
}

export function formatReceiptLines(tx: SaleTransaction, settings: StoreSettings): string[] {
  const cols = getReceiptColumnWidth(settings.paperWidth);
  const divider = '-'.repeat(cols);
  const lines: string[] = [];

  lines.push(divider);
  lines.push(padLeftRight('No', tx.invoiceNumber, cols));
  lines.push(padLeftRight('Waktu', formatDateTimeId(tx.createdAt), cols));
  lines.push(padLeftRight('Kasir', tx.cashierName || settings.cashierDefault || 'Admin', cols));
  if (tx.customerOrTable) {
    lines.push(padLeftRight('Pelanggan', tx.customerOrTable, cols));
  }
  lines.push(divider);

  for (const item of tx.items) {
    const nameLine = item.name.length > cols ? item.name.slice(0, cols) : item.name;
    lines.push(nameLine);
    const leftDetail = `  ${item.quantity} ${item.unit} x ${formatRupiah(item.price)}`;
    const rightTotal = formatRupiah(item.price * item.quantity);
    lines.push(padLeftRight(leftDetail, rightTotal, cols));
    if (item.note) {
      lines.push(`  Catatan: ${item.note}`.slice(0, cols));
    }
  }

  lines.push(divider);
  lines.push(padLeftRight('Subtotal', formatRupiah(tx.subtotal), cols));
  if (tx.discount > 0) {
    lines.push(padLeftRight('Diskon', `-${formatRupiah(tx.discount)}`, cols));
  }
  if (tx.taxAmount > 0) {
    lines.push(padLeftRight(`Pajak (${tx.taxRate}%)`, formatRupiah(tx.taxAmount), cols));
  }
  lines.push(padLeftRight('TOTAL', formatRupiah(tx.total), cols));
  lines.push(padLeftRight(`Bayar (${tx.paymentMethod})`, formatRupiah(tx.paidAmount), cols));
  lines.push(padLeftRight('Kembalian', formatRupiah(tx.changeAmount), cols));
  lines.push(divider);

  return lines;
}

export function buildEscPosReceiptBytes(
  tx: SaleTransaction,
  settings: StoreSettings
): Uint8Array {
  const out: number[] = [];
  const pushText = (s: string) => out.push(...encodeAsciiText(`${s}\n`));

  // Initialize printer: ESC @
  out.push(ESC, 0x40);

  // Center align: ESC a 1
  out.push(ESC, 0x61, 0x01);
  // Double height + bold for store name: ESC E 1, GS ! 0x11
  out.push(ESC, 0x45, 0x01);
  out.push(GS, 0x21, 0x01);
  pushText(settings.storeName || 'Kantin Aminatul Jannah');
  // Normal size & bold off
  out.push(GS, 0x21, 0x00);
  out.push(ESC, 0x45, 0x00);

  if (settings.tagline) pushText(settings.tagline);
  if (settings.address) pushText(settings.address);
  if (settings.phone) pushText(`Telp: ${settings.phone}`);

  // Left align: ESC a 0
  out.push(ESC, 0x61, 0x00);
  const bodyLines = formatReceiptLines(tx, settings);
  for (const line of bodyLines) {
    if (line.startsWith('TOTAL')) {
      out.push(ESC, 0x45, 0x01);
      pushText(line);
      out.push(ESC, 0x45, 0x00);
    } else {
      pushText(line);
    }
  }

  // Center footer
  out.push(ESC, 0x61, 0x01);
  if (settings.receiptFooter) {
    pushText(settings.receiptFooter);
  } else {
    pushText('Terima kasih atas kunjungan Anda');
  }
  pushText('');
  pushText('');
  pushText('');

  // Feed & partial cut: GS V 66 3
  out.push(GS, 0x56, 0x42, 0x03);

  return new Uint8Array(out);
}

export type ProductionTicketStation = 'kitchen' | 'drink';

export interface ProductionTicketData {
  station: ProductionTicketStation;
  title: 'TIKET DAPUR - MAKANAN' | 'TIKET BAR - MINUMAN';
  queueNumber: string;
  tableNumber: string;
  customerName: string;
  createdAt: string;
  orderNote?: string;
  items: CartItem[];
}

export function buildProductionTickets(
  input: {
    queueNumber: string;
    tableNumber: string;
    customerName: string;
    createdAt: string;
    note?: string;
    items: CartItem[];
  },
  products: Product[]
): ProductionTicketData[] {
  const { kitchenItems, drinkItems } = splitItemsByKitchenStation(input.items, products);
  const tickets: ProductionTicketData[] = [];

  if (kitchenItems.length > 0) {
    tickets.push({
      station: 'kitchen',
      title: 'TIKET DAPUR - MAKANAN',
      queueNumber: input.queueNumber,
      tableNumber: input.tableNumber,
      customerName: input.customerName,
      createdAt: input.createdAt,
      orderNote: input.note?.trim() || undefined,
      items: kitchenItems,
    });
  }

  if (drinkItems.length > 0) {
    tickets.push({
      station: 'drink',
      title: 'TIKET BAR - MINUMAN',
      queueNumber: input.queueNumber,
      tableNumber: input.tableNumber,
      customerName: input.customerName,
      createdAt: input.createdAt,
      orderNote: input.note?.trim() || undefined,
      items: drinkItems,
    });
  }

  return tickets;
}

export function formatProductionTicketLines(
  ticket: ProductionTicketData,
  paperWidth: PaperWidth
): string[] {
  const cols = getReceiptColumnWidth(paperWidth);
  const divider = '='.repeat(cols);
  const dashed = '-'.repeat(cols);
  const lines: string[] = [];

  lines.push(divider);
  lines.push(ticket.title);
  lines.push(divider);
  lines.push(padLeftRight('Antrian', ticket.queueNumber, cols));
  lines.push(padLeftRight('Meja', ticket.tableNumber || '-', cols));
  lines.push(padLeftRight('Nama', ticket.customerName || 'Tamu', cols));
  lines.push(padLeftRight('Jam', formatClockTimeId(ticket.createdAt), cols));
  lines.push(dashed);

  for (const item of ticket.items) {
    lines.push(`${item.quantity}x ${item.name} (${item.unit})`);
    if (item.note) {
      lines.push(`   * Catatan: ${item.note}`);
    }
  }

  if (ticket.orderNote) {
    lines.push(dashed);
    lines.push(`Catatan Meja: ${ticket.orderNote}`);
  }
  lines.push(divider);

  return lines;
}

export function buildEscPosProductionTicketBytes(
  ticket: ProductionTicketData,
  paperWidth: PaperWidth
): Uint8Array {
  const cols = getReceiptColumnWidth(paperWidth);
  const divider = '='.repeat(cols);
  const dashed = '-'.repeat(cols);
  const out: number[] = [];
  const pushText = (s: string) => out.push(...encodeAsciiText(`${s}\n`));

  out.push(ESC, 0x40);
  out.push(ESC, 0x61, 0x01);
  out.push(ESC, 0x45, 0x01);
  out.push(GS, 0x21, 0x11);
  pushText(ticket.title);
  out.push(GS, 0x21, 0x00);
  pushText(`ANTRIAN ${ticket.queueNumber} | ${ticket.tableNumber}`);
  out.push(ESC, 0x45, 0x00);

  out.push(ESC, 0x61, 0x00);
  pushText(divider);
  pushText(padLeftRight('Antrian', ticket.queueNumber, cols));
  pushText(padLeftRight('Meja', ticket.tableNumber || '-', cols));
  pushText(padLeftRight('Atas Nama', ticket.customerName || 'Tamu', cols));
  pushText(padLeftRight('Jam Pesan', formatClockTimeId(ticket.createdAt), cols));
  pushText(dashed);

  // Double height for kitchen/bar item lines so chefs/baristas can read effortlessly
  out.push(ESC, 0x45, 0x01);
  out.push(GS, 0x21, 0x01);
  for (const item of ticket.items) {
    pushText(`${item.quantity}x ${item.name}`);
    if (item.note) {
      out.push(GS, 0x21, 0x00);
      pushText(`   Catatan: ${item.note}`);
      out.push(GS, 0x21, 0x01);
    }
  }
  out.push(GS, 0x21, 0x00);
  out.push(ESC, 0x45, 0x00);

  if (ticket.orderNote) {
    pushText(dashed);
    pushText(`CATATAN PESANAN: ${ticket.orderNote}`);
  }
  pushText(divider);
  pushText('');
  pushText('');
  out.push(GS, 0x56, 0x42, 0x03);

  return new Uint8Array(out);
}

export function buildRawBtPrintUri(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  const b64 =
    typeof btoa === 'function'
      ? btoa(binary)
      : Buffer.from(bytes).toString('base64');
  return `rawbt:base64,${b64}`;
}

export interface StationDispatchResult {
  station: ProductionTicketStation;
  ok: boolean;
  channel: string;
  message: string;
  rawBtUri?: string;
}

export async function dispatchStationTicket(
  ticket: ProductionTicketData,
  settings: StoreSettings,
  usbBtFallback?: ThermalPrinterConnection | null
): Promise<StationDispatchResult> {
  const printerCfg = ticket.station === 'kitchen' ? settings.kitchenPrinter : settings.drinkPrinter;
  const bytes = buildEscPosProductionTicketBytes(ticket, settings.paperWidth);
  const rawBtUri = buildRawBtPrintUri(bytes);

  if (!printerCfg.enabled) {
    return {
      station: ticket.station,
      ok: false,
      channel: 'disabled',
      message: `${printerCfg.name} dinonaktifkan di Pengaturan.`,
      rawBtUri,
    };
  }

  if (settings.stationPrinterMode === 'rawbt') {
    return {
      station: ticket.station,
      ok: true,
      channel: 'rawbt',
      message: `Siap dikirim ke RawBT (${printerCfg.name}).`,
      rawBtUri,
    };
  }

  if (settings.stationPrinterMode === 'qz_tray') {
    const qz = typeof window !== 'undefined' ? (window as unknown as { qz?: {
      websocket: { isActive(): boolean; connect(): Promise<void> };
      configs: { create(printer: string): unknown };
      print(config: unknown, data: unknown[]): Promise<void>;
    } }).qz : undefined;

    if (qz) {
      try {
        if (!qz.websocket.isActive()) {
          await qz.websocket.connect();
        }
        const cfg = qz.configs.create(printerCfg.name);
        const b64 = rawBtUri.replace(/^rawbt:base64,/, '');
        await qz.print(cfg, [{ type: 'raw', format: 'base64', data: b64 }]);
        return {
          station: ticket.station,
          ok: true,
          channel: 'qz_tray',
          message: `Terkirim ke QZ Tray (${printerCfg.name}).`,
          rawBtUri,
        };
      } catch (err) {
        return {
          station: ticket.station,
          ok: false,
          channel: 'qz_tray',
          message: err instanceof Error ? err.message : `Gagal kirim ke QZ Tray (${printerCfg.name}). Gunakan cetak browser.`,
          rawBtUri,
        };
      }
    }
    return {
      station: ticket.station,
      ok: false,
      channel: 'qz_tray',
      message: `QZ Tray tidak terdeteksi di browser. Gunakan cetak thermal browser untuk ${printerCfg.name}.`,
      rawBtUri,
    };
  }

  if (settings.stationPrinterMode === 'ip_lan' && printerCfg.ipAddress.trim()) {
    const ip = printerCfg.ipAddress.trim();
    const port = printerCfg.port || 9100;
    const targetUrl = ip.startsWith('http://') || ip.startsWith('https://')
      ? ip
      : `http://${ip}:${port}/print`;

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3500);
      const res = await fetch(targetUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: new Blob([bytes.slice().buffer]),
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (res.ok) {
        return {
          station: ticket.station,
          ok: true,
          channel: 'ip_lan',
          message: `Terkirim ke ${printerCfg.name} (${ip}:${port}).`,
          rawBtUri,
        };
      }
      return {
        station: ticket.station,
        ok: false,
        channel: 'ip_lan',
        message: `Printer IP ${ip}:${port} merespons status ${res.status}. Gunakan cetak browser sebagai cadangan.`,
        rawBtUri,
      };
    } catch {
      return {
        station: ticket.station,
        ok: false,
        channel: 'ip_lan',
        message: `Relay/IP ${ip}:${port} tidak terjangkau langsung dari browser. Gunakan cetak thermal browser atau relay lokal.`,
        rawBtUri,
      };
    }
  }

  if (usbBtFallback) {
    try {
      await sendBytesToPrinter(usbBtFallback, bytes);
      return {
        station: ticket.station,
        ok: true,
        channel: usbBtFallback.kind,
        message: `Terkirim ke ${usbBtFallback.label}.`,
        rawBtUri,
      };
    } catch {
      // Fallback below
    }
  }

  return {
    station: ticket.station,
    ok: true,
    channel: 'browser',
    message: `Siap cetak thermal 58mm/80mm untuk ${printerCfg.name}.`,
    rawBtUri,
  };
}

// Browser Web Serial & Web Bluetooth minimal type facades
interface SerialPortLike {
  open(options: { baudRate: number }): Promise<void>;
  close(): Promise<void>;
  writable: WritableStream<Uint8Array> | null;
}

interface BluetoothCharacteristicLike {
  writeValue(value: BufferSource): Promise<void>;
  properties?: { write?: boolean; writeWithoutResponse?: boolean };
}

export interface ThermalPrinterConnection {
  kind: 'serial' | 'bluetooth';
  label: string;
  serialPort?: SerialPortLike;
  btCharacteristic?: BluetoothCharacteristicLike;
}

export function isWebSerialSupported(): boolean {
  return typeof navigator !== 'undefined' && 'serial' in navigator;
}

export function isWebBluetoothSupported(): boolean {
  return typeof navigator !== 'undefined' && 'bluetooth' in navigator;
}

export async function connectSerialPrinter(baudRate = 9600): Promise<ThermalPrinterConnection> {
  if (!isWebSerialSupported()) {
    throw new Error('Browser ini tidak mendukung Web Serial API. Gunakan Chrome/Edge desktop atau cetak via browser.');
  }
  const navSerial = (navigator as unknown as { serial: { requestPort(): Promise<SerialPortLike> } }).serial;
  const port = await navSerial.requestPort();
  await port.open({ baudRate });
  return {
    kind: 'serial',
    label: `Thermal USB/Serial (${baudRate} baud)`,
    serialPort: port,
  };
}

export async function connectBluetoothPrinter(): Promise<ThermalPrinterConnection> {
  if (!isWebBluetoothSupported()) {
    throw new Error('Browser ini tidak mendukung Web Bluetooth API. Gunakan Chrome/Edge atau cetak via browser.');
  }
  const navBt = (
    navigator as unknown as {
      bluetooth: {
        requestDevice(options: {
          acceptAllDevices?: boolean;
          optionalServices?: string[];
        }): Promise<{
          name?: string;
          gatt?: {
            connect(): Promise<{
              getPrimaryServices(): Promise<
                Array<{
                  getCharacteristics(): Promise<BluetoothCharacteristicLike[]>;
                }>
              >;
            }>;
          };
        }>;
      };
    }
  ).bluetooth;

  const commonPrinterServices = [
    '000018f0-0000-1000-8000-00805f9b34fb',
    'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
    '49535343-fe7d-4ae5-8fa9-9fafd205e455',
  ];

  const device = await navBt.requestDevice({
    acceptAllDevices: true,
    optionalServices: commonPrinterServices,
  });

  if (!device.gatt) {
    throw new Error('Perangkat Bluetooth tidak mendukung koneksi GATT.');
  }

  const server = await device.gatt.connect();
  const services = await server.getPrimaryServices();
  for (const service of services) {
    const chars = await service.getCharacteristics();
    const writable = chars.find(
      (c) => c.properties?.write || c.properties?.writeWithoutResponse
    );
    if (writable) {
      return {
        kind: 'bluetooth',
        label: device.name || 'Printer Thermal Bluetooth',
        btCharacteristic: writable,
      };
    }
  }
  throw new Error('Karakteristik tulis (write) printer ESC/POS tidak ditemukan pada perangkat Bluetooth.');
}

export async function sendBytesToPrinter(
  connection: ThermalPrinterConnection,
  bytes: Uint8Array
): Promise<void> {
  if (connection.kind === 'serial' && connection.serialPort) {
    if (!connection.serialPort.writable) {
      throw new Error('Port serial printer tidak siap untuk menulis data.');
    }
    const writer = connection.serialPort.writable.getWriter();
    try {
      await writer.write(bytes);
    } finally {
      writer.releaseLock();
    }
    return;
  }

  if (connection.kind === 'bluetooth' && connection.btCharacteristic) {
    // Send in 100-byte chunks to avoid BLE MTU overflow
    const chunkSize = 100;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      const slice = bytes.slice(i, i + chunkSize);
      await connection.btCharacteristic.writeValue(slice);
    }
    return;
  }

  throw new Error('Koneksi printer thermal tidak aktif.');
}

export async function disconnectThermalPrinter(
  connection: ThermalPrinterConnection | null
): Promise<void> {
  if (!connection) return;
  if (connection.kind === 'serial' && connection.serialPort) {
    try {
      await connection.serialPort.close();
    } catch {
      // Ignore already-closed port
    }
  }
}
