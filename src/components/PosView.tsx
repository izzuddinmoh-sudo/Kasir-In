import React, { useMemo, useState } from 'react';
import {
  Minus,
  Plus,
  Printer,
  FileDown,
  Search,
  ShoppingBag,
  Trash2,
  User,
} from 'lucide-react';
import type {
  CategoryItem,
  MenuItem,
  PaymentMethod,
  PromoItem,
  SalesChannel,
  ShiftSession,
} from '../lib/types';
import { formatRupiah, getInitials } from '../lib/format';
import {
  DEFAULT_PRINTER_PROFILES,
  exportReceiptPdf,
  printToProfile,
  type PrintableReceipt,
} from '../lib/print';
import { commitPosTransaction } from '../lib/firebase';

export interface CartLine {
  item: MenuItem;
  qty: number;
  note?: string;
}

interface PosViewProps {
  brandSlug: string;
  brandName: string;
  activeShift: ShiftSession | null;
  categories: CategoryItem[];
  items: MenuItem[];
  promos: PromoItem[];
  taxPct: number;
  customerName: string;
  onCustomerNameChange: (value: string) => void;
  onNotify: (message: string) => void;
}

const CHANNELS: Array<{ id: SalesChannel; label: string }> = [
  { id: 'dine_in', label: 'Dine In' },
  { id: 'takeaway', label: 'Takeaway' },
  { id: 'gofood', label: 'GoFood' },
  { id: 'grabfood', label: 'GrabFood' },
];

const PAYMENT_METHODS: Array<{ id: PaymentMethod; label: string }> = [
  { id: 'cash', label: 'Tunai' },
  { id: 'qris', label: 'QRIS' },
  { id: 'transfer', label: 'Transfer' },
];

export const PosView: React.FC<PosViewProps> = ({
  brandSlug,
  brandName,
  activeShift,
  categories,
  items,
  promos,
  taxPct,
  customerName,
  onCustomerNameChange,
  onNotify,
}) => {
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [channel, setChannel] = useState<SalesChannel>('dine_in');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [tableOrQueue, setTableOrQueue] = useState('');
  const [promoCode, setPromoCode] = useState('');
  const [amountPaid, setAmountPaid] = useState('');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [lastReceipt, setLastReceipt] = useState<PrintableReceipt | null>(null);

  const getItemPrice = (item: MenuItem): number => {
    const channelPrice = item.channel_prices?.[channel];
    return typeof channelPrice === 'number' && channelPrice > 0
      ? channelPrice
      : item.sell_price;
  };

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      const matchCat =
        selectedCategory === 'all' ||
        item.category.toLowerCase() === selectedCategory.toLowerCase();
      if (!matchCat) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        (item.sku ?? '').toLowerCase().includes(q)
      );
    });
  }, [items, search, selectedCategory]);

  const addToCart = (item: MenuItem) => {
    setCart((prev) => {
      const idx = prev.findIndex((c) => c.item.id === item.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], qty: next[idx].qty + 1 };
        return next;
      }
      return [...prev, { item, qty: 1 }];
    });
  };

  const updateQty = (itemId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((c) => (c.item.id === itemId ? { ...c, qty: c.qty + delta } : c))
        .filter((c) => c.qty > 0)
    );
  };

  const removeLine = (itemId: string) => {
    setCart((prev) => prev.filter((c) => c.item.id !== itemId));
  };

  const activePromo = useMemo(() => {
    const code = promoCode.trim().toUpperCase();
    if (!code) return null;
    return (
      promos.find(
        (p) =>
          p.active &&
          p.code.toUpperCase() === code &&
          (!p.channels?.length || p.channels.includes(channel))
      ) ?? null
    );
  }, [promoCode, promos, channel]);

  const subtotal = useMemo(
    () => cart.reduce((sum, line) => sum + getItemPrice(line.item) * line.qty, 0),
    [cart, channel]
  );

  const discountAmount = activePromo
    ? Math.round((subtotal * activePromo.discountPct) / 100)
    : 0;

  const taxable = Math.max(0, subtotal - discountAmount);
  const taxAmount = taxPct > 0 ? Math.round((taxable * taxPct) / 100) : 0;
  const total = taxable + taxAmount;

  const paidNum = Number(amountPaid) || total;
  const change = paymentMethod === 'cash' ? Math.max(0, paidNum - total) : 0;

  const handleCheckout = async (autoPrintCashier = true) => {
    if (cart.length === 0) {
      onNotify('Keranjang masih kosong.');
      return;
    }

    setIsSubmitting(true);
    try {
      const lines = cart.map((line) => ({
        itemId: line.item.id,
        name: line.item.name,
        qty: line.qty,
        price: getItemPrice(line.item),
        cost: line.item.avg_cost_per_unit ?? 0,
        station: line.item.station,
        note: line.note,
      }));

      const txId = await commitPosTransaction({
        brandSlug,
        shiftId: activeShift?.id ?? null,
        cashier: activeShift?.cashier ?? 'Kasir',
        customerName: customerName.trim() || 'Umum',
        tableOrQueue: tableOrQueue.trim() || undefined,
        channel,
        paymentMethod,
        subtotal,
        discountAmount,
        taxAmount,
        total,
        amountPaid: paymentMethod === 'cash' ? paidNum : total,
        change,
        lines,
      });

      const receipt: PrintableReceipt = {
        appName: 'Kasir-In',
        brandName,
        orderNo: txId.slice(-6).toUpperCase(),
        customerName: customerName.trim() || 'Umum',
        tableOrQueue: tableOrQueue.trim() || undefined,
        cashier: activeShift?.cashier ?? 'Kasir',
        paymentMethod,
        createdAt: new Date().toLocaleString('id-ID'),
        lines,
        subtotal,
        discount: discountAmount,
        tax: taxAmount,
        total,
        amountPaid: paymentMethod === 'cash' ? paidNum : total,
        change,
      };

      setLastReceipt(receipt);
      setCart([]);
      setPromoCode('');
      setAmountPaid('');
      setTableOrQueue('');
      onNotify(`Transaksi #${receipt.orderNo} tersimpan ke Firebase.`);

      if (autoPrintCashier) {
        printToProfile(receipt, DEFAULT_PRINTER_PROFILES.cashier);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menyimpan transaksi.';
      onNotify(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      {/* Katalog Menu */}
      <div className="space-y-3 lg:col-span-7">
        <div className="flex flex-col gap-2.5 rounded-2xl border border-[#E4E6E2] bg-white p-3.5 sm:flex-row sm:items-center">
          <label className="relative flex-1">
            <Search className="w-4 h-4 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari menu, SKU, kategori..."
              className="h-10 w-full rounded-xl border border-[#D4D8D1] pl-9 pr-3 text-sm"
            />
          </label>
          <div className="flex flex-wrap gap-1.5">
            {CHANNELS.map((ch) => (
              <button
                key={ch.id}
                type="button"
                onClick={() => setChannel(ch.id)}
                className={`h-9 rounded-xl px-3 text-xs font-semibold cursor-pointer ${
                  channel === ch.id
                    ? 'bg-[#1B4332] text-white'
                    : 'border border-[#D4D8D1] bg-white text-[#141715]'
                }`}
              >
                {ch.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setSelectedCategory('all')}
            className={`h-8 rounded-full px-3 text-xs font-semibold cursor-pointer ${
              selectedCategory === 'all'
                ? 'bg-[#141715] text-white'
                : 'border border-[#D4D8D1] bg-white text-[#565E59]'
            }`}
          >
            Semua
          </button>
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCategory(cat.name)}
              className={`h-8 rounded-full px-3 text-xs font-semibold cursor-pointer ${
                selectedCategory.toLowerCase() === cat.name.toLowerCase()
                  ? 'bg-[#141715] text-white'
                  : 'border border-[#D4D8D1] bg-white text-[#565E59]'
              }`}
            >
              {cat.name}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          {filteredItems.map((item) => {
            const price = getItemPrice(item);
            const isOut = item.stock_type === 'finished' && item.stock <= 0;
            return (
              <button
                key={item.id}
                type="button"
                disabled={isOut}
                onClick={() => addToCart(item)}
                className="flex flex-col justify-between rounded-2xl border border-[#E4E6E2] bg-white p-3.5 text-left transition hover:border-[#1B4332] disabled:opacity-50 cursor-pointer"
              >
                <div className="flex items-start gap-2.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#EEF2F6] text-xs font-bold text-[#334155]">
                    {getInitials(item.name)}
                  </div>
                  <div className="min-w-0">
                    <div className="truncate text-sm font-bold text-[#141715]">{item.name}</div>
                    <div className="text-[11px] text-[#565E59]">
                      {item.category} · {item.station}
                    </div>
                  </div>
                </div>
                <div className="mt-3 flex items-center justify-between">
                  <span className="text-sm font-bold text-[#1B4332] tabular-nums">
                    {formatRupiah(price)}
                  </span>
                  <span className="text-[11px] text-[#6B7280] tabular-nums">
                    {item.stock_type === 'recipe'
                      ? `${item.batch_stock ?? 0} batch`
                      : `${item.stock} ${item.unit}`}
                  </span>
                </div>
              </button>
            );
          })}
          {filteredItems.length === 0 && (
            <div className="col-span-full rounded-2xl border border-dashed border-[#D4D8D1] bg-white p-8 text-center text-sm text-[#565E59]">
              Belum ada menu yang cocok.
            </div>
          )}
        </div>
      </div>

      {/* Keranjang & Checkout */}
      <div className="space-y-3 lg:col-span-5">
        <div className="space-y-3 rounded-2xl border border-[#E4E6E2] bg-white p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-bold text-[#141715]">
              <ShoppingBag className="w-4 h-4 text-[#1B4332]" />
              <span>Keranjang ({cart.reduce((s, l) => s + l.qty, 0)})</span>
            </div>
            {!activeShift && (
              <span className="rounded-full bg-[#FEF3C7] px-2.5 py-0.5 text-[11px] font-semibold text-[#92400E]">
                Tanpa shift aktif
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <label className="relative block">
              <User className="w-3.5 h-3.5 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={customerName}
                onChange={(e) => onCustomerNameChange(e.target.value)}
                placeholder="Nama pemesan *"
                className="h-9 w-full rounded-xl border border-[#D4D8D1] pl-8 pr-3 text-xs"
              />
            </label>
            <input
              type="text"
              value={tableOrQueue}
              onChange={(e) => setTableOrQueue(e.target.value)}
              placeholder="Meja / No. antrian"
              className="h-9 w-full rounded-xl border border-[#D4D8D1] px-3 text-xs"
            />
          </div>

          <div className="max-h-60 space-y-2 overflow-y-auto divide-y divide-[#EEF0EC]">
            {cart.map((line) => {
              const unitPrice = getItemPrice(line.item);
              return (
                <div key={line.item.id} className="flex items-center justify-between gap-2 pt-2">
                  <div className="min-w-0">
                    <div className="truncate text-xs font-bold text-[#141715]">
                      {line.item.name}
                    </div>
                    <div className="text-[11px] text-[#565E59] tabular-nums">
                      {formatRupiah(unitPrice)} × {line.qty}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => updateQty(line.item.id, -1)}
                      className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#D4D8D1] cursor-pointer"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="w-6 text-center text-xs font-bold tabular-nums">
                      {line.qty}
                    </span>
                    <button
                      type="button"
                      onClick={() => updateQty(line.item.id, 1)}
                      className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#D4D8D1] cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeLine(line.item.id)}
                      className="flex h-7 w-7 items-center justify-center rounded-lg text-[#991B1B] hover:bg-[#FEF2F2] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
            {cart.length === 0 && (
              <div className="py-6 text-center text-xs text-[#6B7280]">
                Pilih menu di sebelah kiri untuk mulai transaksi.
              </div>
            )}
          </div>

          <div className="grid grid-cols-3 gap-1.5 pt-1">
            {PAYMENT_METHODS.map((pm) => (
              <button
                key={pm.id}
                type="button"
                onClick={() => setPaymentMethod(pm.id)}
                className={`h-9 rounded-xl text-xs font-semibold cursor-pointer ${
                  paymentMethod === pm.id
                    ? 'bg-[#1B4332] text-white'
                    : 'border border-[#D4D8D1] bg-white text-[#141715]'
                }`}
              >
                {pm.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              value={promoCode}
              onChange={(e) => setPromoCode(e.target.value)}
              placeholder="Kode promo"
              className="h-9 rounded-xl border border-[#D4D8D1] px-3 text-xs uppercase"
            />
            {paymentMethod === 'cash' && (
              <input
                type="number"
                value={amountPaid}
                onChange={(e) => setAmountPaid(e.target.value)}
                placeholder={`Bayar (${total})`}
                className="h-9 rounded-xl border border-[#D4D8D1] px-3 text-xs"
              />
            )}
          </div>

          <div className="space-y-1 border-t border-[#EEF0EC] pt-2.5 text-xs">
            <div className="flex justify-between text-[#565E59]">
              <span>Subtotal</span>
              <span className="tabular-nums">{formatRupiah(subtotal)}</span>
            </div>
            {discountAmount > 0 && (
              <div className="flex justify-between text-[#065F46]">
                <span>Diskon ({activePromo?.code})</span>
                <span className="tabular-nums">-{formatRupiah(discountAmount)}</span>
              </div>
            )}
            {taxAmount > 0 && (
              <div className="flex justify-between text-[#565E59]">
                <span>Pajak ({taxPct}%)</span>
                <span className="tabular-nums">{formatRupiah(taxAmount)}</span>
              </div>
            )}
            <div className="flex justify-between text-sm font-bold text-[#141715] pt-1">
              <span>Total</span>
              <span className="tabular-nums">{formatRupiah(total)}</span>
            </div>
            {paymentMethod === 'cash' && paidNum > 0 && (
              <div className="flex justify-between text-[#565E59]">
                <span>Kembali</span>
                <span className="tabular-nums">{formatRupiah(change)}</span>
              </div>
            )}
          </div>

          <button
            type="button"
            disabled={isSubmitting || cart.length === 0}
            onClick={() => void handleCheckout(true)}
            className="h-11 w-full rounded-xl bg-[#1B4332] text-sm font-bold text-white hover:bg-[#143326] disabled:opacity-50 cursor-pointer"
          >
            {isSubmitting ? 'Menyimpan...' : 'Bayar & Cetak Struk'}
          </button>
        </div>

        {/* Panel Cetak Cepat 3 Thermal + PDF untuk Struk Terakhir */}
        {lastReceipt && (
          <div className="space-y-2 rounded-2xl border border-[#E4E6E2] bg-white p-3.5">
            <div className="text-xs font-bold text-[#141715]">
              Struk Terakhir #{lastReceipt.orderNo} · {lastReceipt.customerName}
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => printToProfile(lastReceipt, DEFAULT_PRINTER_PROFILES.cashier)}
                className="flex h-8 items-center gap-1 rounded-lg border border-[#D4D8D1] px-2.5 text-xs font-semibold cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Kasir</span>
              </button>
              <button
                type="button"
                onClick={() => printToProfile(lastReceipt, DEFAULT_PRINTER_PROFILES.bar)}
                className="flex h-8 items-center gap-1 rounded-lg border border-[#D4D8D1] px-2.5 text-xs font-semibold cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Bar</span>
              </button>
              <button
                type="button"
                onClick={() => printToProfile(lastReceipt, DEFAULT_PRINTER_PROFILES.kitchen)}
                className="flex h-8 items-center gap-1 rounded-lg border border-[#D4D8D1] px-2.5 text-xs font-semibold cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Kitchen</span>
              </button>
              <button
                type="button"
                onClick={() => exportReceiptPdf(lastReceipt)}
                className="flex h-8 items-center gap-1 rounded-lg bg-[#141715] px-2.5 text-xs font-semibold text-white cursor-pointer"
              >
                <FileDown className="w-3.5 h-3.5" />
                <span>PDF</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
