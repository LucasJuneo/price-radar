import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { formatCentsBRL, formatVariationPct } from './lib/currency';
import { PriceHistoryChart } from './features/products/PriceHistoryChart';

describe('Utilitários monetários BRL (centavos -> R$)', () => {
  it('formata valores em centavos sem erro de ponto flutuante', () => {
    expect(formatCentsBRL(329990)).toMatch(/3\.299,90/);
    expect(formatCentsBRL(0)).toMatch(/0,00/);
    expect(formatCentsBRL(null)).toBe('—');
  });

  it('formata variação percentual com sinal explícito', () => {
    expect(formatVariationPct(-6.45)).toBe('-6,5%');
    expect(formatVariationPct(4.2)).toBe('+4,2%');
  });
});

describe('PriceHistoryChart', () => {
  it('renderiza seletor de janelas temporais e permite trocar período', async () => {
    const onRangeChange = vi.fn();
    const user = userEvent.setup();

    render(
      <PriceHistoryChart
        range="30d"
        onRangeChange={onRangeChange}
        avg30dCents={320000}
        series={[
          {
            store_listing_id: 1,
            store_slug: 'megastore',
            store_name: 'MegaStore Brasil',
            points: [
              {
                timestamp: '2026-12-01T00:00:00Z',
                price_cents: 329990,
                min_price_cents: 329990,
                max_price_cents: 329990,
              },
            ],
          },
        ]}
      />
    );

    expect(screen.getByText('Histórico de Preços (TimescaleDB)')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '90 dias' }));
    expect(onRangeChange).toHaveBeenCalledWith('90d');
  });
});
