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
