# Price Radar

Plataforma distribuída para **monitoramento, comparação e análise histórica de preços** de produtos comercializados em diferentes lojas e marketplaces, com cadastro por link, normalização de catálogo e alertas configuráveis.

> **Status do projeto**: **Fase 1 (Fundação) concluída** — stack funcional via Docker Compose com PostgreSQL + TimescaleDB, Redis, Mailpit, Mock Marketplace em Go (3 lojas + Chaos API), Core API em PHP 8.4 / Laravel 12 (Sanctum + OpenAPI 3.1) e Web App em React + TypeScript.
> Este projeto tem foco em **estudo, aprendizagem prática e portfólio de engenharia de software & plataforma**, explorando arquitetura orientada a eventos, observabilidade ponta a ponta, Kubernetes e GitOps.

---

## Stack & Arquitetura Planejada

| Camada | Tecnologias |
| :--- | :--- |
| **Core API** | PHP 8.4, Laravel, OpenAPI |
| **Workers & Serviços Assíncronos** | Go (Golang) — Coleta (Adapter/Strategy), Normalização e Notificações |
| **Frontend** | React, TypeScript (Vite) |
| **Mensageria** | RabbitMQ (Retries, Dead Letter Queues, Outbox Pattern) |
| **Persistência & Cache** | PostgreSQL + TimescaleDB (séries temporais), Redis |
| **Containers & Orquestração** | Docker, Kubernetes, Helm/Kustomize, KEDA, Ingress/Gateway API, cert-manager |
| **Automação & GitOps** | GitHub Actions, Terraform, ArgoCD (repo separado: `price-radar-gitops`) |
| **Observabilidade** | OpenTelemetry, Prometheus, Loki, Grafana Tempo, Grafana |

Para detalhes completos, consulte:
- [Decisões Arquiteturais (ADRs)](docs/project-decisions.md)
- [Especificação de Requisitos](docs/requirements.md)
- [Arquitetura, Diagramas, Contratos e ERD](docs/architecture.md)

---

## Estrutura Planejada do Monorepo

```text
price-radar/
├── .devcontainer/         # Ambiente reproduzível para GitHub Codespaces / VS Code
├── docs/                  # ADRs, requisitos e diagramas de arquitetura
├── apps/
│   ├── api/               # Core API, Scheduler, Outbox Relay e Consumer (PHP / Laravel)
│   ├── workers/           # Collector Worker, Notification Worker e SSE Gateway (Go)
│   ├── mock-marketplace/  # Simulador de 3 lojas (HTML/JSON-LD, API, Chaos + oscilação contínua)
│   └── web/               # Dashboard Web (React + TypeScript)
└── infra/
    ├── docker/            # Docker Compose e configs locais (Postgres, Redis, RabbitMQ, OTel)
    └── terraform/         # Infraestrutura como Código (Cloud)
```

---

## Como Executar (Fase 1 — Local ou GitHub Codespaces)

### 1. Subir toda a stack com 1 comando
```bash
make up
```
O container da Core API executa automaticamente as migrations do PostgreSQL + **TimescaleDB** (criando a hypertable `price_snapshots` e a continuous aggregate `price_daily_stats`) e popula **90 dias de séries temporais** caso o banco esteja vazio.

> **Modo híbrido econômico de RAM no Codespaces**: use `make up-infra` para subir apenas `timescaledb`, `redis`, `mailpit` e `mock-marketplace` em containers e rode `php artisan serve` (`apps/api`) e `npm run dev` (`apps/web`) diretamente no terminal do Codespace.

### 2. Serviços e Credenciais Demo

| Serviço | URL Local | Detalhes |
| :--- | :--- | :--- |
| **Web App (React)** | `http://localhost:5173` | Conta demo: `demo@priceradar.dev` / `password123` |
| **Lista Pública Compartilhada** | `http://localhost:5173/s/setup-gamer-dev` | Acesso visitante sem login (cache Redis) |
| **Core API + OpenAPI 3.1 UI** | `http://localhost:8000/docs/api` | Spec JSON: `http://localhost:8000/docs/api.json` |
| **Mock Marketplace (Go)** | `http://localhost:8080/catalog` | 3 lojas (`megastore`, `techapi`, `bargain`) + oscilador contínuo |
| **Mailpit UI** | `http://localhost:8025` | Captura local de e-mails SMTP (`:1025`) |

### 3. Comandos Úteis & Simulação de Chaos

```bash
# Rodar todas as suítes de testes (Go -race + Laravel/TimescaleDB + React/Vitest)
make test

# Forçar uma promoção relâmpago imediata na MegaStore via Chaos API e coletar
curl -X POST http://localhost:8080/admin/chaos/listings/megastore/ps5-slim-1tb \
  -H "Content-Type: application/json" \
  -d '{"price_cents": 289900, "in_stock": true}'
make collect

# Simular HTTP 429 Too Many Requests na TechAPI e depois resetar
curl -X POST http://localhost:8080/admin/chaos/stores/techapi \
  -H "Content-Type: application/json" \
  -d '{"http_status": 429, "failure_rate": 1.0}'
curl -X POST http://localhost:8080/admin/chaos/reset
```

---

## Ambiente de Desenvolvimento (GitHub Codespaces)

Este repositório já está configurado com `.devcontainer/devcontainer.json` contendo **PHP 8.4 + Composer**, **Go**, **Node.js 22**, **Docker-in-Docker**, **GitHub CLI** e a extensão oficial do **Google Antigravity**.

1. No GitHub, clique em **Code → Codespaces → Create codespace on main**.
2. Recomendação para máquinas leves: abra conectado ao **VS Code Desktop** (`Open in Visual Studio Code`).
3. No terminal do Codespace, valide o ambiente:
   ```bash
   bash .devcontainer/post-create.sh
   ```

> **Dica de economia (Plano Free do Codespaces)**: configure o *idle timeout* para 10–15 min nas configurações da sua conta GitHub e remova o Codespace quando ficar dias sem utilizá-lo (todo o ambiente é recriado automaticamente via `.devcontainer/`).

---

## Roadmap

- [x] **Setup**: Repositório público, DevContainer (Codespaces) e registro inicial de ADRs
- [x] **Planejamento**: Refinamento de requisitos, modelagem de dados e desenho da arquitetura
- [x] **Fase 1**: Fundação (Docker Compose, Laravel API, React, Postgres/TimescaleDB, Redis, Mock Marketplace)
- [ ] **Fase 2**: Mensageria & Go Workers (RabbitMQ, Adapters de coleta, normalização EAN/GTIN, notificações plugáveis e SSE Gateway)
- [ ] **Fase 3**: Observabilidade ponta a ponta (OpenTelemetry, Prometheus, Loki, Tempo, Grafana)
- [ ] **Fase 4**: CI/CD & Kubernetes (GitHub Actions, Helm/Kustomize, KEDA, ArgoCD + `price-radar-gitops`)
- [ ] **Fase 5**: Cloud & IaC (Terraform, DNS, TLS real e sincronização GitOps)
