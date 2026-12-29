import React, { useMemo, useState } from 'react';
import { collection, getDocs } from 'firebase/firestore';
import { Pencil, Plus, RefreshCw, Search, Trash2, X } from 'lucide-react';
import type {
  AppState,
  CategoryItem,
  IngredientItem,
  MenuItem,
  PromoItem,
  SidebarRoute,
  StockStation,
} from '../lib/types';
import { classifyStock, formatRupiah, getInitials } from '../lib/format';
import { DataPortBar } from './DataPortBar';
import {
  downloadCsvTemplate,
  exportRowsToCsv,
  exportRowsToJson,
  parseImportedFile,
} from '../lib/dataPort';
import { db, upsertBrandDoc } from '../lib/firebase';

export type ManagementRoute = Extract<
  SidebarRoute,
  | 'mgmt_items'
  | 'mgmt_categories'
  | 'mgmt_stock'
  | 'mgmt_opname'
  | 'mgmt_recipes'
  | 'mgmt_bundles'
  | 'mgmt_promos'
>;

export interface ManagementHandlers {
  onSaveFinishedItem?: (payload: {
    id?: string;
    name: string;
    sku?: string;
    category: string;
    station: StockStation;
    unit: string;
    sell_price: number;
    stock: number;
    min_stock: number;
    avg_cost_per_unit: number;
  }) => void | Promise<void>;
  onDeleteItem?: (id: string) => void | Promise<void>;
  onSaveCategory?: (payload: { id?: string; name: string; slug: string }) => void | Promise<void>;
  onDeleteCategory?: (id: string) => void | Promise<void>;
  onAddIngredient?: (payload: {
    name: string;
    sku?: string;
    unit: string;
    stock: number;
    min_stock: number;
    avg_cost_per_unit: number;
  }) => void | Promise<void>;
  onUpdateIngredient?: (
    id: string,
    patch: { name?: string; sku?: string; unit?: string; min_stock?: number; avg_cost_per_unit?: number }
  ) => void | Promise<void>;
  onRestockIngredient?: (id: string, addQty: number, unitCost: number) => void | Promise<void>;
  onSubmitOpname?: (
    entries: Array<{ ingredientId: string; physicalStock: number; note: string }>
  ) => void | Promise<void>;
  onSavePromo?: (payload: {
    code: string;
    name: string;
    discountPct: number;
    active: boolean;
  }) => void | Promise<void>;
  onTogglePromo?: (id: string, nextActive: boolean) => void | Promise<void>;
  onForceSync?: (payload: {
    items?: MenuItem[];
    ingredients?: IngredientItem[];
    categories?: CategoryItem[];
    promos?: PromoItem[];
  }) => void;
  onNotify?: (msg: string) => void;
}

interface ManagementViewsProps {
  route: ManagementRoute;
  brandSlug: string;
  state: AppState;
  handlers?: ManagementHandlers;
}

export const ManagementViews: React.FC<ManagementViewsProps> = ({
  route,
  brandSlug,
  state,
  handlers,
}) => {
  const items = state.items ?? [];
  const ingredients = state.ingredients ?? [];
  const categories = state.categories ?? [];
  const promos = state.promos ?? [];

  const [query, setQuery] = useState('');
  const [showAddItem, setShowAddItem] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [savingItem, setSavingItem] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  // Form item
  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [category, setCategory] = useState(categories[0]?.name || 'Minuman');
  const [station, setStation] = useState<StockStation>('bar');
  const [unit, setUnit] = useState('cup');
  const [sellPrice, setSellPrice] = useState('15000');
  const [avgCost, setAvgCost] = useState('7000');
  const [stock, setStock] = useState('10');
  const [minStock, setMinStock] = useState('2');

  // Kategori, Bahan, Opname, Promo
  const [catName, setCatName] = useState('');
  const [ingName, setIngName] = useState('');
  const [ingUnit, setIngUnit] = useState('gr');
  const [ingStock, setIngStock] = useState('1000');
  const [ingMin, setIngMin] = useState('200');
  const [ingCost, setIngCost] = useState('100');
  const [opnameMap, setOpnameMap] = useState<Record<string, string>>({});
  const [promoCode, setPromoCode] = useState('');
  const [promoPct, setPromoPct] = useState('10');

  const [editingIng, setEditingIng] = useState<{
    id: string;
    name: string;
    sku: string;
    unit: string;
    min_stock: string;
    avg_cost_per_unit: string;
  } | null>(null);

  const handleRefreshFromDb = async () => {
    setIsRefreshing(true);
    try {
      const fetchSub = async <T,>(sub: string): Promise<T[]> => {
        const snap = await getDocs(collection(db, 'brands', brandSlug, sub));
        return snap.docs.map((d) => ({ id: d.id, ...d.data() })) as T[];
      };

      const [nextItems, nextIngredients, nextCategories, nextPromos] = await Promise.all([
        fetchSub<MenuItem>('items'),
        fetchSub<IngredientItem>('ingredients'),
        fetchSub<CategoryItem>('categories'),
        fetchSub<PromoItem>('promos'),
      ]);

      handlers?.onForceSync?.({
        items: nextItems,
        ingredients: nextIngredients,
        categories: nextCategories,
        promos: nextPromos,
      });
      setOpnameMap({});
      setEditingIng(null);
      handlers?.onNotify?.('Data berhasil disinkronkan ulang dari database.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal mengambil data dari database.';
      handlers?.onNotify?.(`Refresh gagal: ${msg}`);
    } finally {
      setIsRefreshing(false);
    }
  };

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    const base =
      route === 'mgmt_recipes'
        ? items.filter((i) => i.stock_type === 'recipe')
        : route === 'mgmt_bundles'
          ? items.filter((i) => i.stock_type === 'bundle')
          : items;

    const sorted = [...base].sort((a, b) => {
      const rank = (m: MenuItem) => {
        const s = classifyStock(m.stock, m.min_stock);
        return s === 'empty' ? 0 : s === 'critical' ? 1 : 2;
      };
      return rank(a) - rank(b);
    });

    if (!q) return sorted;
    return sorted.filter(
      (i) =>
        i.name.toLowerCase().includes(q) ||
        i.category.toLowerCase().includes(q) ||
        (i.sku ?? '').toLowerCase().includes(q)
    );
  }, [items, query, route]);

  const filteredIngredients = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return ingredients;
    return ingredients.filter(
      (i) =>
        i.name.toLowerCase().includes(q) ||
        (i.sku ?? '').toLowerCase().includes(q) ||
        i.unit.toLowerCase().includes(q)
    );
  }, [ingredients, query]);

  const handleImportItems = async (file: File) => {
    const rows = await parseImportedFile<Record<string, string>>(file);
    let count = 0;
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      if (!r.name?.trim()) continue;
      const id = r.id?.trim() || `item-${Date.now()}-${i}`;
      const payload = {
        id,
        name: r.name.trim(),
        sku: r.sku?.trim() || '',
        category: r.category?.trim() || 'Minuman',
        station:
          r.station === 'kitchen' || r.station === 'retail' ? r.station : 'bar',
        stock_type: 'finished',
        unit: r.unit?.trim() || 'cup',
        sell_price: Math.max(0, Number(r.sell_price) || 0),
        stock: Math.max(0, Number(r.stock) || 0),
        min_stock: Math.max(0, Number(r.min_stock) || 0),
        avg_cost_per_unit: Math.max(0, Number(r.avg_cost_per_unit) || 0),
      };
      await upsertBrandDoc(brandSlug, 'items', id, payload);
      count++;
    }
    handlers?.onNotify?.(`Impor ${count} item selesai.`);
  };

  const handleImportIngredients = async (file: File) => {
    const rows = await parseImportedFile<Record<string, string>>(file);
    let count = 0;
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      if (!r.name?.trim()) continue;
      const id = r.id?.trim() || `ing-${Date.now()}-${i}`;
      const payload = {
        id,
        name: r.name.trim(),
        sku: r.sku?.trim() || '',
        unit: r.unit?.trim() || 'gr',
        stock: Math.max(0, Number(r.stock) || 0),
        min_stock: Math.max(0, Number(r.min_stock) || 0),
        avg_cost_per_unit: Math.max(0, Number(r.avg_cost_per_unit) || 0),
      };
      await upsertBrandDoc(brandSlug, 'ingredients', id, payload);
      count++;
    }
    handlers?.onNotify?.(`Impor ${count} bahan baku selesai.`);
  };

  const headingTitle =
    route === 'mgmt_items'
      ? 'Barang / Jasa'
      : route === 'mgmt_categories'
        ? 'Kategori Menu'
        : route === 'mgmt_stock'
          ? 'Stok Bahan Baku'
          : route === 'mgmt_opname'
            ? 'Stok Opname'
            : route === 'mgmt_recipes'
              ? 'Resep / Racikan'
              : route === 'mgmt_bundles'
                ? 'Bundling Menu'
                : 'Promo';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E4E6E2] bg-white p-4">
        <div>
          <h2 className="text-lg font-bold text-[#141715]">{headingTitle}</h2>
          <p className="text-xs text-[#565E59]">
            Sinkron dengan Firebase ({brandSlug}) · Import/Export tersedia di setiap menu.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={isRefreshing}
            onClick={() => void handleRefreshFromDb()}
            className="flex h-9 items-center gap-1.5 rounded-xl border border-[#D4D8D1] bg-white px-3 text-xs font-semibold text-[#141715] hover:bg-[#F2F4F1] disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
            <span>{isRefreshing ? 'Menarik...' : 'Refresh DB'}</span>
          </button>

          {(route === 'mgmt_items' || route === 'mgmt_recipes' || route === 'mgmt_bundles') && (
            <DataPortBar
              label="Items"
              onExportCsv={() =>
                exportRowsToCsv(
                  items as unknown as Record<string, unknown>[],
                  ['id', 'name', 'sku', 'category', 'station', 'unit', 'sell_price', 'stock', 'min_stock', 'avg_cost_per_unit'],
                  `kasir-in-${brandSlug}-items`
                )
              }
              onExportJson={() => exportRowsToJson(items, `kasir-in-${brandSlug}-items`)}
              onDownloadTemplate={() =>
                downloadCsvTemplate(
                  ['id', 'name', 'sku', 'category', 'station', 'unit', 'sell_price', 'stock', 'min_stock', 'avg_cost_per_unit'],
                  'template-items-kasir-in'
                )
              }
              onImportFile={handleImportItems}
            />
          )}

          {(route === 'mgmt_stock' || route === 'mgmt_opname') && (
            <DataPortBar
              label="Bahan"
              onExportCsv={() =>
                exportRowsToCsv(
                  ingredients as unknown as Record<string, unknown>[],
                  ['id', 'name', 'sku', 'unit', 'stock', 'min_stock', 'avg_cost_per_unit'],
                  `kasir-in-${brandSlug}-ingredients`
                )
              }
              onExportJson={() => exportRowsToJson(ingredients, `kasir-in-${brandSlug}-ingredients`)}
              onDownloadTemplate={() =>
                downloadCsvTemplate(
                  ['id', 'name', 'sku', 'unit', 'stock', 'min_stock', 'avg_cost_per_unit'],
                  'template-ingredients-kasir-in'
                )
              }
              onImportFile={handleImportIngredients}
            />
          )}

          {route === 'mgmt_categories' && (
            <DataPortBar
              label="Kategori"
              onExportCsv={() =>
                exportRowsToCsv(
                  categories as unknown as Record<string, unknown>[],
                  ['id', 'name', 'slug'],
                  `kasir-in-${brandSlug}-categories`
                )
              }
              onExportJson={() => exportRowsToJson(categories, `kasir-in-${brandSlug}-categories`)}
              onDownloadTemplate={() =>
                downloadCsvTemplate(['id', 'name', 'slug'], 'template-categories-kasir-in')
              }
              onImportFile={async (file) => {
                const rows = await parseImportedFile<Record<string, string>>(file);
                for (let i = 0; i < rows.length; i++) {
                  const r = rows[i];
                  if (!r.name?.trim()) continue;
                  const slug = (r.slug || r.name).trim().toLowerCase().replace(/[^a-z0-9]+/g, '-');
                  const id = r.id?.trim() || `cat-${Date.now()}-${i}`;
                  await upsertBrandDoc(brandSlug, 'categories', id, { id, name: r.name.trim(), slug });
                }
                handlers?.onNotify?.(`Impor ${rows.length} kategori selesai.`);
              }}
            />
          )}

          {route === 'mgmt_promos' && (
            <DataPortBar
              label="Promo"
              onExportCsv={() =>
                exportRowsToCsv(
                  promos as unknown as Record<string, unknown>[],
                  ['id', 'code', 'name', 'discountPct', 'active'],
                  `kasir-in-${brandSlug}-promos`
                )
              }
              onExportJson={() => exportRowsToJson(promos, `kasir-in-${brandSlug}-promos`)}
              onDownloadTemplate={() =>
                downloadCsvTemplate(['id', 'code', 'name', 'discountPct', 'active'], 'template-promos-kasir-in')
              }
              onImportFile={async (file) => {
                const rows = await parseImportedFile<Record<string, string>>(file);
                for (let i = 0; i < rows.length; i++) {
                  const r = rows[i];
                  if (!r.code?.trim()) continue;
                  const id = r.id?.trim() || `promo-${Date.now()}-${i}`;
                  await upsertBrandDoc(brandSlug, 'promos', id, {
                    id,
                    code: r.code.trim().toUpperCase(),
                    name: r.name?.trim() || r.code.trim().toUpperCase(),
                    discountPct: Math.max(0, Number(r.discountPct) || 0),
                    active: String(r.active ?? 'true').toLowerCase() !== 'false',
                  });
                }
                handlers?.onNotify?.(`Impor ${rows.length} promo selesai.`);
              }}
            />
          )}
        </div>
      </div>

      {/* Barang / Resep / Bundling */}
      {(route === 'mgmt_items' || route === 'mgmt_recipes' || route === 'mgmt_bundles') && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setModalError(null);
                setShowAddItem(true);
              }}
              className="flex h-10 items-center gap-1.5 rounded-xl bg-[#1B4332] px-4 text-xs font-bold text-white cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Tambah Barang</span>
            </button>
            <label className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Cari nama barang, SKU, kategori..."
                className="h-10 w-full rounded-xl border border-[#D4D8D1] bg-white pl-9 pr-3 text-sm"
              />
            </label>
          </div>

          <div className="divide-y divide-[#EEF0EC] rounded-2xl border border-[#E4E6E2] bg-white overflow-hidden">
            {filteredItems.map((item: MenuItem) => {
              const status = classifyStock(item.stock, item.min_stock);
              return (
                <div key={item.id} className="flex items-center justify-between gap-3 px-4 py-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EEF2F6] text-xs font-bold text-[#334155]">
                      {getInitials(item.name)}
                    </div>
                    <div className="min-w-0">
                      <div className="truncate text-sm font-bold text-[#141715]">{item.name}</div>
                      <div className="flex flex-wrap gap-1.5 text-[11px] text-[#565E59]">
                        <span>{item.category}</span>
                        <span>·</span>
                        <span>{item.station}</span>
                        {status === 'empty' && (
                          <span className="font-semibold text-[#DC2626]">· Habis</span>
                        )}
                        {status === 'critical' && (
                          <span className="font-semibold text-[#D97706]">· Kritis</span>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-4 shrink-0">
                    <div className="text-right">
                      <div className="text-sm font-bold text-[#141715] tabular-nums">
                        {formatRupiah(item.sell_price)}
                      </div>
                      <div className="text-[11px] text-[#6B7280] tabular-nums">
                        Stok {item.stock} {item.unit} · HPP {formatRupiah(item.avg_cost_per_unit)}
                      </div>
                    </div>
                    {handlers?.onDeleteItem && (
                      <button
                        type="button"
                        onClick={() => void handlers.onDeleteItem?.(item.id)}
                        className="rounded-lg p-2 text-[#991B1B] hover:bg-[#FEF2F2] cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
            {filteredItems.length === 0 && (
              <div className="p-8 text-center text-xs text-[#6B7280]">
                Belum ada data barang/menu. Klik <strong>Refresh DB</strong> jika baru mengubah database.
              </div>
            )}
          </div>
        </div>
      )}

      {/* Kategori */}
      {route === 'mgmt_categories' && (
        <div className="space-y-3">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!catName.trim()) return;
              const slug = catName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-');
              void handlers?.onSaveCategory?.({ name: catName.trim(), slug });
              setCatName('');
            }}
            className="flex gap-2 rounded-2xl border border-[#E4E6E2] bg-white p-4"
          >
            <input
              type="text"
              value={catName}
              onChange={(e) => setCatName(e.target.value)}
              placeholder="Nama kategori baru"
              className="h-10 flex-1 rounded-xl border border-[#D4D8D1] px-3 text-sm"
            />
            <button
              type="submit"
              className="h-10 rounded-xl bg-[#1B4332] px-4 text-sm font-bold text-white cursor-pointer"
            >
              Simpan
            </button>
          </form>
          <div className="grid gap-2 sm:grid-cols-2">
            {categories.map((c: CategoryItem) => (
              <div
                key={c.id}
                className="flex items-center justify-between rounded-2xl border border-[#E4E6E2] bg-white p-3.5"
              >
                <div>
                  <div className="text-sm font-bold">{c.name}</div>
                  <div className="text-xs text-[#565E59]">{c.slug}</div>
                </div>
                {handlers?.onDeleteCategory && (
                  <button
                    type="button"
                    onClick={() => void handlers.onDeleteCategory?.(c.id)}
                    className="text-xs font-semibold text-[#991B1B] cursor-pointer"
                  >
                    Hapus
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Stok Bahan Baku */}
      {route === 'mgmt_stock' && (
        <div className="space-y-3">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!ingName.trim()) return;
              void handlers?.onAddIngredient?.({
                name: ingName.trim(),
                unit: ingUnit.trim() || 'gr',
                stock: Math.max(0, Number(ingStock) || 0),
                min_stock: Math.max(0, Number(ingMin) || 0),
                avg_cost_per_unit: Math.max(0, Number(ingCost) || 0),
              });
              setIngName('');
            }}
            className="grid gap-2 rounded-2xl border border-[#E4E6E2] bg-white p-4 sm:grid-cols-5"
          >
            <input
              type="text"
              value={ingName}
              onChange={(e) => setIngName(e.target.value)}
              placeholder="Nama bahan"
              className="h-10 rounded-xl border border-[#D4D8D1] px-3 text-sm sm:col-span-2"
              required
            />
            <input
              type="text"
              value={ingUnit}
              onChange={(e) => setIngUnit(e.target.value)}
              placeholder="Satuan (gr/ml)"
              className="h-10 rounded-xl border border-[#D4D8D1] px-3 text-sm"
            />
            <input
              type="number"
              value={ingStock}
              onChange={(e) => setIngStock(e.target.value)}
              placeholder="Stok awal"
              className="h-10 rounded-xl border border-[#D4D8D1] px-3 text-sm"
            />
            <button
              type="submit"
              className="h-10 rounded-xl bg-[#1B4332] px-4 text-sm font-bold text-white cursor-pointer"
            >
              + Bahan
            </button>
          </form>

          <label className="relative block">
            <Search className="w-4 h-4 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari bahan baku..."
              className="h-10 w-full rounded-xl border border-[#D4D8D1] bg-white pl-9 pr-3 text-sm"
            />
          </label>

          <div className="divide-y divide-[#EEF0EC] rounded-2xl border border-[#E4E6E2] bg-white">
            {filteredIngredients.map((ing) => (
              <div key={ing.id} className="flex items-center justify-between gap-3 p-4">
                <div>
                  <div className="text-sm font-bold">{ing.name}</div>
                  <div className="text-xs text-[#565E59]">
                    Stok: <strong>{ing.stock}</strong> {ing.unit} · Min {ing.min_stock} · HPP{' '}
                    {formatRupiah(ing.avg_cost_per_unit)}
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setEditingIng({
                        id: ing.id,
                        name: ing.name,
                        sku: ing.sku ?? '',
                        unit: ing.unit,
                        min_stock: String(ing.min_stock),
                        avg_cost_per_unit: String(ing.avg_cost_per_unit),
                      })
                    }
                    className="flex h-9 items-center gap-1 rounded-xl border border-[#D4D8D1] px-3 text-xs font-semibold cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>Edit</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void handlers?.onRestockIngredient?.(ing.id, 100, ing.avg_cost_per_unit)
                    }
                    className="h-9 rounded-xl bg-[#1B4332] px-3 text-xs font-semibold text-white cursor-pointer"
                  >
                    +100
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Opname */}
      {route === 'mgmt_opname' && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const entries = ingredients
              .filter((i) => opnameMap[i.id] !== undefined && opnameMap[i.id] !== '')
              .map((i) => ({
                ingredientId: i.id,
                physicalStock: Math.max(0, Number(opnameMap[i.id]) || 0),
                note: 'Opname',
              }));
            if (entries.length) void handlers?.onSubmitOpname?.(entries);
          }}
          className="space-y-3 rounded-2xl border border-[#E4E6E2] bg-white p-4"
        >
          {ingredients.map((ing) => (
            <div key={ing.id} className="flex items-center justify-between gap-3">
              <span className="text-sm font-semibold">
                {ing.name} (Sistem: {ing.stock} {ing.unit})
              </span>
              <input
                type="number"
                value={opnameMap[ing.id] ?? ''}
                onChange={(e) => setOpnameMap((p) => ({ ...p, [ing.id]: e.target.value }))}
                placeholder="Stok fisik"
                className="h-9 w-32 rounded-xl border border-[#D4D8D1] px-3 text-sm"
              />
            </div>
          ))}
          <button
            type="submit"
            className="h-10 rounded-xl bg-[#1B4332] px-4 text-sm font-bold text-white cursor-pointer"
          >
            Simpan Opname
          </button>
        </form>
      )}

      {/* Promo */}
      {route === 'mgmt_promos' && (
        <div className="space-y-3">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!promoCode.trim()) return;
              const code = promoCode.trim().toUpperCase();
              void handlers?.onSavePromo?.({
                code,
                name: code,
                discountPct: Math.max(1, Number(promoPct) || 10),
                active: true,
              });
              setPromoCode('');
            }}
            className="flex gap-2 rounded-2xl border border-[#E4E6E2] bg-white p-4"
          >
            <input
              type="text"
              value={promoCode}
              onChange={(e) => setPromoCode(e.target.value)}
              placeholder="Kode promo"
              className="h-10 flex-1 rounded-xl border border-[#D4D8D1] px-3 text-sm uppercase"
            />
            <input
              type="number"
              value={promoPct}
              onChange={(e) => setPromoPct(e.target.value)}
              className="h-10 w-24 rounded-xl border border-[#D4D8D1] px-3 text-sm"
            />
            <button
              type="submit"
              className="h-10 rounded-xl bg-[#1B4332] px-4 text-sm font-bold text-white cursor-pointer"
            >
              Simpan
            </button>
          </form>
          {promos.map((p: PromoItem) => (
            <div
              key={p.id}
              className="flex items-center justify-between rounded-2xl border border-[#E4E6E2] bg-white p-3.5"
            >
              <span className="text-sm font-bold">
                {p.code} · {p.discountPct}%
              </span>
              <button
                type="button"
                onClick={() => void handlers?.onTogglePromo?.(p.id, !p.active)}
                className="text-xs font-semibold cursor-pointer"
              >
                {p.active ? 'Aktif' : 'Nonaktif'}
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Modal Tambah Barang */}
      {showAddItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!name.trim()) return;
              setSavingItem(true);
              setModalError(null);
              try {
                await handlers?.onSaveFinishedItem?.({
                  name: name.trim(),
                  sku: sku.trim() || undefined,
                  category: category.trim() || 'Minuman',
                  station,
                  unit: unit.trim() || 'cup',
                  sell_price: Math.max(0, Number(sellPrice) || 0),
                  stock: Math.max(0, Number(stock) || 0),
                  min_stock: Math.max(0, Number(minStock) || 0),
                  avg_cost_per_unit: Math.max(0, Number(avgCost) || 0),
                });
                setName('');
                setSku('');
                setShowAddItem(false);
              } catch (err) {
                const msg = err instanceof Error ? err.message : 'Gagal menyimpan barang ke database.';
                setModalError(msg);
                handlers?.onNotify?.(`Gagal simpan: ${msg}`);
              } finally {
                setSavingItem(false);
              }
            }}
            className="w-full max-w-md space-y-3 rounded-2xl border border-[#E4E6E2] bg-white p-5 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">Tambah Barang / Menu</h3>
              <button type="button" onClick={() => setShowAddItem(false)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            {modalError && (
              <div className="rounded-xl border border-[#FCA5A5] bg-[#FEF2F2] px-3 py-2 text-xs font-medium text-[#991B1B]">
                {modalError}
              </div>
            )}

            <label className="block space-y-1 text-xs font-semibold text-[#374151]">
              <span>Nama Barang / Menu *</span>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Contoh: Kopi Susu Gula Aren"
                className="h-10 w-full rounded-xl border border-[#D4D8D1] px-3 text-sm font-normal"
                required
              />
            </label>

            <div className="grid grid-cols-2 gap-2">
              <label className="block space-y-1 text-xs font-semibold text-[#374151]">
                <span>Kategori</span>
                <input
                  type="text"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="h-10 w-full rounded-xl border border-[#D4D8D1] px-3 text-sm font-normal"
                />
              </label>
              <label className="block space-y-1 text-xs font-semibold text-[#374151]">
                <span>Stasiun Cetak</span>
                <select
                  value={station}
                  onChange={(e) => setStation(e.target.value as StockStation)}
                  className="h-10 w-full rounded-xl border border-[#D4D8D1] px-3 text-sm font-normal"
                >
                  <option value="bar">Bar</option>
                  <option value="kitchen">Kitchen</option>
                  <option value="retail">Retail</option>
                </select>
              </label>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <label className="block space-y-1 text-xs font-semibold text-[#374151]">
                <span>Harga Jual</span>
                <input
                  type="number"
                  value={sellPrice}
                  onChange={(e) => setSellPrice(e.target.value)}
                  className="h-10 w-full rounded-xl border border-[#D4D8D1] px-3 text-sm font-normal"
                />
              </label>
              <label className="block space-y-1 text-xs font-semibold text-[#374151]">
                <span>HPP / Modal</span>
                <input
                  type="number"
                  value={avgCost}
                  onChange={(e) => setAvgCost(e.target.value)}
                  className="h-10 w-full rounded-xl border border-[#D4D8D1] px-3 text-sm font-normal"
                />
              </label>
              <label className="block space-y-1 text-xs font-semibold text-[#374151]">
                <span>Stok Awal</span>
                <input
                  type="number"
                  value={stock}
                  onChange={(e) => setStock(e.target.value)}
                  className="h-10 w-full rounded-xl border border-[#D4D8D1] px-3 text-sm font-normal"
                />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label className="block space-y-1 text-xs font-semibold text-[#374151]">
                <span>Satuan</span>
                <input
                  type="text"
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  placeholder="cup / pcs / porsi"
                  className="h-10 w-full rounded-xl border border-[#D4D8D1] px-3 text-sm font-normal"
                />
              </label>
              <label className="block space-y-1 text-xs font-semibold text-[#374151]">
                <span>Stok Minimum</span>
                <input
                  type="number"
                  value={minStock}
                  onChange={(e) => setMinStock(e.target.value)}
                  className="h-10 w-full rounded-xl border border-[#D4D8D1] px-3 text-sm font-normal"
                />
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={savingItem}
                onClick={() => setShowAddItem(false)}
                className="h-10 rounded-xl border border-[#D4D8D1] px-4 text-sm cursor-pointer disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingItem}
                className="h-10 rounded-xl bg-[#1B4332] px-4 text-sm font-bold text-white cursor-pointer disabled:opacity-50"
              >
                {savingItem ? 'Menyimpan...' : 'Simpan'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Edit Bahan */}
      {editingIng && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handlers?.onUpdateIngredient?.(editingIng.id, {
                name: editingIng.name.trim(),
                sku: editingIng.sku.trim() || undefined,
                unit: editingIng.unit.trim() || 'gr',
                min_stock: Math.max(0, Number(editingIng.min_stock) || 0),
                avg_cost_per_unit: Math.max(0, Number(editingIng.avg_cost_per_unit) || 0),
              });
              setEditingIng(null);
            }}
            className="w-full max-w-md space-y-3 rounded-2xl border border-[#E4E6E2] bg-white p-5 shadow-xl"
          >
            <h3 className="text-base font-bold">Edit Bahan Baku</h3>
            <input
              type="text"
              value={editingIng.name}
              onChange={(e) => setEditingIng({ ...editingIng, name: e.target.value })}
              className="h-10 w-full rounded-xl border border-[#D4D8D1] px-3 text-sm"
              required
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={editingIng.unit}
                onChange={(e) => setEditingIng({ ...editingIng, unit: e.target.value })}
                className="h-10 rounded-xl border border-[#D4D8D1] px-3 text-sm"
              />
              <input
                type="number"
                value={editingIng.min_stock}
                onChange={(e) => setEditingIng({ ...editingIng, min_stock: e.target.value })}
                className="h-10 rounded-xl border border-[#D4D8D1] px-3 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingIng(null)}
                className="h-10 rounded-xl border border-[#D4D8D1] px-4 text-sm cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="h-10 rounded-xl bg-[#1B4332] px-4 text-sm font-bold text-white cursor-pointer"
              >
                Simpan
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
