# Arquitetura do Sistema — Price Radar

Este documento apresenta o desenho arquitetural do **Price Radar**, incluindo visão de componentes, fluxos assíncronos, topologia do RabbitMQ, contratos de eventos, modelagem de dados (PostgreSQL + TimescaleDB) e estratégia de Redis, SSE e Observabilidade.

---

## 1. Visão Geral de Componentes

A arquitetura adota **propriedade única de banco de dados** (Laravel é o único dono do PostgreSQL/TimescaleDB) e **serviços Go 100% stateless** desacoplados por RabbitMQ e Redis.

```mermaid
flowchart TB
    subgraph Client["Cliente (Browser)"]
        UI["Web App (React + TS / Vite)"]
    end

    subgraph Edge["Entrada (Ingress / Reverse Proxy)"]
        ING["NGINX / Traefik (TLS + Roteamento)"]
    end

    subgraph Core["Core Domain (PHP 8.4 / Laravel)"]
        API["Core API (HTTP REST + Sanctum)"]
        SCHED["Scheduler / K8s CronJob"]
        OUTBOX["Outbox Relay Worker"]
        CORE_CONS["Core Event Consumer"]
    end

    subgraph GoServices["Serviços Assíncronos & Real-Time (Go)"]
        COLLECTOR["Go Collector Worker (Adapters + Circuit Breaker)"]
        NOTIFIER["Go Notification Worker (SMTP + Webhook/Discord)"]
        SSE["Go SSE Gateway (Real-Time Push)"]
        MOCK["Mock Marketplace Service (3 Lojas + Chaos)"]
    end

    subgraph Data["Dados, Mensageria & Cache"]
        PG[("PostgreSQL + TimescaleDB")]
        REDIS[("Redis (Cache, Rate Limit, Locks, Pub/Sub)")]
        RMQ{{"RabbitMQ (Topic Exchange + Retry + DLQ)"}}
    end

    subgraph Ext["Canais de Entrega (Dev / Ext)"]
        MAIL["Mailpit / SMTP"]
        WH["Discord / Webhooks"]
    end

    subgraph Obs["Observabilidade (LGTM + OTel)"]
        OTEL["OpenTelemetry Collector"]
        PROM["Prometheus"]
        LOKI["Loki"]
        TEMPO["Grafana Tempo"]
        GRAF["Grafana"]
    end

    UI -->|"HTTP/REST + Bearer"| ING
    UI -->|"SSE Stream (/events)"| ING
    ING -->|"/api/*"| API
    ING -->|"/events/*"| SSE

    API --> PG
    API --> REDIS
    SCHED --> PG
    OUTBOX --> PG
    OUTBOX -->|"Publish (Outbox)"| RMQ

    RMQ -->|"price.check.*"| COLLECTOR
    COLLECTOR -->|"Rate Limit / Lock"| REDIS
    COLLECTOR -->|"HTTP / JSON-LD / API"| MOCK
    COLLECTOR -->|"price.collected / failed"| RMQ

    RMQ -->|"price.collected / failed"| CORE_CONS
    CORE_CONS --> PG
    CORE_CONS -->|"Publish In-App / Status"| REDIS
    CORE_CONS -->|"Outbox: alert.triggered"| PG

    RMQ -->|"alert.triggered"| NOTIFIER
    NOTIFIER --> MAIL
    NOTIFIER --> WH
    NOTIFIER -->|"notification.result"| RMQ

    REDIS -.->|"Pub/Sub (user:*:events)"| SSE
    SSE -.->|"SSE Events"| UI

    API -.-> OTEL
    CORE_CONS -.-> OTEL
    COLLECTOR -.-> OTEL
    NOTIFIER -.-> OTEL
    SSE -.-> OTEL
    OTEL --> PROM
    OTEL --> LOKI
    OTEL --> TEMPO
    PROM --> GRAF
    LOKI --> GRAF
    TEMPO --> GRAF
```

---

## 2. Fluxo Ponta a Ponta (Cadastro por Link → Coleta → Alerta → SSE)

```mermaid
sequenceDiagram
    autonumber
    actor User as Usuário (React)
    participant API as Core API (Laravel)
    participant PG as Postgres + TimescaleDB
    participant Relay as Outbox Relay
    participant RMQ as RabbitMQ
    participant Col as Go Collector
    participant Redis as Redis
    participant Mock as Mock Marketplace
    participant Cons as Core Consumer (Laravel)
    participant Notif as Go Notifier
    participant SSE as Go SSE Gateway

    User->>API: POST /api/v1/watchlists/{id}/items (url)
    API->>API: Valida domínio, canonicaliza URL, extrai external_id
    API->>PG: TX: cria store_listing (pending) + watchlist_item + outbox_event
    API-->>User: 202 Accepted (listing status: pending)

    Relay->>PG: Lê outbox_events pendentes (SKIP LOCKED)
    Relay->>RMQ: Publica price.check.immediate (com traceparent)
    Relay->>PG: Marca outbox_event como published

    RMQ->>Col: Consome price.check.immediate
    Col->>Redis: Adquire lock (lock:listing:{id}) + checa rate limit da loja
    Col->>Mock: GET página/API (via StoreAdapter + Circuit Breaker)
    Mock-->>Col: HTML (JSON-LD) ou JSON (preço, título, EAN, estoque)
    Col->>RMQ: Publica price.collected (event_id, traceparent)
    Col->>Redis: Libera lock

    RMQ->>Cons: Consome price.collected (checa idempotência por event_id)
    Cons->>PG: TX: grava price_snapshot (TimescaleDB), resolve EAN -> Product, atualiza listing=active
    Cons->>PG: Avalia alert_rules (preço alvo / queda % vs média 30d) + checa cooldown
    Cons->>PG: Grava in_app_notification + outbox_event (alert.triggered)
    Cons->>Redis: Invalida cache de listas públicas + PUBLISH user:{id}:events

    Redis-->>SSE: Mensagem Pub/Sub (listing.updated + alert.created)
    SSE-->>User: Push SSE em tempo real (atualiza card + badge de alerta)

    Relay->>RMQ: Publica alert.triggered
    RMQ->>Notif: Consome alert.triggered (idempotência)
    Notif->>Notif: Dispara adapters habilitados (SMTP/Mailpit, Discord/Webhook HMAC)
```

---

## 3. Topologia do RabbitMQ e Padrões de Resiliência

### 3.1 Exchanges e Filas

Utilizaremos um **Topic Exchange** principal (`priceradar.events`) + um **Dead Letter Exchange** (`priceradar.dlx`) + filas de **Retry com TTL** para backoff exponencial sem precisar de plugins proprietários.

| Exchange | Routing Key | Fila Principal | Consumer | KEDA Autoscaling |
| :--- | :--- | :--- | :--- | :--- |
| `priceradar.events` | `price.check.immediate` | `q.collector.immediate` | Go Collector (alta prioridade) | Sim (fila > 5) |
| `priceradar.events` | `price.check.scheduled` | `q.collector.scheduled` | Go Collector (recorrência) | Sim (fila > 20) |
| `priceradar.events` | `price.collected` | `q.core.price_ingested` | Core Consumer (Laravel) | Sim |
| `priceradar.events` | `price.check.failed` | `q.core.price_failed` | Core Consumer (Laravel) | Não |
| `priceradar.events` | `alert.triggered` | `q.notifier.dispatch` | Go Notifier | Sim (fila > 10) |
| `priceradar.events` | `notification.result` | `q.core.notification_audit` | Core Consumer (Laravel) | Não |

### 3.2 Fluxo de Retry Exponencial e DLQ

```mermaid
flowchart LR
    MAIN["Fila Principal (ex: q.collector.scheduled)"] -->|"Erro transitório (429 / 5xx / timeout)"| R1["Retry 1 (TTL 30s)"]
    R1 -->|"TTL expira -> volta pro Exchange"| MAIN
    MAIN -->|"2ª falha (x-retry-count=1)"| R2["Retry 2 (TTL 2m)"]
    R2 -->|"TTL expira"| MAIN
    MAIN -->|"3ª falha (x-retry-count=2)"| R3["Retry 3 (TTL 10m)"]
    R3 -->|"TTL expira"| MAIN
    MAIN -->|"4ª falha ou erro permanente (404/parse)"| DLQ["Dead Letter Queue (q.collector.dlq)"]
```

- **Headers obrigatórios em toda mensagem**:
  - `event_id` (UUIDv7): chave de idempotência.
  - `event_type`: nome do evento (ex: `price.collected`).
  - `schema_version`: versão inteira (`1`).
  - `occurred_at`: timestamp UTC ISO-8601.
  - `traceparent` / `tracestate`: propagação W3C OpenTelemetry.
  - `x-retry-count`: contador de retentativas.

### 3.3 Contratos de Eventos (Exemplos JSON)

**`price.check.immediate` / `price.check.scheduled`** (Laravel → Go Collector):
```json
{
  "event_id": "0194b1a0-7c4d-7e01-9f33-001122334455",
  "schema_version": 1,
  "occurred_at": "2026-12-18T03:00:00Z",
  "payload": {
    "store_listing_id": 42,
    "store_slug": "megastore",
    "external_id": "ps5-slim-1tb",
    "canonical_url": "http://mock-marketplace:8080/stores/megastore/products/ps5-slim-1tb",
    "trigger": "user_registration"
  }
}
```

**`price.collected`** (Go Collector → Laravel):
```json
{
  "event_id": "0194b1a0-8f12-7b22-a111-998877665544",
  "schema_version": 1,
  "occurred_at": "2026-12-18T03:00:02Z",
  "payload": {
    "store_listing_id": 42,
    "store_slug": "megastore",
    "collected_at": "2026-12-18T03:00:02Z",
    "title": "PlayStation 5 Slim 1TB Edição Digital",
    "brand": "Sony",
    "ean": "0711719577123",
    "image_url": "http://mock-marketplace:8080/assets/ps5-slim.png",
    "currency": "BRL",
    "price_cents": 329990,
    "original_price_cents": 379990,
    "in_stock": true,
    "http_status": 200,
    "latency_ms": 145
  }
}
```

**`alert.triggered`** (Laravel → Go Notifier):
```json
{
  "event_id": "0194b1a0-9a33-7c44-b222-554433221100",
  "schema_version": 1,
  "occurred_at": "2026-12-18T03:00:03Z",
  "payload": {
    "alert_event_id": 108,
    "user_id": 7,
    "rule_type": "target_price",
    "product_title": "PlayStation 5 Slim 1TB Edição Digital",
    "store_name": "MegaStore",
    "url": "http://mock-marketplace:8080/stores/megastore/products/ps5-slim-1tb",
    "current_price_cents": 329990,
    "target_price_cents": 340000,
    "avg_30d_price_cents": 368000,
    "channels": [
      { "id": 3, "type": "email", "target": "user@example.com" },
      { "id": 4, "type": "discord_webhook", "target": "https://discord.com/api/webhooks/...", "secret": "hmac_secret" }
    ]
  }
}
```

> **Nota sobre valores monetários**: todos os preços são armazenados e trafegados em **centavos (`BIGINT` / `int64`)** acompanhados da moeda (`BRL`) para eliminar erros de ponto flutuante.

---

## 4. Modelagem de Dados (PostgreSQL + TimescaleDB)

```mermaid
erDiagram
    users ||--o{ watchlists : owns
    users ||--o{ alert_rules : creates
    users ||--o{ notification_channels : configures
    users ||--o{ in_app_notifications : receives

    stores ||--o{ store_listings : hosts
    products ||--o{ store_listings : groups
    store_listings ||--o{ price_snapshots : records

    watchlists ||--o{ watchlist_items : contains
    store_listings ||--o{ watchlist_items : tracked_in

    products ||--o{ alert_rules : targeted_by
    store_listings ||--o{ alert_rules : optionally_filtered_by
    alert_rules ||--o{ alert_deliveries : triggers

    users {
        bigint id PK
        string name
        string email UK
        string password_hash
        timestamp created_at
    }

    stores {
        bigint id PK
        string slug UK
        string name
        string base_domain UK
        string adapter_type
        int rate_limit_rpm
        boolean is_active
    }

    products {
        bigint id PK
        string ean UK "nullable (GTIN-13/EAN)"
        string canonical_title
        string brand
        string image_url
        boolean is_provisional
        timestamp created_at
    }

    store_listings {
        bigint id PK
        bigint store_id FK
        bigint product_id FK
        string external_id
        string canonical_url
        string raw_title
        string status "pending|active|paused|error"
        bigint current_price_cents
        string currency
        boolean in_stock
        int check_interval_minutes
        timestamp last_checked_at
        timestamp next_check_at
        int consecutive_failures
    }

    price_snapshots {
        timestamptz collected_at PK "Hypertable partition key"
        bigint store_listing_id PK
        bigint price_cents
        bigint original_price_cents
        string currency
        boolean in_stock
        uuid source_event_id
    }

    watchlists {
        bigint id PK
        bigint user_id FK
        string name
        string description
        boolean is_public
        string share_slug UK
        timestamp created_at
    }

    watchlist_items {
        bigint id PK
        bigint watchlist_id FK
        bigint store_listing_id FK
        string custom_label
        timestamp created_at
    }

    alert_rules {
        bigint id PK
        bigint user_id FK
        bigint product_id FK "Alerta no produto canônico"
        bigint store_listing_id FK "Opcional: restringir a 1 loja"
        string rule_type "target_price|percentage_drop"
        bigint target_price_cents
        decimal drop_percentage
        int cooldown_hours
        boolean is_active
        timestamp last_triggered_at
    }

    notification_channels {
        bigint id PK
        bigint user_id FK
        string channel_type "email|webhook|discord"
        jsonb config_encrypted
        boolean is_active
    }

    alert_deliveries {
        bigint id PK
        bigint alert_rule_id FK
        bigint store_listing_id FK
        bigint triggered_price_cents
        string channel_type
        string status "pending|sent|failed"
        string error_message
        timestamp sent_at
    }

    in_app_notifications {
        bigint id PK
        bigint user_id FK
        bigint alert_rule_id FK
        string title
        text message
        jsonb metadata
        timestamp read_at
        timestamp created_at
    }
```

### Tabelas Auxiliares de Infraestrutura (Outbox & Idempotência)
- **`outbox_events`**: `id`, `event_id (UUID UK)`, `routing_key`, `payload (JSONB)`, `headers (JSONB)`, `status (pending|published|failed)`, `attempts`, `created_at`, `published_at`.
- **`processed_events`**: `event_id (UUID PK)`, `consumer_name (PK)`, `processed_at` — garante idempotência estrita no Core Consumer.

### Recursos do TimescaleDB em `price_snapshots`
- **Hypertable** particionada por `collected_at` (chunks de 7 dias).
- **Continuous Aggregate (`price_daily_stats`)**: pré-calcula `min_price`, `max_price`, `avg_price` por `store_listing_id` e dia, acelerando os gráficos históricos e o cálculo da **média dos últimos 30 dias** usado pela regra de queda percentual.
- **Unique index** em `(store_listing_id, collected_at)` + checagem por `source_event_id` para evitar duplicatas.

### Índices Críticos
- `store_listings`: `UNIQUE (store_id, external_id)` (deduplicação global de URLs) e índice parcial `WHERE status = 'active'` em `(next_check_at)` para o Scheduler.
- `watchlist_items`: `UNIQUE (watchlist_id, store_listing_id)`.
- `products`: `UNIQUE (ean) WHERE ean IS NOT NULL`.

---

## 5. Uso Estratégico do Redis

O Redis cumpre quatro papéis distintos e bem isolados por prefixo de chave:

1. **Cache de Listas Públicas**:
   - Chave: `cache:public_list:{share_slug}` (TTL 5 min + invalidação explícita quando um item daquela lista recebe novo preço ou é editado).
2. **Rate Limiting Distribuído por Loja** (Go Collector):
   - Algoritmo *Token Bucket* / *Sliding Window* em `ratelimit:store:{store_slug}` (ex: 30 req/min por loja).
3. **Distributed Lock por Oferta** (Go Collector):
   - Chave: `lock:listing:{store_listing_id}` (TTL 60s com liberação segura por token único) para evitar coletas simultâneas duplicadas.
4. **Pub/Sub & Tickets SSE**:
   - Ticket curto de autenticação para SSE: `sse:ticket:{random_token} -> user_id` (TTL 30s, uso único — evita passar Bearer Token na query string da URL do `EventSource`).
   - Canal Pub/Sub: `pubsub:user:{user_id}:events` (Laravel publica → Go SSE Gateway encaminha para conexões ativas do usuário).

---

## 6. Design dos Serviços em Go

### 6.1 Go Collector Worker (`apps/workers/cmd/collector`)
- **Padrão Adapter / Strategy**:
  ```go
  type StoreAdapter interface {
      StoreSlug() string
      Fetch(ctx context.Context, req CheckRequest) (*PriceObservation, error)
  }
  ```
  - `MegaStoreAdapter` (HTML parser + extração de `<script type="application/ld+json">` com EAN).
  - `TechAPIAdapter` (cliente HTTP JSON com EAN).
  - `BargainShopAdapter` (HTML parser CSS sem EAN).
- **Resiliência**: *Circuit Breaker* por `store_slug` (ex: `sony/gobreaker`), timeouts explícitos por requisição, rate-limit + lock no Redis e pool de goroutines controlado via `prefetch` do RabbitMQ.

### 6.2 Go Notification Worker (`apps/workers/cmd/notifier`)
- **Padrão Strategy / Channel Adapters**:
  ```go
  type ChannelSender interface {
      ChannelType() string
      Send(ctx context.Context, msg AlertMessage, cfg ChannelConfig) error
  }
  ```
  - `EmailSender` (SMTP / Mailpit).
  - `WebhookSender` (HTTP POST com assinatura `X-Signature-256` HMAC-SHA256).
  - `DiscordWebhookSender` (embed formatado com preço anterior, preço atual e link).

### 6.3 Go SSE Gateway (`apps/workers/cmd/sse-gateway`)
- Endpoint `GET /events/stream?ticket={short_lived_ticket}`.
- Valida e consome o ticket no Redis (`GETDEL`), abre stream `text/event-stream` com *heartbeat* (`: ping`) a cada 25s e assina `pubsub:user:{user_id}:events`.

### 6.4 Mock Marketplace Service (`apps/mock-marketplace`)
- Servidor HTTP em Go servindo as 3 lojas (`/stores/megastore/...`, `/stores/techapi/...`, `/stores/bargain/...`), endpoints de controle de Chaos (`/admin/chaos/...`) e um *background ticker* que varia os preços suavemente a cada intervalo configurável para alimentar o histórico.

---

## 7. Contratos Principais da Core API (Laravel `/api/v1`)

| Domínio | Endpoints Principais | Auth |
| :--- | :--- | :--- |
| **Auth** | `POST /auth/register`, `POST /auth/login`, `POST /auth/logout`, `GET /auth/me`, `POST /auth/sse-ticket` | Público / Sanctum |
| **Watchlists** | `GET/POST /watchlists`, `GET/PATCH/DELETE /watchlists/{id}`, `POST /watchlists/{id}/items`, `DELETE /watchlists/{id}/items/{itemId}` | Sanctum |
| **Público** | `GET /public/lists/{shareSlug}` | Público (cache Redis) |
| **Produtos & Ofertas** | `GET /products/{id}` (comparativo + histórico TimescaleDB), `POST /listings/{id}/merge` (vínculo manual assistido) | Sanctum |
| **Alertas** | `GET/POST /alert-rules`, `PATCH/DELETE /alert-rules/{id}` | Sanctum |
| **Canais & Notificações** | `GET/POST/DELETE /notification-channels`, `GET /notifications`, `PATCH /notifications/{id}/read` | Sanctum |
| **Operação** | `GET /healthz`, `GET /readyz`, `GET /metrics` | Interno |

---

## 8. Observabilidade (OpenTelemetry + Stack LGTM)

- **Traces distribuídos**: um `trace_id` nasce na requisição HTTP do Laravel (`POST /watchlists/{id}/items`), é salvo nos `headers` da tabela `outbox_events`, propagado no header AMQP do RabbitMQ até o Go Collector, retorna no evento `price.collected` para o Core Consumer e segue até o Go Notifier — permitindo visualizar toda a jornada assíncrona no **Grafana Tempo**.
- **Métricas (Prometheus)**:
  - Negócio: `priceradar_collections_total{store, status}`, `priceradar_alerts_triggered_total{rule_type}`, `priceradar_notifications_sent_total{channel, status}`.
  - Técnicas: latência por adapter de loja, estado do Circuit Breaker, profundidade das filas RabbitMQ (também lida pelo **KEDA**), conexões SSE ativas.
- **Logs (Loki)**: JSON estruturado em stdout contendo `trace_id`, `event_id`, `store_slug` e `store_listing_id`.
