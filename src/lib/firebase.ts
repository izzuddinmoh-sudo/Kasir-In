import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  collection,
  doc,
  getFirestore,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  setDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import type {
  OutletSettings,
  PaymentMethod,
  SalesChannel,
  ShiftSession,
  StockStation,
} from './types';

export type UserMode = 'cashier' | 'owner';

const viteEnv = (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env ?? {};

export const firebaseConfig = {
  apiKey: viteEnv.VITE_FIREBASE_API_KEY || '',
  authDomain: viteEnv.VITE_FIREBASE_AUTH_DOMAIN || '',
  projectId: viteEnv.VITE_FIREBASE_PROJECT_ID || 'kasir-irama-kopi',
  storageBucket: viteEnv.VITE_FIREBASE_STORAGE_BUCKET || '',
  messagingSenderId: viteEnv.VITE_FIREBASE_MESSAGING_SENDER_ID || '',
  appId: viteEnv.VITE_FIREBASE_APP_ID || '',
};

export const isFirebaseConfigured = Boolean(firebaseConfig.projectId);

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const db = getFirestore(app);

// Dipanggil oleh src/main.tsx (aman di GitHub Pages/browser tanpa error build)
export async function initAnalyticsSafe(): Promise<void> {
  return;
}

const OWNER_ONLY_COLLECTIONS = new Set([
  'pricing_changes',
  'recipes',
  'min_stock_changes',
  'void_actions',
  'settings',
]);

export function brandCollectionPath(brandSlug: string, subCollection: string): string {
  return `brands/${brandSlug}/${subCollection}`;
}

export function assertRolePermission(role: UserMode, subCollection: string): void {
  if (OWNER_ONLY_COLLECTIONS.has(subCollection) && role !== 'owner') {
    throw new Error(`Akses ditolak: koleksi "${subCollection}" hanya untuk role Owner.`);
  }
}

export interface BrandMetaDoc {
  settings?: Partial<OutletSettings> & {
    brandName?: string;
    costMethod?: 'AVG' | 'FIFO' | OutletSettings['costMethod'];
    taxPct?: number;
  };
  activeShift?: ShiftSession | null;
}

export function subscribeBrandMeta(
  brandSlug: string,
  onData: (meta: BrandMetaDoc) => void
): Unsubscribe {
  const ref = doc(db, 'brands', brandSlug);
  return onSnapshot(ref, (snap) => {
    if (!snap.exists()) {
      onData({});
      return;
    }
    onData(snap.data() as BrandMetaDoc);
  });
}

export async function saveBrandMeta(
  brandSlug: string,
  patch: BrandMetaDoc,
  role: UserMode = 'owner'
): Promise<void> {
  assertRolePermission(role, 'settings');
  const ref = doc(db, 'brands', brandSlug);
  await setDoc(
    ref,
    {
      ...patch,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}

export function subscribeBrandCollection<T extends { id: string }>(
  brandSlug: string,
  subCollection: string,
  onData: (rows: T[]) => void
): Unsubscribe {
  const colRef = collection(db, 'brands', brandSlug, subCollection);
  return onSnapshot(colRef, (snap) => {
    const rows = snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<T, 'id'>),
    })) as T[];
    onData(rows);
  });
}

export async function upsertBrandDoc(
  brandSlug: string,
  subCollection: string,
  docId: string,
  data: Record<string, unknown>,
  role: UserMode = 'owner'
): Promise<void> {
  assertRolePermission(role, subCollection);
  const ref = doc(db, 'brands', brandSlug, subCollection, docId);
  await setDoc(
    ref,
    {
      ...data,
      id: docId,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}

export interface CommitPosTransactionInput {
  brandSlug: string;
  shiftId: string | null;
  cashier: string;
  customerName: string;
  tableOrQueue?: string;
  channel: SalesChannel;
  paymentMethod: PaymentMethod;
  subtotal: number;
  discountAmount: number;
  taxAmount: number;
  total: number;
  amountPaid: number;
  change: number;
  lines: Array<{
    itemId: string;
    name: string;
    qty: number;
    price: number;
    cost: number;
    station?: StockStation;
    note?: string;
  }>;
}

export async function commitPosTransaction(
  input: CommitPosTransactionInput
): Promise<string> {
  const txRef = doc(collection(db, 'brands', input.brandSlug, 'transactions'));
  const ledgerRef = doc(collection(db, 'brands', input.brandSlug, 'ledger'));

  await runTransaction(db, async (tx) => {
    const itemSnaps = await Promise.all(
      input.lines.map((line) =>
        tx.get(doc(db, 'brands', input.brandSlug, 'items', line.itemId))
      )
    );

    let totalCogs = 0;

    input.lines.forEach((line, idx) => {
      const snap = itemSnaps[idx];
      const lineCost = (Number(line.cost) || 0) * line.qty;
      totalCogs += lineCost;

      if (snap && snap.exists()) {
        const data = snap.data() as {
          stock_type?: 'finished' | 'recipe' | 'bundle';
          stock?: number;
          batch_stock?: number;
        };
        if (data.stock_type === 'recipe') {
          const prevBatch = Number(data.batch_stock) || 0;
          if (prevBatch > 0) {
            tx.update(snap.ref, {
              batch_stock: Math.max(0, prevBatch - line.qty),
            });
          }
        } else if (data.stock_type !== 'bundle') {
          const prevStock = Number(data.stock) || 0;
          tx.update(snap.ref, {
            stock: Math.max(0, prevStock - line.qty),
          });
        }
      }
    });

    tx.set(txRef, {
      ...input,
      id: txRef.id,
      cogs: totalCogs,
      status: 'completed',
      createdAt: serverTimestamp(),
    });

    tx.set(ledgerRef, {
      type: 'pos_sale',
      direction: 'in',
      amount: input.total,
      cogs: totalCogs,
      shiftId: input.shiftId,
      customerName: input.customerName,
      transactionId: txRef.id,
      note: `POS #${txRef.id.slice(-6).toUpperCase()} · ${input.customerName} (${input.paymentMethod})`,
      createdAt: serverTimestamp(),
    });
  });

  return txRef.id;
}
