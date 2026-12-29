export function formatRupiah(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(Number.isFinite(amount) ? amount : 0);
}

export function classifyStock(stock: number, minStock: number): 'empty' | 'critical' | 'ok' {
  if (stock <= 0) return 'empty';
  if (stock <= minStock) return 'critical';
  return 'ok';
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'IT';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

export function resolveBrandSlugFromUrl(): string {
  if (typeof window === 'undefined') return 'irama-kopi';
  const params = new URLSearchParams(window.location.search);
  const raw = (params.get('brand') || 'irama-kopi')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-|-$/g, '');
  return raw || 'irama-kopi';
}
