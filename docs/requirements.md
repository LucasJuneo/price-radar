# Especificação de Requisitos — Price Radar

Este documento detalha os requisitos funcionais, regras de negócio, fluxos de usuário e requisitos não funcionais definidos para o **Price Radar**.

---

## 1. Atores e Papéis

- **Visitante (Não autenticado)**: Pode visualizar listas públicas compartilhadas via URL (`/s/{slug}`), incluindo produtos, comparação de ofertas entre lojas e gráficos de histórico de preços.
- **Usuário Autenticado**: Gerencia suas listas (*watchlists*), cadastra produtos via link de loja, vincula ofertas manualmente quando necessário, configura metas de preço, canais de notificação e acompanha alertas em tempo real.
- **Sistema / Agendador (Scheduler)**: Dispara periodicamente a atualização de ofertas ativas e pausa ofertas que não possuem mais seguidores.

---

## 2. Requisitos Funcionais (RF)

### 2.1 Autenticação e Conta
- **RF-01 — Registro e Login**: Usuários devem poder criar conta (nome, e-mail, senha) e autenticar via **Laravel Sanctum (Bearer Token)**.
- **RF-02 — Gestão de Canais de Notificação do Usuário**: O usuário pode cadastrar e habilitar/desabilitar seus canais de notificação (e-mail, URL de Webhook/Discord com segredo HMAC opcional).

### 2.2 Watchlists (Listas Temáticas) e Compartilhamento
- **RF-03 — Múltiplas Listas**: Cada usuário pode criar, editar e excluir múltiplas listas temáticas (ex: *"Setup PC"*, *"Casa Nova"*).
- **RF-04 — Visibilidade e URL Compartilhável**: Cada lista é privada por padrão, podendo ser marcada como **pública**, gerando uma URL única e compartilhável (`/s/{slug}`) acessível sem login.
- **RF-05 — Privacidade por Usuário**: Por padrão, um usuário visualiza apenas os produtos e ofertas presentes em suas próprias listas (não existe catálogo público global navegável de produtos não solicitados).

### 2.3 Cadastro por Link e Normalização de Produtos
- **RF-06 — Cadastro Assíncrono por URL**: O usuário informa o link de uma loja suportada e escolhe em qual lista deseja adicioná-lo.
  - A API valida o domínio, canonicaliza a URL (removendo parâmetros de tracking/afiliado) e extrai o identificador externo da oferta (`external_id`).
  - **Deduplicação**: se a oferta (`store_id + external_id`) já existir no catálogo global, ela é vinculada imediatamente à lista do usuário (reaproveitando todo o histórico já existente). Se estiver `paused`, volta para `active`.
  - **Oferta inédita**: a API cria a `store_listing` com status `pending`, vincula à lista do usuário, publica evento prioritário (`price.check.immediate`) via Outbox e responde `202 Accepted`.
- **RF-07 — Normalização Automática (EAN/GTIN)**: Quando o coletor extrai o `EAN/GTIN` (via `JSON-LD` / `schema.org/Product` ou API da loja), a Core API agrupa automaticamente a oferta ao `Product` canônico correspondente (ou cria um novo `Product` caso ainda não exista).
- **RF-08 — Fallback Manual Assistido**: Quando uma oferta não possui EAN/GTIN (ex: Loja C do Mock Marketplace), ela nasce vinculada a um `Product` provisório, e o usuário pode **mesclar/vincular manualmente** aquela oferta a outro produto existente da sua lista para compará-las lado a lado.

### 2.4 Monitoramento, Histórico e Análise de Preços
- **RF-09 — Coleta Recorrente sob Demanda**: Apenas ofertas com pelo menos 1 usuário monitorando (`active`) são coletadas periodicamente (intervalo configurável por oferta, padrão `6h`; em dev `2 min` para validação rápida).
- **RF-10 — Pausa Automática**: Quando o último usuário remove uma oferta de todas as suas listas, o status da oferta muda para `paused` — as coletas cessam, mas o histórico já gravado é preservado caso alguém volte a monitorá-la.
- **RF-11 — Histórico e Estatísticas**: Para cada produto e oferta, o sistema exibe:
  - Série temporal de preços (gráfico interativo por janela: 7d, 30d, 90d, tudo).
  - Comparativo de menor preço atual entre lojas agrupadas no mesmo produto canônico.
  - Indicadores calculados via **TimescaleDB**: menor preço histórico, maior preço, média dos últimos 30 dias e variação percentual recente.

### 2.5 Regras de Alerta e Notificações
- **RF-12 — Tipos de Condição de Alerta**: O usuário pode criar regras de alerta para um **Produto Canônico** (dispara quando *qualquer* loja agrupada atingir a condição) ou para uma **Oferta específica**:
  1. **Preço Alvo Fixo**: `current_price <= target_price`.
  2. **Queda Percentual**: `current_price <= avg_30d * (1 - drop_percentage / 100)`.
- **RF-13 — Cooldown / Deduplicação de Alertas**: Cada regra possui um período de *cooldown* configurável (padrão `24h`) para evitar disparos repetidos enquanto o preço permanecer abaixo da meta (exceto se houver nova queda relevante adicional, configurável).
- **RF-14 — Canais Plugáveis**: Ao disparar um alerta (`alert.triggered`), o Go Notification Worker envia para os canais habilitados pelo usuário:
  - **E-mail (SMTP / Mailpit em dev)**.
  - **Webhook genérico / Discord** (payload JSON assinado com header `X-Signature-256` HMAC-SHA256 ou formato nativo Discord).
  - **In-App** (persistido como notificação do usuário com status lida/não lida + push em tempo real via SSE).

### 2.6 Tempo Real na Interface
- **RF-15 — Atualizações via SSE**: Quando uma oferta muda de `pending` para `active`/`error`, recebe um novo preço ou dispara um alerta In-App, o frontend React recebe o evento em tempo real via **Server-Sent Events (SSE)** através do Go SSE Gateway conectado ao Redis Pub/Sub.

### 2.7 Mock Marketplace Service (Ambiente de Estudo & Chaos)
- **RF-16 — Três Perfis de Lojas Simuladas**:
  - **MegaStore (`megastore.mock`)**: HTML SSR com bloco `<script type="application/ld+json">` (`schema.org/Product`) contendo `gtin13`/EAN.
  - **TechAPI (`techapi.mock`)**: API REST JSON estruturada com campo `ean`.
  - **BargainShop (`bargain.mock`)**: HTML simples **sem EAN/GTIN**, para exercitar o fluxo de normalização manual assistida.
- **RF-17 — Simulação Contínua e Injeção de Falhas (Chaos)**:
  - Gerador automático em background que oscila preços periodicamente (simulando variações normais e promoções relâmpago) para popular séries temporais em dev.
  - Endpoints administrativos para forçar queda de preço imediata, indisponibilidade de estoque, latência artificial, HTTP `429 Too Many Requests` e HTTP `500 Internal Server Error`.

---

## 3. Requisitos Não Funcionais (RNF)

- **RNF-01 — Propriedade Única de Dados**: Apenas a Core API (Laravel) lê e escreve no PostgreSQL/TimescaleDB. Os serviços em Go são *stateless* (interagem apenas via RabbitMQ, Redis e HTTP).
- **RNF-02 — Consistência Eventual Garantida**: Publicação de eventos críticos no Laravel utiliza **Transactional Outbox Pattern**.
- **RNF-03 — Resiliência de Coleta e Entrega**:
  - Retries progressivos com *backoff* exponencial via filas TTL + **Dead Letter Queues (DLQ)** no RabbitMQ.
  - **Idempotência** em todos os consumers via `event_id` (UUIDv7/UUIDv4) e chaves únicas.
  - **Rate Limiting** e **Distributed Lock** por loja/oferta no Redis.
  - **Circuit Breaker** por loja no Go Collector Worker.
- **RNF-04 — Observabilidade Ponta a Ponta**:
  - Propagação de contexto W3C (`traceparent`) entre HTTP (Laravel) → RabbitMQ headers → Go Workers → SSE.
  - Logs estruturados em JSON com `trace_id`, `correlation_id`, `service` e `event_id`.
  - Métricas RED/USE expostas em `/metrics` (Prometheus) em todos os serviços.
- **RNF-05 — Performance e Eficiência**:
  - Cache em Redis para listas públicas (`/s/{slug}`) com invalidação orientada a eventos.
  - Imagens Docker *multi-stage*, usuário *non-root*, binários Go estáticos leves.
- **RNF-06 — Segurança Básica e DevSecOps**:
  - Nenhum segredo hardcoded no Git; validação estrita de entrada; proteção contra SSRF (allowlist de domínios/adapters suportados no coletor); assinatura HMAC em webhooks; scan de vulnerabilidades (Trivy/Gitleaks) no CI.
- **RNF-07 — Contratos Documentados**: Core API documentada via **OpenAPI 3.1 (Swagger)** e eventos RabbitMQ versionados (`schema_version: 1`).

---

## 4. Escopo por Fase (Critérios de Pronto)

- **Fase 1 (Fundação)**: Docker Compose rodando Postgres/TimescaleDB, Redis, Mailpit, Mock Marketplace (3 lojas + gerador contínuo), Laravel API (auth, watchlists, cadastro, histórico) e React (login, listas, página pública `/s/{slug}`, gráfico de preços).
- **Fase 2 (Assincronismo, Go & Real-time)**: RabbitMQ + Outbox Relay, Go Collector Worker (3 adapters + rate limit/lock Redis + Circuit Breaker + retries/DLQ), Laravel Event Consumer (TimescaleDB + EAN + motor de alertas), Go Notification Worker (SMTP + Webhook/Discord) e Go SSE Gateway (Redis Pub/Sub → React).
- **Fase 3 (Observabilidade)**: OpenTelemetry Collector, Prometheus, Loki, Grafana Tempo e dashboards de negócio e infraestrutura no Grafana.
- **Fase 4 (CI/CD & Kubernetes)**: GitHub Actions com `paths`, testes, Trivy, GHCR, Helm/Kustomize, KEDA escalando Go Workers por profundidade de fila, Ingress/TLS e repo `price-radar-gitops` com ArgoCD.
- **Fase 5 (Cloud & IaC)**: Terraform provisionando a infraestrutura na nuvem (GCP sob demanda ou VPS) + sincronização completa via ArgoCD.
