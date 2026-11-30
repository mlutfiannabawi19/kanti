import type { IncomingMessage, ServerResponse } from 'node:http';

interface ServerlessRequest extends IncomingMessage {
  body?: unknown;
}

interface ServerlessResponse extends ServerResponse {
  status?: (code: number) => ServerlessResponse;
  json?: (payload: unknown) => void;
}

type SupportedBank = 'bca' | 'bni' | 'bri' | 'mandiri';

const MIDTRANS_WEBHOOK_OVERRIDE_URL =
  'https://kanti-eta.vercel.app/api/midtrans-webhook';

function sendJson(res: ServerlessResponse, statusCode: number, payload: unknown): void {
  if (typeof res.status === 'function' && typeof res.json === 'function') {
    const chained = res.status(statusCode);
    if (typeof chained.json === 'function') {
      chained.json(payload);
      return;
    }
  }
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

async function readJsonBody(req: ServerlessRequest): Promise<Record<string, unknown>> {
  if (req.body && typeof req.body === 'object') {
    return req.body as Record<string, unknown>;
  }
  if (typeof req.body === 'string' && req.body.trim()) {
    return JSON.parse(req.body) as Record<string, unknown>;
  }
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  return JSON.parse(raw) as Record<string, unknown>;
}

function sanitizeOrderId(orderId: string): string | null {
  const trimmed = String(orderId || '').trim();
  if (!/^[A-Za-z0-9_-]{3,50}$/.test(trimmed)) {
    return null;
  }
  return trimmed;
}

function formatWibOrderTime(date: Date = new Date()): string {
  const wib = new Date(date.getTime() + 7 * 60 * 60 * 1000);
  const y = wib.getUTCFullYear();
  const m = String(wib.getUTCMonth() + 1).padStart(2, '0');
  const d = String(wib.getUTCDate()).padStart(2, '0');
  const hh = String(wib.getUTCHours()).padStart(2, '0');
  const mm = String(wib.getUTCMinutes()).padStart(2, '0');
  const ss = String(wib.getUTCSeconds()).padStart(2, '0');
  return `${y}-${m}-${d} ${hh}:${mm}:${ss} +0700`;
}

function clampExpiryMinutes(minutes?: number): number {
  const parsed = Math.round(Number(minutes) || 5);
  return Math.max(1, Math.min(60, parsed));
}

function resolvePaymentType(body: Record<string, unknown>): 'qris' | 'bank_transfer' {
  const raw = String(
    body.payment_type || body.paymentType || body.paymentMethod || 'qris'
  )
    .trim()
    .toLowerCase();
  if (raw === 'bank_transfer' || raw === 'transfer' || raw === 'va') {
    return 'bank_transfer';
  }
  return 'qris';
}

function resolveBank(body: Record<string, unknown>): SupportedBank {
  const nested =
    body.bank_transfer && typeof body.bank_transfer === 'object'
      ? (body.bank_transfer as Record<string, unknown>).bank
      : undefined;
  const raw = String(body.bank || nested || 'bca')
    .trim()
    .toLowerCase();
  if (raw === 'bni' || raw === 'bri' || raw === 'mandiri') {
    return raw;
  }
  return 'bca';
}

function extractInstructions(midtransJson: Record<string, unknown>): {
  qrUrl?: string;
  vaNumber?: string;
  vaBank?: string;
  billerCode?: string;
  expiryTime?: string;
  transactionStatus?: string;
} {
  const actions = Array.isArray(midtransJson.actions)
    ? (midtransJson.actions as Array<{ name?: string; url?: string }>)
    : [];
  const qrAction = actions.find(
    (a) => a?.name === 'generate-qr-code' && typeof a.url === 'string'
  );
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
  const billKey =
    typeof midtransJson.bill_key === 'string' ? midtransJson.bill_key : undefined;
  const billerCode =
    typeof midtransJson.biller_code === 'string'
      ? midtransJson.biller_code
      : undefined;

  const vaNumber = firstVa?.va_number || permataVa || billKey;
  const vaBank =
    firstVa?.bank || (permataVa ? 'permata' : billKey ? 'mandiri' : undefined);
  const expiryTime =
    typeof midtransJson.expiry_time === 'string'
      ? midtransJson.expiry_time
      : undefined;
  const transactionStatus =
    typeof midtransJson.transaction_status === 'string'
      ? midtransJson.transaction_status
      : undefined;

  return { qrUrl, vaNumber, vaBank, billerCode, expiryTime, transactionStatus };
}

export default async function handler(
  req: ServerlessRequest,
  res: ServerlessResponse
): Promise<void> {
  if (req.method === 'OPTIONS') {
    sendJson(res, 200, { ok: true });
    return;
  }

  if (req.method !== 'POST') {
    sendJson(res, 405, { ok: false, error: 'Metode harus POST.' });
    return;
  }

  const serverKey = process.env.MIDTRANS_SERVER_KEY?.trim();
  if (!serverKey) {
    sendJson(res, 503, {
      ok: false,
      error:
        'Kunci server Midtrans (MIDTRANS_SERVER_KEY) belum diatur di environment server.',
    });
    return;
  }

  try {
    const body = await readJsonBody(req);
    const safeOrderId = sanitizeOrderId(String(body.orderId || body.order_id || ''));
    if (!safeOrderId) {
      sendJson(res, 400, {
        ok: false,
        error: 'Format orderId tidak valid untuk Midtrans.',
      });
      return;
    }

    const grossAmount = Math.round(
      Number(body.grossAmount ?? body.gross_amount ?? 0)
    );
    if (!Number.isFinite(grossAmount) || grossAmount <= 0) {
      sendJson(res, 400, {
        ok: false,
        error: 'Total pembayaran harus lebih dari Rp 0.',
      });
      return;
    }

    const paymentType = resolvePaymentType(body);
    const bank = resolveBank(body);
    const expiryDuration = clampExpiryMinutes(
      Number(body.timeoutMinutes ?? body.timeout_minutes ?? 5)
    );
    const cleanName =
      String(body.customerName || body.customer_name || 'Pelanggan')
        .trim()
        .slice(0, 60) || 'Pelanggan';
    const cleanTable =
      String(body.tableNumber || body.table_number || 'Meja')
        .trim()
        .slice(0, 40) || 'Meja';

    const rawItems = Array.isArray(body.items) ? body.items : [];
    const normalizedItems = rawItems
      .map((it) => {
        const rec = (it ?? {}) as Record<string, unknown>;
        return {
          id: String(rec.id || 'item').slice(0, 50),
          name: String(rec.name || 'Menu').slice(0, 50),
          price: Math.max(0, Math.round(Number(rec.price) || 0)),
          quantity: Math.max(1, Math.round(Number(rec.quantity) || 1)),
        };
      })
      .filter((it) => it.price > 0);

    const itemsSum = normalizedItems.reduce(
      (sum, it) => sum + it.price * it.quantity,
      0
    );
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
    const finalItemsSum = normalizedItems.reduce(
      (sum, it) => sum + it.price * it.quantity,
      0
    );

    const payload: Record<string, unknown> = {
      transaction_details: {
        order_id: safeOrderId,
        gross_amount: grossAmount,
      },
      customer_details: {
        first_name: cleanName,
        notes: `Pesanan ${cleanTable} - Kantin Aminatul Jannah`,
      },
      custom_expiry: {
        order_time: formatWibOrderTime(new Date()),
        expiry_duration: expiryDuration,
        unit: 'minute',
      },
    };

    if (normalizedItems.length > 0 && finalItemsSum === grossAmount) {
      payload.item_details = normalizedItems;
    }

    if (paymentType === 'qris') {
      payload.payment_type = 'qris';
      payload.qris = { acquirer: 'gopay' };
    } else if (bank === 'mandiri') {
      payload.payment_type = 'echannel';
      payload.echannel = {
        bill_info1: 'Pembayaran Kantin:',
        bill_info2: cleanTable,
      };
    } else {
      payload.payment_type = 'bank_transfer';
      payload.bank_transfer = { bank };
    }

    const endpoint = serverKey.startsWith('SB-')
      ? 'https://api.sandbox.midtrans.com/v2/charge'
      : 'https://api.midtrans.com/v2/charge';
    const authHeader = `Basic ${Buffer.from(`${serverKey}:`).toString('base64')}`;

    const midtransRes = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: authHeader,
        'X-Override-Notification': MIDTRANS_WEBHOOK_OVERRIDE_URL,
      },
      body: JSON.stringify(payload),
    });

    const midtransData = (await midtransRes.json()) as Record<string, unknown>;
    const statusCode = String(midtransData.status_code || '');

    if (!midtransRes.ok || (statusCode !== '201' && statusCode !== '200')) {
      sendJson(res, 400, {
        ok: false,
        error:
          String(midtransData.status_message || '') ||
          'Midtrans gagal membuat transaksi pembayaran.',
      });
      return;
    }

    const extracted = extractInstructions(midtransData);
    sendJson(res, 200, {
      ok: true,
      orderId: safeOrderId,
      paymentType: midtransData.payment_type,
      qrUrl: extracted.qrUrl,
      vaNumber: extracted.vaNumber,
      vaBank: extracted.vaBank || (paymentType === 'bank_transfer' ? bank : undefined),
      billerCode: extracted.billerCode,
      expiryTime: extracted.expiryTime,
      transactionStatus: extracted.transactionStatus || 'pending',
    });
  } catch (err) {
    sendJson(res, 400, {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : 'Permintaan pembuatan transaksi Midtrans tidak valid.',
    });
  }
}
