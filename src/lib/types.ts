export type StockStation = 'bar' | 'kitchen' | 'retail';
export type StockType = 'finished' | 'recipe' | 'bundle';
export type SalesChannel = 'dine_in' | 'takeaway' | 'gofood' | 'grabfood';
export type PaymentMethod = 'cash' | 'qris' | 'transfer';
export type TaxMode = 'include' | 'exclude' | 'none';

export type SidebarRoute =
  | 'pos'
  | 'purchases'
  | 'consignment'
  | 'mgmt_items'
  | 'mgmt_categories'
  | 'mgmt_stock'
  | 'mgmt_opname'
  | 'mgmt_recipes'
  | 'mgmt_bundles'
  | 'mgmt_promos'
  | 'staff'
  | 'finance'
  | 'reports'
  | 'settings';

export interface CategoryItem {
  id: string;
  name: string;
  slug: string;
}

export interface IngredientItem {
  id: string;
  name: string;
  sku?: string;
  unit: string;
  stock: number;
  min_stock: number;
  avg_cost_per_unit: number;
}

export interface RecipeComponent {
  ingredientId: string;
  qty: number;
}

export interface MenuItem {
  id: string;
  name: string;
  sku?: string;
  barcode?: string;
  category: string;
  station: StockStation;
  stock_type: StockType;
  unit: string;
  sell_price: number;
  channel_prices?: Partial<Record<SalesChannel, number>>;
  tax_mode?: TaxMode;
  stock: number;
  batch_stock?: number;
  min_stock: number;
  avg_cost_per_unit: number;
  recipe?: RecipeComponent[];
  bundle_items?: Array<{ itemId: string; qty: number }>;
  image_url?: string;
}

export interface PromoItem {
  id: string;
  code: string;
  name: string;
  discountPct: number;
  channels?: SalesChannel[];
  active: boolean;
}

export interface AppSettings {
  brandName: string;
  costMethod: 'AVG' | 'FIFO';
  taxPct: number;
}

export interface ShiftSession {
  id: string;
  cashier: string;
  openingCash: number;
  openedAt: string;
}

export interface AppState {
  brandSlug: string;
  activeShift: ShiftSession | null;
  categories: CategoryItem[];
  ingredients: IngredientItem[];
  items: MenuItem[];
  promos: PromoItem[];
  settings: AppSettings;
}
