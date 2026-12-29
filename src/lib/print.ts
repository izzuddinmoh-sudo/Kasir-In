import { formatRupiah } from './format';

export type PrinterProfileId = 'cashier' | 'bar' | 'kitchen';

export interface PrinterProfile {
  id: PrinterProfileId;
  label: string;
  paperWidth: '58mm' | '80mm';
  enabled: boolean;
}

export interface PrintableReceipt {
  appName: string;
  brandName: string;
  orderNo: string;
  customerName?: string;
  tableOrQueue?: string;
  cashier: string;
  paymentMethod: string;
  createdAt: string;
  lines: Array<{
    name: string;
    qty: number;
    price: number;
    station?: 'bar' | 'kitchen' | 'retail';
    note?: string;
  }>;
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
  amountPaid?: number;
  change?: number;
  footer?: string;
}

export const DEFAULT_PRINTER_PROFILES: Record<PrinterProfileId, PrinterProfile> = {
  cashier: { id: 'cashier', label: 'Printer Kasir (Struk)', paperWidth: '58mm', enabled: true },
  bar: { id: 'bar', label: 'Printer Bar (Minuman)', paperWidth: '58mm', enabled: true },
  kitchen: { id: 'kitchen', label: 'Printer Kitchen (Makanan)', paperWidth: '58mm', enabled: true },
};

export function buildReceiptHtml(data: PrintableReceipt, profile: PrinterProfile): string {
  const widthCss = profile.paperWidth === '80mm' ? '80mm' : '58mm';
  const filteredLines =
    profile.id === 'cashier'
      ? data.lines
      : data.lines.filter((l) => (l.station ?? 'bar') === profile.id);

  const linesHtml = filteredLines
    .map(
      (l) => `
      <div style="display:flex;justify-content:space-between;gap:8px;margin:2px 0;">
        <span>${l.qty}x ${l.name}${l.note ? ` (${l.note})` : ''}</span>
        ${profile.id === 'cashier' ? `<span>${formatRupiah(l.price * l.qty)}</span>` : ''}
      </div>`
    )
    .join('');

  return `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${data.appName} - ${data.orderNo}</title>
  <style>
    @page { size: ${widthCss} auto; margin: 2mm; }
    body { font-family: monospace; font-size: 11px; width: ${widthCss}; margin: 0; color: #000; }
    .center { text-align: center; }
    .line { border-top: 1px dashed #000; margin: 6px 0; }
    .row { display: flex; justify-content: space-between; margin: 2px 0; }
    .bold { font-weight: bold; }
  </style>
</head>
<body>
  <div class="center bold">${data.appName} · ${data.brandName}</div>
  <div class="center">${profile.label}</div>
  <div class="line"></div>
  <div>No: ${data.orderNo}</div>
  ${data.customerName ? `<div>Pemesan: ${data.customerName}</div>` : ''}
  ${data.tableOrQueue ? `<div>Meja/Antrian: ${data.tableOrQueue}</div>` : ''}
  <div>Kasir: ${data.cashier}</div>
  <div>Waktu: ${data.createdAt}</div>
  <div class="line"></div>
  ${linesHtml || '<div>Tidak ada item untuk stasiun ini.</div>'}
  ${
    profile.id === 'cashier'
      ? `
    <div class="line"></div>
    <div class="row"><span>Subtotal</span><span>${formatRupiah(data.subtotal)}</span></div>
    ${data.discount > 0 ? `<div class="row"><span>Diskon</span><span>-${formatRupiah(data.discount)}</span></div>` : ''}
    ${data.tax > 0 ? `<div class="row"><span>Pajak</span><span>${formatRupiah(data.tax)}</span></div>` : ''}
    <div class="row bold"><span>TOTAL</span><span>${formatRupiah(data.total)}</span></div>
    <div class="row"><span>Bayar (${data.paymentMethod})</span><span>${formatRupiah(data.amountPaid ?? data.total)}</span></div>
    ${data.change ? `<div class="row"><span>Kembali</span><span>${formatRupiah(data.change)}</span></div>` : ''}
  `
      : ''
  }
  <div class="line"></div>
  <div class="center">${data.footer || 'Terima kasih.'}</div>
  <script>
    window.onload = function() { window.print(); };
  </script>
</body>
</html>`;
}

export function printToProfile(data: PrintableReceipt, profile: PrinterProfile): void {
  const html = buildReceiptHtml(data, profile);
  const w = window.open('', '_blank', 'width=360,height=640');
  if (!w) return;
  w.document.open();
  w.document.write(html);
  w.document.close();
}

export function exportReceiptPdf(data: PrintableReceipt): void {
  printToProfile(data, {
    id: 'cashier',
    label: 'Salinan PDF Struk',
    paperWidth: '80mm',
    enabled: true,
  });
}
