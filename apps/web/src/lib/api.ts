import type {
  AuthResponse,
  HistoryRange,
  ProductDetailResponse,
  PublicWatchlistResponse,
  StoresCatalogResponse,
  User,
  WatchlistDetailResponse,
  WatchlistSummary,
} from './types';

const TOKEN_STORAGE_KEY = 'priceradar_auth_token';

export function getStoredToken(): string | null {
  return window.localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) {
    window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } else {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}

export class ApiError extends Error {
  status: number;
  details?: Record<string, string[]>;

  constructor(message: string, status: number, details?: Record<string, string[]>) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/json');

  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const response = await fetch(`/api/v1${path}`, {
    ...init,
    headers,
  });

  if (response.status === 401) {
    setStoredToken(null);
  }

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const firstFieldErrors = data?.errors
      ? (Object.values(data.errors)[0] as string[] | undefined)?.[0]
      : undefined;
    const message = firstFieldErrors || data?.message || `Erro HTTP ${response.status}`;
    throw new ApiError(message, response.status, data?.errors);
  }

  return data as T;
}

export const api = {
  auth: {
    register: (payload: {
      name: string;
      email: string;
      password: string;
      password_confirmation: string;
    }) =>
      request<AuthResponse>('/auth/register', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),

    login: (payload: { email: string; password: string }) =>
      request<AuthResponse>('/auth/login', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),

    logout: () =>
      request<{ status: string }>('/auth/logout', {
        method: 'POST',
      }),

    me: () => request<{ user: User }>('/auth/me'),
  },

  stores: {
    listWithMockCatalog: () => request<StoresCatalogResponse>('/stores'),
  },

  watchlists: {
    list: () => request<{ watchlists: WatchlistSummary[] }>('/watchlists'),

    create: (payload: { name: string; description?: string; is_public?: boolean }) =>
      request<{ watchlist: WatchlistSummary }>('/watchlists', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),

    get: (id: number) => request<WatchlistDetailResponse>(`/watchlists/${id}`),

    update: (
      id: number,
      payload: { name?: string; description?: string | null; is_public?: boolean }
    ) =>
      request<{ watchlist: WatchlistSummary }>(`/watchlists/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),

    remove: (id: number) =>
      request<{ status: string }>(`/watchlists/${id}`, {
        method: 'DELETE',
      }),

    addItem: (watchlistId: number, payload: { url: string; custom_label?: string }) =>
      request<{
        status: string;
        deduplicated: boolean;
        listing: { id: number; status: string; canonical_url: string; product_id: number | null };
      }>(`/watchlists/${watchlistId}/items`, {
        method: 'POST',
        body: JSON.stringify(payload),
      }),

    removeItem: (watchlistId: number, itemId: number) =>
      request<{ status: string; listing_paused: boolean }>(
        `/watchlists/${watchlistId}/items/${itemId}`,
        { method: 'DELETE' }
      ),
  },

  products: {
    get: (productId: number, range: HistoryRange = '30d') =>
      request<ProductDetailResponse>(`/products/${productId}?range=${range}`),

    mergeListing: (listingId: number, targetProductId: number) =>
      request<{ status: string; product_id: number }>(`/listings/${listingId}/merge`, {
        method: 'POST',
        body: JSON.stringify({ target_product_id: targetProductId }),
      }),
  },

  publicLists: {
    get: (shareSlug: string) => request<PublicWatchlistResponse>(`/public/lists/${shareSlug}`),

    getProduct: (shareSlug: string, productId: number, range: HistoryRange = '30d') =>
      request<ProductDetailResponse>(
        `/public/lists/${shareSlug}/products/${productId}?range=${range}`
      ),
  },
};
