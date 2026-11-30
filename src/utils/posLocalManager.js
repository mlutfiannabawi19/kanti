/**
 * Modul logika JavaScript untuk POS Kantin Aminatul Jannah
 * Mengelola produk, stok, transaksi, perhitungan total belanja di localStorage,
 * serta cetak struk thermal 58mm / 80mm menggunakan window.print().
 */

export const STORAGE_KEYS = {
  PRODUCTS: 'kaj_pos_products_v1',
  TRANSACTIONS: 'kaj_pos_transactions_v1',
  EXPENSES: 'kaj_pos_expenses_v1',
  STOCK_MOVEMENTS: 'kaj_pos_stock_movements_v1',
  SETTINGS: 'kaj_pos_settings_v1',
};

function getStorage(customStorage) {
  if (customStorage) return customStorage;
  if (typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage;
  }
  return null;
}

function readJson(key, fallback, customStorage) {
  const store = getStorage(customStorage);
  if (!store) return fallback;
  try {
    const raw = store.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key, value, customStorage) {
  const store = getStorage(customStorage);
  if (!store) return;
  store.setItem(key, JSON.stringify(value));
}

export function formatRupiah(nominal) {
  const rounded = Math.round(Number(nominal) || 0);
  const abs = Math.abs(rounded)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return rounded < 0 ? `-Rp ${abs}` : `Rp ${abs}`;
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// ==========================================
// 1. MANAJEMEN DATA PRODUK (localStorage)
// ==========================================

export function getProducts(customStorage) {
  const list = readJson(STORAGE_KEYS.PRODUCTS, [], customStorage);
  return Array.isArray(list) ? list : [];
}

export function saveProducts(products, customStorage) {
  writeJson(STORAGE_KEYS.PRODUCTS, products, customStorage);
  return products;
}

export function saveProduct(productData, customStorage) {
  const products = getProducts(customStorage);
  const now = new Date().toISOString();

  if (productData.id) {
    const idx = products.findIndex((p) => p.id === productData.id);
    if (idx !== -1) {
      const updated = { ...products[idx], ...productData, updatedAt: now };
      products[idx] = updated;
      saveProducts(products, customStorage);
      return updated;
    }
  }

  const newProduct = {
    id: `prd_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    sku: productData.sku || `PRD-${String(products.length + 1).padStart(3, '0')}`,
    name: String(productData.name || '').trim(),
    category: productData.category || 'Makanan',
    price: Math.max(0, Math.round(Number(productData.price) || 0)),
    costPrice: Math.max(0, Math.round(Number(productData.costPrice) || 0)),
    stock: Math.max(0, Math.round(Number(productData.stock) || 0)),
    minStock: Math.max(0, Math.round(Number(productData.minStock) || 5)),
    unit: productData.unit || 'Porsi',
    isActive: productData.isActive !== false,
    createdAt: now,
    updatedAt: now,
  };

  if (!newProduct.name) {
    throw new Error('Nama produk wajib diisi.');
  }

  products.unshift(newProduct);
  saveProducts(products, customStorage);
  return newProduct;
}

export function deleteProduct(productId, customStorage) {
  const products = getProducts(customStorage).filter((p) => p.id !== productId);
  saveProducts(products, customStorage);
  return products;
}

// ==========================================
// 2. MANAJEMEN STOK PRODUK
// ==========================================

/**
 * Menyimpan perubahan stok produk (mode: 'set' | 'add' | 'subtract')
 * dan mencatat riwayat mutasi stok ke localStorage.
 */
export function updateStock(productId, qty, mode = 'set', note = '', customStorage) {
  const products = getProducts(customStorage);
  const idx = products.findIndex((p) => p.id === productId);
  if (idx === -1) {
    throw new Error('Produk tidak ditemukan.');
  }

  const amount = Math.round(Number(qty));
  if (Number.isNaN(amount) || amount < 0) {
    throw new Error('Jumlah stok harus bernilai 0 atau lebih.');
  }

  const product = products[idx];
  const stockBefore = product.stock;
  let stockAfter = stockBefore;

  if (mode === 'add') {
    stockAfter = stockBefore + amount;
  } else if (mode === 'subtract') {
    if (amount > stockBefore) {
      throw new Error(`Stok "${product.name}" tidak mencukupi (tersisa ${stockBefore}).`);
    }
    stockAfter = stockBefore - amount;
  } else {
    stockAfter = amount;
  }

  const now = new Date().toISOString();
  products[idx] = { ...product, stock: stockAfter, updatedAt: now };
  saveProducts(products, customStorage);

  const movements = readJson(STORAGE_KEYS.STOCK_MOVEMENTS, [], customStorage);
  movements.unshift({
    id: `stk_${Date.now().toString(36)}`,
    productId: product.id,
    productName: product.name,
    type: mode === 'add' ? 'restock' : mode === 'subtract' ? 'out' : 'opname',
    delta: stockAfter - stockBefore,
    stockBefore,
    stockAfter,
    note: note || 'Pembaruan stok',
    createdAt: now,
  });
  writeJson(STORAGE_KEYS.STOCK_MOVEMENTS, movements, customStorage);

  return products[idx];
}

// ==========================================
// 3. HITUNG TOTAL BELANJA & TRANSAKSI POS
// ==========================================

/**
 * Menghitung subtotal, diskon, pajak, total belanja akhir, serta kembalian.
 */
export function calculateCartTotal(items = [], options = {}) {
  const discountInput = Number(options.discount) || 0;
  const taxRatePercent = Math.max(0, Number(options.taxRatePercent) || 0);
  const paidAmount = Math.max(0, Math.round(Number(options.paidAmount) || 0));

  const subtotal = items.reduce((sum, item) => {
    const price = Math.max(0, Number(item.price) || 0);
    const quantity = Math.max(0, Number(item.quantity) || 0);
    return sum + price * quantity;
  }, 0);

  const discount = Math.max(0, Math.min(subtotal, Math.round(discountInput)));
  const taxableAmount = Math.max(0, subtotal - discount);
  const taxAmount = Math.round((taxableAmount * taxRatePercent) / 100);
  const total = taxableAmount + taxAmount;
  const changeAmount = Math.max(0, paidAmount - total);

  return {
    subtotal,
    discount,
    taxRate: taxRatePercent,
    taxAmount,
    total,
    paidAmount,
    changeAmount,
    isPaidEnough: paidAmount >= total,
  };
}

export function getTransactions(customStorage) {
  const list = readJson(STORAGE_KEYS.TRANSACTIONS, [], customStorage);
  return Array.isArray(list) ? list : [];
}

/**
 * Menyimpan transaksi penjualan ke localStorage dan otomatis memotong stok produk.
 */
export function createTransaction(payload, customStorage) {
  const items = Array.isArray(payload.items) ? payload.items : [];
  if (items.length === 0) {
    throw new Error('Daftar item transaksi tidak boleh kosong.');
  }

  const products = getProducts(customStorage);
  for (const item of items) {
    const prod = products.find((p) => p.id === item.productId);
    if (!prod) {
      throw new Error(`Produk "${item.name || item.productId}" tidak ditemukan.`);
    }
    if (prod.stock < item.quantity) {
      throw new Error(`Stok "${prod.name}" kurang (tersisa ${prod.stock}).`);
    }
  }

  const totals = calculateCartTotal(items, {
    discount: payload.discount || 0,
    taxRatePercent: payload.taxRatePercent || 0,
    paidAmount:
      payload.paymentMethod === 'Tunai' ? payload.paidAmount : undefined,
  });

  const effectivePaid =
    payload.paymentMethod && payload.paymentMethod !== 'Tunai'
      ? totals.total
      : Math.max(0, Math.round(Number(payload.paidAmount) || 0));

  if (effectivePaid < totals.total) {
    throw new Error('Nominal pembayaran belum mencukupi total belanja.');
  }

  const now = new Date();
  const datePart = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(
    now.getDate()
  ).padStart(2, '0')}`;
  const existing = getTransactions(customStorage);
  const invoiceNumber = `KAJ-${datePart}-${String(existing.length + 1).padStart(4, '0')}`;

  const transaction = {
    id: `trx_${Date.now().toString(36)}`,
    invoiceNumber,
    items: items.map((item) => ({
      productId: item.productId,
      sku: item.sku || '',
      name: item.name,
      price: Math.round(Number(item.price) || 0),
      costPrice: Math.round(Number(item.costPrice) || 0),
      unit: item.unit || 'Porsi',
      quantity: Math.round(Number(item.quantity) || 1),
    })),
    subtotal: totals.subtotal,
    discount: totals.discount,
    taxRate: totals.taxRate,
    taxAmount: totals.taxAmount,
    total: totals.total,
    paidAmount: effectivePaid,
    changeAmount: effectivePaid - totals.total,
    paymentMethod: payload.paymentMethod || 'Tunai',
    customerOrTable: payload.customerOrTable || '',
    cashierName: payload.cashierName || 'Admin',
    createdAt: now.toISOString(),
    status: 'completed',
  };

  // Potong stok setiap produk yang terjual
  for (const item of transaction.items) {
    updateStock(
      item.productId,
      item.quantity,
      'subtract',
      `Penjualan ${invoiceNumber}`,
      customStorage
    );
  }

  existing.unshift(transaction);
  writeJson(STORAGE_KEYS.TRANSACTIONS, existing, customStorage);
  return transaction;
}

// ==========================================
// 4. CETAK STRUK THERMAL (58mm / 80mm) via window.print()
// ==========================================

export function buildThermalReceiptHtml(transaction, options = {}) {
  const storeName = options.storeName || 'Kantin Aminatul Jannah';
  const tagline = options.tagline || 'Sajian Hangat Pegunungan';
  const address = options.address || '';
  const phone = options.phone || '';
  const footer =
    options.receiptFooter || 'Terima kasih atas kunjungan Anda!';
  const paperWidth = options.paperWidth === '80mm' ? '80mm' : '58mm';
  const printWidthMm = paperWidth === '80mm' ? '72mm' : '48mm';

  const itemRows = (transaction.items || [])
    .map((item) => {
      const qty = Number(item.quantity) || 0;
      const price = Number(item.price) || 0;
      const lineTotal = qty * price;
      return `
        <div class="tr-item">
          <div class="tr-item-name">${escapeHtml(item.name)}</div>
          <div class="tr-row">
            <span>${qty} ${escapeHtml(item.unit || 'pcs')} x ${formatRupiah(price)}</span>
            <span class="tr-bold">${formatRupiah(lineTotal)}</span>
          </div>
        </div>
      `;
    })
    .join('');

  return `
    <div class="tr-sheet" data-paper="${paperWidth}" style="width:${printWidthMm}">
      <div class="tr-center tr-divider">
        <div class="tr-store-name">${escapeHtml(storeName)}</div>
        ${tagline ? `<div class="tr-muted">${escapeHtml(tagline)}</div>` : ''}
        ${address ? `<div class="tr-muted">${escapeHtml(address)}</div>` : ''}
        ${phone ? `<div class="tr-muted">Telp: ${escapeHtml(phone)}</div>` : ''}
      </div>

      <div class="tr-meta tr-divider">
        <div class="tr-row"><span>No Struk</span><span>${escapeHtml(transaction.invoiceNumber || '-')}</span></div>
        <div class="tr-row"><span>Tanggal</span><span>${escapeHtml(new Date(transaction.createdAt || Date.now()).toLocaleString('id-ID'))}</span></div>
        ${transaction.customerOrTable ? `<div class="tr-row"><span>Meja/Pelanggan</span><span>${escapeHtml(transaction.customerOrTable)}</span></div>` : ''}
      </div>

      <div class="tr-items tr-divider">
        ${itemRows}
      </div>

      <div class="tr-totals tr-divider">
        <div class="tr-row"><span>Subtotal</span><span>${formatRupiah(transaction.subtotal)}</span></div>
        ${transaction.discount > 0 ? `<div class="tr-row"><span>Diskon</span><span>-${formatRupiah(transaction.discount)}</span></div>` : ''}
        ${transaction.taxAmount > 0 ? `<div class="tr-row"><span>Pajak (${transaction.taxRate}%)</span><span>${formatRupiah(transaction.taxAmount)}</span></div>` : ''}
        <div class="tr-row tr-grand"><span>TOTAL</span><span>${formatRupiah(transaction.total)}</span></div>
        <div class="tr-row"><span>Bayar (${escapeHtml(transaction.paymentMethod || 'Tunai')})</span><span>${formatRupiah(transaction.paidAmount ?? transaction.total)}</span></div>
        <div class="tr-row"><span>Kembalian</span><span>${formatRupiah(transaction.changeAmount ?? 0)}</span></div>
      </div>

      <div class="tr-center tr-footer">
        <div>${escapeHtml(footer)}</div>
      </div>
    </div>
  `;
}

/**
 * Mencetak struk thermal secara rapi melalui window.print() tanpa window.open,
 * menggunakan CSS @page 58mm atau 80mm terisolasi.
 */
export function printThermalReceipt(transaction, options = {}) {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    return;
  }

  const paperWidth = options.paperWidth === '80mm' ? '80mm' : '58mm';
  const styleId = 'kaj-thermal-print-style';
  const containerId = 'kaj-thermal-print-container';

  const existingStyle = document.getElementById(styleId);
  if (existingStyle) existingStyle.remove();
  const existingContainer = document.getElementById(containerId);
  if (existingContainer) existingContainer.remove();

  const styleEl = document.createElement('style');
  styleEl.id = styleId;
  styleEl.textContent = `
    #${containerId} { display: none; }
    @media print {
      @page { size: ${paperWidth} auto; margin: 2mm; }
      body.kaj-printing > *:not(#${containerId}) { display: none !important; }
      #${containerId} {
        display: block !important;
        margin: 0 auto !important;
        padding: 0 !important;
        color: #000 !important;
        background: #fff !important;
        font-family: "JetBrains Mono", "Courier New", monospace !important;
      }
      #${containerId} .tr-sheet { font-size: ${paperWidth === '80mm' ? '11px' : '10px'}; line-height: 1.35; }
      #${containerId} .tr-center { text-align: center; }
      #${containerId} .tr-store-name { font-size: 13px; font-weight: 700; text-transform: uppercase; }
      #${containerId} .tr-muted { font-size: 9px; margin-top: 2px; }
      #${containerId} .tr-divider { border-bottom: 1px dashed #000; padding-bottom: 6px; margin-bottom: 6px; }
      #${containerId} .tr-row { display: flex; justify-content: space-between; gap: 6px; }
      #${containerId} .tr-item { margin-bottom: 4px; }
      #${containerId} .tr-item-name { font-weight: 600; }
      #${containerId} .tr-bold { font-weight: 700; }
      #${containerId} .tr-grand { font-weight: 700; font-size: 12px; border-top: 1px dotted #000; padding-top: 4px; margin-top: 4px; }
      #${containerId} .tr-footer { margin-top: 6px; font-size: 10px; }
    }
  `;

  const containerEl = document.createElement('div');
  containerEl.id = containerId;
  containerEl.innerHTML = buildThermalReceiptHtml(transaction, options);

  document.head.appendChild(styleEl);
  document.body.appendChild(containerEl);
  document.body.classList.add('kaj-printing');

  const cleanup = () => {
    document.body.classList.remove('kaj-printing');
    styleEl.remove();
    containerEl.remove();
    window.removeEventListener('afterprint', cleanup);
  };

  window.addEventListener('afterprint', cleanup);
  window.print();
  setTimeout(cleanup, 1500);
}
