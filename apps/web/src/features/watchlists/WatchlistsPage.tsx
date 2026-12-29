import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  BarChart3,
  Check,
  Copy,
  ExternalLink,
  FileCode2,
  GitMerge,
  Globe,
  Link2,
  Loader2,
  Lock,
  LogOut,
  Plus,
  Store,
  Trash2,
  TrendingDown,
} from 'lucide-react';
import { api } from '../../lib/api';
import { formatCentsBRL, formatVariationPct } from '../../lib/currency';
import type { GroupedProductCard } from '../../lib/types';
import { useAuth } from '../auth/AuthContext';
import { MergeListingModal } from './MergeListingModal';
import { MockCatalogDrawer } from './MockCatalogDrawer';

export function WatchlistsPage() {
  const { user, logout } = useAuth();
  const queryClient = useQueryClient();

  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [newListName, setNewListName] = useState('');
  const [newListPublic, setNewListPublic] = useState(false);
  const [showCreateForm, setShowCreateForm] = useState(false);

  const [urlInput, setUrlInput] = useState('');
  const [banner, setBanner] = useState<{ type: 'info' | 'error'; text: string } | null>(null);
  const [copiedSlug, setCopiedSlug] = useState(false);
  const [showMockCatalog, setShowMockCatalog] = useState(false);
  const [mergeSource, setMergeSource] = useState<GroupedProductCard | null>(null);

  const watchlistsQuery = useQuery({
    queryKey: ['watchlists'],
    queryFn: () => api.watchlists.list(),
  });

  const storesQuery = useQuery({
    queryKey: ['stores-catalog'],
    queryFn: () => api.stores.listWithMockCatalog(),
  });

  const watchlists = watchlistsQuery.data?.watchlists ?? [];

  useEffect(() => {
    if (watchlists.length > 0 && (!selectedId || !watchlists.some((w) => w.id === selectedId))) {
      setSelectedId(watchlists[0].id);
    }
  }, [watchlists, selectedId]);

  const detailQuery = useQuery({
    queryKey: ['watchlist-detail', selectedId],
    queryFn: () => api.watchlists.get(selectedId!),
    enabled: Boolean(selectedId),
    // Faz polling curto enquanto houver itens pendentes aguardando coleta inicial
    refetchInterval: (query) => {
      const pending = query.state.data?.pending_items ?? [];
      return pending.some((i) => i.status === 'pending') ? 2000 : false;
    },
  });

  const createListMutation = useMutation({
    mutationFn: (payload: { name: string; is_public: boolean }) => api.watchlists.create(payload),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['watchlists'] });
      setSelectedId(res.watchlist.id);
      setNewListName('');
      setNewListPublic(false);
      setShowCreateForm(false);
    },
  });

  const togglePublicMutation = useMutation({
    mutationFn: (payload: { id: number; is_public: boolean }) =>
      api.watchlists.update(payload.id, { is_public: payload.is_public }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['watchlists'] });
      queryClient.invalidateQueries({ queryKey: ['watchlist-detail', selectedId] });
    },
  });

  const deleteListMutation = useMutation({
    mutationFn: (id: number) => api.watchlists.remove(id),
    onSuccess: () => {
      setSelectedId(null);
      queryClient.invalidateQueries({ queryKey: ['watchlists'] });
    },
  });

  const addItemMutation = useMutation({
    mutationFn: (url: string) => api.watchlists.addItem(selectedId!, { url }),
    onSuccess: (res) => {
      setUrlInput('');
      setBanner({
        type: 'info',
        text: res.deduplicated
          ? 'Oferta existente vinculada com sucesso (histórico reaproveitado).'
          : 'Oferta registrada via Outbox! Coletando metadados e preço inicial...',
      });
      queryClient.invalidateQueries({ queryKey: ['watchlists'] });
      queryClient.invalidateQueries({ queryKey: ['watchlist-detail', selectedId] });
    },
    onError: (err) => {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Falha ao cadastrar URL',
      });
    },
  });

  const removeItemMutation = useMutation({
    mutationFn: (itemId: number) => api.watchlists.removeItem(selectedId!, itemId),
    onSuccess: (res) => {
      if (res.listing_paused) {
        setBanner({
          type: 'info',
          text: 'Item removido. Como não há outros seguidores, a coleta dessa oferta foi pausada automaticamente (RF-10).',
        });
      }
      queryClient.invalidateQueries({ queryKey: ['watchlists'] });
      queryClient.invalidateQueries({ queryKey: ['watchlist-detail', selectedId] });
    },
  });

  const mergeMutation = useMutation({
    mutationFn: ({ listingId, targetProductId }: { listingId: number; targetProductId: number }) =>
      api.products.mergeListing(listingId, targetProductId),
    onSuccess: () => {
      setBanner({
        type: 'info',
        text: 'Oferta vinculada manualmente ao produto canônico com sucesso!',
      });
      queryClient.invalidateQueries({ queryKey: ['watchlist-detail', selectedId] });
      queryClient.invalidateQueries({ queryKey: ['watchlists'] });
    },
  });

  function handleCreateList(e: FormEvent) {
    e.preventDefault();
    if (!newListName.trim()) return;
    createListMutation.mutate({ name: newListName.trim(), is_public: newListPublic });
  }

  function handleAddUrl(e: FormEvent) {
    e.preventDefault();
    if (!urlInput.trim() || !selectedId) return;
    setBanner(null);
    addItemMutation.mutate(urlInput.trim());
  }

  function copyShareLink(slug: string) {
    const url = `${window.location.origin}/s/${slug}`;
    navigator.clipboard?.writeText(url);
    setCopiedSlug(true);
    setTimeout(() => setCopiedSlug(false), 2000);
  }

  const activeWatchlist = detailQuery.data?.watchlist;
  const products = detailQuery.data?.products ?? [];
  const pendingItems = detailQuery.data?.pending_items ?? [];

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Top Navbar */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-slate-900 text-teal-400 flex items-center justify-center">
              <Activity className="w-5 h-5" />
            </div>
            <div>
              <span className="font-bold text-base tracking-tight text-slate-900">Price Radar</span>
              <span className="hidden sm:inline-block ml-2 text-xs px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 font-medium">
                Fase 1 • Fundação
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <a
              id="openapi-docs-link"
              href="http://localhost:8000/docs/api"
              target="_blank"
              rel="noreferrer"
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <FileCode2 className="w-3.5 h-3.5 text-teal-700" />
              OpenAPI 3.1
            </a>

            <div className="h-5 w-px bg-slate-200 hidden sm:block" />

            <span className="text-xs font-medium text-slate-600 hidden md:inline">
              {user?.name} ({user?.email})
            </span>

            <button
              id="logout-btn"
              type="button"
              onClick={() => logout()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sair
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <div className="max-w-7xl w-full mx-auto px-6 py-8 flex-1 grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Sidebar: Watchlists */}
        <aside className="lg:col-span-3 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Minhas Watchlists
            </h2>
            <button
              id="toggle-new-watchlist-btn"
              type="button"
              onClick={() => setShowCreateForm((v) => !v)}
              className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:text-teal-800 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Nova lista
            </button>
          </div>

          {showCreateForm && (
            <form
              onSubmit={handleCreateList}
              className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-3 shadow-xs"
            >
              <input
                id="new-watchlist-name-input"
                type="text"
                required
                value={newListName}
                onChange={(e) => setNewListName(e.target.value)}
                placeholder="Ex: Setup PC 2027"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
              <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                <input
                  id="new-watchlist-public-checkbox"
                  type="checkbox"
                  checked={newListPublic}
                  onChange={(e) => setNewListPublic(e.target.checked)}
                  className="rounded border-slate-300 text-teal-600"
                />
                Tornar pública com link compartilhável
              </label>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCreateForm(false)}
                  className="px-2.5 py-1.5 text-xs text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  id="create-watchlist-submit-btn"
                  type="submit"
                  disabled={createListMutation.isPending}
                  className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold cursor-pointer"
                >
                  Criar
                </button>
              </div>
            </form>
          )}

          <nav aria-label="Listas temáticas" className="space-y-1.5">
            {watchlistsQuery.isLoading ? (
              <p className="text-xs text-slate-500 py-4">Carregando listas...</p>
            ) : watchlists.length === 0 ? (
              <div className="bg-white border border-dashed border-slate-300 rounded-xl p-4 text-xs text-slate-500">
                Nenhuma lista criada. Crie sua primeira watchlist acima!
              </div>
            ) : (
              watchlists.map((wl) => {
                const active = wl.id === selectedId;
                return (
                  <button
                    key={wl.id}
                    id={`select-watchlist-${wl.id}`}
                    type="button"
                    onClick={() => {
                      setSelectedId(wl.id);
                      setBanner(null);
                    }}
                    className={`w-full text-left px-3.5 py-3 rounded-xl border transition-colors flex items-center justify-between gap-2 cursor-pointer ${
                      active
                        ? 'bg-slate-900 border-slate-900 text-white'
                        : 'bg-white border-slate-200 text-slate-800 hover:border-slate-300'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        {wl.is_public ? (
                          <Globe
                            className={`w-3.5 h-3.5 shrink-0 ${
                              active ? 'text-teal-400' : 'text-teal-600'
                            }`}
                          />
                        ) : (
                          <Lock
                            className={`w-3.5 h-3.5 shrink-0 ${
                              active ? 'text-slate-400' : 'text-slate-400'
                            }`}
                          />
                        )}
                        <span className="font-semibold text-sm truncate">{wl.name}</span>
                      </div>
                      <p
                        className={`text-xs mt-0.5 ${
                          active ? 'text-slate-300' : 'text-slate-500'
                        }`}
                      >
                        {wl.products_count} produtos • {wl.items_count} ofertas
                      </p>
                    </div>
                  </button>
                );
              })
            )}
          </nav>
        </aside>

        {/* Main Watchlist Panel */}
        <main className="lg:col-span-9 space-y-6">
          {!selectedId ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center">
              <h1 className="text-xl font-bold text-slate-900">Selecione ou crie uma Watchlist</h1>
              <p className="text-sm text-slate-500 mt-1">
                Cada lista organiza produtos monitorados por link com comparação automática entre lojas.
              </p>
            </div>
          ) : (
            <>
              {/* Watchlist Header & Public Share Controls */}
              <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div>
                    <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                      {activeWatchlist?.name ?? 'Carregando...'}
                    </h1>
                    {activeWatchlist?.description && (
                      <p className="text-sm text-slate-600 mt-1">{activeWatchlist.description}</p>
                    )}
                  </div>

                  {activeWatchlist && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        id="toggle-public-visibility-btn"
                        type="button"
                        onClick={() =>
                          togglePublicMutation.mutate({
                            id: activeWatchlist.id,
                            is_public: !activeWatchlist.is_public,
                          })
                        }
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                          activeWatchlist.is_public
                            ? 'bg-teal-50 border-teal-200 text-teal-800'
                            : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {activeWatchlist.is_public ? (
                          <>
                            <Globe className="w-3.5 h-3.5" />
                            Lista Pública
                          </>
                        ) : (
                          <>
                            <Lock className="w-3.5 h-3.5" />
                            Lista Privada
                          </>
                        )}
                      </button>

                      {activeWatchlist.is_public && activeWatchlist.share_slug && (
                        <>
                          <button
                            id="copy-public-url-btn"
                            type="button"
                            onClick={() => copyShareLink(activeWatchlist.share_slug!)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                          >
                            {copiedSlug ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-emerald-600" />
                                Copiado!
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5" />
                                /s/{activeWatchlist.share_slug}
                              </>
                            )}
                          </button>

                          <Link
                            id="open-public-page-link"
                            to={`/s/${activeWatchlist.share_slug}`}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700"
                          >
                            Abrir pública
                            <ExternalLink className="w-3.5 h-3.5" />
                          </Link>
                        </>
                      )}

                      <button
                        id="delete-watchlist-btn"
                        type="button"
                        onClick={() => {
                          if (window.confirm(`Excluir a lista "${activeWatchlist.name}"?`)) {
                            deleteListMutation.mutate(activeWatchlist.id);
                          }
                        }}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                        title="Excluir lista"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>

                {/* Cadastro por Link (RF-06) */}
                <form
                  onSubmit={handleAddUrl}
                  className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row gap-2.5"
                >
                  <div className="relative flex-1">
                    <Link2 className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="add-listing-url-input"
                      type="url"
                      required
                      value={urlInput}
                      onChange={(e) => setUrlInput(e.target.value)}
                      placeholder="Cole o link da oferta (ex: https://megastore.mock/products/ps5-slim-1tb)"
                      className="w-full pl-10 pr-4 py-2.5 text-sm rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                  </div>
                  <button
                    id="add-listing-submit-btn"
                    type="submit"
                    disabled={addItemMutation.isPending}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-sm font-semibold shrink-0 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    {addItemMutation.isPending ? 'Registrando...' : 'Monitorar Link'}
                  </button>
                  <button
                    id="open-mock-catalog-btn"
                    type="button"
                    onClick={() => setShowMockCatalog(true)}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-800 text-xs font-semibold shrink-0 cursor-pointer"
                  >
                    <Store className="w-4 h-4 text-teal-700" />
                    Catálogo Mock (3 Lojas)
                  </button>
                </form>

                {banner && (
                  <div
                    role="status"
                    className={`rounded-xl px-4 py-3 text-xs font-medium border ${
                      banner.type === 'error'
                        ? 'bg-red-50 border-red-200 text-red-700'
                        : 'bg-teal-50 border-teal-200 text-teal-900'
                    }`}
                  >
                    {banner.text}
                  </div>
                )}
              </section>

              {/* Itens em Coleta Assíncrona (Pending / Error) */}
              {pendingItems.length > 0 && (
                <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
                  <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Fila de Coleta Inicial ({pendingItems.length})
                  </h2>
                  {pendingItems.map((item) => (
                    <div
                      key={item.watchlist_item_id}
                      className="flex items-center justify-between gap-4 rounded-xl bg-slate-50 border border-slate-200 px-4 py-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {item.status === 'pending' ? (
                          <Loader2 className="w-4 h-4 text-teal-600 animate-spin shrink-0" />
                        ) : (
                          <span className="w-2.5 h-2.5 rounded-full bg-red-500 shrink-0" />
                        )}
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-900">
                            {item.store_name} •{' '}
                            {item.status === 'pending' ? 'Coletando metadados...' : 'Falha na coleta'}
                          </p>
                          <p className="text-xs font-mono text-slate-500 truncate">
                            {item.canonical_url}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeItemMutation.mutate(item.watchlist_item_id)}
                        className="text-xs text-slate-500 hover:text-red-600 cursor-pointer"
                      >
                        Remover
                      </button>
                    </div>
                  ))}
                </section>
              )}

              {/* Grid de Produtos Canônicos Agrupados */}
              {detailQuery.isLoading ? (
                <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center text-sm text-slate-500">
                  Carregando produtos monitorados...
                </div>
              ) : products.length === 0 ? (
                <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-12 text-center">
                  <p className="text-base font-semibold text-slate-800">
                    Nenhum produto ativo nesta lista ainda
                  </p>
                  <p className="text-sm text-slate-500 mt-1">
                    Cole uma URL acima ou abra o <strong>Catálogo Mock (3 Lojas)</strong> para testar o agrupamento automático por EAN.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  {products.map((product) => {
                    const mergeCandidates = products.filter(
                      (candidate) => candidate.id !== product.id && !candidate.is_provisional
                    );

                    return (
                      <article
                        key={product.id}
                        className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between gap-4 hover:border-slate-300 transition-colors"
                      >
                        <div className="space-y-4">
                          <div className="flex items-start gap-4">
                            {product.image_url && (
                              <img
                                src={product.image_url}
                                alt={product.canonical_title}
                                className="w-24 h-20 object-cover rounded-xl border border-slate-100 bg-slate-50 shrink-0"
                              />
                            )}
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5 mb-1.5">
                                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700">
                                  {product.stores_count}{' '}
                                  {product.stores_count === 1 ? 'loja' : 'lojas'}
                                </span>
                                {product.ean ? (
                                  <span className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-teal-50 text-teal-800">
                                    EAN {product.ean}
                                  </span>
                                ) : (
                                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200">
                                    Sem EAN • Provisório
                                  </span>
                                )}
                              </div>

                              <Link
                                to={`/products/${product.id}`}
                                className="font-bold text-base text-slate-900 hover:text-teal-700 line-clamp-2"
                              >
                                {product.canonical_title}
                              </Link>
                            </div>
                          </div>

                          {/* Resumo de Melhor Preço */}
                          <div className="rounded-xl bg-slate-50 border border-slate-100 px-4 py-3 flex items-center justify-between">
                            <div>
                              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                                Melhor oferta atual
                              </span>
                              <p className="text-xl font-bold text-slate-900 tabular-price">
                                {formatCentsBRL(product.best_price_cents)}
                              </p>
                            </div>

                            {product.variation_vs_avg_pct !== null && (
                              <div className="text-right">
                                <span
                                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold ${
                                    product.variation_vs_avg_pct <= 0
                                      ? 'bg-emerald-50 text-emerald-700'
                                      : 'bg-amber-50 text-amber-800'
                                  }`}
                                >
                                  <TrendingDown className="w-3.5 h-3.5" />
                                  {formatVariationPct(product.variation_vs_avg_pct)} vs 30d
                                </span>
                                <p className="text-[11px] text-slate-500 mt-1 tabular-price">
                                  Média 30d: {formatCentsBRL(product.avg_30d_cents)}
                                </p>
                              </div>
                            )}
                          </div>

                          {/* Ofertas Vinculadas */}
                          <div className="divide-y divide-slate-100">
                            {product.listings.map((listing) => (
                              <div
                                key={listing.id}
                                className="py-2 flex items-center justify-between gap-2 text-xs"
                              >
                                <div className="min-w-0">
                                  <span className="font-semibold text-slate-800">
                                    {listing.store_name}
                                  </span>
                                  {!listing.in_stock && (
                                    <span className="ml-2 text-red-600 font-medium">
                                      (Sem estoque)
                                    </span>
                                  )}
                                </div>

                                <div className="flex items-center gap-3 shrink-0">
                                  <span className="font-bold text-slate-900 tabular-price">
                                    {formatCentsBRL(listing.current_price_cents)}
                                  </span>
                                  {listing.watchlist_item_id && (
                                    <button
                                      id={`remove-item-${listing.watchlist_item_id}`}
                                      type="button"
                                      onClick={() =>
                                        removeItemMutation.mutate(listing.watchlist_item_id!)
                                      }
                                      className="text-slate-400 hover:text-red-600 cursor-pointer"
                                      title="Remover desta lista"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>

                        {/* Rodapé de Ações do Card */}
                        <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                          {product.is_provisional && mergeCandidates.length > 0 ? (
                            <button
                              id={`open-merge-btn-${product.id}`}
                              type="button"
                              onClick={() => setMergeSource(product)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 text-xs font-semibold cursor-pointer"
                            >
                              <GitMerge className="w-3.5 h-3.5" />
                              Vincular a produto
                            </button>
                          ) : (
                            <span className="text-xs text-slate-400">
                              {product.ean ? 'Agrupado via EAN' : 'Produto isolado'}
                            </span>
                          )}

                          <Link
                            id={`view-product-chart-${product.id}`}
                            to={`/products/${product.id}`}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
                          >
                            <BarChart3 className="w-3.5 h-3.5" />
                            Gráfico &amp; Histórico
                          </Link>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </main>
      </div>

      {showMockCatalog && (
        <MockCatalogDrawer
          stores={storesQuery.data?.stores ?? []}
          items={storesQuery.data?.mock_catalog ?? []}
          onSelectUrl={async (url) => {
            await addItemMutation.mutateAsync(url);
          }}
          onClose={() => setShowMockCatalog(false)}
        />
      )}

      {mergeSource && (
        <MergeListingModal
          sourceProduct={mergeSource}
          candidates={products.filter(
            (candidate) => candidate.id !== mergeSource.id && !candidate.is_provisional
          )}
          isSubmitting={mergeMutation.isPending}
          onConfirm={async (listingId, targetProductId) => {
            await mergeMutation.mutateAsync({ listingId, targetProductId });
          }}
          onClose={() => setMergeSource(null)}
        />
      )}
    </div>
  );
}
