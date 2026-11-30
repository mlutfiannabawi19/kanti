import { initializeApp } from 'firebase/app';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  getFirestore,
  onSnapshot,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import type {
  CustomerOrder,
  CustomerOrderStatus,
  ExpenseEntry,
  Product,
  SaleTransaction,
  StockMovement,
  StoreSettings,
} from '../types/pos';
import { stripUndefined } from './posCalculations';
import { DEFAULT_STORE_SETTINGS, type PersistedPosData } from './storage';

const firebaseConfig = {
  apiKey: 'AIzaSyDwbWUkbPI48dJwYLVvlqYffHSGQdk74kQ',
  authDomain: 'kantin-aminatul-jannah.firebaseapp.com',
  projectId: 'kantin-aminatul-jannah',
  storageBucket: 'kantin-aminatul-jannah.firebasestorage.app',
  messagingSenderId: '739633578205',
  appId: '1:739633578205:web:8e3bd830bbedae627bdb34',
  measurementId: 'G-V4SZGXE20H',
};

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);

export const COLLECTIONS = {
  PRODUCTS: 'products',
  TRANSACTIONS: 'transactions',
  EXPENSES: 'expenses',
  STOCK_MOVEMENTS: 'stockMovements',
  CUSTOMER_ORDERS: 'customerOrders',
  SETTINGS: 'settings',
} as const;

const STORE_SETTINGS_DOC_ID = 'store';

export interface FirestoreSyncCallbacks {
  onProducts: (items: Product[]) => void;
  onTransactions: (items: SaleTransaction[]) => void;
  onExpenses: (items: ExpenseEntry[]) => void;
  onStockMovements: (items: StockMovement[]) => void;
  onCustomerOrders: (items: CustomerOrder[]) => void;
  onSettings: (settings: StoreSettings) => void;
  onReady: () => void;
  onError: (message: string) => void;
}

export function subscribeToFirestoreData(callbacks: FirestoreSyncCallbacks): () => void {
  const settled = new Set<string>();
  const markSettled = (key: string) => {
    settled.add(key);
    if (settled.size >= 6) {
      callbacks.onReady();
    }
  };

  const handleErr = (label: string) => (err: Error) => {
    markSettled(label);
    callbacks.onError(
      `Gagal sinkronisasi ${label} dari Firestore: ${err.message}`
    );
  };

  const unsubProducts = onSnapshot(
    collection(db, COLLECTIONS.PRODUCTS),
    (snap) => {
      const list = snap.docs
        .map((d) => d.data() as Product)
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      callbacks.onProducts(list);
      markSettled('products');
    },
    handleErr('products')
  );

  const unsubTransactions = onSnapshot(
    collection(db, COLLECTIONS.TRANSACTIONS),
    (snap) => {
      const list = snap.docs
        .map((d) => d.data() as SaleTransaction)
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      callbacks.onTransactions(list);
      markSettled('transactions');
    },
    handleErr('transactions')
  );

  const unsubExpenses = onSnapshot(
    collection(db, COLLECTIONS.EXPENSES),
    (snap) => {
      const list = snap.docs
        .map((d) => d.data() as ExpenseEntry)
        .sort((a, b) =>
          a.date === b.date
            ? (b.createdAt || '').localeCompare(a.createdAt || '')
            : (b.date || '').localeCompare(a.date || '')
        );
      callbacks.onExpenses(list);
      markSettled('expenses');
    },
    handleErr('expenses')
  );

  const unsubMovements = onSnapshot(
    collection(db, COLLECTIONS.STOCK_MOVEMENTS),
    (snap) => {
      const list = snap.docs
        .map((d) => d.data() as StockMovement)
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      callbacks.onStockMovements(list);
      markSettled('stockMovements');
    },
    handleErr('stockMovements')
  );

  const unsubCustomerOrders = onSnapshot(
    collection(db, COLLECTIONS.CUSTOMER_ORDERS),
    (snap) => {
      const list = snap.docs
        .map((d) => d.data() as CustomerOrder)
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      callbacks.onCustomerOrders(list);
      markSettled('customerOrders');
    },
    handleErr('customerOrders')
  );

  const unsubSettings = onSnapshot(
    doc(db, COLLECTIONS.SETTINGS, STORE_SETTINGS_DOC_ID),
    (snap) => {
      if (snap.exists()) {
        const data = snap.data() as Partial<StoreSettings>;
        callbacks.onSettings({
          ...DEFAULT_STORE_SETTINGS,
          ...data,
          kitchenPrinter: {
            ...DEFAULT_STORE_SETTINGS.kitchenPrinter,
            ...(data.kitchenPrinter ?? {}),
          },
          drinkPrinter: {
            ...DEFAULT_STORE_SETTINGS.drinkPrinter,
            ...(data.drinkPrinter ?? {}),
          },
        });
      } else {
        callbacks.onSettings(DEFAULT_STORE_SETTINGS);
      }
      markSettled('settings');
    },
    handleErr('settings')
  );

  return () => {
    unsubProducts();
    unsubTransactions();
    unsubExpenses();
    unsubMovements();
    unsubCustomerOrders();
    unsubSettings();
  };
}

export async function saveProductToFirestore(
  product: Product,
  initialMovement?: StockMovement
): Promise<void> {
  const batch = writeBatch(db);
  batch.set(
    doc(db, COLLECTIONS.PRODUCTS, product.id),
    stripUndefined(product as unknown as Record<string, unknown>)
  );
  if (initialMovement) {
    batch.set(
      doc(db, COLLECTIONS.STOCK_MOVEMENTS, initialMovement.id),
      stripUndefined(initialMovement as unknown as Record<string, unknown>)
    );
  }
  await batch.commit();
}

export async function deleteProductFromFirestore(productId: string): Promise<void> {
  await deleteDoc(doc(db, COLLECTIONS.PRODUCTS, productId));
}

export async function toggleProductAvailabilityInFirestore(
  productId: string,
  isAvailable: boolean,
  updatedAt: string
): Promise<void> {
  await setDoc(
    doc(db, COLLECTIONS.PRODUCTS, productId),
    { isAvailable, updatedAt },
    { merge: true }
  );
}

export async function saveStockAdjustmentToFirestore(
  updatedProduct: Product,
  movement: StockMovement
): Promise<void> {
  const batch = writeBatch(db);
  batch.set(
    doc(db, COLLECTIONS.PRODUCTS, updatedProduct.id),
    stripUndefined(updatedProduct as unknown as Record<string, unknown>)
  );
  batch.set(
    doc(db, COLLECTIONS.STOCK_MOVEMENTS, movement.id),
    stripUndefined(movement as unknown as Record<string, unknown>)
  );
  await batch.commit();
}

export async function completeSaleInFirestore(
  transaction: SaleTransaction,
  updatedProducts: Product[],
  movements: StockMovement[],
  linkedCustomerOrderId?: string
): Promise<void> {
  const batch = writeBatch(db);
  batch.set(
    doc(db, COLLECTIONS.TRANSACTIONS, transaction.id),
    stripUndefined(transaction as unknown as Record<string, unknown>)
  );

  for (const prod of updatedProducts) {
    batch.set(
      doc(db, COLLECTIONS.PRODUCTS, prod.id),
      stripUndefined(prod as unknown as Record<string, unknown>)
    );
  }

  for (const mv of movements) {
    batch.set(
      doc(db, COLLECTIONS.STOCK_MOVEMENTS, mv.id),
      stripUndefined(mv as unknown as Record<string, unknown>)
    );
  }

  if (linkedCustomerOrderId) {
    batch.update(doc(db, COLLECTIONS.CUSTOMER_ORDERS, linkedCustomerOrderId), {
      status: 'processing',
      processedTransactionId: transaction.id,
    });
  }

  await batch.commit();
}

export async function voidTransactionInFirestore(
  txId: string,
  restoredProducts: Product[],
  movements: StockMovement[]
): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, COLLECTIONS.TRANSACTIONS, txId), { status: 'voided' });
  for (const prod of restoredProducts) {
    batch.set(
      doc(db, COLLECTIONS.PRODUCTS, prod.id),
      stripUndefined(prod as unknown as Record<string, unknown>)
    );
  }
  for (const mv of movements) {
    batch.set(
      doc(db, COLLECTIONS.STOCK_MOVEMENTS, mv.id),
      stripUndefined(mv as unknown as Record<string, unknown>)
    );
  }
  await batch.commit();
}

export async function saveExpenseToFirestore(
  expense: ExpenseEntry,
  restockUpdate?: { product: Product; movement: StockMovement }
): Promise<void> {
  const batch = writeBatch(db);
  batch.set(
    doc(db, COLLECTIONS.EXPENSES, expense.id),
    stripUndefined(expense as unknown as Record<string, unknown>)
  );
  if (restockUpdate) {
    batch.set(
      doc(db, COLLECTIONS.PRODUCTS, restockUpdate.product.id),
      stripUndefined(restockUpdate.product as unknown as Record<string, unknown>)
    );
    batch.set(
      doc(db, COLLECTIONS.STOCK_MOVEMENTS, restockUpdate.movement.id),
      stripUndefined(restockUpdate.movement as unknown as Record<string, unknown>)
    );
  }
  await batch.commit();
}

export async function deleteExpenseFromFirestore(expenseId: string): Promise<void> {
  await deleteDoc(doc(db, COLLECTIONS.EXPENSES, expenseId));
}

export async function createCustomerOrderInFirestore(order: CustomerOrder): Promise<void> {
  await setDoc(
    doc(db, COLLECTIONS.CUSTOMER_ORDERS, order.id),
    stripUndefined(order as unknown as Record<string, unknown>)
  );
}

export async function updateCustomerOrderStatusInFirestore(
  orderId: string,
  status: CustomerOrderStatus
): Promise<void> {
  await setDoc(
    doc(db, COLLECTIONS.CUSTOMER_ORDERS, orderId),
    { status },
    { merge: true }
  );
}

export async function submitCustomerPaymentProofInFirestore(
  orderId: string,
  paymentProofDataUrl: string,
  paymentSubmittedAt: string
): Promise<void> {
  await setDoc(
    doc(db, COLLECTIONS.CUSTOMER_ORDERS, orderId),
    {
      status: 'pending' as CustomerOrderStatus,
      paymentConfirmedByCustomer: true,
      paymentProofDataUrl,
      paymentSubmittedAt,
    },
    { merge: true }
  );
}

export async function updateCustomerOrderMidtransDataInFirestore(
  orderId: string,
  data: {
    midtransOrderId?: string;
    midtransQrUrl?: string;
    midtransVaNumber?: string;
    midtransVaBank?: string;
    midtransTransactionStatus?: string;
  }
): Promise<void> {
  await setDoc(
    doc(db, COLLECTIONS.CUSTOMER_ORDERS, orderId),
    stripUndefined(data as Record<string, unknown>),
    { merge: true }
  );
}

export async function markCustomerOrderExpiredInFirestore(orderId: string): Promise<void> {
  await setDoc(
    doc(db, COLLECTIONS.CUSTOMER_ORDERS, orderId),
    {
      status: 'hangus' as CustomerOrderStatus,
      paymentStatus: 'hangus',
    },
    { merge: true }
  );
}

export async function saveStoreSettingsToFirestore(settings: StoreSettings): Promise<void> {
  await setDoc(
    doc(db, COLLECTIONS.SETTINGS, STORE_SETTINGS_DOC_ID),
    stripUndefined(settings as unknown as Record<string, unknown>)
  );
}

export async function importBackupToFirestore(data: PersistedPosData): Promise<void> {
  const batch = writeBatch(db);
  for (const p of data.products) {
    batch.set(
      doc(db, COLLECTIONS.PRODUCTS, p.id),
      stripUndefined(p as unknown as Record<string, unknown>)
    );
  }
  for (const t of data.transactions) {
    batch.set(
      doc(db, COLLECTIONS.TRANSACTIONS, t.id),
      stripUndefined(t as unknown as Record<string, unknown>)
    );
  }
  for (const e of data.expenses) {
    batch.set(
      doc(db, COLLECTIONS.EXPENSES, e.id),
      stripUndefined(e as unknown as Record<string, unknown>)
    );
  }
  for (const m of data.stockMovements) {
    batch.set(
      doc(db, COLLECTIONS.STOCK_MOVEMENTS, m.id),
      stripUndefined(m as unknown as Record<string, unknown>)
    );
  }
  batch.set(
    doc(db, COLLECTIONS.SETTINGS, STORE_SETTINGS_DOC_ID),
    stripUndefined({
      ...DEFAULT_STORE_SETTINGS,
      ...data.settings,
    } as unknown as Record<string, unknown>)
  );
  await batch.commit();
}

export async function clearAllFirestoreData(): Promise<void> {
  const collectionNames = [
    COLLECTIONS.PRODUCTS,
    COLLECTIONS.TRANSACTIONS,
    COLLECTIONS.EXPENSES,
    COLLECTIONS.STOCK_MOVEMENTS,
    COLLECTIONS.CUSTOMER_ORDERS,
  ];
  const batch = writeBatch(db);
  for (const colName of collectionNames) {
    const snap = await getDocs(collection(db, colName));
    for (const d of snap.docs) {
      batch.delete(d.ref);
    }
  }
  batch.set(
    doc(db, COLLECTIONS.SETTINGS, STORE_SETTINGS_DOC_ID),
    stripUndefined(DEFAULT_STORE_SETTINGS as unknown as Record<string, unknown>)
  );
  await batch.commit();
}
