import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  ArrowLeft,
  Award,
  ExternalLink,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { api } from '../../lib/api';
import { formatCentsBRL, formatVariationPct } from '../../lib/currency';
import type { HistoryRange } from '../../lib/types';
import { PriceHistoryChart } from './PriceHistoryChart';

export function ProductDetailPage() {
  const { id } = useParams<{ id: string }>();
  const productId = Number(id);
  const [range, setRange] = useState<HistoryRange>('30d');

  const { data, isLoading, error } = useQuery({
    queryKey: ['product-detail', productId, range],
    queryFn: () => api.products.get(productId, range),
    enabled: Number.isFinite(productId) && productId > 0,
  });

  if (error) {
    return (
      <div className="min-h-screen bg-slate-50 p-8">
        <div className="max-w-4xl mx-auto bg-white border border-red-200 rounded-2xl p-6 text-red-700">
          <p className="font-semibold">Não foi possível carregar o produto.</p>
          <p className="text-sm mt-1">{error instanceof Error ? error.message : 'Erro inesperado'}</p>
          <Link to="/watchlists" className="inline-block mt-4 text-sm font-semibold text-slate-900 underline">
            Voltar para minhas listas
          </Link>
        </div>
      </div>
    );
  }

  const product = data?.product;
  const stats = data?.stats;
  const listings = data?.listings ?? [];

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <Link to="/watchlists" className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-slate-900 text-teal-400 flex items-center justify-center">
                <Activity className="w-4 h-4" />
              </div>
              <span className="font-bold text-slate-900">Price Radar</span>
            </Link>
            <span className="text-slate-300">/</span>
            <Link
              id="back-to-watchlists-link"
              to="/watchlists"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
            >
              <ArrowLeft className="w-4 h-4" />
              Minhas Listas
            </Link>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-6 py-8 space-y-6">
        {isLoading && !product ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">
            Carregando análise histórica do produto...
          </div>
        ) : product && stats ? (
          <>
            <section className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col md:flex-row items-start md:items-center gap-6">
              {product.image_url && (
                <img
                  src={product.image_url}
                  alt={product.canonical_title}
                  className="w-32 h-24 object-cover rounded-xl border border-slate-100 bg-slate-50 shrink-0"
                />
              )}
              <div className="flex-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2 mb-2">
                  {product.brand && (
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      {product.brand}
                    </span>
                  )}
                  {product.ean ? (
                    <span className="text-xs font-mono px-2.5 py-0.5 rounded-md bg-slate-100 text-slate-700">
                      EAN/GTIN: {product.ean}
                    </span>
                  ) : (
                    <span className="text-xs font-medium px-2.5 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200">
                      Produto provisório (sem EAN)
                    </span>
                  )}
                </div>
                <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
                  {product.canonical_title}
                </h1>
              </div>
            </section>

            {/* Indicadores TimescaleDB (RF-11) */}
            <section
              aria-label="Indicadores estatísticos de preço"
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
            >
              <div className="bg-white border border-slate-200 rounded-2xl p-5">
                <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  Melhor Preço Atual
                </p>
                <p className="text-2xl font-bold text-emerald-700 tabular-price mt-1.5">
                  {formatCentsBRL(stats.best_current_price_cents)}
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  {stats.best_store_name ? `em ${stats.best_store_name}` : 'Sem estoque ativo'}
                </p>
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl p-5">
                <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  Menor Preço Histórico
                </p>
                <p className="text-2xl font-bold text-slate-900 tabular-price mt-1.5">
                  {formatCentsBRL(stats.lowest_historical_cents)}
                </p>
                <p className="text-xs text-slate-500 mt-1">Mínimo registrado na hypertable</p>
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl p-5">
                <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  Média (Últimos 30 dias)
                </p>
                <p className="text-2xl font-bold text-slate-900 tabular-price mt-1.5">
                  {formatCentsBRL(stats.avg_30d_cents)}
                </p>
                <div className="flex items-center gap-1 mt-1 text-xs">
                  {stats.variation_vs_avg_30d_pct !== null &&
                  stats.variation_vs_avg_30d_pct <= 0 ? (
                    <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                      <TrendingDown className="w-3.5 h-3.5" />
                      {formatVariationPct(stats.variation_vs_avg_30d_pct)} vs. média
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                      <TrendingUp className="w-3.5 h-3.5" />
                      {formatVariationPct(stats.variation_vs_avg_30d_pct)} vs. média
                    </span>
                  )}
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl p-5">
                <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  Maior Preço Histórico
                </p>
                <p className="text-2xl font-bold text-slate-900 tabular-price mt-1.5">
                  {formatCentsBRL(stats.highest_historical_cents)}
                </p>
                <p className="text-xs text-slate-500 mt-1">Pico registrado no período</p>
              </div>
            </section>

            <PriceHistoryChart
              series={data?.history.series ?? []}
              range={range}
              onRangeChange={setRange}
              avg30dCents={stats.avg_30d_cents}
              isLoading={isLoading}
            />

            {/* Comparativo Multi-Loja */}
            <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200">
                <h2 className="text-base font-bold text-slate-900">
                  Comparativo de Ofertas por Loja ({listings.length})
                </h2>
              </div>
              <div className="divide-y divide-slate-100">
                {listings.map((listing) => {
                  const isBest =
                    listing.in_stock &&
                    listing.current_price_cents !== null &&
                    listing.current_price_cents === stats.best_current_price_cents;

                  return (
                    <div
                      key={listing.id}
                      className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-sm text-slate-900">
                            {listing.store_name}
                          </span>
                          {isBest && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-semibold">
                              <Award className="w-3.5 h-3.5" />
                              Menor preço
                            </span>
                          )}
                          {!listing.in_stock && (
                            <span className="px-2 py-0.5 rounded-md bg-red-50 text-red-700 text-xs font-semibold">
                              Sem estoque
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-600 mt-0.5">
                          {listing.raw_title ?? product.canonical_title}
                        </p>
                        <p className="text-[11px] font-mono text-slate-400 mt-0.5">
                          {listing.canonical_url}
                        </p>
                      </div>

                      <div className="flex items-center gap-4">
                        <div className="text-right">
                          {listing.original_price_cents &&
                          listing.current_price_cents &&
                          listing.original_price_cents > listing.current_price_cents ? (
                            <p className="text-xs text-slate-400 line-through tabular-price">
                              {formatCentsBRL(listing.original_price_cents)}
                            </p>
                          ) : null}
                          <p className="text-lg font-bold text-slate-900 tabular-price">
                            {formatCentsBRL(listing.current_price_cents)}
                          </p>
                        </div>

                        <a
                          href={listing.canonical_url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700"
                        >
                          URL
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </>
        ) : null}
      </main>
    </div>
  );
}
