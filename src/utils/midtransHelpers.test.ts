import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  buildFirestoreCustomerOrderPatchUrl,
  buildMidtransAuthHeader,
  buildMidtransChargePayload,
  extractMidtransPaymentInstructions,
  formatMidtransOrderTimeWib,
  getMidtransChargeEndpoint,
  mapMidtransWebhookStatus,
  sanitizeMidtransOrderId,
  verifyMidtransSignature,
} from './midtransHelpers';

test('getMidtransChargeEndpoint switches between Sandbox and Production based on SB- prefix', () => {
  assert.equal(
    getMidtransChargeEndpoint('SB-Mid-server-test123'),
    'https://api.sandbox.midtrans.com/v2/charge'
  );
  assert.equal(
    getMidtransChargeEndpoint('Mid-server-prod123'),
    'https://api.midtrans.com/v2/charge'
  );
  assert.equal(
    buildMidtransAuthHeader('SB-Mid-server-abc'),
    `Basic ${Buffer.from('SB-Mid-server-abc:').toString('base64')}`
  );
});

test('buildMidtransChargePayload builds QRIS and Bank Transfer VA payloads with custom_expiry', () => {
  const now = new Date('2026-11-30T05:00:00.000Z');
  assert.equal(formatMidtransOrderTimeWib(now), '2026-11-30 12:00:00 +0700');

  const qrisPayload = buildMidtransChargePayload(
    {
      orderId: 'ord_12345',
      grossAmount: 32000,
      paymentMethod: 'QRIS',
      customerName: 'Ibu Aminah',
      tableNumber: 'Meja 2',
      timeoutMinutes: 7,
      items: [{ id: 'p1', name: 'Pecel Lele', price: 32000, quantity: 1 }],
    },
    now
  );

  assert.equal(qrisPayload.payment_type, 'qris');
  assert.deepEqual(qrisPayload.custom_expiry, {
    order_time: '2026-11-30 12:00:00 +0700',
    expiry_duration: 7,
    unit: 'minute',
  });

  const vaPayload = buildMidtransChargePayload(
    {
      orderId: 'ord_67890',
      grossAmount: 50000,
      paymentMethod: 'Transfer',
      bank: 'bni',
      customerName: 'Pak Budi',
      tableNumber: 'Meja 5',
      timeoutMinutes: 5,
    },
    now
  );
  assert.equal(vaPayload.payment_type, 'bank_transfer');
  assert.deepEqual(vaPayload.bank_transfer, { bank: 'bni' });
});

test('extractMidtransPaymentInstructions extracts QR URL and VA number cleanly', () => {
  const qrisExtracted = extractMidtransPaymentInstructions({
    transaction_status: 'pending',
    expiry_time: '2026-11-30 12:05:00',
    actions: [
      {
        name: 'generate-qr-code',
        url: 'https://api.sandbox.midtrans.com/v2/qris/abc/qr-code',
      },
    ],
  });
  assert.equal(
    qrisExtracted.qrUrl,
    'https://api.sandbox.midtrans.com/v2/qris/abc/qr-code'
  );

  const vaExtracted = extractMidtransPaymentInstructions({
    transaction_status: 'pending',
    va_numbers: [{ bank: 'bca', va_number: '12345678901' }],
  });
  assert.equal(vaExtracted.vaBank, 'bca');
  assert.equal(vaExtracted.vaNumber, '12345678901');
});

test('verifyMidtransSignature validates SHA-512 webhook signature accurately', () => {
  const serverKey = 'SB-Mid-server-secret';
  const orderId = 'ord_abc123';
  const statusCode = '200';
  const grossAmount = '25000.00';
  const validSig = createHash('sha512')
    .update(`${orderId}${statusCode}${grossAmount}${serverKey}`)
    .digest('hex');

  assert.equal(
    verifyMidtransSignature({
      orderId,
      statusCode,
      grossAmount,
      signatureKey: validSig,
      serverKey,
    }),
    true
  );
  assert.equal(
    verifyMidtransSignature({
      orderId,
      statusCode,
      grossAmount,
      signatureKey: 'tampered',
      serverKey,
    }),
    false
  );
});

test('mapMidtransWebhookStatus and sanitizeMidtransOrderId handle settlement, expire, and invalid IDs', () => {
  assert.deepEqual(mapMidtransWebhookStatus('settlement', 'accept'), {
    action: 'paid',
    paymentStatus: 'paid',
    orderStatus: 'menunggu_konfirmasi',
  });
  assert.deepEqual(mapMidtransWebhookStatus('capture', 'accept'), {
    action: 'paid',
    paymentStatus: 'paid',
    orderStatus: 'menunggu_konfirmasi',
  });
  assert.deepEqual(mapMidtransWebhookStatus('expire'), {
    action: 'hangus',
    paymentStatus: 'hangus',
    orderStatus: 'hangus',
  });
  assert.deepEqual(mapMidtransWebhookStatus('cancel'), {
    action: 'hangus',
    paymentStatus: 'hangus',
    orderStatus: 'hangus',
  });

  assert.equal(sanitizeMidtransOrderId('ord_12345'), 'ord_12345');
  assert.equal(sanitizeMidtransOrderId('../bad'), null);
  assert.ok(
    buildFirestoreCustomerOrderPatchUrl('ord_12345').includes('/customerOrders/ord_12345?')
  );
});
