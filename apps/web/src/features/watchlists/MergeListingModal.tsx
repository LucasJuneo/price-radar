import { useState, type FormEvent } from 'react';
import { GitMerge, X } from 'lucide-react';
import { formatCentsBRL } from '../../lib/currency';
import type { GroupedProductCard } from '../../lib/types';

interface MergeListingModalProps {
  sourceProduct: GroupedProductCard;
  candidates: GroupedProductCard[];
  isSubmitting: boolean;
  onConfirm: (listingId: number, targetProductId: number) => Promise<void>;
  onClose: () => void;
}

export function MergeListingModal({
  sourceProduct,
  candidates,
  isSubmitting,
  onConfirm,
  onClose,
}: MergeListingModalProps) {
  const sourceListing = sourceProduct.listings[0];
  const [targetId, setTargetId] = useState<number>(candidates[0]?.id ?? 0);
  const [error, setError] = useState<string | null>(null);

  if (!sourceListing) {
    return null;
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!targetId) return;
    setError(null);
    try {
      await onConfirm(sourceListing.id, targetId);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao vincular oferta');
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="merge-modal-title"
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div className="bg-white border border-slate-200 rounded-2xl max-w-lg w-full p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4 mb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center">
              <GitMerge className="w-5 h-5" />
            </div>
            <div>
              <h2 id="merge-modal-title" className="text-base font-bold text-slate-900">
                Vincular oferta sem EAN a produto existente
              </h2>
              <p className="text-xs text-slate-500">
                Agrupa manualmente para comparar preços e gráficos lado a lado (RF-08)
              </p>
            </div>
          </div>
          <button
            id="close-merge-modal-btn"
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 mb-4 text-sm">
          <p className="text-xs font-semibold text-amber-700 uppercase tracking-wider mb-1">
            Oferta de origem ({sourceListing.store_name})
          </p>
          <p className="font-semibold text-slate-900">{sourceProduct.canonical_title}</p>
          <p className="text-xs text-slate-600 mt-1 tabular-price">
            Preço atual: <strong>{formatCentsBRL(sourceListing.current_price_cents)}</strong>
          </p>
        </div>

        {error && (
          <div className="mb-4 rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="merge-target-product-select"
              className="block text-sm font-medium text-slate-700 mb-1.5"
            >
              Produto canônico de destino
            </label>
            <select
              id="merge-target-product-select"
              value={targetId}
              onChange={(e) => setTargetId(Number(e.target.value))}
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
            >
              {candidates.map((prod) => (
                <option key={prod.id} value={prod.id}>
                  {prod.canonical_title} {prod.ean ? `(EAN: ${prod.ean})` : ''} —{' '}
                  {formatCentsBRL(prod.best_price_cents)}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              id="confirm-merge-btn"
              type="submit"
              disabled={isSubmitting || !targetId}
              className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
            >
              {isSubmitting ? 'Vinculando...' : 'Confirmar vínculo'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
