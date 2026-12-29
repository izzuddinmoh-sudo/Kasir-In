import React, { useEffect, useMemo, useState } from 'react';
import { resolveBrandSlugFromUrl, formatRupiah } from './lib/format';
import { DEFAULT_PRINTER_PROFILES, exportReceiptPdf, printToProfile } from './lib/print';
import {
  downloadCsvTemplate,
  exportRowsToCsv,
  exportRowsToJson,
  parseImportedFile,
} from './lib/dataPort';
import { DataPortBar } from './components/DataPortBar';
import { subscribeBrandMeta, upsertBrandDoc } from './lib/firebase';
import type { MenuItem, SidebarRoute } from './lib/types';

export default function App() {
  const brandSlug = useMemo(() => resolveBrandSlugFromUrl(), []);
  const [brandName, setBrandName] = useState(
    brandSlug === 'irama-kopi' ? 'Irama Kopi' : brandSlug
  );
  const [route, setRoute] = useState<SidebarRoute>('pos');
  const [customerName, setCustomerName] = useState('');
  const [items, setItems] = useState<MenuItem[]>([]);
  const [statusMsg, setStatusMsg] = useState('Siap terhubung ke Firebase (kasir-irama-kopi).');

  useEffect(() => {
    const unsub = subscribeBrandMeta(brandSlug, (meta) => {
      if (meta.settings?.brandName) {
        setBrandName(meta.settings.brandName);
      }
    });
    return () => unsub();
  }, [brandSlug]);

  const handleImportItems = async (file: File) => {
    const rows = await parseImportedFile<Record<string, string>>(file);
    const parsed: MenuItem[] = rows
      .filter((r) => (r.name || '').trim().length > 0)
      .map((r, idx) => ({
        id: r.id || `item-${Date.now()}-${idx}`,
        name: r.name.trim(),
        category: (r.category || 'Minuman').trim(),
        station:
          r.station === 'kitchen' || r.station === 'retail' ? r.station : 'bar',
        stock_type: 'finished',
        unit: (r.unit || 'cup').trim(),
        sell_price: Math.max(0, Number(r.sell_price) || 0),
        stock: Math.max(0, Number(r.stock) || 0),
        min_stock: Math.max(0, Number(r.min_stock) || 0),
        avg_cost_per_unit: Math.max(0, Number(r.avg_cost_per_unit) || 0),
      }));

    setItems((prev) => [...parsed, ...prev]);
    for (const item of parsed) {
      await upsertBrandDoc(brandSlug, 'items', item.id, { ...item });
    }
    setStatusMsg(`Berhasil mengimpor ${parsed.length} item ke ${brandName}.`);
  };

  const sampleReceipt = {
    appName: 'Kasir-In',
    brandName,
    orderNo: `ORD-${Date.now().toString().slice(-5)}`,
    customerName: customerName.trim() || 'Umum',
    cashier: 'Kasir',
    paymentMethod: 'cash',
    createdAt: new Date().toLocaleString('id-ID'),
    lines: items.slice(0, 2).map((it) => ({
      name: it.name,
      qty: 1,
      price: it.sell_price,
      station: it.station,
    })),
    subtotal: items.slice(0, 2).reduce((acc, it) => acc + it.sell_price, 0),
    discount: 0,
    tax: 0,
    total: items.slice(0, 2).reduce((acc, it) => acc + it.sell_price, 0),
  };

  return (
    <div className="min-h-screen bg-[#F4F6F4] text-[#141715]">
      <header className="sticky top-0 z-20 border-b border-[#E4E6E2] bg-white px-4 py-3">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-base font-bold">
              Kasir-In · <span className="text-[#1B4332]">{brandName}</span>
            </div>
            <div className="text-xs text-[#565E59]">Brand aktif: {brandSlug}</div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="Nama pemesan..."
              className="h-9 rounded-xl border border-[#D4D8D1] px-3 text-xs"
            />
            <button
              type="button"
              onClick={() => setRoute('pos')}
              className={`h-9 rounded-xl px-3 text-xs font-semibold ${
                route === 'pos' ? 'bg-[#1B4332] text-white' : 'border border-[#D4D8D1] bg-white'
              }`}
            >
              Kasir
            </button>
            <button
              type="button"
              onClick={() => setRoute('mgmt_items')}
              className={`h-9 rounded-xl px-3 text-xs font-semibold ${
                route === 'mgmt_items'
                  ? 'bg-[#1B4332] text-white'
                  : 'border border-[#D4D8D1] bg-white'
              }`}
            >
              Manajemen
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-4 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E4E6E2] bg-white p-4">
          <div className="text-xs font-medium text-[#565E59]">{statusMsg}</div>
          <DataPortBar
            label="Menu"
            onExportCsv={() =>
              exportRowsToCsv(
                items as unknown as Record<string, unknown>[],
                ['id', 'name', 'category', 'station', 'unit', 'sell_price', 'stock'],
                `kasir-in-${brandSlug}-items`
              )
            }
            onExportJson={() => exportRowsToJson(items, `kasir-in-${brandSlug}-items`)}
            onDownloadTemplate={() =>
              downloadCsvTemplate(
                ['id', 'name', 'category', 'station', 'unit', 'sell_price', 'stock', 'min_stock', 'avg_cost_per_unit'],
                'template-menu-kasir-in'
              )
            }
            onImportFile={handleImportItems}
          />
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => printToProfile(sampleReceipt, DEFAULT_PRINTER_PROFILES.cashier)}
            className="h-9 rounded-xl bg-[#1B4332] px-3 text-xs font-semibold text-white"
          >
            Print Kasir
          </button>
          <button
            type="button"
            onClick={() => printToProfile(sampleReceipt, DEFAULT_PRINTER_PROFILES.bar)}
            className="h-9 rounded-xl border border-[#D4D8D1] bg-white px-3 text-xs font-semibold"
          >
            Print Bar
          </button>
          <button
            type="button"
            onClick={() => printToProfile(sampleReceipt, DEFAULT_PRINTER_PROFILES.kitchen)}
            className="h-9 rounded-xl border border-[#D4D8D1] bg-white px-3 text-xs font-semibold"
          >
            Print Kitchen
          </button>
          <button
            type="button"
            onClick={() => exportReceiptPdf(sampleReceipt)}
            className="h-9 rounded-xl border border-[#D4D8D1] bg-white px-3 text-xs font-semibold"
          >
            Export PDF
          </button>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => (
            <div
              key={item.id}
              className="rounded-2xl border border-[#E4E6E2] bg-white p-4"
            >
              <div className="text-sm font-bold">{item.name}</div>
              <div className="text-xs text-[#565E59]">
                {item.category} · {item.station} · Stok {item.stock} {item.unit}
              </div>
              <div className="mt-2 text-sm font-bold text-[#1B4332]">
                {formatRupiah(item.sell_price)}
              </div>
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
