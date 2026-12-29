import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatCentsBRL } from '../../lib/currency';
import type { HistoryRange, StorePriceSeries } from '../../lib/types';

const STORE_COLORS: Record<string, string> = {
  megastore: '#2563eb',
  techapi: '#0d9488',
  bargain: '#d97706',
};

const RANGE_OPTIONS: { value: HistoryRange; label: string }[] = [
  { value: '7d', label: '7 dias' },
  { value: '30d', label: '30 dias' },
  { value: '90d', label: '90 dias' },
  { value: 'all', label: 'Tudo' },
];

interface PriceHistoryChartProps {
  series: StorePriceSeries[];
  range: HistoryRange;
  onRangeChange: (next: HistoryRange) => void;
  avg30dCents?: number | null;
  isLoading?: boolean;
}

export function PriceHistoryChart({
  series,
  range,
  onRangeChange,
  avg30dCents,
  isLoading = false,
}: PriceHistoryChartProps) {
  // Unifica timestamps de todas as lojas para plotar múltiplas curvas sincronizadas
  const bucketMap = new Map<string, Record<string, number | string>>();

  for (const storeSeries of series) {
    for (const pt of storeSeries.points) {
      const existing = bucketMap.get(pt.timestamp) ?? { timestamp: pt.timestamp };
      existing[storeSeries.store_slug] = pt.price_cents;
      bucketMap.set(pt.timestamp, existing);
    }
  }

  const chartData = Array.from(bucketMap.values()).sort((a, b) =>
    String(a.timestamp).localeCompare(String(b.timestamp))
  );

  const formatDateTick = (iso: string) => {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return iso;
    if (range === '7d') {
      return date.toLocaleDateString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      });
    }
    return date.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' });
  };

  return (
    <section
      aria-label="Série temporal de preços"
      className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            Histórico de Preços (TimescaleDB)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Comparativo temporal entre lojas agrupadas no mesmo produto
          </p>
        </div>

        <div
          role="group"
          aria-label="Janela de tempo do gráfico"
          className="inline-flex rounded-xl bg-slate-100 p-1 self-start"
        >
          {RANGE_OPTIONS.map((opt) => {
            const active = range === opt.value;
            return (
              <button
                key={opt.value}
                id={`range-btn-${opt.value}`}
                type="button"
                onClick={() => onRangeChange(opt.value)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                  active
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {isLoading ? (
        <div className="h-80 flex items-center justify-center text-sm text-slate-500">
          Carregando série temporal...
        </div>
      ) : chartData.length === 0 ? (
        <div className="h-72 flex items-center justify-center rounded-xl bg-slate-50 border border-dashed border-slate-200 text-sm text-slate-500">
          Nenhum snapshot registrado nesta janela de tempo.
        </div>
      ) : (
        <div className="h-80 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData} margin={{ top: 10, right: 18, left: 12, bottom: 6 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis
                dataKey="timestamp"
                tickFormatter={formatDateTick}
                tick={{ fontSize: 11, fill: '#64748b' }}
                stroke="#cbd5e1"
                minTickGap={28}
              />
              <YAxis
                tickFormatter={(val: number) => formatCentsBRL(val)}
                tick={{ fontSize: 11, fill: '#64748b' }}
                stroke="#cbd5e1"
                width={96}
                domain={['auto', 'auto']}
              />
              <Tooltip
                formatter={(value, name) => [
                  formatCentsBRL(Number(value)),
                  series.find((s) => s.store_slug === String(name))?.store_name ?? String(name),
                ]}
                labelFormatter={(label) => {
                  const d = new Date(String(label));
                  return Number.isNaN(d.getTime())
                    ? String(label)
                    : d.toLocaleString('pt-BR', {
                        dateStyle: 'medium',
                        timeStyle: range === '7d' ? 'short' : undefined,
                      });
                }}
                contentStyle={{
                  borderRadius: '12px',
                  borderColor: '#e2e8f0',
                  fontSize: '12px',
                }}
              />
              <Legend
                formatter={(value: string) =>
                  series.find((s) => s.store_slug === value)?.store_name ?? value
                }
              />

              {avg30dCents ? (
                <ReferenceLine
                  y={avg30dCents}
                  stroke="#64748b"
                  strokeDasharray="5 5"
                  label={{
                    value: `Média 30d: ${formatCentsBRL(avg30dCents)}`,
                    position: 'insideTopRight',
                    fill: '#475569',
                    fontSize: 11,
                  }}
                />
              ) : null}

              {series.map((s) => (
                <Line
                  key={s.store_listing_id}
                  type="monotone"
                  dataKey={s.store_slug}
                  name={s.store_slug}
                  stroke={STORE_COLORS[s.store_slug] ?? '#0f172a'}
                  strokeWidth={2.4}
                  dot={chartData.length <= 20 ? { r: 3 } : false}
                  activeDot={{ r: 5 }}
                  connectNulls
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </section>
  );
}
