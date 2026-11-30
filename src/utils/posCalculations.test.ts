import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyManualStockAdjustment,
  applySaleStockDeduction,
  applyVoidStockRestore,
  buildMonthlyReportCsv,
  calculateCartTotals,
  calculateChange,
  clampPaymentTimeoutMinutes,
  computeMonthlyFinancialReport,
  computePaymentDeadline,
  formatCountdownMmSs,
  formatRupiah,
  generateCustomerOrderCode,
  generateQueueNumber,
  getCustomerOrderStepIndex,
  getRemainingPaymentMs,
  isCustomerOrderExpired,
  isCustomerOrderPaid,
  isCustomerOrderWaitingCashier,
  isProductAvailable,
  parseTableFromSearch,
  sortProductsByAvailability,
  splitItemsByKitchenStation,
  stripUndefined,
  updateCartItemNote,
  upsertCartItem,
  validateAvailableProducts,
  verifyCashierPin,
} from './posCalculations';
import {
  buildEscPosProductionTicketBytes,
  buildEscPosReceiptBytes,
  buildProductionTickets,
  formatProductionTicketLines,
  formatReceiptLines,
} from './thermalPrinter';
import type { ExpenseEntry, Product, SaleTransaction, StoreSettings } from '../types/pos';

const sampleProducts: Product[] = [
  {
    id: 'p1',
    sku: 'MKN-001',
    name: 'Nasi Liwet Pegunungan',
    category: 'Makanan',
    price: 25000,
    costPrice: 14000,
    isAvailable: true,
    stock: 20,
    minStock: 5,
    unit: 'Porsi',
    isActive: true,
    createdAt: '2026-11-01T08:00:00.000Z',
    updatedAt: '2026-11-01T08:00:00.000Z',
  },
  {
    id: 'p2',
    sku: 'MNM-002',
    name: 'Teh Tarik Hangat',
    category: 'Minuman',
    price: 12000,
    costPrice: 5000,
    isAvailable: true,
    stock: 10,
    minStock: 3,
    unit: 'Gelas',
    isActive: true,
    createdAt: '2026-11-01T08:00:00.000Z',
    updatedAt: '2026-11-01T08:00:00.000Z',
  },
];

const sampleSettings: StoreSettings = {
  storeName: 'Kantin Aminatul Jannah',
  tagline: 'Sajian Hangat Pegunungan',
  address: 'Jl. Puncak Sejuk No. 12',
  phone: '0812-3456-7890',
  cashierDefault: 'Admin',
  taxRatePercent: 10,
  receiptFooter: 'Terima kasih',
  paperWidth: '58mm',
  autoOpenReceipt: true,
  bannerDataUrl: '',
  cashierPin: '1234',
  qrisImageDataUrl: '',
  bankName: 'BRI',
  bankAccountNumber: '1234567890',
  bankAccountHolder: 'Kantin Aminatul Jannah',
  paymentTimeoutMinutes: 5,
  stationPrinterMode: 'browser',
  kitchenPrinter: {
    name: 'Printer Dapur Makanan',
    ipAddress: '',
    port: 9100,
    enabled: true,
  },
  drinkPrinter: {
    name: 'Printer Station Minuman',
    ipAddress: '',
    port: 9100,
    enabled: true,
  },
};

test('formatRupiah formats Indonesian currency accurately', () => {
  assert.equal(formatRupiah(0), 'Rp 0');
  assert.equal(formatRupiah(62000), 'Rp 62.000');
  assert.equal(formatRupiah(-15000), '-Rp 15.000');
});

test('calculateCartTotals computes subtotal, clamped discount, tax, total, and COGS', () => {
  const totals = calculateCartTotals(
    [
      {
        productId: 'p1',
        sku: 'MKN-001',
        name: 'Nasi Liwet Pegunungan',
        price: 25000,
        costPrice: 14000,
        unit: 'Porsi',
        quantity: 2,
      },
      {
        productId: 'p2',
        sku: 'MNM-002',
        name: 'Teh Tarik Hangat',
        price: 12000,
        costPrice: 5000,
        unit: 'Gelas',
        quantity: 1,
      },
    ],
    2000,
    10
  );

  assert.equal(totals.subtotal, 62000);
  assert.equal(totals.discount, 2000);
  assert.equal(totals.taxableAmount, 60000);
  assert.equal(totals.taxAmount, 6000);
  assert.equal(totals.total, 66000);
  assert.equal(totals.totalItems, 3);
  assert.equal(totals.totalCogs, 33000);
});

test('calculateChange detects sufficient and insufficient cash accurately', () => {
  assert.deepEqual(calculateChange(62000, 100000), {
    changeAmount: 38000,
    isSufficient: true,
    shortfall: 0,
  });
  assert.deepEqual(calculateChange(62000, 50000), {
    changeAmount: 0,
    isSufficient: false,
    shortfall: 12000,
  });
});

test('applySaleStockDeduction & applyVoidStockRestore update stock and create audit movements', () => {
  const items = [
    {
      productId: 'p1',
      sku: 'MKN-001',
      name: 'Nasi Liwet Pegunungan',
      price: 25000,
      costPrice: 14000,
      unit: 'Porsi',
      quantity: 3,
    },
  ];
  const deducted = applySaleStockDeduction(sampleProducts, items, '2026-11-26T10:00:00.000Z', 'KAJ-20261126-0001');
  assert.equal(deducted.error, undefined);
  assert.equal(deducted.updatedProducts[0].stock, 17);
  assert.equal(deducted.movements.length, 1);
  assert.equal(deducted.movements[0].delta, -3);

  const tx: SaleTransaction = {
    id: 'tx1',
    invoiceNumber: 'KAJ-20261126-0001',
    items,
    subtotal: 75000,
    discount: 0,
    taxRate: 0,
    taxAmount: 0,
    total: 75000,
    paidAmount: 75000,
    changeAmount: 0,
    paymentMethod: 'Tunai',
    customerOrTable: 'Meja 2',
    cashierName: 'Admin',
    createdAt: '2026-11-26T10:00:00.000Z',
    status: 'completed',
  };
  const restored = applyVoidStockRestore(deducted.updatedProducts, tx, '2026-11-26T10:05:00.000Z');
  assert.equal(restored.updatedProducts[0].stock, 20);
  assert.equal(restored.movements[0].delta, 3);
});

test('applyManualStockAdjustment handles restock, out, opname, and prevents negative stock', () => {
  const restock = applyManualStockAdjustment(
    sampleProducts,
    'p1',
    'restock',
    5,
    'Restock pagi',
    '2026-11-26T09:00:00.000Z'
  );
  assert.equal(restock.error, undefined);
  assert.equal(restock.updatedProducts[0].stock, 25);

  const tooMuchOut = applyManualStockAdjustment(
    restock.updatedProducts,
    'p1',
    'out',
    30,
    'Rusak',
    '2026-11-26T09:05:00.000Z'
  );
  assert.ok(tooMuchOut.error);

  const opname = applyManualStockAdjustment(
    restock.updatedProducts,
    'p1',
    'opname',
    18,
    'Hasil opname sore',
    '2026-11-26T17:00:00.000Z'
  );
  assert.equal(opname.error, undefined);
  assert.equal(opname.updatedProducts[0].stock, 18);
  assert.equal(opname.movement?.delta, -7);
});

test('computeMonthlyFinancialReport aggregates monthly revenue, expenses, net profit, and CSV cleanly', () => {
  const transactions: SaleTransaction[] = [
    {
      id: 'tx1',
      invoiceNumber: 'KAJ-20261126-0001',
      items: [
        {
          productId: 'p1',
          sku: 'MKN-001',
          name: 'Nasi Liwet Pegunungan',
          price: 25000,
          costPrice: 14000,
          unit: 'Porsi',
          quantity: 2,
        },
        {
          productId: 'p2',
          sku: 'MNM-002',
          name: 'Teh Tarik Hangat',
          price: 12000,
          costPrice: 5000,
          unit: 'Gelas',
          quantity: 1,
        },
      ],
      subtotal: 62000,
      discount: 0,
      taxRate: 0,
      taxAmount: 0,
      total: 62000,
      paidAmount: 100000,
      changeAmount: 38000,
      paymentMethod: 'Tunai',
      customerOrTable: 'Meja 1',
      cashierName: 'Admin',
      createdAt: '2026-11-26T12:00:00',
      status: 'completed',
    },
    {
      id: 'tx_void',
      invoiceNumber: 'KAJ-20261126-0002',
      items: [],
      subtotal: 50000,
      discount: 0,
      taxRate: 0,
      taxAmount: 0,
      total: 50000,
      paidAmount: 50000,
      changeAmount: 0,
      paymentMethod: 'QRIS',
      customerOrTable: '',
      cashierName: 'Admin',
      createdAt: '2026-11-26T13:00:00',
      status: 'voided',
    },
    {
      id: 'tx_prev_month',
      invoiceNumber: 'KAJ-20261015-0001',
      items: [],
      subtotal: 90000,
      discount: 0,
      taxRate: 0,
      taxAmount: 0,
      total: 90000,
      paidAmount: 90000,
      changeAmount: 0,
      paymentMethod: 'QRIS',
      customerOrTable: '',
      cashierName: 'Admin',
      createdAt: '2026-10-15T12:00:00',
      status: 'completed',
    },
  ];

  const expenses: ExpenseEntry[] = [
    {
      id: 'exp1',
      title: 'Belanja Beras & Ayam',
      category: 'Bahan Baku',
      quantity: 1,
      unit: 'Paket',
      unitPrice: 35000,
      totalAmount: 35000,
      supplier: 'Pasar Pagi',
      date: '2026-11-26',
      note: '',
      createdAt: '2026-11-26T07:00:00',
    },
    {
      id: 'exp_other_month',
      title: 'Gas Oktober',
      category: 'Operasional & Gas',
      quantity: 1,
      unit: 'Tabung',
      unitPrice: 22000,
      totalAmount: 22000,
      supplier: 'Agen Gas',
      date: '2026-10-15',
      note: '',
      createdAt: '2026-10-15T07:00:00',
    },
  ];

  const report = computeMonthlyFinancialReport(transactions, expenses, '2026-11');
  assert.equal(report.transactionCount, 1);
  assert.equal(report.voidedCount, 1);
  assert.equal(report.netSales, 62000);
  assert.equal(report.totalExpenses, 35000);
  assert.equal(report.netCashProfit, 27000);
  assert.equal(report.totalCogs, 33000);
  assert.equal(report.grossProfit, 29000);
  assert.equal(report.paymentBreakdown.Tunai.total, 62000);
  assert.equal(report.topProducts[0].name, 'Nasi Liwet Pegunungan');
  assert.equal(report.dailySeries.length, 30);

  const csv = buildMonthlyReportCsv(report, 'Kantin Aminatul Jannah');
  assert.ok(csv.includes('Kantin Aminatul Jannah'));
  assert.ok(csv.includes('KAJ-20261126-0001'));
  assert.ok(csv.includes('Belanja Beras & Ayam'));
});

test('thermal printer ESC/POS receipt builder outputs valid commands and 32-col lines', () => {
  const tx: SaleTransaction = {
    id: 'tx1',
    invoiceNumber: 'KAJ-20261126-0001',
    items: [
      {
        productId: 'p1',
        sku: 'MKN-001',
        name: 'Nasi Liwet Pegunungan',
        price: 25000,
        costPrice: 14000,
        unit: 'Porsi',
        quantity: 2,
      },
    ],
    subtotal: 50000,
    discount: 0,
    taxRate: 10,
    taxAmount: 5000,
    total: 55000,
    paidAmount: 60000,
    changeAmount: 5000,
    paymentMethod: 'Tunai',
    customerOrTable: 'Meja 3',
    cashierName: 'Admin',
    createdAt: '2026-11-26T12:00:00',
    status: 'completed',
  };

  const lines = formatReceiptLines(tx, sampleSettings);
  assert.ok(lines.some((l) => l.includes('KAJ-20261126-0001')));
  assert.ok(lines.some((l) => l.includes('Rp 55.000')));
  assert.ok(lines.every((l) => l.length <= 32));

  const bytes = buildEscPosReceiptBytes(tx, sampleSettings);
  assert.ok(bytes instanceof Uint8Array);
  assert.equal(bytes[0], 0x1b); // ESC @ init
  assert.equal(bytes[1], 0x40);
  const decoded = new TextDecoder().decode(bytes);
  assert.ok(decoded.includes('Kantin Aminatul Jannah'));
  assert.ok(decoded.includes('Nasi Liwet Pegunungan'));
});

test('verifyCashierPin, generateCustomerOrderCode, and stripUndefined work accurately', () => {
  assert.equal(verifyCashierPin('1234', '1234'), true);
  assert.equal(verifyCashierPin(' 1234 ', undefined), true);
  assert.equal(verifyCashierPin('9999', '1234'), false);
  assert.equal(verifyCashierPin('5678', '5678'), true);

  const code = generateCustomerOrderCode(new Date('2026-11-30T10:00:00'), 2);
  assert.equal(code, 'ORD-1130-003');

  const cleaned = stripUndefined({ a: 1, b: undefined, c: 'ok', d: '' });
  assert.deepEqual(cleaned, { a: 1, c: 'ok', d: '' });
  assert.equal('b' in cleaned, false);
});

test('parseTableFromSearch detects QR table parameter and locks table number cleanly', () => {
  assert.deepEqual(parseTableFromSearch('?meja=1'), {
    tableNumber: 'Meja 1',
    isLockedFromQr: true,
  });
  assert.deepEqual(parseTableFromSearch('?meja=VIP-1'), {
    tableNumber: 'Meja VIP-1',
    isLockedFromQr: true,
  });
  assert.deepEqual(parseTableFromSearch('?meja=Meja+4'), {
    tableNumber: 'Meja 4',
    isLockedFromQr: true,
  });
  assert.deepEqual(parseTableFromSearch(''), {
    tableNumber: '',
    isLockedFromQr: false,
  });
});

test('generateQueueNumber creates sequential daily queue identifiers', () => {
  assert.equal(generateQueueNumber(0), 'A-001');
  assert.equal(generateQueueNumber(9), 'A-010');
});

test('splitItemsByKitchenStation and buildProductionTickets split food vs drinks cleanly without prices', () => {
  const mixedItems = [
    {
      productId: 'p1',
      sku: 'MKN-001',
      name: 'Nasi Liwet Pegunungan',
      category: 'Makanan' as const,
      price: 25000,
      costPrice: 14000,
      unit: 'Porsi',
      quantity: 2,
      note: 'Sambal dipisah',
    },
    {
      productId: 'p2',
      sku: 'MNM-002',
      name: 'Teh Tarik Hangat',
      category: 'Minuman' as const,
      price: 12000,
      costPrice: 5000,
      unit: 'Gelas',
      quantity: 3,
    },
  ];

  const split = splitItemsByKitchenStation(mixedItems, sampleProducts);
  assert.equal(split.kitchenItems.length, 1);
  assert.equal(split.drinkItems.length, 1);

  const tickets = buildProductionTickets(
    {
      queueNumber: 'A-007',
      tableNumber: 'Meja 3',
      customerName: 'Ibu Aminah',
      createdAt: '2026-11-30T14:25:00',
      note: 'Antar bersamaan',
      items: mixedItems,
    },
    sampleProducts
  );
  assert.equal(tickets.length, 2);
  assert.equal(tickets[0].title, 'TIKET DAPUR - MAKANAN');
  assert.equal(tickets[1].title, 'TIKET BAR - MINUMAN');

  const kitchenLines = formatProductionTicketLines(tickets[0], '58mm');
  assert.ok(kitchenLines.some((l) => l.includes('TIKET DAPUR - MAKANAN')));
  assert.ok(kitchenLines.some((l) => l.includes('A-007')));
  assert.ok(kitchenLines.some((l) => l.includes('Meja 3')));
  assert.ok(kitchenLines.some((l) => l.includes('Ibu Aminah')));
  assert.ok(kitchenLines.some((l) => l.includes('2x Nasi Liwet Pegunungan')));
  assert.ok(kitchenLines.every((l) => !l.includes('Rp')));

  const escBytes = buildEscPosProductionTicketBytes(tickets[1], '58mm');
  const decoded = new TextDecoder().decode(escBytes);
  assert.ok(decoded.includes('TIKET BAR - MINUMAN'));
  assert.ok(decoded.includes('3x Teh Tarik Hangat'));

  // Food-only generates 1 ticket; Drink-only generates 1 ticket
  const foodOnly = buildProductionTickets(
    {
      queueNumber: 'A-008',
      tableNumber: 'Meja 1',
      customerName: 'Budi',
      createdAt: '2026-11-30T14:30:00',
      items: [mixedItems[0]],
    },
    sampleProducts
  );
  assert.equal(foodOnly.length, 1);
  assert.equal(foodOnly[0].station, 'kitchen');

  const drinkOnly = buildProductionTickets(
    {
      queueNumber: 'A-009',
      tableNumber: 'Meja 2',
      customerName: 'Siti',
      createdAt: '2026-11-30T14:35:00',
      items: [mixedItems[1]],
    },
    sampleProducts
  );
  assert.equal(drinkOnly.length, 1);
  assert.equal(drinkOnly[0].station, 'drink');
});

test('isProductAvailable, sortProductsByAvailability, and validateAvailableProducts keep Tersedia on top and Kosong at bottom', () => {
  const mixed: Product[] = [
    { ...sampleProducts[0], id: 'out-1', name: 'Soto Habis', isAvailable: false },
    { ...sampleProducts[0], id: 'avail-1', name: 'Bakso Tersedia', isAvailable: true },
    { ...sampleProducts[1], id: 'out-2', name: 'Es Jeruk Habis', isAvailable: false },
    { ...sampleProducts[1], id: 'avail-2', name: 'Kopi Tubruk', isAvailable: true },
  ];

  assert.equal(isProductAvailable(mixed[0]), false);
  assert.equal(isProductAvailable(mixed[1]), true);

  const sorted = sortProductsByAvailability(mixed);
  assert.deepEqual(
    sorted.map((p) => p.id),
    ['avail-1', 'avail-2', 'out-1', 'out-2']
  );

  const okCheck = validateAvailableProducts(mixed, [
    {
      productId: 'avail-1',
      sku: 'MKN-001',
      name: 'Bakso Tersedia',
      price: 25000,
      costPrice: 14000,
      unit: 'Porsi',
      quantity: 2,
    },
  ]);
  assert.equal(okCheck.ok, true);

  const failCheck = validateAvailableProducts(mixed, [
    {
      productId: 'out-1',
      sku: 'MKN-001',
      name: 'Soto Habis',
      price: 25000,
      costPrice: 14000,
      unit: 'Porsi',
      quantity: 1,
    },
  ]);
  assert.equal(failCheck.ok, false);
  assert.ok(failCheck.error?.includes('kosong / habis'));
});

test('payment timeout clamping, deadline calculation, and countdown MM:SS formatting work accurately', () => {
  assert.equal(clampPaymentTimeoutMinutes(undefined), 5);
  assert.equal(clampPaymentTimeoutMinutes(0), 5);
  assert.equal(clampPaymentTimeoutMinutes(-3), 1);
  assert.equal(clampPaymentTimeoutMinutes(15), 15);
  assert.equal(clampPaymentTimeoutMinutes(120), 60);

  const start = '2026-11-30T10:00:00.000Z';
  const deadline = computePaymentDeadline(start, 5);
  assert.equal(deadline, '2026-11-30T10:05:00.000Z');

  const remaining = getRemainingPaymentMs(deadline, new Date('2026-11-30T10:03:55.000Z').getTime());
  assert.equal(remaining, 65_000);
  assert.equal(formatCountdownMmSs(remaining), '01:05');
  assert.equal(formatCountdownMmSs(300_000), '05:00');
  assert.equal(formatCountdownMmSs(0), '00:00');
});

test('upsertCartItem, updateCartItemNote, and getCustomerOrderStepIndex support ShopeeFood multi-step flow', () => {
  const availableProd: Product = {
    ...sampleProducts[0],
    description: 'Nasi liwet gurih dengan suwiran ayam dan lalapan',
    isAvailable: true,
  };
  const unavailableProd: Product = {
    ...sampleProducts[1],
    id: 'out-x',
    isAvailable: false,
  };

  let cart = upsertCartItem([], unavailableProd, 1);
  assert.equal(cart.length, 0);

  cart = upsertCartItem(cart, availableProd, 2);
  assert.equal(cart.length, 1);
  assert.equal(cart[0].quantity, 2);

  cart = upsertCartItem(cart, availableProd, 1);
  assert.equal(cart[0].quantity, 3);

  cart = updateCartItemNote(cart, availableProd.id, 'Sambal dipisah');
  assert.equal(cart[0].note, 'Sambal dipisah');

  cart = upsertCartItem(cart, availableProd, -3);
  assert.equal(cart.length, 0);

  assert.equal(getCustomerOrderStepIndex('menunggu_konfirmasi'), 1);
  assert.equal(getCustomerOrderStepIndex('pending'), 1);
  assert.equal(getCustomerOrderStepIndex('processing'), 2);
  assert.equal(getCustomerOrderStepIndex('completed'), 3);

  assert.equal(isCustomerOrderPaid({ paymentStatus: 'paid', status: 'menunggu_konfirmasi' }), true);
  assert.equal(isCustomerOrderPaid({ paymentStatus: 'pending', status: 'awaiting_payment' }), false);
  assert.equal(isCustomerOrderWaitingCashier({ status: 'menunggu_konfirmasi' }), true);
  assert.equal(isCustomerOrderExpired({ paymentStatus: 'hangus', status: 'hangus' }), true);
});




