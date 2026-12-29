import React, { useMemo, useState } from 'react';
import { Wallet, ArrowDownCircle, ArrowUpCircle, PackagePlus, ClipboardCheck } from 'lucide-react';
import type { Shift, SidebarRoute } from '../lib/types';
import { formatRupiah } from '../lib/format';
import { DataPortBar } from './DataPortBar';
import {
  downloadCsvTemplate,
  exportRowsToCsv,
  exportRowsToJson,
  parseImportedFile,
} from '../lib/dataPort';
import { upsertBrandDoc } from '../lib/firebase';

export interface LedgerEntry {
  id: string;
  type: string;
  direction: 'in' | 'out';
  amount: number;
  cogs?: number;
  note?: string;
  customerName?: string;
  shiftId?: string | null;
}

export interface PurchaseEntry {
  id: string;
  supplier: string;
  itemName: string;
  qty: number;
  unitCost: number;
  total: number;
}

export interface ConsignmentEntry {
  id: string;
  partner: string;
  itemName: string;
  qty: number;
  partnerShare: number;
  storeShare: number;
}

export interface ExpenseEntry {
  id: string;
  category: string;
  note: string;
  amount: number;
}

interface FinanceViewProps {
  route: Extract<SidebarRoute, 'purchases' | 'consignment' | 'finance' | 'reports'>;
  brandSlug: string;
  activeShift: Shift | null;
  ledger: LedgerEntry[];
  purchases: PurchaseEntry[];
  consignments: ConsignmentEntry[];
  expenses: ExpenseEntry[];
  onOpenShift: (cashier: string, openingCash: number) => Promise<void>;
  onCloseShift: (closingCash: number, note: string) => Promise<void>;
  onAddPurchase: (payload: Omit<PurchaseEntry, 'id'>) => Promise<void>;
  onAddConsignment: (payload: Omit<ConsignmentEntry, 'id'>) => Promise<void>;
  onAddExpense: (payload: Omit<ExpenseEntry, 'id'>) => Promise<void>;
  onNotify: (msg: string) => void;
}

const exportCsvCompat = exportRowsToCsv as (...args: unknown[]) => void;

export const FinanceView: React.FC<FinanceViewProps> = ({
  route,
  brandSlug,
  activeShift,
  ledger,
  purchases,
  consignments,
  expenses,
  onOpenShift,
  onCloseShift,
  onAddPurchase,
  onAddConsignment,
  onAddExpense,
  onNotify,
}) => {
  const [cashierName, setCashierName] = useState('Kasir');
  const [openingCash, setOpeningCash] = useState('200000');
  const [closingCash, setClosingCash] = useState('0');
  const [shiftNote, setShiftNote] = useState('');

  const [supplier, setSupplier] = useState('');
  const [purItem, setPurItem] = useState('');
  const [purQty, setPurQty] = useState('1');
  const [purUnitCost, setPurUnitCost] = useState('50000');

  const [partner, setPartner] = useState('');
  const [consItem, setConsItem] = useState('');
  const [consQty, setConsQty] = useState('1');
  const [partnerShare, setPartnerShare] = useState('10000');
  const [storeShare, setStoreShare] = useState('5000');

  const [expCategory, setExpCategory] = useState('Operasional');
  const [expNote, setExpNote] = useState('');
  const [expAmount, setExpAmount] = useState('25000');

  const summary = useMemo(() => {
    let income = 0;
    let expense = 0;
    let cogs = 0;
    for (const row of ledger) {
      const amt = Number(row.amount) || 0;
      if (row.direction === 'in') income += amt;
      else expense += amt;
      cogs += Number(row.cogs) || 0;
    }
    const grossProfit = income - cogs;
    const netProfit = grossProfit - expense;
    return { income, expense, cogs, grossProfit, netProfit };
  }, [ledger]);

  const title =
    route === 'purchases'
      ? 'Pembelian Supplier'
      : route === 'consignment'
        ? 'Titip Barang (Konsinyasi)'
        : route === 'reports'
          ? 'Laporan Keuangan & Laba Rugi'
          : 'Keuangan & Shift Kasir';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E4E6E2] bg-white p-4">
        <div>
          <h2 className="text-lg font-bold text-[#141715]">{title}</h2>
          <p className="text-xs text-[#565E59]">
            Semua arus kas, HPP, pembelian, dan konsinyasi tersinkron di <code>brands/{brandSlug}</code>.
          </p>
        </div>

        {route === 'purchases' && (
          <DataPortBar
            label="Pembelian"
            onExportCsv={() =>
              exportCsvCompat(
                `kasir-in-${brandSlug}-purchases.csv`,
                ['id', 'supplier', 'itemName', 'qty', 'unitCost', 'total'],
                purchases.map((p) => [p.id, p.supplier, p.itemName, p.qty, p.unitCost, p.total])
              )
            }
            onExportJson={() => exportRowsToJson(purchases, `kasir-in-${brandSlug}-purchases`)}
            onDownloadTemplate={() =>
              downloadCsvTemplate(
                ['id', 'supplier', 'itemName', 'qty', 'unitCost', 'total'],
                'template-purchases-kasir-in'
              )
            }
            onImportFile={async (file) => {
              const rows = await parseImportedFile<Record<string, string>>(file);
              for (let i = 0; i < rows.length; i++) {
                const r = rows[i];
                if (!r.itemName?.trim()) continue;
                const qty = Math.max(1, Number(r.qty) || 1);
                const unitCost = Math.max(0, Number(r.unitCost) || 0);
                const total = Number(r.total) || qty * unitCost;
                const id = r.id?.trim() || `pur-${Date.now()}-${i}`;
                await upsertBrandDoc(brandSlug, 'purchases', id, {
                  id,
                  supplier: r.supplier?.trim() || 'Supplier',
                  itemName: r.itemName.trim(),
                  qty,
                  unitCost,
                  total,
                });
              }
              onNotify(`Impor ${rows.length} pembelian selesai.`);
            }}
          />
        )}

        {route === 'consignment' && (
          <DataPortBar
            label="Konsinyasi"
            onExportCsv={() =>
              exportCsvCompat(
                `kasir-in-${brandSlug}-consignments.csv`,
                ['id', 'partner', 'itemName', 'qty', 'partnerShare', 'storeShare'],
                consignments.map((c) => [c.id, c.partner, c.itemName, c.qty, c.partnerShare, c.storeShare])
              )
            }
            onExportJson={() => exportRowsToJson(consignments, `kasir-in-${brandSlug}-consignments`)}
            onDownloadTemplate={() =>
              downloadCsvTemplate(
                ['id', 'partner', 'itemName', 'qty', 'partnerShare', 'storeShare'],
                'template-consignment-kasir-in'
              )
            }
            onImportFile={async (file) => {
              const rows = await parseImportedFile<Record<string, string>>(file);
              for (let i = 0; i < rows.length; i++) {
                const r = rows[i];
                if (!r.itemName?.trim()) continue;
                const id = r.id?.trim() || `cons-${Date.now()}-${i}`;
                await upsertBrandDoc(brandSlug, 'consignments', id, {
                  id,
                  partner: r.partner?.trim() || 'Mitra',
                  itemName: r.itemName.trim(),
                  qty: Math.max(1, Number(r.qty) || 1),
                  partnerShare: Math.max(0, Number(r.partnerShare) || 0),
                  storeShare: Math.max(0, Number(r.storeShare) || 0),
                });
              }
              onNotify(`Impor ${rows.length} data konsinyasi selesai.`);
            }}
          />
        )}

        {(route === 'finance' || route === 'reports') && (
          <DataPortBar
            label="Buku Kas"
            onExportCsv={() =>
              exportCsvCompat(
                `kasir-in-${brandSlug}-ledger.csv`,
                ['id', 'type', 'direction', 'amount', 'cogs', 'customerName', 'note'],
                ledger.map((row) => [
                  row.id,
                  row.type,
                  row.direction,
                  row.amount,
                  row.cogs ?? 0,
                  row.customerName ?? '',
                  row.note ?? '',
                ])
              )
            }
            onExportJson={() => exportRowsToJson(ledger, `kasir-in-${brandSlug}-ledger`)}
            onDownloadTemplate={() =>
              downloadCsvTemplate(
                ['id', 'type', 'direction', 'amount', 'cogs', 'note'],
                'template-ledger-kasir-in'
              )
            }
            onImportFile={async (file) => {
              const rows = await parseImportedFile<Record<string, string>>(file);
              for (let i = 0; i < rows.length; i++) {
                const r = rows[i];
                const amount = Number(r.amount) || 0;
                if (amount <= 0) continue;
                const id = r.id?.trim() || `led-${Date.now()}-${i}`;
                await upsertBrandDoc(brandSlug, 'ledger', id, {
                  id,
                  type: r.type?.trim() || 'manual',
                  direction: r.direction === 'out' ? 'out' : 'in',
                  amount,
                  cogs: Math.max(0, Number(r.cogs) || 0),
                  note: r.note?.trim() || 'Import buku kas',
                });
              }
              onNotify(`Impor ${rows.length} baris buku kas selesai.`);
            }}
          />
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-[#E4E6E2] bg-white p-4">
          <div className="flex items-center gap-1.5 text-xs text-[#565E59]">
            <ArrowDownCircle className="h-4 w-4 text-[#059669]" />
            <span>Kas Masuk</span>
          </div>
          <div className="mt-1 text-base font-bold text-[#141715] tabular-nums">
            {formatRupiah(summary.income)}
          </div>
        </div>
        <div className="rounded-2xl border border-[#E4E6E2] bg-white p-4">
          <div className="flex items-center gap-1.5 text-xs text-[#565E59]">
            <ArrowUpCircle className="h-4 w-4 text-[#DC2626]" />
            <span>Kas Keluar / Beban</span>
          </div>
          <div className="mt-1 text-base font-bold text-[#141715] tabular-nums">
            {formatRupiah(summary.expense)}
          </div>
        </div>
        <div className="rounded-2xl border border-[#E4E6E2] bg-white p-4">
          <div className="flex items-center gap-1.5 text-xs text-[#565E59]">
            <PackagePlus className="h-4 w-4 text-[#D97706]" />
            <span>Laba Kotor (HPP)</span>
          </div>
          <div className="mt-1 text-base font-bold text-[#141715] tabular-nums">
            {formatRupiah(summary.grossProfit)}
          </div>
        </div>
        <div className="rounded-2xl border border-[#E4E6E2] bg-white p-4">
          <div className="flex items-center gap-1.5 text-xs text-[#565E59]">
            <Wallet className="h-4 w-4 text-[#1B4332]" />
            <span>Laba Bersih</span>
          </div>
          <div className="mt-1 text-base font-bold text-[#1B4332] tabular-nums">
            {formatRupiah(summary.netProfit)}
          </div>
        </div>
      </div>

      {(route === 'finance' || route === 'reports') && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-3 rounded-2xl border border-[#E4E6E2] bg-white p-4">
            <div className="flex items-center gap-2 text-sm font-bold text-[#141715]">
              <ClipboardCheck className="h-4 w-4 text-[#1B4332]" />
              <span>Shift Kasir</span>
            </div>

            {!activeShift ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void onOpenShift(cashierName.trim() || 'Kasir', Math.max(0, Number(openingCash) || 0));
                }}
                className="space-y-2.5"
              >
                <input
                  type="text"
                  value={cashierName}
                  onChange={(e) => setCashierName(e.target.value)}
                  placeholder="Nama kasir"
                  className="h-10 w-full rounded-xl border border-[#D4D8D1] px-3 text-sm"
                  required
                />
                <input
                  type="number"
                  value={openingCash}
                  onChange={(e) => setOpeningCash(e.target.value)}
                  placeholder="Modal awal (Rp)"
                  className="h-10 w-full rounded-xl border border-[#D4D8D1] px-3 text-sm"
                />
                <button
                  type="submit"
                  className="h-10 w-full rounded-xl bg-[#1B4332] text-sm font-bold text-white cursor-pointer"
                >
                  Buka Shift
                </button>
              </form>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void onCloseShift(Math.max(0, Number(closingCash) || 0), shiftNote.trim());
                  setShiftNote('');
                }}
                className="space-y-2.5"
              >
                <div className="rounded-xl bg-[#ECFDF5] p-3 text-xs text-[#065F46]">
                  Shift aktif: <strong>{activeShift.cashierName}</strong> · Modal awal{' '}
                  <strong>{formatRupiah(activeShift.openingCash)}</strong>
                </div>
                <input
                  type="number"
                  value={closingCash}
                  onChange={(e) => setClosingCash(e.target.value)}
                  placeholder="Kas akhir fisik (Rp)"
                  className="h-10 w-full rounded-xl border border-[#D4D8D1] px-3 text-sm"
                />
                <input
                  type="text"
                  value={shiftNote}
                  onChange={(e) => setShiftNote(e.target.value)}
                  placeholder="Catatan tutup shift"
                  className="h-10 w-full rounded-xl border border-[#D4D8D1] px-3 text-sm"
                />
                <button
                  type="submit"
                  className="h-10 w-full rounded-xl bg-[#991B1B] text-sm font-bold text-white cursor-pointer"
                >
                  Tutup Shift
                </button>
              </form>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              const amt = Math.max(0, Number(expAmount) || 0);
              if (!expNote.trim() || amt <= 0) return;
              void onAddExpense({
                category: expCategory.trim() || 'Operasional',
                note: expNote.trim(),
                amount: amt,
              });
              setExpNote('');
            }}
            className="space-y-2.5 rounded-2xl border border-[#E4E6E2] bg-white p-4"
          >
            <div className="text-sm font-bold text-[#141715]">Catat Pengeluaran Operasional</div>
            <input
              type="text"
              value={expCategory}
              onChange={(e) => setExpCategory(e.target.value)}
              placeholder="Kategori (listrik, es batu, plastik)"
              className="h-10 w-full rounded-xl border border-[#D4D8D1] px-3 text-sm"
            />
            <input
              type="text"
              value={expNote}
              onChange={(e) => setExpNote(e.target.value)}
              placeholder="Keterangan pengeluaran *"
              className="h-10 w-full rounded-xl border border-[#D4D8D1] px-3 text-sm"
              required
            />
            <input
              type="number"
              value={expAmount}
              onChange={(e) => setExpAmount(e.target.value)}
              placeholder="Nominal (Rp)"
              className="h-10 w-full rounded-xl border border-[#D4D8D1] px-3 text-sm"
            />
            <button
              type="submit"
              className="h-10 w-full rounded-xl bg-[#141715] text-sm font-bold text-white cursor-pointer"
            >
              Simpan Pengeluaran
            </button>
          </form>
        </div>
      )}

      {route === 'purchases' && (
        <div className="space-y-3">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!purItem.trim()) return;
              const qty = Math.max(1, Number(purQty) || 1);
              const unitCost = Math.max(0, Number(purUnitCost) || 0);
              void onAddPurchase({
                supplier: supplier.trim() || 'Supplier',
                itemName: purItem.trim(),
                qty,
                unitCost,
                total: qty * unitCost,
              });
              setPurItem('');
            }}
            className="grid gap-2 rounded-2xl border border-[#E4E6E2] bg-white p-4 sm:grid-cols-5"
          >
            <input
              type="text"
              value={supplier}
              onChange={(e) => setSupplier(e.target.value)}
              placeholder="Supplier"
              className="h-10 rounded-xl border border-[#D4D8D1] px-3 text-sm"
            />
            <input
              type="text"
              value={purItem}
              onChange={(e) => setPurItem(e.target.value)}
              placeholder="Nama barang/bahan *"
              className="h-10 rounded-xl border border-[#D4D8D1] px-3 text-sm"
              required
            />
            <input
              type="number"
              value={purQty}
              onChange={(e) => setPurQty(e.target.value)}
              placeholder="Qty"
              className="h-10 rounded-xl border border-[#D4D8D1] px-3 text-sm"
            />
            <input
              type="number"
              value={purUnitCost}
              onChange={(e) => setPurUnitCost(e.target.value)}
              placeholder="Harga satuan"
              className="h-10 rounded-xl border border-[#D4D8D1] px-3 text-sm"
            />
            <button
              type="submit"
              className="h-10 rounded-xl bg-[#1B4332] text-sm font-bold text-white cursor-pointer"
            >
              Simpan
            </button>
          </form>

          <div className="divide-y divide-[#EEF0EC] rounded-2xl border border-[#E4E6E2] bg-white">
            {purchases.map((p) => (
              <div key={p.id} className="flex items-center justify-between p-4 text-sm">
                <div>
                  <div className="font-bold">{p.itemName}</div>
                  <div className="text-xs text-[#565E59]">
                    {p.supplier} · {p.qty} × {formatRupiah(p.unitCost)}
                  </div>
                </div>
                <div className="font-bold tabular-nums">{formatRupiah(p.total)}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {route === 'consignment' && (
        <div className="space-y-3">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!consItem.trim()) return;
              void onAddConsignment({
                partner: partner.trim() || 'Mitra',
                itemName: consItem.trim(),
                qty: Math.max(1, Number(consQty) || 1),
                partnerShare: Math.max(0, Number(partnerShare) || 0),
                storeShare: Math.max(0, Number(storeShare) || 0),
              });
              setConsItem('');
            }}
            className="grid gap-2 rounded-2xl border border-[#E4E6E2] bg-white p-4 sm:grid-cols-6"
          >
            <input
              type="text"
              value={partner}
              onChange={(e) => setPartner(e.target.value)}
              placeholder="Mitra"
              className="h-10 rounded-xl border border-[#D4D8D1] px-3 text-sm"
            />
            <input
              type="text"
              value={consItem}
              onChange={(e) => setConsItem(e.target.value)}
              placeholder="Produk *"
              className="h-10 rounded-xl border border-[#D4D8D1] px-3 text-sm"
              required
            />
            <input
              type="number"
              value={consQty}
              onChange={(e) => setConsQty(e.target.value)}
              placeholder="Qty"
              className="h-10 rounded-xl border border-[#D4D8D1] px-3 text-sm"
            />
            <input
              type="number"
              value={partnerShare}
              onChange={(e) => setPartnerShare(e.target.value)}
              placeholder="Setoran mitra"
              className="h-10 rounded-xl border border-[#D4D8D1] px-3 text-sm"
            />
            <input
              type="number"
              value={storeShare}
              onChange={(e) => setStoreShare(e.target.value)}
              placeholder="Komisi toko"
              className="h-10 rounded-xl border border-[#D4D8D1] px-3 text-sm"
            />
            <button
              type="submit"
              className="h-10 rounded-xl bg-[#1B4332] text-sm font-bold text-white cursor-pointer"
            >
              Simpan
            </button>
          </form>

          <div className="divide-y divide-[#EEF0EC] rounded-2xl border border-[#E4E6E2] bg-white">
            {consignments.map((c) => (
              <div key={c.id} className="flex items-center justify-between p-4 text-sm">
                <div>
                  <div className="font-bold">{c.itemName}</div>
                  <div className="text-xs text-[#565E59]">
                    {c.partner} · Qty {c.qty}
                  </div>
                </div>
                <div className="text-right text-xs tabular-nums">
                  <div>Mitra: {formatRupiah(c.partnerShare)}</div>
                  <div className="font-bold text-[#1B4332]">Toko: {formatRupiah(c.storeShare)}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {(route === 'finance' || route === 'reports') && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="divide-y divide-[#EEF0EC] rounded-2xl border border-[#E4E6E2] bg-white">
            <div className="px-4 py-3 text-xs font-bold uppercase text-[#565E59]">
              Buku Kas Terkoneksi ({ledger.length})
            </div>
            {ledger.map((row) => (
              <div key={row.id} className="flex items-center justify-between px-4 py-3 text-xs">
                <div>
                  <div className="font-bold text-[#141715]">
                    {row.note || row.type} {row.customerName ? `· ${row.customerName}` : ''}
                  </div>
                  <div className="text-[#565E59]">{row.direction === 'in' ? 'Masuk' : 'Keluar'}</div>
                </div>
                <div
                  className={`font-bold tabular-nums ${
                    row.direction === 'in' ? 'text-[#059669]' : 'text-[#DC2626]'
                  }`}
                >
                  {row.direction === 'in' ? '+' : '-'}
                  {formatRupiah(row.amount)}
                </div>
              </div>
            ))}
          </div>

          <div className="divide-y divide-[#EEF0EC] rounded-2xl border border-[#E4E6E2] bg-white">
            <div className="px-4 py-3 text-xs font-bold uppercase text-[#565E59]">
              Pengeluaran Operasional ({expenses.length})
            </div>
            {expenses.map((exp) => (
              <div key={exp.id} className="flex items-center justify-between px-4 py-3 text-xs">
                <div>
                  <div className="font-bold text-[#141715]">{exp.note}</div>
                  <div className="text-[#565E59]">{exp.category}</div>
                </div>
                <div className="font-bold text-[#DC2626] tabular-nums">
                  -{formatRupiah(exp.amount)}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
```[cite: 17, 18]

---

### 2. Ganti Utuh `src/App.tsx`

```tsx
import React, { useEffect, useMemo, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  runTransaction,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import {
  BarChart3,
  Boxes,
  ClipboardList,
  CreditCard,
  Layers,
  Menu,
  Package,
  ReceiptText,
  Settings,
  ShoppingCart,
  Tag,
  Truck,
  Wallet,
  X,
} from 'lucide-react';
import {
  db,
  saveBrandMeta,
  subscribeBrandCollection,
  subscribeBrandMeta,
  upsertBrandDoc,
} from './lib/firebase';
import {
  defaultChannelPricing,
  formatRupiah,
  resolveBrandSlugFromUrl,
  todayIsoDate,
} from './lib/format';
import type {
  AppState,
  CategoryRecord,
  CostMethod,
  Ingredient,
  MenuItem,
  OutletSettings,
  PromoRecord,
  Shift,
  SidebarRoute,
  TaxMode,
} from './lib/types';
import { PosView } from './components/PosView';
import {
  ManagementViews,
  type ManagementHandlers,
  type ManagementRoute,
} from './components/ManagementViews';
import {
  FinanceView,
  type ConsignmentEntry,
  type ExpenseEntry,
  type LedgerEntry,
  type PurchaseEntry,
} from './components/FinanceView';

const NAV_GROUPS: Array<{
  title: string;
  items: Array<{
    route: SidebarRoute;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }>;
}> = [
  {
    title: 'Operasional',
    items: [
      { route: 'pos', label: 'Transaksi Penjualan', icon: ShoppingCart },
      { route: 'purchases', label: 'Pembelian Supplier', icon: Truck },
      { route: 'consignment', label: 'Titip Barang', icon: Package },
    ],
  },
  {
    title: 'Katalog & Stok',
    items: [
      { route: 'mgmt_items', label: 'Barang / Jasa', icon: Boxes },
      { route: 'mgmt_categories', label: 'Kategori', icon: Layers },
      { route: 'mgmt_stock', label: 'Stok Bahan', icon: ClipboardList },
      { route: 'mgmt_opname', label: 'Stok Opname', icon: ReceiptText },
      { route: 'mgmt_recipes', label: 'Resep', icon: CreditCard },
      { route: 'mgmt_bundles', label: 'Bundling', icon: Package },
      { route: 'mgmt_promos', label: 'Promo', icon: Tag },
    ],
  },
  {
    title: 'Keuangan',
    items: [
      { route: 'finance', label: 'Shift', icon: Wallet },
      { route: 'reports', label: 'Laporan', icon: BarChart3 },
      { route: 'settings', label: 'Pengaturan', icon: Settings },
    ],
  },
];

const MANAGEMENT_ROUTES = new Set<SidebarRoute>([
  'mgmt_items',
  'mgmt_categories',
  'mgmt_stock',
  'mgmt_opname',
  'mgmt_recipes',
  'mgmt_bundles',
  'mgmt_promos',
]);

const FINANCE_ROUTES = new Set<SidebarRoute>([
  'purchases',
  'consignment',
  'finance',
  'reports',
]);

function createDefaultSettings(brandSlug: string, defaultBrandName: string): OutletSettings {
  return {
    tenantId: brandSlug,
    outletName: defaultBrandName,
    outletAddress: '',
    outletPhone: '',
    receiptFooter: 'Terima kasih telah berkunjung',
    defaultPaperWidth: '58mm',
    cashierName: 'Kasir',
    costMethod: 'average',
    ownerAutoLockMinutes: 15,
    targetMarginPct: 65,
    shiftDiffTolerance: 0,
    themeAccent: '#1B4332',
    themeBg: '#F4F6F4',
    taxEnabled: false,
    taxName: 'Pajak',
    taxRatePct: 0,
    taxInclusive: false,
    demoModeEnabled: false,
    printers: {
      customer: { enabled: true, paperWidth: '58mm', method: 'browser' },
      kitchen: { enabled: false, paperWidth: '58mm', method: 'browser' },
      bar: { enabled: false, paperWidth: '58mm', method: 'browser' },
    },
  };
}

export default function App() {
  const brandSlug = useMemo(() => resolveBrandSlugFromUrl(), []);
  const defaultBrandName = brandSlug === 'irama-kopi' ? 'Irama Kopi' : brandSlug;

  const [route, setRoute] = useState<SidebarRoute>('pos');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [customerName, setCustomerName] = useState('');
  const [toast, setToast] = useState<string | null>(null);

  const [activeShift, setActiveShift] = useState<Shift | null>(null);
  const [categories, setCategories] = useState<CategoryRecord[]>([]);
  const [ingredients, setIngredients] = useState<Ingredient[]>([]);
  const [items, setItems] = useState<MenuItem[]>([]);
  const [promos, setPromos] = useState<PromoRecord[]>([]);
  const [ledger, setLedger] = useState<LedgerEntry[]>([]);
  const [purchases, setPurchases] = useState<PurchaseEntry[]>([]);
  const [consignments, setConsignments] = useState<ConsignmentEntry[]>([]);
  const [expenses, setExpenses] = useState<ExpenseEntry[]>([]);
  const [settings, setSettings] = useState<OutletSettings>(() =>
    createDefaultSettings(brandSlug, defaultBrandName)
  );

  const notify = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3500);
  };

  const runSafe = async (label: string, fn: () => Promise<void>) => {
    try {
      await fn();
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      notify(`Gagal ${label}: ${detail}`);
    }
  };

  useEffect(() => {
    const fallback = createDefaultSettings(brandSlug, defaultBrandName);
    const unsubs = [
      subscribeBrandMeta(brandSlug, (meta) => {
        const rawSettings = (meta.settings ?? {}) as Partial<OutletSettings> & {
          brandName?: string;
          taxPct?: number;
          costMethod?: CostMethod | 'AVG' | 'FIFO';
        };
        const rawCost = rawSettings.costMethod as string | undefined;
        const mappedCost: CostMethod =
          rawCost === 'latest' || rawCost === 'FIFO' ? 'latest' : 'average';
        const mappedRate =
          typeof rawSettings.taxRatePct === 'number'
            ? rawSettings.taxRatePct
            : typeof rawSettings.taxPct === 'number'
              ? rawSettings.taxPct
              : fallback.taxRatePct;

        setSettings((prev) => ({
          ...fallback,
          ...prev,
          ...rawSettings,
          tenantId: brandSlug,
          outletName: rawSettings.outletName || rawSettings.brandName || defaultBrandName,
          costMethod: mappedCost,
          taxRatePct: mappedRate,
          taxEnabled:
            typeof rawSettings.taxEnabled === 'boolean' ? rawSettings.taxEnabled : mappedRate > 0,
          printers: {
            ...fallback.printers,
            ...(rawSettings.printers ?? {}),
          },
        }));

        if (meta.activeShift !== undefined) {
          const rawShift = meta.activeShift as (Shift & { cashier?: string }) | null;
          setActiveShift(
            rawShift
              ? {
                  ...rawShift,
                  cashierName: rawShift.cashierName || rawShift.cashier || 'Kasir',
                }
              : null
          );
        }
      }),
      subscribeBrandCollection<CategoryRecord>(brandSlug, 'categories', setCategories),
      subscribeBrandCollection<Ingredient>(brandSlug, 'ingredients', setIngredients),
      subscribeBrandCollection<MenuItem>(brandSlug, 'items', setItems),
      subscribeBrandCollection<PromoRecord>(brandSlug, 'promos', setPromos),
      subscribeBrandCollection<LedgerEntry>(brandSlug, 'ledger', setLedger),
      subscribeBrandCollection<PurchaseEntry>(brandSlug, 'purchases', setPurchases),
      subscribeBrandCollection<ConsignmentEntry>(brandSlug, 'consignments', setConsignments),
      subscribeBrandCollection<ExpenseEntry>(brandSlug, 'expenses', setExpenses),
    ];

    return () => {
      unsubs.forEach((fn) => fn());
    };
  }, [brandSlug, defaultBrandName]);

  const appState: AppState = useMemo(
    () => ({
      categories,
      ingredients,
      items,
      promos,
      staff: [],
      consignments: [],
      heldBills: [],
      transactions: [],
      cashMovements: [],
      financeEntries: [],
      supplierPurchases: [],
      stockLogs: [],
      shifts: activeShift ? [activeShift] : [],
      auditLogs: [],
      settings,
      orderSequence: 1,
    }),
    [categories, ingredients, items, promos, activeShift, settings]
  );

  const managementHandlers: ManagementHandlers = {
    onOpenPriceEditor: () => {
      notify('Editor harga 4 channel segera terhubung di modul berikutnya.');
    },
    onAddIngredient: (payload) => {
      void runSafe('tambah bahan baku', async () => {
        const nowIso = new Date().toISOString();
        const id = `ing-${Date.now()}`;
        const docData: Ingredient = {
          id,
          sku: `BHN-${Date.now().toString().slice(-4)}`,
          name: payload.name,
          unit: payload.unit,
          stock: payload.stock,
          min_stock: payload.min_stock,
          avg_cost_per_unit: payload.avg_cost_per_unit,
          prev_cost_per_unit: payload.avg_cost_per_unit,
          latest_cost_per_unit: payload.avg_cost_per_unit,
          updatedAt: nowIso,
        };
        await upsertBrandDoc(
          brandSlug,
          'ingredients',
          id,
          docData as unknown as Record<string, unknown>
        );
        notify(`Bahan "${payload.name}" ditambahkan.`);
      });
    },
    onRestockIngredient: (
      ingredientId,
      addQty,
      unitCost,
      note,
      costMethod,
      inputUnit,
      conversionFactor
    ) => {
      void runSafe('restok bahan baku', async () => {
        const conv = conversionFactor && conversionFactor > 0 ? conversionFactor : 1;
        const baseQtyAdded = addQty * conv;
        const unitCostPerBase = conv > 0 ? unitCost / conv : unitCost;
        const method = costMethod || settings.costMethod;

        const ingRef = doc(db, 'brands', brandSlug, 'ingredients', ingredientId);
        const ledgerRef = doc(collection(db, 'brands', brandSlug, 'ledger'));
        await runTransaction(db, async (tx) => {
          const snap = await tx.get(ingRef);
          if (!snap.exists()) return;
          const data = snap.data() as Ingredient;
          const prevStock = Number(data.stock) || 0;
          const prevCost = Number(data.avg_cost_per_unit) || 0;
          const nextStock = prevStock + baseQtyAdded;
          const nextAvg =
            method === 'latest'
              ? unitCostPerBase
              : nextStock > 0
                ? Math.round((prevStock * prevCost + baseQtyAdded * unitCostPerBase) / nextStock)
                : unitCostPerBase;

          tx.update(ingRef, {
            stock: nextStock,
            prev_cost_per_unit: prevCost,
            latest_cost_per_unit: unitCostPerBase,
            avg_cost_per_unit: nextAvg,
            updatedAt: new Date().toISOString(),
          });
          tx.set(ledgerRef, {
            type: 'restock',
            direction: 'out',
            amount: Math.round(addQty * unitCost),
            shiftId: activeShift?.id ?? null,
            note: note || `Restok ${data.name} (+${addQty} ${inputUnit || data.unit})`,
            createdAt: serverTimestamp(),
          });
        });
        notify(`Restok +${addQty} ${inputUnit || ''} tersimpan.`);
      });
    },
    onUpdateIngredientMinStock: (ingredientId, minStock) => {
      void runSafe('ubah batas stok minimum', async () => {
        await upsertBrandDoc(brandSlug, 'ingredients', ingredientId, {
          min_stock: minStock,
          updatedAt: new Date().toISOString(),
        });
        notify('Batas stok minimum diperbarui.');
      });
    },
    onDeleteIngredient: (ingredientId) => {
      void runSafe('hapus bahan baku', async () => {
        await deleteDoc(doc(db, 'brands', brandSlug, 'ingredients', ingredientId));
        notify('Bahan baku dihapus.');
      });
    },
    onSaveFinishedItem: (payload) => {
      void runSafe('simpan barang', async () => {
        const nowIso = new Date().toISOString();
        const id = payload.id || `item-${Date.now()}`;
        const existing = items.find((it) => it.id === id);
        const docData: MenuItem = {
          id,
          sku: payload.sku || existing?.sku || `BRG-${Date.now().toString().slice(-4)}`,
          barcode: payload.barcode || existing?.barcode || '',
          name: payload.name,
          category: payload.category,
          stock_type: 'finished',
          station: payload.station,
          sell_price: payload.sell_price,
          channel_pricing: existing?.channel_pricing || defaultChannelPricing(20),
          stock: payload.stock,
          min_stock: payload.min_stock,
          avg_cost_per_unit: payload.avg_cost_per_unit,
          prev_cost_per_unit: existing?.prev_cost_per_unit ?? payload.avg_cost_per_unit,
          latest_cost_per_unit: existing?.latest_cost_per_unit ?? payload.avg_cost_per_unit,
          recipe: existing?.recipe || [],
          batch_stock: existing?.batch_stock || 0,
          taxMode: (payload.taxMode || existing?.taxMode || 'exempt') as TaxMode,
          imageUrl: payload.imageUrl ?? existing?.imageUrl,
          has_drink_modifiers: payload.has_drink_modifiers ?? existing?.has_drink_modifiers,
          unit: payload.unit,
          updatedAt: nowIso,
        };
        await upsertBrandDoc(brandSlug, 'items', id, docData as unknown as Record<string, unknown>);
        notify(`Barang "${payload.name}" tersimpan.`);
      });
    },
    onRestockFinishedItem: (
      itemId,
      addQty,
      unitCost,
      note,
      costMethod,
      inputUnit,
      conversionFactor
    ) => {
      void runSafe('restok barang jadi', async () => {
        const conv = conversionFactor && conversionFactor > 0 ? conversionFactor : 1;
        const baseQtyAdded = addQty * conv;
        const unitCostPerBase = conv > 0 ? unitCost / conv : unitCost;
        const method = costMethod || settings.costMethod;

        const itemRef = doc(db, 'brands', brandSlug, 'items', itemId);
        await runTransaction(db, async (tx) => {
          const snap = await tx.get(itemRef);
          if (!snap.exists()) return;
          const data = snap.data() as MenuItem;
          const prevStock = Number(data.stock) || 0;
          const prevCost = Number(data.avg_cost_per_unit) || 0;
          const nextStock = prevStock + baseQtyAdded;
          const nextAvg =
            method === 'latest'
              ? unitCostPerBase
              : nextStock > 0
                ? Math.round((prevStock * prevCost + baseQtyAdded * unitCostPerBase) / nextStock)
                : unitCostPerBase;
          tx.update(itemRef, {
            stock: nextStock,
            prev_cost_per_unit: prevCost,
            latest_cost_per_unit: unitCostPerBase,
            avg_cost_per_unit: nextAvg,
            updatedAt: new Date().toISOString(),
          });
        });
        notify(`Restok barang +${addQty} ${inputUnit || ''} tersimpan${note ? ` (${note})` : ''}.`);
      });
    },
    onUpdateItemMinStock: (itemId, minStock) => {
      void runSafe('ubah min stok barang', async () => {
        await upsertBrandDoc(brandSlug, 'items', itemId, {
          min_stock: minStock,
          updatedAt: new Date().toISOString(),
        });
        notify('Batas stok minimum diperbarui.');
      });
    },
    onDeleteItem: (itemId) => {
      void runSafe('hapus item', async () => {
        await deleteDoc(doc(db, 'brands', brandSlug, 'items', itemId));
        notify('Item dihapus.');
      });
    },
    onSaveCategory: (payload) => {
      void runSafe('simpan kategori', async () => {
        const id = payload.id || `cat-${Date.now()}`;
        const docData: CategoryRecord = { id, name: payload.name, slug: payload.slug };
        await upsertBrandDoc(
          brandSlug,
          'categories',
          id,
          docData as unknown as Record<string, unknown>
        );
        notify(`Kategori "${payload.name}" tersimpan.`);
      });
    },
    onDeleteCategory: (id) => {
      void runSafe('hapus kategori', async () => {
        await deleteDoc(doc(db, 'brands', brandSlug, 'categories', id));
        notify('Kategori dihapus.');
      });
    },
    onSaveRecipeItem: (payload) => {
      void runSafe('simpan resep', async () => {
        const nowIso = new Date().toISOString();
        const id = payload.id || `rec-${Date.now()}`;
        const existing = items.find((it) => it.id === id);
        const docData: MenuItem = {
          id,
          sku: existing?.sku || `RCP-${Date.now().toString().slice(-4)}`,
          barcode: existing?.barcode || '',
          name: payload.name,
          category: payload.category,
          stock_type: 'recipe',
          station: payload.station,
          sell_price: payload.sell_price,
          channel_pricing: existing?.channel_pricing || defaultChannelPricing(20),
          stock: existing?.stock || 0,
          min_stock: existing?.min_stock || 0,
          avg_cost_per_unit: existing?.avg_cost_per_unit || 0,
          recipe: payload.recipe,
          batch_stock: existing?.batch_stock || 0,
          taxMode: existing?.taxMode || 'exempt',
          imageUrl: payload.imageUrl ?? existing?.imageUrl,
          has_drink_modifiers: payload.has_drink_modifiers,
          unit: payload.unit,
          updatedAt: nowIso,
        };
        await upsertBrandDoc(brandSlug, 'items', id, docData as unknown as Record<string, unknown>);
        notify(`Resep "${payload.name}" tersimpan.`);
      });
    },
    onProduceBatch: (itemId, qty, note) => {
      const target = items.find((i) => i.id === itemId && i.stock_type === 'recipe');
      if (!target) return { ok: false, error: 'Resep tidak ditemukan.' };
      for (const comp of target.recipe) {
        const ing = ingredients.find((i) => i.id === comp.ingredientId);
        if (!ing || ing.stock < comp.qty * qty) {
          return { ok: false, error: `Stok ${ing?.name || 'bahan'} tidak mencukupi.` };
        }
      }
      void runSafe('produksi batch', async () => {
        await runTransaction(db, async (tx) => {
          const itemRef = doc(db, 'brands', brandSlug, 'items', itemId);
          const itemSnap = await tx.get(itemRef);
          if (!itemSnap.exists()) return;
          const curItem = itemSnap.data() as MenuItem;
          for (const comp of target.recipe) {
            const ingRef = doc(db, 'brands', brandSlug, 'ingredients', comp.ingredientId);
            const ingSnap = await tx.get(ingRef);
            if (!ingSnap.exists()) continue;
            const curIng = ingSnap.data() as Ingredient;
            tx.update(ingRef, {
              stock: Math.max(0, (Number(curIng.stock) || 0) - comp.qty * qty),
              updatedAt: new Date().toISOString(),
            });
          }
          tx.update(itemRef, {
            batch_stock: (Number(curItem.batch_stock) || 0) + qty,
            updatedAt: new Date().toISOString(),
          });
        });
        notify(`Produksi ${qty} ${target.unit} ${target.name} tersimpan${note ? ` (${note})` : ''}.`);
      });
      return { ok: true };
    },
    onSaveBundleItem: (payload) => {
      void runSafe('simpan bundling', async () => {
        const nowIso = new Date().toISOString();
        const id = payload.id || `bnd-${Date.now()}`;
        const existing = items.find((it) => it.id === id);
        const normalSum = payload.bundle_items.reduce((sum, b) => {
          const child = items.find((it) => it.id === b.itemId);
          return sum + (child ? child.sell_price * b.qty : 0);
        }, 0);
        const finalPrice =
          payload.pricingMode === 'fixed'
            ? payload.fixedPrice
            : Math.round(normalSum * (1 - Math.min(95, payload.discountPct) / 100));

        const docData: MenuItem = {
          id,
          sku: existing?.sku || `BND-${Date.now().toString().slice(-4)}`,
          barcode: existing?.barcode || '',
          name: payload.name,
          category: payload.category,
          stock_type: 'bundle',
          station: payload.station,
          sell_price: finalPrice,
          channel_pricing: existing?.channel_pricing || defaultChannelPricing(20),
          stock: 0,
          min_stock: 0,
          avg_cost_per_unit: 0,
          recipe: [],
          batch_stock: 0,
          bundle_items: payload.bundle_items,
          bundle_pricing_mode: payload.pricingMode,
          bundle_discount_pct: payload.discountPct,
          imageUrl: payload.imageUrl ?? existing?.imageUrl,
          unit: 'paket',
          updatedAt: nowIso,
        };
        await upsertBrandDoc(brandSlug, 'items', id, docData as unknown as Record<string, unknown>);
        notify(`Bundling "${payload.name}" tersimpan.`);
      });
    },
    onSavePromo: (payload) => {
      void runSafe('simpan promo', async () => {
        const id = payload.id || `promo-${Date.now()}`;
        const docData: PromoRecord = {
          id,
          name: payload.name,
          code: payload.code,
          discountPct: payload.discountPct,
          targetItemId: payload.targetItemId,
          channels: payload.channels,
          startDate: payload.startDate || todayIsoDate(),
          endDate: payload.endDate || todayIsoDate(),
          active: payload.active,
          createdAt: new Date().toISOString(),
        };
        await upsertBrandDoc(
          brandSlug,
          'promos',
          id,
          docData as unknown as Record<string, unknown>
        );
        notify(`Promo ${payload.code} tersimpan.`);
      });
    },
    onTogglePromo: (id) => {
      void runSafe('ubah status promo', async () => {
        const target = promos.find((p) => p.id === id);
        if (!target) return;
        await upsertBrandDoc(brandSlug, 'promos', id, { active: !target.active });
        notify('Status promo diperbarui.');
      });
    },
    onDeletePromo: (id) => {
      void runSafe('hapus promo', async () => {
        await deleteDoc(doc(db, 'brands', brandSlug, 'promos', id));
        notify('Promo dihapus.');
      });
    },
    onSubmitOpname: (entries) => {
      void runSafe('simpan stok opname', async () => {
        const logRef = doc(collection(db, 'brands', brandSlug, 'stockLogs'));
        await runTransaction(db, async (tx) => {
          const deltas: Array<{ targetType: string; targetId: string; diff: number }> = [];
          for (const entry of entries) {
            const sub = entry.targetType === 'ingredient' ? 'ingredients' : 'items';
            const ref = doc(db, 'brands', brandSlug, sub, entry.targetId);
            const snap = await tx.get(ref);
            if (!snap.exists()) continue;
            const prev = Number(snap.data().stock) || 0;
            deltas.push({
              targetType: entry.targetType,
              targetId: entry.targetId,
              diff: entry.physicalStock - prev,
            });
            tx.update(ref, { stock: entry.physicalStock, updatedAt: new Date().toISOString() });
          }
          tx.set(logRef, {
            type: 'opname',
            entries,
            deltas,
            shiftId: activeShift?.id ?? null,
            createdAt: serverTimestamp(),
          });
        });
        notify('Stok opname tersimpan.');
      });
    },
  };

  const handleOpenShift = async (cashier: string, openingCash: number) => {
    await runSafe('buka shift', async () => {
      const shiftId = `shift-${Date.now()}`;
      const session: Shift = {
        id: shiftId,
        cashierName: cashier,
        openingCash,
        openedAt: new Date().toISOString(),
        status: 'open',
      };
      await setDoc(doc(db, 'brands', brandSlug, 'shifts', shiftId), {
        ...session,
        createdAt: serverTimestamp(),
      });
      await saveBrandMeta(brandSlug, { activeShift: session });
      notify(`Shift dibuka untuk ${cashier}.`);
    });
  };

  const handleCloseShift = async (closingCash: number, note: string) => {
    if (!activeShift) return;
    await runSafe('tutup shift', async () => {
      await setDoc(
        doc(db, 'brands', brandSlug, 'shifts', activeShift.id),
        {
          status: 'closed',
          actualCash: closingCash,
          note,
          closedAt: new Date().toISOString(),
        },
        { merge: true }
      );
      await saveBrandMeta(brandSlug, { activeShift: null });
      notify(`Shift ${activeShift.cashierName} ditutup (${formatRupiah(closingCash)}).`);
    });
  };

  const handleAddPurchase = async (payload: Omit<PurchaseEntry, 'id'>) => {
    await runSafe('catat pembelian supplier', async () => {
      const id = `pur-${Date.now()}`;
      await upsertBrandDoc(brandSlug, 'purchases', id, { ...payload, id });
      await upsertBrandDoc(brandSlug, 'ledger', `led-${id}`, {
        type: 'purchase',
        direction: 'out',
        amount: payload.total,
        shiftId: activeShift?.id ?? null,
        note: `Pembelian ${payload.itemName} (${payload.supplier})`,
      });
      notify('Pembelian supplier tercatat di kas.');
    });
  };

  const handleAddConsignment = async (payload: Omit<ConsignmentEntry, 'id'>) => {
    await runSafe('simpan titip barang', async () => {
      const id = `cons-${Date.now()}`;
      await upsertBrandDoc(brandSlug, 'consignments', id, { ...payload, id });
      notify('Data titip barang tersimpan.');
    });
  };

  const handleAddExpense = async (payload: Omit<ExpenseEntry, 'id'>) => {
    await runSafe('catat pengeluaran', async () => {
      const id = `exp-${Date.now()}`;
      await upsertBrandDoc(brandSlug, 'expenses', id, { ...payload, id });
      await upsertBrandDoc(brandSlug, 'ledger', `led-${id}`, {
        type: 'expense',
        direction: 'out',
        amount: payload.amount,
        shiftId: activeShift?.id ?? null,
        note: `${payload.category}: ${payload.note}`,
      });
      notify('Pengeluaran operasional tercatat di kas.');
    });
  };

  const renderSidebarContent = () => (
    <div className="flex h-full flex-col justify-between p-4">
      <div className="space-y-5">
        <div>
          <div className="text-base font-extrabold text-[#141715]">Take It Lab</div>
          <div className="text-xs font-semibold text-[#1B4332]">{settings.outletName}</div>
          <div className="text-[11px] text-[#6B7280]">brands/{brandSlug}</div>
        </div>

        {NAV_GROUPS.map((group) => (
          <div key={group.title} className="space-y-1">
            <div className="px-2.5 text-[11px] font-bold uppercase tracking-wider text-[#6B7280]">
              {group.title}
            </div>
            {group.items.map((nav) => {
              const Icon = nav.icon;
              const active = route === nav.route;
              return (
                <button
                  key={nav.route}
                  type="button"
                  onClick={() => {
                    setRoute(nav.route);
                    setSidebarOpen(false);
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold cursor-pointer ${
                    active
                      ? 'bg-[#1B4332] text-white'
                      : 'text-[#374151] hover:bg-[#F2F4F1]'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{nav.label}</span>
                </button>
              );
            })}
          </div>
        ))}
      </div>

      <div className="rounded-xl border border-[#E4E6E2] bg-[#F8FAF9] p-3 text-[11px] text-[#565E59]">
        <div>Shift: {activeShift ? activeShift.cashierName : 'Belum dibuka'}</div>
        <div>
          Pajak: {settings.taxRatePct}% · HPP:{' '}
          {settings.costMethod === 'latest' ? 'Harga Baru' : 'Moving Avg'}
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#F4F6F4] text-[#141715]">
      <aside className="hidden w-60 shrink-0 border-r border-[#E4E6E2] bg-white lg:block">
        {renderSidebarContent()}
      </aside>

      {sidebarOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="w-64 bg-white shadow-xl">{renderSidebarContent()}</div>
          <button
            type="button"
            aria-label="Tutup menu"
            onClick={() => setSidebarOpen(false)}
            className="flex-1 bg-black/40 cursor-pointer"
          />
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex items-center justify-between border-b border-[#E4E6E2] bg-white px-4 py-3">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#D4D8D1] lg:hidden cursor-pointer"
            >
              {sidebarOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
            <div>
              <div className="text-sm font-bold">
                Take It Lab · <span className="text-[#1B4332]">{settings.outletName}</span>
              </div>
              <div className="text-[11px] text-[#565E59]">
                {activeShift ? `Shift aktif: ${activeShift.cashierName}` : 'Shift nonaktif'}
              </div>
            </div>
          </div>

          <input
            type="text"
            value={customerName}
            onChange={(e) => setCustomerName(e.target.value)}
            placeholder="Nama pemesan..."
            className="h-9 w-40 rounded-xl border border-[#D4D8D1] px-3 text-xs sm:w-56"
          />
        </header>

        {toast && (
          <div className="mx-4 mt-3 rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] px-4 py-2.5 text-xs font-semibold text-[#065F46]">
            {toast}
          </div>
        )}

        <main className="mx-auto w-full max-w-6xl flex-1 p-4">
          {route === 'pos' && (
            <PosView
              brandSlug={brandSlug}
              brandName={settings.outletName}
              activeShift={activeShift as never}
              categories={categories as never}
              items={items}
              promos={promos as never}
              taxPct={settings.taxRatePct}
              customerName={customerName}
              onCustomerNameChange={setCustomerName}
              onNotify={notify}
            />
          )}

          {MANAGEMENT_ROUTES.has(route) && (
            <ManagementViews
              route={route as ManagementRoute}
              state={appState}
              handlers={managementHandlers}
            />
          )}

          {FINANCE_ROUTES.has(route) && (
            <FinanceView
              route={
                route as Extract<
                  SidebarRoute,
                  'purchases' | 'consignment' | 'finance' | 'reports'
                >
              }
              brandSlug={brandSlug}
              activeShift={activeShift as never}
              ledger={ledger}
              purchases={purchases}
              consignments={consignments}
              expenses={expenses}
              onOpenShift={handleOpenShift}
              onCloseShift={handleCloseShift}
              onAddPurchase={handleAddPurchase}
              onAddConsignment={handleAddConsignment}
              onAddExpense={handleAddExpense}
              onNotify={notify}
            />
          )}

          {route === 'settings' && (
            <div className="max-w-lg space-y-3 rounded-2xl border border-[#E4E6E2] bg-white p-5">
              <h2 className="text-base font-bold">Pengaturan Outlet & Pajak</h2>
              <label className="block space-y-1 text-xs font-semibold">
                <span>Nama Outlet</span>
                <input
                  type="text"
                  value={settings.outletName}
                  onChange={(e) =>
                    setSettings((p) => ({ ...p, outletName: e.target.value }))
                  }
                  className="h-10 w-full rounded-xl border border-[#D4D8D1] px-3 text-sm"
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1 text-xs font-semibold">
                  <span>Pajak (%)</span>
                  <input
                    type="number"
                    value={settings.taxRatePct}
                    onChange={(e) => {
                      const nextRate = Math.max(0, Number(e.target.value) || 0);
                      setSettings((p) => ({
                        ...p,
                        taxRatePct: nextRate,
                        taxEnabled: nextRate > 0,
                      }));
                    }}
                    className="h-10 w-full rounded-xl border border-[#D4D8D1] px-3 text-sm"
                  />
                </label>
                <label className="block space-y-1 text-xs font-semibold">
                  <span>Metode HPP</span>
                  <select
                    value={settings.costMethod}
                    onChange={(e) =>
                      setSettings((p) => ({
                        ...p,
                        costMethod: e.target.value === 'latest' ? 'latest' : 'average',
                      }))
                    }
                    className="h-10 w-full rounded-xl border border-[#D4D8D1] px-3 text-sm"
                  >
                    <option value="average">Moving Avg (Rata-rata)</option>
                    <option value="latest">Harga Baru (Terbaru)</option>
                  </select>
                </label>
              </div>
              <button
                type="button"
                onClick={() =>
                  void runSafe('simpan pengaturan', async () => {
                    await saveBrandMeta(brandSlug, { settings });
                    notify('Pengaturan tersimpan ke Firebase.');
                  })
                }
                className="h-10 rounded-xl bg-[#1B4332] px-4 text-sm font-bold text-white cursor-pointer"
              >
                Simpan Pengaturan
              </button>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
```[cite: 19]

Setelah di-commit ke `main`, tunggu 1 run paling atas di **Actions**—kalau hijau, langsung tes simpan 1 kategori/bahan lalu cek dokumennya di `brands/irama-kopi`.
