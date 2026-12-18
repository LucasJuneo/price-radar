# Registro de Decisões do Projeto — Price Radar

Este documento consolida as decisões técnicas e arquiteturais tomadas na fase de concepção do projeto (**ADR — Architecture Decision Records**). Ele é um documento vivo e será atualizado conforme evoluirmos para o refinamento de requisitos, arquitetura e implementação.

---

## 1. Visão Geral

- **Repositório principal (Monorepo)**: `LucasJuneo/price-radar` (público — estudo e portfólio)
- **Repositório GitOps (Fase 4/5)**: `LucasJuneo/price-radar-gitops`
- **Objetivo**: Projeto prático focado em aprendizagem equilibrada de engenharia de software distribuída, mensageria, containers, Kubernetes, GitOps, Infraestrutura como Código (IaC) e Observabilidade.
- **Domínio**: Aplicação web para monitoramento, comparação e análise histórica de preços de produtos comercializados em diferentes lojas/marketplaces, com cadastro por link, normalização de catálogo, metas de preço e notificações.
- **Premissa**: O foco é aprendizado e aderência a práticas valorizadas no mercado profissional — *over-engineering* intencional é aceito desde que cada camada resolva um problema técnico real do domínio.

---

## 2. Decisões Arquiteturais (ADRs)

### ADR-001 — Stack de Aplicação (Poliglota)
- **Status**: Aceita
- **Decisão**:
  - **Core API**: **PHP 8.4 / Laravel** (domínio principal, autenticação, catálogo, regras de alerta, gestão de usuários e contratos OpenAPI).
  - **Workers / Serviços Assíncronos**: **Go (Golang)** (coleta de preços, processamento concorrente de filas, envio de notificações e serviços auxiliares).
  - **Frontend**: **React + TypeScript** (dashboard, gráficos históricos de preços, cadastro de produtos e gestão de alertas).
- **Justificativa**:
  - Aproveita experiência consolidada em PHP/Laravel para acelerar o núcleo de negócio.
  - Introduz **Go** como segunda linguagem: tipagem estática compilada, concorrência nativa leve (*goroutines*), imagens Docker enxutas (~15–20 MB), baixo consumo de RAM e alinhamento direto com o ecossistema Cloud-Native (Docker, Kubernetes, Prometheus, Grafana, Terraform, ArgoCD e OpenTelemetry).

### ADR-002 — Aquisição de Dados e Coleta de Preços
- **Status**: Aceita
- **Decisão**: Projetar o coletor em Go usando o padrão **Adapter / Strategy** (interface comum de conector por loja) alimentado inicialmente por um **Mock Marketplace Service** próprio.
- **Detalhes do Mock Marketplace**:
  - Simulará múltiplas lojas fictícias servindo páginas HTML (com metadados estruturados `JSON-LD`) e/ou APIs JSON.
  - Suportará oscilação programada de preços, promoções relâmpago e **injeção de falhas** (HTTP `429`, `500`, timeouts e latência variável) para testar resiliência, *retries*, *circuit breaker*, DLQ e *autoscaling*.
- **Extensibilidade**: A arquitetura em Adapters permite plugar conectores reais no futuro (ex: API oficial com OAuth ou feeds de afiliados) sem acoplar o estudo a bloqueios anti-bot externos.

### ADR-003 — Cadastro por Link e Normalização de Produtos
- **Status**: Aceita
- **Decisão**: Permitir cadastro por **link de loja** com normalização **automática via metadados estruturados (EAN/GTIN)** e **fallback manual assistido**.
- **Comportamento esperado**:
  - **Canonicalização de URL**: limpeza de parâmetros de tracking/afiliado e extração do identificador único da oferta na loja.
  - **Deduplicação**: múltiplos usuários monitorando o mesmo link compartilham a mesma oferta/coleta interna, mantendo metas de preço individuais.
  - **Agrupamento multi-loja**: extração de `EAN`/`GTIN` (via `JSON-LD` / `schema.org/Product` ou payload da loja) para agrupar automaticamente ofertas no mesmo produto canônico; caso o código não exista, o usuário pode vincular manualmente o link a um produto existente.

### ADR-004 — Sistema de Notificações Plugável
- **Status**: Aceita
- **Decisão**: Implementar motor de notificações desacoplado via fila e padrão **Strategy / Channel Adapters**.
- **Canais planejados**: Webhook (Discord/Telegram), e-mail (Mailpit em dev / SMTP) e possibilidade de notificação *in-app* (SSE/WebSocket), com controle de *cooldown*/deduplicação para evitar alertas repetitivos.

### ADR-005 — Persistência e Mensageria
- **Status**: Aceita
- **Decisão**:
  - **PostgreSQL + extensão TimescaleDB**: dados relacionais + séries temporais (*hypertables*, agregações temporais e retenção) para histórico de preços.
  - **Redis**: cache de consultas, *rate limiting* distribuído por loja e *locks* distribuídos.
  - **RabbitMQ**: mensageria assíncrona entre Core API, Workers de coleta e Workers de notificação, explorando *Dead Letter Queues (DLQ)*, *retry com backoff exponencial*, idempotência e *Outbox Pattern*.

### ADR-006 — Estratégia de Repositórios (Monorepo + Repo GitOps)
- **Status**: Aceita
- **Decisão**:
  - **Repositório 1 (`price-radar` — Monorepo da Aplicação)**: código dos serviços (`apps/`), ambiente `.devcontainer/`, `docs/` e `infra/terraform/`, com pipelines independentes no **GitHub Actions** via filtros de caminho (`paths`).
  - **Repositório 2 (`price-radar-gitops` — criado na Fase 4)**: repositório enxuto contendo exclusivamente os manifestos/Helm values sincronizados pelo **ArgoCD**.
- **Justificativa**: Facilita alterações sincronizadas de contratos no desenvolvimento solo, mantém **1 único Codespace** aberto (economizando storage) e segue a recomendação oficial do ArgoCD de separar código da aplicação do estado declarativo do cluster.

### ADR-007 — Ambiente de Desenvolvimento (Fases 1 e 2)
- **Status**: Aceita
- **Decisão**: Utilizar **GitHub Codespaces (Free)** conectado ao **VS Code Desktop** com a extensão oficial do **Google Antigravity** (`Google.google-antigravity`).
- **Política de gestão de cota (120 core-hours/mês e 15 GB-mês de storage)**:
  - Configurar *idle timeout* entre **10 e 15 minutos**.
  - Manter toda a configuração reprodutível em `.devcontainer/` no Git.
  - Fazer `git push` sempre ao finalizar e **deletar o Codespace** quando ficar vários dias sem uso (evitando consumo contínuo de storage enquanto parado).

### ADR-008 — Orquestração, Automação, Observabilidade e Infraestrutura (Fases 3 a 5)
- **Status**: Parcialmente aceita (provedor de nuvem em aberto até a Fase 4/5)
- **Decisão (Stack de Plataforma)**:
  - **Empacotamento & K8s**: Docker (multi-stage, non-root), Kubernetes, **Helm** (ou Kustomize), **KEDA** (autoscaling baseado na fila RabbitMQ), Ingress Controller (NGINX/Traefik ou Gateway API) + **cert-manager** (TLS).
  - **CI/CD & IaC**: GitHub Actions (lint, testes, Trivy/Gitleaks, build/push GHCR), **Terraform** e **ArgoCD**.
  - **Observabilidade (Stack LGTM + OTel)**: **OpenTelemetry** (propagação de trace distribuído entre Laravel, RabbitMQ e Go), **Prometheus** (métricas), **Loki** (logs), **Grafana Tempo** (traces) e **Grafana** (dashboards).
- **Hospedagem da Infra Pesada (Em aberto até Fase 4/5)**:
  - **Opção A**: **Google Cloud (GCP)** utilizando créditos de US\$ 10/mês em modelo **sob demanda** (Spot VM com `k3s` ou GKE Zonal Free Tier Control Plane, subindo via `terraform apply` e destruindo após a sessão).
  - **Opção B**: VPS dedicada barata caso haja necessidade de manter o cluster no ar 24/7.

### ADR-009 — Modelo de Catálogo, Watchlists e Compartilhamento
- **Status**: Aceita
- **Decisão**: Produtos e ofertas (`products`, `store_listings`) são **globais sob demanda** (deduplicados e coletados apenas quando há seguidores ativos), mas cada usuário visualiza apenas os itens cadastrados em suas próprias **múltiplas listas temáticas** (`watchlists`). Cada lista pode ser marcada como pública gerando uma URL compartilhável (`/s/{slug}`) com cache em Redis.

### ADR-010 — Fronteira Laravel vs. Go e Propriedade Única do Banco
- **Status**: Aceita
- **Decisão**: A Core API (**Laravel**) é a **única proprietária** do PostgreSQL/TimescaleDB (evitando acoplamento de schema compartilhado). Os serviços em **Go** (`Collector`, `Notifier`, `SSE Gateway` e `Mock Marketplace`) são **stateless**, comunicando-se exclusivamente via RabbitMQ, Redis e HTTP. O cadastro de novos links é **100% assíncrono** (`202 Accepted` → fila prioritária `price.check.immediate`), enquanto coletas recorrentes usam o Laravel Scheduler (futuro Kubernetes `CronJob`) na fila `price.check.scheduled`, pausando automaticamente ofertas sem seguidores.

### ADR-011 — Regras de Alerta e Autenticação Stateless
- **Status**: Aceita
- **Decisão**:
  - **Autenticação**: **Laravel Sanctum (Bearer Token stateless)**, garantindo compatibilidade sem atrito com portas/subdomínios do GitHub Codespaces e fácil documentação OpenAPI.
  - **Alertas**: suporte a **preço alvo fixo**, **queda percentual vs. média de 30 dias** (TimescaleDB) e **alertas no nível do produto canônico** (dispara quando qualquer loja vinculada bater a condição), com controle de *cooldown* e canais plugáveis (SMTP/Mailpit, Webhook HMAC/Discord e In-App).

### ADR-012 — Padrões de Resiliência e Consistência Distribuída
- **Status**: Aceita
- **Decisão**: Adotar explicitamente na arquitetura: **Transactional Outbox Pattern** no Laravel, **Retry com backoff exponencial via filas TTL + DLQ** no RabbitMQ, **Idempotência por `event_id`**, **Rate Limiting e Distributed Lock** no Redis e **Circuit Breaker por loja** no Go Collector.

### ADR-013 — Atualizações em Tempo Real via Go SSE Gateway + Redis Pub/Sub
- **Status**: Aceita
- **Decisão**: Entregar atualizações de ofertas (`pending → active`, novos preços e alertas In-App) em tempo real para o React via **Server-Sent Events (SSE)** usando um gateway dedicado em **Go** conectado ao **Redis Pub/Sub**, autenticado por ticket efêmero de uso único gerado pelo Laravel (mantendo o PHP-FPM livre de conexões longas).

---

## 3. Documentação Complementar

- [Especificação de Requisitos](requirements.md)
- [Arquitetura, Diagramas, Contratos e ERD](architecture.md)

---

## 4. Roadmap Macro (Evolução Incremental)

| Fase | Foco Principal | Entregáveis-Chave |
| :--- | :--- | :--- |
| **Setup** | Ambiente & Repo | Monorepo `price-radar`, `.devcontainer/` (Codespaces + Antigravity) e ADRs iniciais. |
| **Fase 1** | Fundação | Docker Compose (Laravel, React, Postgres/TimescaleDB, Redis, Mock Marketplace), cadastro por link e histórico básico. |
| **Fase 2** | Assincronismo & Go | RabbitMQ, Workers em Go (Adapters de coleta, normalização EAN/GTIN, retry/DLQ, rate limit no Redis) e motor de notificações plugável. |
| **Fase 3** | Observabilidade | OpenTelemetry ponta a ponta (Laravel → RabbitMQ → Go), Prometheus, Loki, Grafana Tempo e dashboards técnicos + de negócio. |
| **Fase 4** | CI/CD & Kubernetes | GitHub Actions (testes + segurança + GHCR), Helm/Kustomize, KEDA, Ingress/TLS e repo `price-radar-gitops` com ArgoCD. |
| **Fase 5** | Cloud & IaC | Provisionamento via Terraform na nuvem escolhida (GCP sob demanda ou VPS), DNS/TLS reais e sincronização automática via ArgoCD. |
