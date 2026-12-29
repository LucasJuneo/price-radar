COMPOSE_FILE := infra/docker/docker-compose.yml
COMPOSE := docker compose -f $(COMPOSE_FILE)

.PHONY: help up up-infra down restart ps logs migrate seed collect test test-mock test-api test-web

help: ## Exibe os comandos disponíveis
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | sort | awk 'BEGIN {FS = ":.*?## "}; {printf "\033[36m%-16s\033[0m %s\n", $$1, $$2}'

up: ## Sobe toda a stack (TimescaleDB, Redis, Mailpit, Mock Marketplace, API, Scheduler e Web)
	$(COMPOSE) up -d --build

up-infra: ## Sobe apenas infra + Mock Marketplace (modo econômico para rodar API/Web no host do Codespace)
	$(COMPOSE) up -d --build timescaledb redis mailpit mock-marketplace

down: ## Para os containers mantendo volumes
	$(COMPOSE) down

clean: ## Para os containers e remove volumes locais
	$(COMPOSE) down -v

ps: ## Lista status dos containers
	$(COMPOSE) ps

logs: ## Acompanha logs de todos os serviços
	$(COMPOSE) logs -f --tail=100

migrate: ## Executa migrations no container da Core API
	$(COMPOSE) exec -T api php artisan migrate --force

seed: ## Executa seeders realistas de 90 dias no TimescaleDB
	$(COMPOSE) exec -T api php artisan db:seed --force

collect: ## Dispara manualmente um ciclo de coleta de ofertas pendentes/vencidas
	$(COMPOSE) exec -T api php artisan priceradar:collect-due

test-mock: ## Roda testes automatizados do Mock Marketplace (Go)
	cd apps/mock-marketplace && go test -v -race ./...

test-api: ## Roda testes automatizados da Core API (PHPUnit + TimescaleDB + Redis)
	$(COMPOSE) exec -T -e DB_DATABASE=priceradar_test -e REDIS_DB=2 -e REDIS_CACHE_DB=2 -e COLLECTOR_DRIVER=rabbitmq_outbox api php artisan test

test-web: ## Roda checagem TypeScript, testes Vitest e build do Frontend React
	cd apps/web && npm run typecheck && npm run test -- --run && npm run build

test: test-mock test-api test-web ## Executa toda a suíte de testes do monorepo
