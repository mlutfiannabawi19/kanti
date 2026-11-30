export type ProductCategory = 'Makanan' | 'Minuman' | 'Camilan' | 'Paket' | 'Lainnya';

export const PRODUCT_CATEGORIES: ProductCategory[] = [
  'Makanan',
  'Minuman',
  'Camilan',
  'Paket',
  'Lainnya',
];

export const PRODUCT_UNITS = ['Porsi', 'Gelas', 'Pcs', 'Bungkus', 'Botol', 'Mangkuk', 'Paket'] as const;

export interface Product {
  id: string;
  sku: string;
  name: string;
  description?: string;
  category: ProductCategory;
  price: number;
  costPrice: number;
  isAvailable: boolean;
  stock?: number;
  minStock?: number;
  unit: string;
  isActive: boolean;
  imageDataUrl?: string;
  createdAt: string;
  updatedAt: string;
}

export type StockMovementType = 'sale' | 'restock' | 'out' | 'opname' | 'void_restore';

export interface StockMovement {
  id: string;
  productId: string;
  productName: string;
  type: StockMovementType;
  delta: number;
  stockBefore: number;
  stockAfter: number;
  note: string;
  createdAt: string;
}

export type PaymentMethod = 'Tunai' | 'QRIS' | 'Transfer';

export const PAYMENT_METHODS: PaymentMethod[] = ['Tunai', 'QRIS', 'Transfer'];

export interface CartItem {
  productId: string;
  sku: string;
  name: string;
  category?: ProductCategory;
  price: number;
  costPrice: number;
  unit: string;
  quantity: number;
  note?: string;
}

export interface SaleTransaction {
  id: string;
  invoiceNumber: string;
  items: CartItem[];
  subtotal: number;
  discount: number;
  taxRate: number;
  taxAmount: number;
  total: number;
  paidAmount: number;
  changeAmount: number;
  paymentMethod: PaymentMethod;
  customerOrTable: string;
  cashierName: string;
  createdAt: string;
  status: 'completed' | 'voided';
}

export type CustomerOrderStatus =
  | 'awaiting_payment'
  | 'menunggu_konfirmasi'
  | 'pending'
  | 'processing'
  | 'completed'
  | 'cancelled'
  | 'expired'
  | 'hangus';

export type MidtransPaymentStatus = 'pending' | 'paid' | 'hangus';

export type MidtransVaBank = 'bca' | 'bni' | 'bri';

export interface CustomerOrder {
  id: string;
  orderCode: string;
  queueNumber: string;
  customerName: string;
  tableNumber: string;
  note: string;
  items: CartItem[];
  total: number;
  paymentMethod: PaymentMethod;
  paymentStatus?: MidtransPaymentStatus;
  paymentConfirmedByCustomer?: boolean;
  paymentProofDataUrl?: string;
  paymentSubmittedAt?: string;
  paidAt?: string;
  expiredAt?: string;
  midtransOrderId?: string;
  midtransQrUrl?: string;
  midtransVaNumber?: string;
  midtransVaBank?: string;
  midtransTransactionStatus?: string;
  status: CustomerOrderStatus;
  createdAt: string;
  processedTransactionId?: string;
}

export type ExpenseCategory =
  | 'Bahan Baku'
  | 'Bumbu & Sayur'
  | 'Minuman & Es'
  | 'Kemasan'
  | 'Operasional & Gas'
  | 'Gaji & Lainnya';

export const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'Bahan Baku',
  'Bumbu & Sayur',
  'Minuman & Es',
  'Kemasan',
  'Operasional & Gas',
  'Gaji & Lainnya',
];

export interface ExpenseEntry {
  id: string;
  title: string;
  category: ExpenseCategory;
  quantity: number;
  unit: string;
  unitPrice: number;
  totalAmount: number;
  supplier: string;
  date: string; // YYYY-MM-DD
  note: string;
  linkedProductId?: string;
  createdAt: string;
}

export type PaperWidth = '58mm' | '80mm';

export type StationPrinterMode = 'browser' | 'ip_lan' | 'qz_tray' | 'rawbt';

export interface StationPrinterConfig {
  name: string;
  ipAddress: string;
  port: number;
  enabled: boolean;
}

export interface StoreSettings {
  storeName: string;
  tagline: string;
  address: string;
  phone: string;
  cashierDefault: string;
  taxRatePercent: number;
  receiptFooter: string;
  paperWidth: PaperWidth;
  autoOpenReceipt: boolean;
  bannerDataUrl?: string;
  cashierPin: string;
  qrisImageDataUrl?: string;
  bankName: string;
  bankAccountNumber: string;
  bankAccountHolder: string;
  paymentTimeoutMinutes: number;
  stationPrinterMode: StationPrinterMode;
  kitchenPrinter: StationPrinterConfig;
  drinkPrinter: StationPrinterConfig;
}

export type NavTab = 'pos' | 'products' | 'expenses' | 'reports' | 'settings';
