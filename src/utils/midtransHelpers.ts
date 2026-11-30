import { createHash, timingSafeEqual } from 'node:crypto';

export type MidtransChargeMethod = 'QRIS' | 'Transfer';
export type MidtransBankCode = 'bca' | 'bni' | 'bri';

export interface MidtransChargeInputItem {
  id: string;
  name: string;
  price: number;
  quantity: number;
}

export interface CreateMidtransChargeRequest {
  orderId: string;
  grossAmount: number;
  paymentMethod: MidtransChargeMethod;
  bank?: MidtransBankCode;
  customerName: string;
  tableNumber: string;
  timeoutMinutes?: number;
  items?: MidtransChargeInputItem[];
}

export const MIDTRANS_WEBHOOK_OVERRIDE_URL =
  'https://kanti-eta.vercel.app/api/midtrans-webhook';

export const FIREBASE_PROJECT_ID = 'kantin-aminatul-jannah';

export function getMidtransChargeEndpoint(serverKey: string): string {
  const isSandbox = serverKey.trim().startsWith('SB-');
  return isSandbox
    ? 'https://api.sandbox.midtrans.com/v2/charge'
    : 'https://api.midtrans.com/v2/charge';
}

export function buildMidtransAuthHeader(serverKey: string): string {
  return `Basic ${Buffer.from(`${serverKey.trim()}:`).toString('base64')}`;
}

export function formatMidtransOrderTimeWib(date: Date = new Date()): string {
  const wibMs = date.getTime() + 7 * 60 * 60 * 1000;
  const wib = new Date(wibMs);
  const y = wib.getUTCFullYear();
  const m = String(wib.getUTCMonth() + 1).padStart(2, '0');
  const d = String(wib.getUTCDate()).padStart(2, '0');
  const hh = String(wib.getUTCHours()).padStart(2, '0');
  const mm = String(wib.getUTCMinutes()).padStart(2, '0');
  const ss = String(wib.getUTCSeconds()).padStart(2, '0');
  return `${y}-${m}-${d} ${hh}:${mm}:${ss} +0700`;
}

export function clampMidtransExpiryMinutes(minutes?: number): number {
  const parsed = Math.round(Number(minutes) || 5);
  return Math.max(1, Math.min(60, parsed));
}

export function sanitizeMidtransOrderId(orderId: string): string | null {
  const trimmed = String(orderId || '').trim();
  if (!/^[A-Za-z0-9_-]{3,50}$/.test(trimmed)) {
    return null;
  }
  return trimmed;
}

export function buildMidtransChargePayload(
  input: CreateMidtransChargeRequest,
  now: Date = new Date()
): Record<string, unknown> {
  const safeOrderId = sanitizeMidtransOrderId(input.orderId);
  if (!safeOrderId) {
    throw new Error('Format orderId tidak valid untuk Midtrans.');
  }
  const grossAmount = Math.round(Number(input.grossAmount));
  if (!Number.isFinite(grossAmount) || grossAmount <= 0) {
    throw new Error('Total pembayaran harus lebih dari Rp 0.');
  }

  const expiryDuration = clampMidtransExpiryMinutes(input.timeoutMinutes);
  const cleanName = String(input.customerName || 'Pelanggan').trim().slice(0, 60) || 'Pelanggan';
  const cleanTable = String(input.tableNumber || 'Meja').trim().slice(0, 40) || 'Meja';

  const normalizedItems = Array.isArray(input.items)
    ? input.items
        .map((it) => ({
          id: String(it.id || 'item').slice(0, 50),
          name: String(it.name || 'Menu').slice(0, 50),
          price: Math.max(0, Math.round(Number(it.price) || 0)),
          quantity: Math.max(1, Math.round(Number(it.quantity) || 1)),
        }))
        .filter((it) => it.price > 0)
    : [];

  const itemsSum = normalizedItems.reduce((sum, it) => sum + it.price * it.quantity, 0);
  if (normalizedItems.length > 0 && itemsSum !== grossAmount) {
    const diff = grossAmount - itemsSum;
    if (diff > 0) {
      normalizedItems.push({
        id: 'tax-fee',
        name: 'Pajak / Layanan',
        price: diff,
        quantity: 1,
      });
    }
  }

  const finalItemsSum = normalizedItems.reduce((sum, it) => sum + it.price * it.quantity, 0);

  const basePayload: Record<string, unknown> = {
    transaction_details: {
      order_id: safeOrderId,
      gross_amount: grossAmount,
    },
    customer_details: {
      first_name: cleanName,
      notes: `Pesanan ${cleanTable} - Kantin Aminatul Jannah`,
    },
    custom_expiry: {
      order_time: formatMidtransOrderTimeWib(now),
      expiry_duration: expiryDuration,
      unit: 'minute',
    },
  };

  if (normalizedItems.length > 0 && finalItemsSum === grossAmount) {
    basePayload.item_details = normalizedItems;
  }

  if (input.paymentMethod === 'QRIS') {
    basePayload.payment_type = 'qris';
    basePayload.qris = { acquirer: 'gopay' };
  } else {
    const bank: MidtransBankCode =
      input.bank === 'bni' || input.bank === 'bri' ? input.bank : 'bca';
    basePayload.payment_type = 'bank_transfer';
    basePayload.bank_transfer = { bank };
  }

  return basePayload;
}

export function extractMidtransPaymentInstructions(midtransJson: Record<string, unknown>): {
  qrUrl?: string;
  vaNumber?: string;
  vaBank?: string;
  expiryTime?: string;
  transactionStatus?: string;
} {
  const actions = Array.isArray(midtransJson.actions)
    ? (midtransJson.actions as Array<{ name?: string; url?: string }>)
    : [];
  const qrAction = actions.find((a) => a?.name === 'generate-qr-code' && typeof a.url === 'string');
  const qrUrl =
    qrAction?.url && /^https:\/\//i.test(qrAction.url) ? qrAction.url : undefined;

  const vaNumbers = Array.isArray(midtransJson.va_numbers)
    ? (midtransJson.va_numbers as Array<{ bank?: string; va_number?: string }>)
    : [];
  const firstVa = vaNumbers[0];
  const permataVa =
    typeof midtransJson.permata_va_number === 'string'
      ? midtransJson.permata_va_number
      : undefined;

  const vaNumber = firstVa?.va_number || permataVa;
  const vaBank = firstVa?.bank || (permataVa ? 'permata' : undefined);
  const expiryTime =
    typeof midtransJson.expiry_time === 'string' ? midtransJson.expiry_time : undefined;
  const transactionStatus =
    typeof midtransJson.transaction_status === 'string'
      ? midtransJson.transaction_status
      : undefined;

  return { qrUrl, vaNumber, vaBank, expiryTime, transactionStatus };
}

export function verifyMidtransSignature(params: {
  orderId: string;
  statusCode: string;
  grossAmount: string;
  signatureKey: string;
  serverKey: string;
}): boolean {
  const { orderId, statusCode, grossAmount, signatureKey, serverKey } = params;
  if (!orderId || !statusCode || !grossAmount || !signatureKey || !serverKey) {
    return false;
  }
  const expectedHex = createHash('sha512')
    .update(`${orderId}${statusCode}${grossAmount}${serverKey.trim()}`)
    .digest('hex');

  const expectedBuf = Buffer.from(expectedHex.toLowerCase(), 'utf8');
  const providedBuf = Buffer.from(String(signatureKey).trim().toLowerCase(), 'utf8');
  if (expectedBuf.length !== providedBuf.length) {
    return false;
  }
  return timingSafeEqual(expectedBuf, providedBuf);
}

export function mapMidtransWebhookStatus(
  transactionStatus: string,
  fraudStatus?: string
): {
  action: 'paid' | 'hangus' | 'ignore';
  paymentStatus?: 'paid' | 'hangus';
  orderStatus?: 'menunggu_konfirmasi' | 'hangus';
} {
  const status = String(transactionStatus || '').toLowerCase();
  const fraud = String(fraudStatus || '').toLowerCase();

  if (status === 'settlement') {
    return { action: 'paid', paymentStatus: 'paid', orderStatus: 'menunggu_konfirmasi' };
  }
  if (status === 'capture') {
    if (fraud === 'deny' || fraud === 'challenge') {
      return { action: 'ignore' };
    }
    return { action: 'paid', paymentStatus: 'paid', orderStatus: 'menunggu_konfirmasi' };
  }
  if (status === 'expire' || status === 'cancel' || status === 'deny') {
    return { action: 'hangus', paymentStatus: 'hangus', orderStatus: 'hangus' };
  }
  return { action: 'ignore' };
}

export function buildFirestoreCustomerOrderPatchUrl(orderId: string): string {
  const safeId = sanitizeMidtransOrderId(orderId);
  if (!safeId) {
    throw new Error('orderId tidak valid untuk pembaruan Firestore.');
  }
  const fields = [
    'paymentStatus',
    'status',
    'midtransTransactionStatus',
    'paidAt',
  ];
  const maskQuery = fields.map((f) => `updateMask.fieldPaths=${encodeURIComponent(f)}`).join('&');
  return `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}/databases/(default)/documents/customerOrders/${encodeURIComponent(safeId)}?${maskQuery}`;
}
