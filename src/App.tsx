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
import { formatRupiah, resolveBrandSlugFromUrl } from './lib/format';
import type {
  AppState,
  CategoryItem,
  IngredientItem,
  MenuItem,
  PromoItem,
  ShiftSession,
  SidebarRoute,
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
      { route: 'pos', label: 'Kasir (POS)', icon: ShoppingCart },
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
      { route: 'mgmt_recipes', label: 'Resep Racikan', icon: CreditCard },
      { route: 'mgmt_bundles', label: 'Bundling', icon: Package },
      { route: 'mgmt_promos', label: 'Promo', icon: Tag },
    ],
  },
  {
    title: 'Keuangan',
    items: [
      { route: 'finance', label: 'Shift & Kas', icon: Wallet },
      { route: 'reports', label: 'Laporan Laba Rugi', icon: BarChart3 },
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

export default function App() {
  const brandSlug = useMemo(() => resolveBrandSlugFromUrl(), []);
  const defaultBrandName = brandSlug === 'irama-kopi' ? 'Irama Kopi' : brandSlug;

  const [route, setRoute] = useState<SidebarRoute>('pos');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [customerName, setCustomerName] = useState('');
  const [toast, setToast] = useState<string | null>(null);

  const [activeShift, setActiveShift] = useState<ShiftSession | null>(null);
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [ingredients, setIngredients] = useState<IngredientItem[]>([]);
  const [items, setItems] = useState<MenuItem[]>([]);
  const [promos, setPromos] = useState<PromoItem[]>([]);
  const [ledger, setLedger] = useState<LedgerEntry[]>([]);
  const [purchases, setPurchases] = useState<PurchaseEntry[]>([]);
  const [consignments, setConsignments] = useState<ConsignmentEntry[]>([]);
  const [expenses, setExpenses] = useState<ExpenseEntry[]>([]);
  const [settings, setSettings] = useState<AppState['settings']>({
    brandName: defaultBrandName,
    costMethod: 'AVG',
    taxPct: 0,
  });

  const notify = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3500);
  };

  useEffect(() => {
    const unsubs = [
      subscribeBrandMeta(brandSlug, (meta) => {
        if (meta.settings) {
          setSettings((prev) => ({
            ...prev,
            ...meta.settings,
            brandName: meta.settings?.brandName || defaultBrandName,
          }));
        }
        if (meta.activeShift !== undefined) {
          setActiveShift(meta.activeShift);
        }
      }),
      subscribeBrandCollection<CategoryItem>(brandSlug, 'categories', setCategories),
      subscribeBrandCollection<IngredientItem>(brandSlug, 'ingredients', setIngredients),
      subscribeBrandCollection<MenuItem>(brandSlug, 'items', setItems),
      subscribeBrandCollection<PromoItem>(brandSlug, 'promos', setPromos),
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
      brandSlug,
      activeShift,
      categories,
      ingredients,
      items,
      promos,
      settings,
    }),
    [brandSlug, activeShift, categories, ingredients, items, promos, settings]
  );

  const managementHandlers: ManagementHandlers = {
    onNotify: notify,
    onForceSync: (payload) => {
      if (payload.items) setItems(payload.items);
      if (payload.ingredients) setIngredients(payload.ingredients);
      if (payload.categories) setCategories(payload.categories);
      if (payload.promos) setPromos(payload.promos);
    },
    onSaveFinishedItem: async (payload) => {
      const id = payload.id || `item-${Date.now()}`;
      await upsertBrandDoc(brandSlug, 'items', id, {
        ...payload,
        id,
        stock_type: route === 'mgmt_bundles' ? 'bundle' : 'finished',
      });
      notify(`Barang "${payload.name}" tersimpan.`);
    },
    onDeleteItem: async (id) => {
      await deleteDoc(doc(db, 'brands', brandSlug, 'items', id));
      notify('Barang dihapus.');
    },
    onSaveCategory: async (payload) => {
      const id = payload.id || `cat-${Date.now()}`;
      await upsertBrandDoc(brandSlug, 'categories', id, { ...payload, id });
      notify(`Kategori "${payload.name}" tersimpan.`);
    },
    onDeleteCategory: async (id) => {
      await deleteDoc(doc(db, 'brands', brandSlug, 'categories', id));
      notify('Kategori dihapus.');
    },
    onAddIngredient: async (payload) => {
      const id = `ing-${Date.now()}`;
      await upsertBrandDoc(brandSlug, 'ingredients', id, { ...payload, id });
      notify(`Bahan "${payload.name}" ditambahkan.`);
    },
    onUpdateIngredient: async (id, patch) => {
      await upsertBrandDoc(brandSlug, 'ingredients', id, patch as Record<string, unknown>);
      notify('Bahan baku diperbarui.');
    },
    onRestockIngredient: async (id, addQty, unitCost) => {
      const ingRef = doc(db, 'brands', brandSlug, 'ingredients', id);
      const ledgerRef = doc(collection(db, 'brands', brandSlug, 'ledger'));
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(ingRef);
        if (!snap.exists()) return;
        const data = snap.data() as IngredientItem;
        const prevStock = Number(data.stock) || 0;
        const prevCost = Number(data.avg_cost_per_unit) || 0;
        const nextStock = prevStock + addQty;
        const nextAvg =
          settings.costMethod === 'AVG' && nextStock > 0
            ? Math.round((prevStock * prevCost + addQty * unitCost) / nextStock)
            : unitCost || prevCost;

        tx.update(ingRef, { stock: nextStock, avg_cost_per_unit: nextAvg });
        tx.set(ledgerRef, {
          type: 'restock',
          direction: 'out',
          amount: addQty * unitCost,
          shiftId: activeShift?.id ?? null,
          note: `Restok ${data.name} (+${addQty} ${data.unit})`,
          createdAt: serverTimestamp(),
        });
      });
      notify(`Restok +${addQty} tersimpan & tercatat di kas.`);
    },
    onSubmitOpname: async (entries) => {
      const logRef = doc(collection(db, 'brands', brandSlug, 'stockLogs'));
      await runTransaction(db, async (tx) => {
        const deltas: Array<{ ingredientId: string; diff: number }> = [];
        for (const entry of entries) {
          const ref = doc(db, 'brands', brandSlug, 'ingredients', entry.ingredientId);
          const snap = await tx.get(ref);
          if (!snap.exists()) continue;
          const prev = Number(snap.data().stock) || 0;
          deltas.push({ ingredientId: entry.ingredientId, diff: entry.physicalStock - prev });
          tx.update(ref, { stock: entry.physicalStock });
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
    },
    onSavePromo: async (payload) => {
      const id = `promo-${Date.now()}`;
      await upsertBrandDoc(brandSlug, 'promos', id, { ...payload, id });
      notify(`Promo ${payload.code} disimpan.`);
    },
    onTogglePromo: async (id, nextActive) => {
      await upsertBrandDoc(brandSlug, 'promos', id, { active: nextActive });
      notify('Status promo diperbarui.');
    },
  };

  const handleOpenShift = async (cashier: string, openingCash: number) => {
    const shiftId = `shift-${Date.now()}`;
    const session: ShiftSession = {
      id: shiftId,
      cashier,
      openingCash,
      openedAt: new Date().toISOString(),
    };
    await setDoc(doc(db, 'brands', brandSlug, 'shifts', shiftId), {
      ...session,
      status: 'open',
      createdAt: serverTimestamp(),
    });
    await saveBrandMeta(brandSlug, { activeShift: session });
    notify(`Shift dibuka untuk ${cashier}.`);
  };

  const handleCloseShift = async (closingCash: number, note: string) => {
    if (!activeShift) return;
    await setDoc(
      doc(db, 'brands', brandSlug, 'shifts', activeShift.id),
      {
        status: 'closed',
        closingCash,
        closeNote: note,
        closedAt: serverTimestamp(),
      },
      { merge: true }
    );
    await saveBrandMeta(brandSlug, { activeShift: null });
    notify(`Shift ${activeShift.cashier} ditutup (${formatRupiah(closingCash)}).`);
  };

  const handleAddPurchase = async (payload: Omit<PurchaseEntry, 'id'>) => {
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
  };

  const handleAddConsignment = async (payload: Omit<ConsignmentEntry, 'id'>) => {
    const id = `cons-${Date.now()}`;
    await upsertBrandDoc(brandSlug, 'consignments', id, { ...payload, id });
    notify('Data titip barang tersimpan.');
  };

  const handleAddExpense = async (payload: Omit<ExpenseEntry, 'id'>) => {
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
  };

  const renderSidebarContent = () => (
    <div className="flex h-full flex-col justify-between p-4">
      <div className="space-y-5">
        <div>
          <div className="text-base font-extrabold text-[#141715]">Kasir-In</div>
          <div className="text-xs font-semibold text-[#1B4332]">{settings.brandName}</div>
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
        <div>Shift: {activeShift ? activeShift.cashier : 'Belum dibuka'}</div>
        <div>
          Pajak: {settings.taxPct}% · HPP: {settings.costMethod}
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#F4F6F4] text-[#141715]">
      {/* Sidebar Desktop */}
      <aside className="hidden w-60 shrink-0 border-r border-[#E4E6E2] bg-white lg:block">
        {renderSidebarContent()}
      </aside>

      {/* Sidebar Mobile */}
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

      {/* Area Konten */}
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
                Kasir-In · <span className="text-[#1B4332]">{settings.brandName}</span>
              </div>
              <div className="text-[11px] text-[#565E59]">
                {activeShift ? `Shift aktif: ${activeShift.cashier}` : 'Shift nonaktif'}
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
              brandName={settings.brandName}
              activeShift={activeShift}
              categories={categories}
              items={items}
              promos={promos}
              taxPct={settings.taxPct}
              customerName={customerName}
              onCustomerNameChange={setCustomerName}
              onNotify={notify}
            />
          )}

          {MANAGEMENT_ROUTES.has(route) && (
            <ManagementViews
              route={route as ManagementRoute}
              brandSlug={brandSlug}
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
              activeShift={activeShift}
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
              <h2 className="text-base font-bold">Pengaturan Brand & Pajak</h2>
              <label className="block space-y-1 text-xs font-semibold">
                <span>Nama Brand</span>
                <input
                  type="text"
                  value={settings.brandName}
                  onChange={(e) =>
                    setSettings((p) => ({ ...p, brandName: e.target.value }))
                  }
                  className="h-10 w-full rounded-xl border border-[#D4D8D1] px-3 text-sm"
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1 text-xs font-semibold">
                  <span>Pajak (%)</span>
                  <input
                    type="number"
                    value={settings.taxPct}
                    onChange={(e) =>
                      setSettings((p) => ({
                        ...p,
                        taxPct: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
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
                        costMethod: e.target.value === 'FIFO' ? 'FIFO' : 'AVG',
                      }))
                    }
                    className="h-10 w-full rounded-xl border border-[#D4D8D1] px-3 text-sm"
                  >
                    <option value="AVG">AVG (Rata-rata)</option>
                    <option value="FIFO">FIFO</option>
                  </select>
                </label>
              </div>
              <button
                type="button"
                onClick={async () => {
                  await saveBrandMeta(brandSlug, { settings });
                  notify('Pengaturan tersimpan ke Firebase.');
                }}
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
