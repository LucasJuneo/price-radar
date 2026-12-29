export type HistoryRange = '7d' | '30d' | '90d' | 'all';

export interface User {
  id: number;
  name: string;
  email: string;
  created_at: string;
}

export interface AuthResponse {
  token: string;
  user: User;
}

export interface StoreInfo {
  id: number;
  slug: string;
  name: string;
  base_domain: string;
  adapter_type: string;
  rate_limit_rpm: number;
}

export interface MockCatalogItem {
  store_slug: string;
  external_id: string;
  title: string;
  brand: string;
  price_cents: number;
  original_price_cents: number;
  in_stock: boolean;
  has_ean: boolean;
  ean?: string;
  canonical_url: string;
  local_url: string;
  image_url: string;
}

export interface StoresCatalogResponse {
  stores: StoreInfo[];
  mock_catalog: MockCatalogItem[];
}

export interface WatchlistSummary {
  id: number;
  name: string;
  description: string | null;
  is_public: boolean;
  share_slug: string | null;
  items_count: number;
  products_count: number;
  created_at: string;
}

export interface StoreListingItem {
  id: number;
  watchlist_item_id?: number;
  store_slug: string;
  store_name: string;
  external_id: string;
  canonical_url: string;
  raw_title: string | null;
  status: 'pending' | 'active' | 'paused' | 'error';
  current_price_cents: number | null;
  original_price_cents: number | null;
  currency: string;
  in_stock: boolean;
  last_checked_at: string | null;
  last_error?: string | null;
}

export interface GroupedProductCard {
  id: number;
  ean: string | null;
  canonical_title: string;
  brand: string | null;
  image_url: string | null;
  is_provisional: boolean;
  best_price_cents: number | null;
  avg_30d_cents: number | null;
  variation_vs_avg_pct: number | null;
  stores_count: number;
  listings: StoreListingItem[];
}

export interface PendingWatchlistItem {
  watchlist_item_id: number;
  listing_id: number;
  store_slug: string;
  store_name: string;
  canonical_url: string;
  status: 'pending' | 'error';
  last_error: string | null;
  created_at: string;
}

export interface WatchlistDetailResponse {
  watchlist: {
    id: number;
    name: string;
    description: string | null;
    is_public: boolean;
    share_slug: string | null;
    created_at: string;
  };
  products: GroupedProductCard[];
  pending_items: PendingWatchlistItem[];
}

export interface PriceHistoryPoint {
  timestamp: string;
  price_cents: number;
  min_price_cents: number;
  max_price_cents: number;
}

export interface StorePriceSeries {
  store_listing_id: number;
  store_slug: string;
  store_name: string;
  points: PriceHistoryPoint[];
}

export interface ProductDetailResponse {
  product: {
    id: number;
    ean: string | null;
    canonical_title: string;
    brand: string | null;
    image_url: string | null;
    is_provisional: boolean;
  };
  stats: {
    best_current_price_cents: number | null;
    best_store_name: string | null;
    lowest_historical_cents: number | null;
    highest_historical_cents: number | null;
    avg_30d_cents: number | null;
    variation_vs_avg_30d_pct: number | null;
  };
  listings: StoreListingItem[];
  history: {
    range: HistoryRange;
    granularity: string;
    series: StorePriceSeries[];
  };
}

export interface PublicWatchlistResponse {
  watchlist: {
    name: string;
    description: string | null;
    share_slug: string;
    owner_name: string;
    updated_at: string;
  };
  products: GroupedProductCard[];
}
