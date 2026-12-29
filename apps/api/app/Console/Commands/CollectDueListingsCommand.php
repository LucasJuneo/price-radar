<?php

namespace App\Console\Commands;

use App\Models\StoreListing;
use App\Services\Collectors\LocalHttpCollectorService;
use Carbon\CarbonImmutable;
use Illuminate\Console\Command;

class CollectDueListingsCommand extends Command
{
    protected $signature = 'priceradar:collect-due {--limit=50 : Quantidade máxima de ofertas coletadas no ciclo}';

    protected $description = 'Coleta ofertas ativas vencidas ou pendentes usando o driver HTTP local da Fase 1';

    public function handle(LocalHttpCollectorService $collector): int
    {
        if (config('priceradar.collector_driver') !== 'local_http') {
            $this->info('COLLECTOR_DRIVER diferente de local_http — coleta delegada ao RabbitMQ/Go Collector.');

            return self::SUCCESS;
        }

        $limit = max(1, (int) $this->option('limit'));
        $now = CarbonImmutable::now();

        $dueListings = StoreListing::query()
            ->with('store')
            ->whereHas('watchlistItems')
            ->where(function ($q) use ($now): void {
                $q->where('status', 'pending')
                    ->orWhere(function ($active) use ($now): void {
                        $active->where('status', 'active')
                            ->where(function ($due) use ($now): void {
                                $due->whereNull('next_check_at')
                                    ->orWhere('next_check_at', '<=', $now);
                            });
                    });
            })
            ->orderBy('next_check_at')
            ->limit($limit)
            ->get();

        if ($dueListings->isEmpty()) {
            $this->line('Nenhuma oferta pendente ou vencida para coleta.');

            return self::SUCCESS;
        }

        $succeeded = 0;
        foreach ($dueListings as $listing) {
            $updated = $collector->collect($listing);
            if ($updated->status === 'active') {
                $succeeded++;
            }
        }

        $this->info("Coleta concluída: {$succeeded}/{$dueListings->count()} ofertas atualizadas.");

        return self::SUCCESS;
    }
}
