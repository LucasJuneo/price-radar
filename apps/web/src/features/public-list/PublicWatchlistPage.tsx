import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Activity, BarChart3, ExternalLink, Globe, TrendingDown, X } from 'lucide-react';
import { api } from '../../lib/api';
import { formatCentsBRL, formatVariationPct } from '../../lib/currency';
import type { HistoryRange } from '../../lib/types';
import { PriceHistoryChart } from '../products/PriceHistoryChart';

export function PublicWatchlistPage() {
  const { shareSlug } = useParams<{ shareSlug: string }>();
  const [activeProductId, setActiveProductId] = useState<number | null>(null);
  const [range, setRange] = useState<HistoryRange>('30d');

  const listQuery = useQuery({
    queryKey: ['public-watchlist', shareSlug],
    queryFn: () => api.publicLists.get(shareSlug!),
    enabled: Boolean(shareSlug),
  });

  const productHistoryQuery = useQuery({
    queryKey: ['public-product-history', shareSlug, activeProductId, range],
    queryFn: () => api.publicLists.getProduct(shareSlug!, activeProductId!, range),
    enabled: Boolean(shareSlug && activeProductId),
  });

  const watchlist = listQuery.data?.watchlist;
  const products = listQuery.data?.products ?? [];

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-slate-900 text-teal-400 flex items-center justify-center">
              <Activity className="w-4 h-4" />
            </div>
            <span className="font-bold text-base text-slate-900">Price Radar</span>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-teal-50 text-teal-800 border border-teal-200 text-xs font-semibold ml-1">
              <Globe className="w-3 h-3" />
              Lista Pública
            </span>
          </div>

          <Link
            to="/login"
            className="px-3.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
          >
            Criar minha lista
          </Link>
        </div>
      </header>

      <main className="max-w-6xl w-full mx-auto px-6 py-8 flex-1 space-y-6">
        {listQuery.isLoading ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center text-sm text-slate-500">
            Carregando lista pública compartilhada...
          </div>
        ) : listQuery.error || !watchlist ? (
          <div className="bg-white border border-red-200 rounded-2xl p-8 text-center">
            <h1 className="text-lg font-bold text-slate-900">Lista pública não encontrada</h1>
            <p className="text-sm text-slate-600 mt-1">
              Esta lista pode ter sido tornada privada ou removida pelo autor.
            </p>
            <Link
              to="/login"
              className="inline-block mt-4 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold"
            >
              Ir para login
            </Link>
          </div>
        ) : (
          <>
            <section className="bg-white border border-slate-200 rounded-2xl p-6">
              <p className="text-xs font-semibold uppercase tracking-wider text-teal-700 mb-1">
                Curadoria compartilhada por {watchlist.owner_name}
              </p>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                {watchlist.name}
              </h1>
              {watchlist.description && (
                <p className="text-sm text-slate-600 mt-1.5">{watchlist.description}</p>
              )}
            </section>

            {/* Painel de Gráfico Histórico sob demanda */}
            {activeProductId && (
              <section className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-slate-800">
                    Análise histórica:{' '}
                    {productHistoryQuery.data?.product.canonical_title ?? 'Carregando...'}
                  </h2>
                  <button
                    id="close-public-chart-btn"
                    type="button"
                    onClick={() => setActiveProductId(null)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                    Fechar gráfico
                  </button>
                </div>

                <PriceHistoryChart
                  series={productHistoryQuery.data?.history.series ?? []}
                  range={range}
                  onRangeChange={setRange}
                  avg30dCents={productHistoryQuery.data?.stats.avg_30d_cents}
                  isLoading={productHistoryQuery.isLoading}
                />
              </section>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {products.map((product) => (
                <article
                  key={product.id}
                  className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between gap-4"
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
                      <div>
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700">
                          Comparando {product.stores_count}{' '}
                          {product.stores_count === 1 ? 'loja' : 'lojas'}
                        </span>
                        <h2 className="font-bold text-base text-slate-900 mt-1.5">
                          {product.canonical_title}
                        </h2>
                      </div>
                    </div>

                    <div className="rounded-xl bg-slate-50 border border-slate-100 px-4 py-3 flex items-center justify-between">
                      <div>
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                          Melhor preço
                        </span>
                        <p className="text-xl font-bold text-emerald-700 tabular-price">
                          {formatCentsBRL(product.best_price_cents)}
                        </p>
                      </div>

                      {product.variation_vs_avg_pct !== null && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 text-xs font-semibold">
                          <TrendingDown className="w-3.5 h-3.5" />
                          {formatVariationPct(product.variation_vs_avg_pct)} vs 30d
                        </span>
                      )}
                    </div>

                    <div className="divide-y divide-slate-100">
                      {product.listings.map((listing) => (
                        <div
                          key={listing.id}
                          className="py-2 flex items-center justify-between text-xs"
                        >
                          <span className="font-semibold text-slate-700">{listing.store_name}</span>
                          <div className="flex items-center gap-3">
                            <span className="font-bold text-slate-900 tabular-price">
                              {formatCentsBRL(listing.current_price_cents)}
                            </span>
                            <a
                              href={listing.canonical_url}
                              target="_blank"
                              rel="noreferrer"
                              className="text-slate-400 hover:text-slate-800"
                              title="Abrir link da loja"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-100 flex justify-end">
                    <button
                      id={`public-chart-btn-${product.id}`}
                      type="button"
                      onClick={() => setActiveProductId(product.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
                    >
                      <BarChart3 className="w-3.5 h-3.5" />
                      Ver histórico de preços
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </>
        )}
      </main>
    </div>
  );
}
