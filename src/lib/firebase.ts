import { getApps, initializeApp } from 'firebase/app';
import { getAnalytics, isSupported as isAnalyticsSupported, type Analytics } from 'firebase/analytics';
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
import type { AppState, MenuItem, PaymentMethod, SalesChannel } from './types';

export const firebaseConfig = {
  apiKey: 'AIzaSyBvhtURz5jubR_CZqhwCxLPeUcesntU9Rs',
  authDomain: 'kasir-irama-kopi.firebaseapp.com',
  projectId: 'kasir-irama-kopi',
  storageBucket: 'kasir-irama-kopi.firebasestorage.app',
  messagingSenderId: '862896064799',
  appId: '1:862896064799:web:df7dc24d3bf9a4ceca882a',
  measurementId: 'G-ZZ42ZZ49CK',
};

export const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
export const db = getFirestore(app);

let analyticsPromise: Promise<Analytics | null> | null = null;
export function initAnalyticsSafe(): Promise<Analytics | null> {
  if (typeof window === 'undefined') return Promise.resolve(null);
  if (!analyticsPromise) {
    analyticsPromise = isAnalyticsSupported()
      .then((supported) => (supported ? getAnalytics(app) : null))
      .catch(() => null);
  }
  return analyticsPromise;
}

export interface CheckoutLine {
  itemId: string;
  name: string;
  qty: number;
  price: number;
  cost: number;
  station?: MenuItem['station'];
  note?: string;
}

export interface CheckoutPayload {
  brandSlug: string;
  shiftId: string | null;
  cashier: string;
  customerName?: string;
  tableOrQueue?: string;
  channel: SalesChannel;
  paymentMethod: PaymentMethod;
  subtotal: number;
  discountAmount: number;
  taxAmount: number;
  total: number;
  amountPaid?: number;
  change?: number;
  lines: CheckoutLine[];
}

export function subscribeBrandCollection<T>(
  brandSlug: string,
  subcollection: string,
  onChange: (rows: T[]) => void
): Unsubscribe {
  const colRef = collection(db, 'brands', brandSlug, subcollection);
  return onSnapshot(colRef, (snap) => {
    const rows = snap.docs.map((d) => ({ id: d.id, ...d.data() })) as T[];
    onChange(rows);
  });
}

export function subscribeBrandMeta(
  brandSlug: string,
  onMeta: (meta: Partial<AppState>) => void
): Unsubscribe {
  const ref = doc(db, 'brands', brandSlug);
  return onSnapshot(ref, (snap) => {
    if (snap.exists()) {
      onMeta(snap.data() as Partial<AppState>);
    }
  });
}

export async function saveBrandMeta(brandSlug: string, patch: Partial<AppState>): Promise<void> {
  const ref = doc(db, 'brands', brandSlug);
  await setDoc(ref, { ...patch, updatedAt: serverTimestamp() }, { merge: true });
}

export async function upsertBrandDoc(
  brandSlug: string,
  subcollection: string,
  id: string,
  data: Record<string, unknown>
): Promise<void> {
  const ref = doc(db, 'brands', brandSlug, subcollection, id);
  await setDoc(ref, { ...data, updatedAt: serverTimestamp() }, { merge: true });
}

export async function commitPosTransaction(payload: CheckoutPayload): Promise<string> {
  const brandRef = doc(db, 'brands', payload.brandSlug);
  const txRef = doc(collection(db, 'brands', payload.brandSlug, 'transactions'));
  const ledgerRef = doc(collection(db, 'brands', payload.brandSlug, 'ledger'));
  const stockLogRef = doc(collection(db, 'brands', payload.brandSlug, 'stockLogs'));

  await runTransaction(db, async (tx) => {
    const itemSnaps = await Promise.all(
      payload.lines.map((line) =>
        tx.get(doc(db, 'brands', payload.brandSlug, 'items', line.itemId))
      )
    );

    const ingredientIds = new Set<string>();
    itemSnaps.forEach((snap, idx) => {
      if (!snap.exists()) return;
      const item = snap.data() as MenuItem;
      const qty = payload.lines[idx].qty;
      if (item.stock_type === 'recipe' && item.recipe?.length) {
        const coveredByBatch = Math.min(Number(item.batch_stock ?? 0), qty);
        if (qty - coveredByBatch > 0) {
          item.recipe.forEach((r) => ingredientIds.add(r.ingredientId));
        }
      }
    });

    const ingSnaps = await Promise.all(
      Array.from(ingredientIds).map(async (ingId) => ({
        ingId,
        snap: await tx.get(doc(db, 'brands', payload.brandSlug, 'ingredients', ingId)),
      }))
    );

    const ingStockMap = new Map<string, number>();
    ingSnaps.forEach(({ ingId, snap }) => {
      if (snap.exists()) {
        ingStockMap.set(ingId, Number(snap.data().stock ?? 0));
      }
    });

    let totalCogs = 0;

    for (let i = 0; i < payload.lines.length; i++) {
      const line = payload.lines[i];
      const snap = itemSnaps[i];
      if (!snap.exists()) {
        totalCogs += line.cost * line.qty;
        continue;
      }

      const item = snap.data() as MenuItem;
      const unitCost = Number(item.avg_cost_per_unit ?? line.cost ?? 0);
      totalCogs += unitCost * line.qty;

      if (item.stock_type === 'recipe' && item.recipe?.length) {
        const currentBatch = Number(item.batch_stock ?? 0);
        const usedBatch = Math.min(currentBatch, line.qty);
        const remainQty = line.qty - usedBatch;

        tx.update(snap.ref, { batch_stock: Math.max(0, currentBatch - usedBatch) });

        if (remainQty > 0) {
          for (const comp of item.recipe) {
            const nextIng = Math.max(
              0,
              (ingStockMap.get(comp.ingredientId) ?? 0) - comp.qty * remainQty
            );
            ingStockMap.set(comp.ingredientId, nextIng);
            tx.update(
              doc(db, 'brands', payload.brandSlug, 'ingredients', comp.ingredientId),
              { stock: nextIng }
            );
          }
        }
      } else {
        const currentStock = Number(item.stock ?? 0);
        tx.update(snap.ref, { stock: Math.max(0, currentStock - line.qty) });
      }
    }

    tx.set(txRef, {
      shiftId: payload.shiftId,
      cashier: payload.cashier,
      customerName: payload.customerName?.trim() || 'Umum',
      tableOrQueue: payload.tableOrQueue?.trim() || '',
      channel: payload.channel,
      paymentMethod: payload.paymentMethod,
      subtotal: payload.subtotal,
      discountAmount: payload.discountAmount,
      taxAmount: payload.taxAmount,
      total: payload.total,
      amountPaid: payload.amountPaid ?? payload.total,
      change: payload.change ?? 0,
      cogs: totalCogs,
      lines: payload.lines,
      createdAt: serverTimestamp(),
    });

    tx.set(ledgerRef, {
      type: 'sale_income',
      direction: 'in',
      txId: txRef.id,
      shiftId: payload.shiftId,
      customerName: payload.customerName?.trim() || 'Umum',
      paymentMethod: payload.paymentMethod,
      amount: payload.total,
      cogs: totalCogs,
      note: `POS ${payload.channel} (${payload.paymentMethod})`,
      createdAt: serverTimestamp(),
    });

    tx.set(stockLogRef, {
      type: 'sale',
      txId: txRef.id,
      shiftId: payload.shiftId,
      lines: payload.lines,
      createdAt: serverTimestamp(),
    });

    tx.set(brandRef, { lastTxAt: serverTimestamp() }, { merge: true });
  });

  return txRef.id;
}
