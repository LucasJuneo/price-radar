const brlFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
});

export function formatCentsBRL(cents: number | null | undefined): string {
  if (cents === null || cents === undefined) {
    return '—';
  }
  return brlFormatter.format(cents / 100);
}

export function formatVariationPct(pct: number | null | undefined): string {
  if (pct === null || pct === undefined || Number.isNaN(pct)) {
    return '0,0%';
  }
  const sign = pct > 0 ? '+' : '';
  return `${sign}${pct.toFixed(1).replace('.', ',')}%`;
}
