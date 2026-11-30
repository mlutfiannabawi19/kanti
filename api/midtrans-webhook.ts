import { createHash, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

interface ServerlessRequest extends IncomingMessage {
  body?: unknown;
}

interface ServerlessResponse extends ServerResponse {
  status?: (code: number) => ServerlessResponse;
  json?: (payload: unknown) => void;
}

const FIREBASE_PROJECT_ID = 'kantin-aminatul-jannah';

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

function verifySignature(params: {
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
  const providedBuf = Buffer.from(
    String(signatureKey).trim().toLowerCase(),
    'utf8'
  );
  if (expectedBuf.length !== providedBuf.length) {
    return false;
  }
  return timingSafeEqual(expectedBuf, providedBuf);
}

function mapWebhookStatus(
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
    return {
      action: 'paid',
      paymentStatus: 'paid',
      orderStatus: 'menunggu_konfirmasi',
    };
  }
  if (status === 'capture') {
    if (fraud === 'deny' || fraud === 'challenge') {
      return { action: 'ignore' };
    }
    return {
      action: 'paid',
      paymentStatus: 'paid',
      orderStatus: 'menunggu_konfirmasi',
    };
  }
  if (status === 'expire' || status === 'cancel' || status === 'deny') {
    return {
      action: 'hangus',
      paymentStatus: 'hangus',
      orderStatus: 'hangus',
    };
  }
  return { action: 'ignore' };
}

function buildFirestorePatchUrl(orderId: string): string {
  const fields = [
    'paymentStatus',
    'status',
    'midtransTransactionStatus',
    'paidAt',
  ];
  const maskQuery = fields
    .map((f) => `updateMask.fieldPaths=${encodeURIComponent(f)}`)
    .join('&');
  return `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}/databases/(default)/documents/customerOrders/${encodeURIComponent(orderId)}?${maskQuery}`;
}

export default async function handler(
  req: ServerlessRequest,
  res: ServerlessResponse
): Promise<void> {
  if (req.method !== 'POST') {
    sendJson(res, 405, { ok: false, error: 'Metode harus POST.' });
    return;
  }

  const serverKey = process.env.MIDTRANS_SERVER_KEY?.trim();
  if (!serverKey) {
    sendJson(res, 503, {
      ok: false,
      error: 'Konfigurasi MIDTRANS_SERVER_KEY belum diatur di server.',
    });
    return;
  }

  try {
    const body = await readJsonBody(req);
    const rawOrderId = String(body.order_id || '');
    const statusCode = String(body.status_code || '');
    const grossAmount = String(body.gross_amount || '');
    const signatureKey = String(body.signature_key || '');
    const transactionStatus = String(body.transaction_status || '');
    const fraudStatus =
      typeof body.fraud_status === 'string' ? body.fraud_status : undefined;

    const orderId = sanitizeOrderId(rawOrderId);
    if (!orderId) {
      sendJson(res, 400, { ok: false, error: 'order_id tidak valid.' });
      return;
    }

    const isValidSig = verifySignature({
      orderId,
      statusCode,
      grossAmount,
      signatureKey,
      serverKey,
    });
    if (!isValidSig) {
      sendJson(res, 403, {
        ok: false,
        error: 'Signature webhook Midtrans tidak valid.',
      });
      return;
    }

    const mapped = mapWebhookStatus(transactionStatus, fraudStatus);
    if (mapped.action === 'ignore' || !mapped.paymentStatus || !mapped.orderStatus) {
      sendJson(res, 200, { ok: true, ignored: true, transactionStatus });
      return;
    }

    const patchUrl = buildFirestorePatchUrl(orderId);
    const fields: Record<string, { stringValue: string }> = {
      paymentStatus: { stringValue: mapped.paymentStatus },
      status: { stringValue: mapped.orderStatus },
      midtransTransactionStatus: { stringValue: transactionStatus },
    };
    if (mapped.action === 'paid') {
      fields.paidAt = { stringValue: new Date().toISOString() };
    }

    const fsRes = await fetch(patchUrl, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fields }),
    });

    if (!fsRes.ok) {
      const errText = await fsRes.text();
      sendJson(res, 502, {
        ok: false,
        error: `Gagal memperbarui status Firestore: ${errText.slice(0, 200)}`,
      });
      return;
    }

    sendJson(res, 200, {
      ok: true,
      orderId,
      paymentStatus: mapped.paymentStatus,
      status: mapped.orderStatus,
    });
  } catch (err) {
    sendJson(res, 400, {
      ok: false,
      error: err instanceof Error ? err.message : 'Payload webhook tidak valid.',
    });
  }
}
