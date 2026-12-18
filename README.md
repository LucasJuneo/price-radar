# Price Radar

Plataforma distribuída para **monitoramento, comparação e análise histórica de preços** de produtos comercializados em diferentes lojas e marketplaces, com cadastro por link, normalização de catálogo e alertas configuráveis.

> **Status do projeto**: Em fase inicial (Setup de ambiente e concepção arquitetural).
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
- [ ] **Fase 1**: Fundação (Docker Compose, Laravel API, React, Postgres/TimescaleDB, Redis, Mock Marketplace)
- [ ] **Fase 2**: Mensageria & Go Workers (RabbitMQ, Adapters de coleta, normalização EAN/GTIN, notificações plugáveis e SSE Gateway)
- [ ] **Fase 3**: Observabilidade ponta a ponta (OpenTelemetry, Prometheus, Loki, Tempo, Grafana)
- [ ] **Fase 4**: CI/CD & Kubernetes (GitHub Actions, Helm/Kustomize, KEDA, ArgoCD + `price-radar-gitops`)
- [ ] **Fase 5**: Cloud & IaC (Terraform, DNS, TLS real e sincronização GitOps)
