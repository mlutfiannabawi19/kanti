import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildThermalReceiptHtml,
  calculateCartTotal,
  createTransaction,
  deleteProduct,
  getProducts,
  getTransactions,
  saveProduct,
  updateStock,
} from './posLocalManager';

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    setItem(key: string, val: string) {
      map.set(key, String(val));
    },
    removeItem(key: string) {
      map.delete(key);
    },
  };
}

test('posLocalManager CRUD produk, updateStock, calculateCartTotal, dan createTransaction bekerja di localStorage', () => {
  const storage = createMemoryStorage();

  const p1 = saveProduct(
    {
      name: 'Nasi Goreng Pegunungan',
      category: 'Makanan',
      price: 22000,
      costPrice: 12000,
      stock: 10,
      unit: 'Porsi',
    },
    storage
  );

  assert.equal(getProducts(storage).length, 1);
  assert.equal(p1.stock, 10);

  const restocked = updateStock(p1.id, 5, 'add', 'Restock pagi', storage);
  assert.equal(restocked.stock, 15);

  const calc = calculateCartTotal(
    [{ productId: p1.id, name: p1.name, price: p1.price, quantity: 2 }],
    { discount: 4000, taxRatePercent: 10, paidAmount: 50000 }
  );
  assert.equal(calc.subtotal, 44000);
  assert.equal(calc.discount, 4000);
  assert.equal(calc.taxAmount, 4000);
  assert.equal(calc.total, 44000);
  assert.equal(calc.changeAmount, 6000);

  const tx = createTransaction(
    {
      items: [{ productId: p1.id, name: p1.name, price: p1.price, unit: 'Porsi', quantity: 2 }],
      discount: 4000,
      taxRatePercent: 10,
      paidAmount: 50000,
      paymentMethod: 'Tunai',
      customerOrTable: 'Meja 2',
    },
    storage
  );

  assert.equal(tx.total, 44000);
  assert.equal(tx.changeAmount, 6000);
  assert.equal(getTransactions(storage).length, 1);

  const updatedProduct = getProducts(storage).find((p) => p.id === p1.id);
  assert.equal(updatedProduct?.stock, 13);

  deleteProduct(p1.id, storage);
  assert.equal(getProducts(storage).length, 0);
});

test('buildThermalReceiptHtml menghasilkan markup struk 58mm dan 80mm yang rapi', () => {
  const html58 = buildThermalReceiptHtml(
    {
      invoiceNumber: 'KAJ-20261126-0001',
      createdAt: '2026-11-26T12:00:00.000Z',
      customerOrTable: 'Meja 1',
      items: [{ name: 'Teh Jahe Hangat', quantity: 2, unit: 'Gelas', price: 10000 }],
      subtotal: 20000,
      discount: 0,
      taxRate: 0,
      taxAmount: 0,
      total: 20000,
      paidAmount: 50000,
      changeAmount: 30000,
      paymentMethod: 'Tunai',
    },
    {
      storeName: 'Kantin Aminatul Jannah',
      paperWidth: '58mm',
      receiptFooter: 'Terima kasih atas kunjungan Anda!',
    }
  );

  assert.ok(html58.includes('data-paper="58mm"'));
  assert.ok(html58.includes('Kantin Aminatul Jannah'));
  assert.ok(html58.includes('Teh Jahe Hangat'));
  assert.ok(html58.includes('Rp 20.000'));
  assert.ok(html58.includes('Terima kasih atas kunjungan Anda!'));

  const html80 = buildThermalReceiptHtml(
    {
      invoiceNumber: 'KAJ-20261126-0002',
      items: [{ name: 'Nasi Liwet', quantity: 1, unit: 'Porsi', price: 25000 }],
      subtotal: 25000,
      discount: 0,
      taxAmount: 0,
      total: 25000,
      paidAmount: 25000,
      changeAmount: 0,
      paymentMethod: 'QRIS',
    },
    { storeName: 'Kantin Aminatul Jannah', paperWidth: '80mm' }
  );

  assert.ok(html80.includes('data-paper="80mm"'));
  assert.ok(html80.includes('width:72mm'));
});
