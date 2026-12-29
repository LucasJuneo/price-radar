import { useState } from 'react';
import { Check, Plus, Store, X } from 'lucide-react';
import { formatCentsBRL } from '../../lib/currency';
import type { MockCatalogItem, StoreInfo } from '../../lib/types';

interface MockCatalogDrawerProps {
  stores: StoreInfo[];
  items: MockCatalogItem[];
  onSelectUrl: (url: string) => Promise<void>;
  onClose: () => void;
}

export function MockCatalogDrawer({
  stores,
  items,
  onSelectUrl,
  onClose,
}: MockCatalogDrawerProps) {
  const [filterStore, setFilterStore] = useState<string>('all');
  const [addingUrl, setAddingUrl] = useState<string | null>(null);
  const [addedUrls, setAddedUrls] = useState<Record<string, boolean>>({});

  const filtered =
    filterStore === 'all' ? items : items.filter((i) => i.store_slug === filterStore);

  async function handleQuickAdd(url: string) {
    setAddingUrl(url);
    try {
      await onSelectUrl(url);
      setAddedUrls((prev) => ({ ...prev, [url]: true }));
    } finally {
      setAddingUrl(null);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Catálogo do Mock Marketplace"
      className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex justify-end"
    >
      <div className="bg-white w-full max-w-xl h-full shadow-2xl border-l border-slate-200 flex flex-col">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center">
              <Store className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Catálogo Mock Marketplace (3 Lojas)
              </h2>
              <p className="text-xs text-slate-500">
                Adicione links reais do simulador para testar EAN automático e fallback manual
              </p>
            </div>
          </div>
          <button
            id="close-mock-drawer-btn"
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-6 py-3 border-b border-slate-100 bg-slate-50 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setFilterStore('all')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
              filterStore === 'all'
                ? 'bg-slate-900 text-white'
                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
            }`}
          >
            Todas ({items.length})
          </button>
          {stores.map((s) => (
            <button
              key={s.slug}
              type="button"
              onClick={() => setFilterStore(s.slug)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                filterStore === s.slug
                  ? 'bg-slate-900 text-white'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
              }`}
            >
              {s.name}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-3">
          {filtered.map((item) => {
            const isAdded = addedUrls[item.canonical_url];
            const isBusy = addingUrl === item.canonical_url;

            return (
              <div
                key={`${item.store_slug}:${item.external_id}`}
                className="rounded-xl border border-slate-200 p-4 flex items-center justify-between gap-4 hover:border-slate-300 transition-colors"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
                      {item.store_slug}
                    </span>
                    {item.has_ean ? (
                      <span className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-teal-50 text-teal-800 border border-teal-200">
                        EAN {item.ean}
                      </span>
                    ) : (
                      <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200">
                        Sem EAN (Provisório)
                      </span>
                    )}
                  </div>
                  <p className="text-sm font-semibold text-slate-900 truncate">{item.title}</p>
                  <p className="text-xs font-mono text-slate-500 truncate mt-0.5">
                    {item.canonical_url}
                  </p>
                </div>

                <div className="text-right shrink-0">
                  <p className="text-sm font-bold text-slate-900 tabular-price mb-2">
                    {formatCentsBRL(item.price_cents)}
                  </p>
                  <button
                    id={`quick-add-${item.store_slug}-${item.external_id}`}
                    type="button"
                    disabled={isBusy || isAdded}
                    onClick={() => handleQuickAdd(item.canonical_url)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                      isAdded
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        : 'bg-slate-900 hover:bg-slate-800 text-white'
                    }`}
                  >
                    {isAdded ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        Adicionado
                      </>
                    ) : (
                      <>
                        <Plus className="w-3.5 h-3.5" />
                        {isBusy ? 'Enviando...' : 'Monitorar'}
                      </>
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
