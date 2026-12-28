/* ==========================================================================
   Fluxo 03 — Ingestão, Normalização de Catálogo (EAN/GTIN) & Série Temporal
   - Ramo A: EAN/GTIN Presente → Agrupamento Automático + TimescaleDB
   - Ramo B: Sem EAN (BargainShop) → Produto Provisório + Merge Manual Assistido
   - Ramo C: Evento Duplicado → Idempotência (processed_events) descarta com ACK
   ========================================================================== */

window.FLOW_DATA = {
  id: '03-ingestao-normalizacao-ean',
  title: '03. Ingestão, EAN/GTIN & Série Temporal',
  subtitle: 'RF-07 / RF-08 / RF-11 / ADR-003 / ADR-005 · Idempotência, Hypertable TimescaleDB, normalização por EAN e invalidação de cache',
  allBranchesBanner:
    '<strong>3 desfechos simultâneos</strong> — Agrupamento Automático por EAN, Fallback Provisório + Merge Manual e Bloqueio Idempotente de duplicatas. Use 🚀 Simular Requisição!',
  canvas: {
    width: 2520,
    height: 950,
  },

  zones: [
    {
      id: 'zone-db-tx',
      label: '🗄️ Transação ACID no PostgreSQL + TimescaleDB',
      sublabel: 'Propriedade única do Laravel (ADR-010)',
      color: '#3b82f6',
      branches: ['auto_ean', 'manual_fallback'],
      x: 855,
      y: 12,
      width: 755,
      height: 615,
    },
  ],

  branches: [
    {
      id: 'auto_ean',
      tag: 'Ramo A · Normalização Automática',
      label: 'Com EAN / GTIN',
      description:
        'A loja retornou EAN-13 (MegaStore / TechAPI): a oferta é agrupada automaticamente no mesmo Product canônico para comparação entre lojas.',
    },
    {
      id: 'manual_fallback',
      tag: 'Ramo B · Fallback Assistido',
      label: 'Sem EAN (Merge Manual)',
      description:
        'A loja não publica EAN (BargainShop): nasce um Product provisório e o usuário pode vinculá-lo manualmente a outro produto via POST /listings/{id}/merge.',
    },
    {
      id: 'duplicate_event',
      tag: 'Ramo C · Idempotência Estrita',
      label: 'Evento Duplicado',
      description:
        'Mensagem reentregue pelo RabbitMQ já consta em processed_events: descartada imediatamente com ACK sem duplicar snapshot nem alerta.',
    },
  ],

  nodes: [
    {
      id: 'rmq-ingested',
      title: 'RabbitMQ (q.core.price_ingested)',
      tech: 'Evento price.collected',
      layer: 'queue',
      layerLabel: 'Mensageria · Entrada',
      icon: '🐇',
      phase: 'Fase 2 · Assincronismo',
      phaseNumber: 2,
      status: 'planned',
      x: 30,
      y: 350,
      summary: 'Recebe observações de preço coletadas pelo Go Collector com event_id (UUIDv7) e traceparent.',
      adrs: ['ADR-005', 'ADR-010'],
      repoPath: 'infra/docker/rabbitmq/',
      concepts: ['rabbitmq'],
      linkToFlow: { href: '02-coleta-precos.html', label: '← Voltar ao Fluxo 02 (Coleta)' },
      roleInFlow:
        'Entrega cada observação coletada (preço em centavos, título, EAN opcional, estoque e latência) para o Core Event Consumer em Laravel.',
      problemSolved:
        'Amortece rajadas de coleta dos Go Workers para que o PostgreSQL receba escritas em ritmo sustentável.',
      whyUsed:
        'Mantém o contrato assíncrono versionado (schema_version: 1) entre Go e Laravel.',
      failureImpact:
        'Se o Core Consumer estiver fora do ar, as observações coletadas ficam seguras na fila até o consumer retornar.',
      technicalDetails: [
        'Routing Key: <code>price.collected</code> → <code>q.core.price_ingested</code>.',
        'Escala via KEDA quando há acúmulo de ingestão.',
      ],
    },
    {
      id: 'core-consumer',
      title: 'Core Event Consumer',
      tech: 'Laravel · Checagem de Idempotência',
      layer: 'core',
      layerLabel: 'Core Domain · Laravel',
      icon: '⚙️',
      phase: 'Fase 2 · Assincronismo',
      phaseNumber: 2,
      status: 'planned',
      x: 450,
      y: 350,
      summary: 'Verifica processed_events (event_id) antes de iniciar a transação de ingestão e normalização.',
      adrs: ['ADR-010', 'ADR-012'],
      repoPath: 'apps/api/app/Console/Commands/',
      concepts: ['laravel-sanctum', 'idempotency'],
      conceptNotes: {
        idempotency: 'Tenta inserir (event_id, consumer_name) em processed_events na mesma TX: se já existir, desvia para o Ramo C (descarte seguro).',
      },
      roleInFlow:
        'Único componente autorizado a gravar preços no PostgreSQL/TimescaleDB. Valida idempotência por event_id, abre transação ACID e decide entre agrupamento automático por EAN ou produto provisório.',
      problemSolved:
        'Garante que reentregas de mensagens (at-least-once) nunca criem pontos duplicados nos gráficos nem alertas repetidos.',
      whyUsed:
        'Respeita a fronteira de propriedade única do banco (ADR-010), concentrando toda a integridade de domínio no Laravel.',
      failureImpact:
        'Se o consumer cair no meio da transação, o PostgreSQL faz rollback (incluindo processed_events) e o RabbitMQ reentrega a mensagem com segurança.',
      technicalDetails: [
        'Tabela <code>processed_events</code>: PK composta <code>(event_id, consumer_name)</code>.',
        'Restaura contexto <code>traceparent</code> recebido no header AMQP.',
      ],
    },
    {
      id: 'idemp-skip',
      title: 'Descarte Idempotente (ACK)',
      tech: 'Proteção Anti-Duplicidade',
      layer: 'error',
      layerLabel: 'Desvio · Ramo C',
      icon: '🛡️',
      phase: 'Fase 2 · Resiliência',
      phaseNumber: 2,
      status: 'planned',
      branches: ['duplicate_event'],
      x: 890,
      y: 670,
      summary: 'event_id já registrado em processed_events: ignora reprocessamento e envia ACK ao RabbitMQ.',
      adrs: ['ADR-012'],
      repoPath: 'apps/api/app/Services/',
      concepts: ['idempotency'],
      roleInFlow:
        'Intercepta mensagens duplicadas logo na entrada da transação, registra log estruturado com event_id e envia ACK para limpar a fila sem alterar nenhuma tabela.',
      problemSolved:
        'Elimina distorções em médias históricas e evita disparos duplicados de notificação.',
      whyUsed:
        'Idempotência no consumer é obrigatória sempre que se utiliza Outbox + RabbitMQ (entrega at-least-once).',
      failureImpact:
        'Nenhuma tabela de domínio é tocada; o sistema permanece 100% consistente.',
      technicalDetails: [
        '<code>INSERT INTO processed_events ... ON CONFLICT DO NOTHING</code> → 0 rows affected = duplicata.',
      ],
    },
    {
      id: 'timescale-write',
      title: 'TimescaleDB (price_snapshots)',
      tech: 'Hypertable + price_daily_stats',
      layer: 'data',
      layerLabel: 'Série Temporal',
      icon: '📈',
      phase: 'Fase 1/2 · Persistência',
      phaseNumber: 1,
      status: 'planned',
      branches: ['auto_ean', 'manual_fallback'],
      x: 890,
      y: 205,
      summary: 'Grava snapshot na hypertable (chunks 7d), atualiza store_listing para active e alimenta média 30d.',
      adrs: ['ADR-005'],
      repoPath: 'apps/api/database/migrations/',
      concepts: ['timescaledb', 'continuous-aggregate', 'postgresql'],
      conceptNotes: {
        timescaledb: 'Cada coleta vira 1 linha na hypertable price_snapshots particionada por collected_at (chunks de 7 dias).',
        'continuous-aggregate': 'A view price_daily_stats pré-calcula min/max/avg diários para gráficos e regra de queda percentual.',
      },
      roleInFlow:
        'Insere o novo ponto temporal em price_snapshots (preço em centavos + moeda + in_stock + source_event_id) e atualiza store_listings (current_price_cents, status=active, last_checked_at, next_check_at).',
      problemSolved:
        'Mantém consultas de séries temporais (7d/30d/90d/tudo e média de 30 dias) rápidas mesmo com milhões de coletas acumuladas.',
      whyUsed:
        'TimescaleDB roda como extensão dentro do próprio PostgreSQL — mesma transação ACID sem precisar de outro banco separado.',
      failureImpact:
        'Se a escrita falhar, toda a transação (inclusive processed_events) sofre rollback e a mensagem volta à fila para retry.',
      technicalDetails: [
        'Hypertable <code>price_snapshots</code>: PK <code>(collected_at, store_listing_id)</code>.',
        'Continuous Aggregate: <code>price_daily_stats</code> (min, max, avg por dia).',
      ],
    },
    {
      id: 'ean-auto',
      title: 'Agrupamento Automático (EAN)',
      tech: 'UNIQUE (ean) → Product Canônico',
      layer: 'response',
      layerLabel: 'Catálogo · Ramo A',
      icon: '🏷️',
      phase: 'Fase 2 · Normalização',
      phaseNumber: 2,
      status: 'planned',
      branches: ['auto_ean'],
      x: 1340,
      y: 50,
      summary: 'EAN encontrado (MegaStore/TechAPI): agrupa automaticamente ofertas de lojas diferentes no mesmo Product.',
      adrs: ['ADR-003'],
      repoPath: 'apps/api/app/Services/Catalog/',
      concepts: ['ean-gtin', 'postgresql'],
      roleInFlow:
        'Busca products WHERE ean = :ean. Se existir, vincula a store_listing ao Product canônico existente (permitindo comparar MegaStore vs. TechAPI lado a lado); se não existir, cria um novo Product definitivo.',
      problemSolved:
        'Unifica ofertas do mesmo produto físico mesmo quando cada loja usa um título diferente.',
      whyUsed:
        'Índice parcial UNIQUE (ean) WHERE ean IS NOT NULL garante unicidade sem bloquear produtos provisórios com ean=NULL.',
      failureImpact:
        'Em caso de corrida entre duas lojas com o mesmo EAN novo, o índice UNIQUE + UPSERT resolve sem duplicar o produto.',
      technicalDetails: [
        '<code>products.is_provisional = false</code>.',
        'Habilita alertas no nível do <strong>Produto Canônico</strong> (qualquer loja vinculada).',
      ],
    },
    {
      id: 'ean-provisional',
      title: 'Produto Provisório + Merge Manual',
      tech: 'POST /api/v1/listings/{id}/merge',
      layer: 'core',
      layerLabel: 'Catálogo · Ramo B',
      icon: '🧩',
      phase: 'Fase 1/2 · Fallback',
      phaseNumber: 1,
      status: 'planned',
      branches: ['manual_fallback'],
      x: 1340,
      y: 365,
      summary: 'Sem EAN (BargainShop): nasce em Product provisório e usuário pode mesclar manualmente na UI.',
      adrs: ['ADR-003'],
      repoPath: 'apps/api/app/Http/Controllers/',
      concepts: ['manual-merge', 'ean-gtin'],
      roleInFlow:
        'Quando o evento chega com ean=null, cria/mantém um Product com is_provisional=true. Depois, na interface React, o usuário pode vincular essa oferta a um Product existente via POST /api/v1/listings/{id}/merge.',
      problemSolved:
        'Permite monitorar lojas que não expõem metadados estruturados sem perder a capacidade de comparar preços entre lojas.',
      whyUsed:
        'Combina automação máxima (quando há EAN) com controle humano assistido (quando não há).',
      failureImpact:
        'Mesmo sem merge manual, a oferta já funciona 100% normalmente com gráfico próprio e alertas individuais.',
      technicalDetails: [
        '<code>products.is_provisional = true</code>, <code>ean = NULL</code>.',
        'Endpoint de vínculo manual: <code>POST /api/v1/listings/{id}/merge</code>.',
      ],
    },
    {
      id: 'redis-cache-sse',
      title: 'Redis (Invalidação + Pub/Sub)',
      tech: 'DEL cache + PUBLISH user:events',
      layer: 'data',
      layerLabel: 'Cache & Tempo Real',
      icon: '⚡',
      phase: 'Fase 2 · Tempo Real',
      phaseNumber: 2,
      status: 'planned',
      branches: ['auto_ean', 'manual_fallback'],
      x: 1790,
      y: 205,
      summary: 'Invalida cache de listas públicas afetadas e publica listing.updated no Pub/Sub para o SSE.',
      adrs: ['ADR-005', 'ADR-013'],
      repoPath: 'apps/api/app/Services/',
      concepts: ['cache-invalidation'],
      roleInFlow:
        'Logo após o COMMIT no Postgres, remove cache:public_list:{share_slug} das listas públicas que exibem essa oferta e publica listing.updated em pubsub:user:{id}:events para atualizar o dashboard React em tempo real.',
      problemSolved:
        'Evita preços antigos em listas públicas cacheadas e faz o card do usuário sair de pending para active instantaneamente sem F5.',
      whyUsed:
        'Invalidação orientada a eventos + Redis Pub/Sub mantém o PHP-FPM livre de conexões SSE.',
      failureImpact:
        'Se o Redis falhar após o COMMIT, o preço já está salvo no banco; o cache expira sozinho em 5 min (TTL) e o usuário vê o preço ao recarregar.',
      technicalDetails: [
        '<code>DEL cache:public_list:{share_slug}</code>.',
        '<code>PUBLISH pubsub:user:{id}:events \'{"type":"listing.updated",...}\'</code>.',
      ],
    },
    {
      id: 'alerts-handoff',
      title: 'Motor de Alertas (Fluxo 04)',
      tech: 'Avaliação de alert_rules',
      layer: 'response',
      layerLabel: 'Handoff · Fluxo 04',
      icon: '🔔',
      phase: 'Fase 2 · Alertas',
      phaseNumber: 2,
      status: 'planned',
      branches: ['auto_ean', 'manual_fallback'],
      x: 2220,
      y: 205,
      summary: 'Com o novo preço gravado e agrupado no Product, dispara a avaliação das regras de alerta.',
      adrs: ['ADR-004', 'ADR-011'],
      repoPath: 'apps/api/app/Services/Alerts/',
      concepts: ['continuous-aggregate'],
      linkToFlow: { href: '04-alertas-notificacoes.html', label: 'Continuar no Fluxo 04 — Motor de Alertas →' },
      roleInFlow:
        'Continuação imediata dentro do Core Consumer: compara o novo preço contra alert_rules (preço alvo fixo e queda % vs. média de 30 dias do TimescaleDB).',
      problemSolved:
        'Garante que alertas no nível do Produto Canônico sejam avaliados assim que qualquer loja agrupada receber novo preço.',
      whyUsed:
        'Avaliar logo após a ingestão elimina polling desnecessário e entrega notificações em segundos.',
      failureImpact:
        'Detalhado com todas as regras de cooldown, Outbox e canais plugáveis no Fluxo 04.',
      technicalDetails: [
        'Avalia regras ligadas ao <code>product_id</code> ou <code>store_listing_id</code>.',
        'Usa média 30d pré-calculada em <code>price_daily_stats</code>.',
      ],
    },
  ],

  edges: [
    {
      id: 'i-e1', from: 'rmq-ingested', to: 'core-consumer', fromSide: 'right', toSide: 'left',
      flowType: 'async', protocol: 'AMQP Consumer', phaseNumber: 2, status: 'planned',
      label: 'price.collected',
      description: 'Core Consumer recebe o evento versionado com event_id, preço em centavos, EAN e traceparent.',
      rationale: 'Desacopla a velocidade de coleta em Go da gravação transacional no PostgreSQL.',
      payload: `{\n  "event_id": "0194b1a0-8f12-7b22-a111-998877665544",\n  "payload": {\n    "store_listing_id": 42,\n    "ean": "0711719577123",\n    "price_cents": 329990,\n    "in_stock": true\n  }\n}`,
    },
    {
      id: 'i-e2-ok', from: 'core-consumer', to: 'timescale-write', fromSide: 'right', toSide: 'left',
      flowType: 'sync', protocol: 'SQL ACID TX', phaseNumber: 1, status: 'planned',
      branches: ['auto_ean', 'manual_fallback'],
      label: 'event_id Novo → TX',
      description: 'event_id inserido em processed_events: grava price_snapshots na hypertable e atualiza store_listing.',
      rationale: 'Mesma transação garante que processed_events e price_snapshots nunca fiquem dessincronizados.',
      payload: `BEGIN;\nINSERT INTO processed_events (event_id, consumer_name) VALUES ('0194b1a0-8f12...', 'core_price_ingested');\nINSERT INTO price_snapshots (collected_at, store_listing_id, price_cents, in_stock)\n  VALUES (NOW(), 42, 329990, true);\nUPDATE store_listings SET status = 'active', current_price_cents = 329990 WHERE id = 42;`,
    },
    {
      id: 'i-e2-dup', from: 'core-consumer', to: 'idemp-skip', fromSide: 'right', toSide: 'left',
      flowType: 'error', protocol: 'Idempotency Check', phaseNumber: 2, status: 'planned',
      branches: ['duplicate_event'],
      label: 'event_id Já Existe (Skip)',
      labelOffsetY: 12,
      description: 'Conflito na PK de processed_events detecta mensagem reentregue e evita escrita duplicada.',
      rationale: 'Protege integridade das séries temporais e impede alertas em dobro.',
      payload: `SELECT 1 FROM processed_events WHERE event_id = '0194b1a0-8f12...';\n-- FOUND -> Ignorar evento e enviar AMQP ACK`,
    },
    {
      id: 'i-e3-ean', from: 'timescale-write', to: 'ean-auto', fromSide: 'right', toSide: 'left',
      flowType: 'sync', protocol: 'SQL Upsert EAN', phaseNumber: 2, status: 'planned',
      branches: ['auto_ean'],
      label: 'EAN Presente → Agrupar',
      labelOffsetY: -10,
      description: 'Resolve products.ean (GTIN-13) e vincula store_listing ao Product canônico compartilhado entre lojas.',
      rationale: 'Agrupamento automático sem depender de matching frágil por texto de título.',
      payload: `SELECT id FROM products WHERE ean = '0711719577123';\n-- Encontrado Product #7 (PlayStation 5 Slim 1TB)\nUPDATE store_listings SET product_id = 7 WHERE id = 42;\nCOMMIT;`,
    },
    {
      id: 'i-e3-noean', from: 'timescale-write', to: 'ean-provisional', fromSide: 'right', toSide: 'left',
      flowType: 'sync', protocol: 'Fallback Provisório', phaseNumber: 1, status: 'planned',
      branches: ['manual_fallback'],
      label: 'Sem EAN → Provisório',
      labelOffsetY: 10,
      description: 'Cria Product provisório (is_provisional=true) para oferta sem EAN, habilitando merge manual na UI.',
      rationale: 'Garante suporte a lojas sem metadados estruturados como a BargainShop.',
      payload: `INSERT INTO products (ean, canonical_title, is_provisional)\n  VALUES (NULL, 'Console PS5 Slim Digital', true) RETURNING id;\n-- Depois na UI: POST /api/v1/listings/55/merge { "target_product_id": 7 }`,
    },
    {
      id: 'i-e4-a', from: 'ean-auto', to: 'redis-cache-sse', fromSide: 'right', toSide: 'left',
      flowType: 'realtime', protocol: 'Redis DEL + Pub/Sub', phaseNumber: 2, status: 'planned',
      branches: ['auto_ean'],
      label: 'Invalida Cache + SSE',
      description: 'Invalida listas públicas afetadas e notifica o SSE Gateway via Redis Pub/Sub.',
      rationale: 'Atualiza o card do usuário em tempo real e mantém listas públicas sempre frescas.',
      payload: `DEL cache:public_list:setup-pc-lucas\nPUBLISH pubsub:user:7:events '{"type":"listing.updated","store_listing_id":42,"price_cents":329990}'`,
    },
    {
      id: 'i-e4-b', from: 'ean-provisional', to: 'redis-cache-sse', fromSide: 'right', toSide: 'left',
      flowType: 'realtime', protocol: 'Redis DEL + Pub/Sub', phaseNumber: 2, status: 'planned',
      branches: ['manual_fallback'],
      label: 'Invalida Cache + SSE',
      description: 'Invalida listas públicas e envia listing.updated (indicando que o item pode ser mesclado manualmente).',
      rationale: 'Permite que o frontend exiba o badge "Vincular a produto existente".',
      payload: `PUBLISH pubsub:user:7:events '{"type":"listing.updated","store_listing_id":55,"is_provisional":true}'`,
    },
    {
      id: 'i-e5-alert', from: 'redis-cache-sse', to: 'alerts-handoff', fromSide: 'right', toSide: 'left',
      flowType: 'response', protocol: 'Domain Event / Next Flow', phaseNumber: 2, status: 'planned',
      branches: ['auto_ean', 'manual_fallback'],
      label: 'Avaliar alert_rules → 04',
      description: 'Passa o preço recém-gravado e o product_id normalizado para o Motor de Alertas (Fluxo 04).',
      rationale: 'Dispara alertas no nível do Produto Canônico segundos após a coleta.',
      payload: `AlertEvaluator.evaluate(productId: 7, storeListingId: 42, priceCents: 329990)`,
    },
  ],

  steps: [
    { nodeId: 'core-consumer', highlightNodeId: 'rmq-ingested', edgeId: 'i-e1', title: '1. Core Consumer recebe price.collected', explanation: 'O Laravel consome o evento da fila q.core.price_ingested com event_id (UUIDv7) e traceparent.' },
    { nodeId: 'timescale-write', highlightNodeId: 'core-consumer', edgeId: 'i-e2-ok', branches: ['auto_ean', 'manual_fallback'], title: '2A. Idempotência OK → Grava no TimescaleDB', explanation: 'Insere event_id em processed_events, grava o ponto em price_snapshots (Hypertable) e muda store_listing para active.' },
    { nodeId: 'ean-auto', highlightNodeId: 'timescale-write', edgeId: 'i-e3-ean', branches: ['auto_ean'], title: '3A. EAN encontrado → Agrupamento Automático', explanation: 'O EAN 0711719577123 vincula a oferta ao Product canônico #7, unificando MegaStore e TechAPI no mesmo comparativo.' },
    { nodeId: 'ean-provisional', highlightNodeId: 'timescale-write', edgeId: 'i-e3-noean', branches: ['manual_fallback'], title: '3B. Sem EAN → Produto Provisório + Merge Manual', explanation: 'Oferta da BargainShop nasce em Product provisório e pode ser unida manualmente via POST /listings/{id}/merge.' },
    { nodeId: 'redis-cache-sse', edgeId: 'i-e4-a', branches: ['auto_ean'], title: '4A. Invalidação de Cache + Push SSE', explanation: 'Invalida cache das listas públicas afetadas e publica listing.updated no Redis Pub/Sub.' },
    { nodeId: 'redis-cache-sse', edgeId: 'i-e4-b', branches: ['manual_fallback'], title: '4B. Invalidação de Cache + Push SSE', explanation: 'Atualiza a interface em tempo real indicando o produto provisório ativo.' },
    { nodeId: 'alerts-handoff', highlightNodeId: 'redis-cache-sse', edgeId: 'i-e5-alert', branches: ['auto_ean', 'manual_fallback'], title: '5. Handoff para o Motor de Alertas (Fluxo 04)', explanation: 'Com o preço salvo e agrupado no produto canônico, o sistema avalia as regras de alerta.' },
    { nodeId: 'idemp-skip', highlightNodeId: 'core-consumer', edgeId: 'i-e2-dup', branches: ['duplicate_event'], title: '2C. Evento duplicado descartado com segurança', explanation: 'O event_id já consta em processed_events; o consumer dá ACK imediato sem gravar snapshot duplicado.' },
  ],

  simulations: [
    {
      id: 'sim-ing-ean',
      branch: 'auto_ean',
      title: '🏷️ Ingestão com EAN (Agrupamento Automático)',
      inputUrl: 'price.collected → MegaStore PS5 (EAN 0711719577123)',
      traceId: '4bf92f3577b34da6a3ce929d0e0e4736',
      description: 'Acompanhe o preço R$ 3.299,90 vindo do Fluxo 02 sendo gravado no TimescaleDB, agrupado automaticamente ao Product #7 e invalidando o cache no Redis.',
      hops: [
        {
          fromNode: 'rmq-ingested', toNode: 'core-consumer', edgeId: 'i-e1', packetLabel: 'price.collected',
          title: '1. Core Consumer recebe coleta da MegaStore',
          explanation: 'Evento chega com event_id 0194b1a0-8f12..., preço 329990 centavos e EAN 0711719577123.',
          dataSnapshot: `event_id: "0194b1a0-8f12-7b22-a111-998877665544"\nstore_listing_id: 42\nprice_cents: 329990\nean: "0711719577123"`,
          monitors: [
            { title: '🛡️ Idempotência (processed_events)', badge: 'Checando...', note: 'Verificando se event_id já foi processado.' },
            { title: '📈 TimescaleDB (price_snapshots)', badge: 'Aguardando', note: 'Nenhuma escrita ainda.' },
          ],
        },
        {
          fromNode: 'core-consumer', toNode: 'timescale-write', edgeId: 'i-e2-ok', packetLabel: 'TX Hypertable',
          title: '2. Idempotência OK + Snapshot gravado no TimescaleDB',
          explanation: 'event_id é inédito! Na mesma transação ACID, grava processed_events, insere o ponto na hypertable price_snapshots e muda store_listing #42 de pending para active.',
          dataSnapshot: `INSERT processed_events ('0194b1a0-8f12...') -> OK\nINSERT price_snapshots (NOW(), 42, 329990, true)\nUPDATE store_listings SET status='active', current_price_cents=329990 WHERE id=42`,
          monitors: [
            { title: '🛡️ Idempotência', badge: 'NOVO ✓', rows: [{ label: 'processed_events', text: '0194b1a0-8f12... registrado', updated: true }] },
            { title: '📈 TimescaleDB', badge: 'Hypertable', rows: [{ label: 'price_snapshots', text: 'listing #42 | R$ 3.299,90 | chunk 7d', updated: true }, { label: 'price_daily_stats', text: 'média 30d atualizada: R$ 3.680,00', updated: true }] },
          ],
        },
        {
          fromNode: 'timescale-write', toNode: 'ean-auto', edgeId: 'i-e3-ean', packetLabel: 'EAN Match',
          title: '3. EAN 0711719577123 agrupa no Product Canônico #7',
          explanation: 'A TechAPI já tinha o mesmo EAN cadastrado no Product #7. Agora MegaStore e TechAPI aparecem lado a lado no mesmo comparativo!',
          dataSnapshot: `SELECT id FROM products WHERE ean = '0711719577123' -> #7\nUPDATE store_listings SET product_id = 7 WHERE id = 42;\nCOMMIT;`,
          monitors: [
            { title: '🏷️ Catálogo Canônico', badge: 'Product #7', rows: [{ label: 'MegaStore (#42)', text: 'R$ 3.299,90 (menor preço!)', updated: true }, { label: 'TechAPI (#19)', text: 'R$ 3.549,00' }] },
          ],
        },
        {
          fromNode: 'ean-auto', toNode: 'redis-cache-sse', edgeId: 'i-e4-a', packetLabel: 'Cache + SSE',
          title: '4. Cache invalidado + Push em tempo real via Redis',
          explanation: 'Remove o cache da lista pública setup-pc-lucas e publica listing.updated no Pub/Sub para o SSE mudar o card do usuário de pending → active.',
          dataSnapshot: `DEL cache:public_list:setup-pc-lucas\nPUBLISH pubsub:user:7:events '{"type":"listing.updated","status":"active","price_cents":329990}'`,
          monitors: [
            { title: '🔴 Redis (Cache & Pub/Sub)', badge: 'Publicado', rows: [{ label: 'DEL cache', text: 'cache:public_list:setup-pc-lucas invalidado', updated: true }, { label: 'PUBLISH', text: 'pubsub:user:7:events (listing.updated)', updated: true }] },
          ],
        },
        {
          fromNode: 'redis-cache-sse', toNode: 'alerts-handoff', edgeId: 'i-e5-alert', packetLabel: '→ Fluxo 04',
          title: '5. Dispara avaliação de alertas (Fluxo 04)',
          explanation: 'O preço caiu para R$ 3.299,90 (abaixo da média de R$ 3.680,00!). O motor de alertas entra em ação no Fluxo 04.',
          dataSnapshot: `AlertEvaluator.evaluate(productId: 7, priceCents: 329990, avg30d: 368000)`,
          monitors: [
            { title: '🔔 Próximo Passo', badge: 'Fluxo 04', preview: { tone: 'success', title: '✅ Ingestão e Normalização concluídas', text: 'Product #7 atualizado · pronto para avaliar regras de alerta.' } },
          ],
        },
      ],
    },
    {
      id: 'sim-ing-noean',
      branch: 'manual_fallback',
      title: '🧩 BargainShop sem EAN (Provisório + Merge)',
      inputUrl: 'price.collected → BargainShop PS5 (ean: null)',
      traceId: '55bb66cc77dd88ee99ff001122334455',
      description: 'A BargainShop não expõe EAN no HTML. Veja o sistema criar um Product provisório e habilitar o merge manual assistido.',
      hops: [
        {
          fromNode: 'rmq-ingested', toNode: 'core-consumer', edgeId: 'i-e1', packetLabel: 'ean: null',
          title: '1. Coleta da BargainShop chega sem EAN',
          explanation: 'O BargainShopAdapter extraiu título e preço via CSS, mas ean veio null.',
          dataSnapshot: `store_listing_id: 55\nstore_slug: "bargain"\ntitle: "Console PS5 Slim Digital"\nean: null\nprice_cents: 319900`,
          monitors: [{ title: '🏷️ Catálogo', badge: 'Sem EAN', note: 'Precisará de Product provisório.' }],
        },
        {
          fromNode: 'core-consumer', toNode: 'timescale-write', edgeId: 'i-e2-ok', packetLabel: 'TX Hypertable',
          title: '2. Snapshot salvo normalmente no TimescaleDB',
          explanation: 'Mesmo sem EAN, o histórico temporal funciona 100% normalmente.',
          dataSnapshot: `INSERT price_snapshots (NOW(), 55, 319900, true)\nUPDATE store_listings SET status='active', current_price_cents=319900 WHERE id=55`,
          monitors: [{ title: '📈 TimescaleDB', badge: 'Salvo ✓', rows: [{ label: 'price_snapshots', text: 'listing #55 | R$ 3.199,00', updated: true }] }],
        },
        {
          fromNode: 'timescale-write', toNode: 'ean-provisional', edgeId: 'i-e3-noean', packetLabel: 'Provisório',
          title: '3. Nasce Product Provisório #29 (elegível para /merge)',
          explanation: 'Cria products #29 (is_provisional=true). O usuário poderá clicar em "Vincular ao PlayStation 5 Slim 1TB (#7)" chamando POST /listings/55/merge.',
          dataSnapshot: `INSERT products (ean=NULL, is_provisional=true) -> #29\n// Depois via UI: POST /api/v1/listings/55/merge { "target_product_id": 7 }`,
          monitors: [{ title: '🧩 Fallback Manual', badge: 'is_provisional: true', preview: { tone: 'pending', title: '🧩 Produto Provisório criado (#29)', text: 'UI exibe botão "Vincular a produto existente" para agrupar com MegaStore/TechAPI.' } }],
        },
      ],
    },
    {
      id: 'sim-ing-dup',
      branch: 'duplicate_event',
      title: '🛡️ Mensagem Duplicada (Idempotência)',
      inputUrl: 'price.collected → event_id repetido (reentrega AMQP)',
      traceId: '4bf92f3577b34da6a3ce929d0e0e4736',
      description: 'O RabbitMQ reentregou uma mensagem que já havia sido processada. Veja a tabela processed_events bloquear a duplicata.',
      hops: [
        {
          fromNode: 'rmq-ingested', toNode: 'core-consumer', edgeId: 'i-e1', packetLabel: 'Reentrega',
          title: '1. RabbitMQ reentrega event_id já processado',
          explanation: 'Após um blip de rede antes do ACK anterior, a mesma mensagem 0194b1a0-8f12... chega novamente.',
          dataSnapshot: `event_id: "0194b1a0-8f12-7b22-a111-998877665544" (REENTREGA)\nstore_listing_id: 42`,
          monitors: [{ title: '🛡️ Idempotência', badge: 'Verificando', rows: [{ label: 'processed_events', text: 'Já contém 0194b1a0-8f12...!' }] }],
        },
        {
          fromNode: 'core-consumer', toNode: 'idemp-skip', edgeId: 'i-e2-dup', packetLabel: 'Skip + ACK',
          title: '2. Bloqueado por processed_events — Zero duplicatas!',
          explanation: 'A PK (event_id, consumer_name) detecta que o evento já foi aplicado. Nenhuma linha duplicada entra no TimescaleDB e o ACK limpa a fila.',
          dataSnapshot: `ON CONFLICT (event_id, consumer_name) DO NOTHING -> 0 rows\nAction: Log + AMQP ACK`,
          monitors: [{ title: '🛡️ Idempotência', badge: 'PROTEGIDO ✓', preview: { tone: 'success', title: '🛡️ Duplicata descartada com segurança', text: '0 snapshots duplicados · 0 alertas repetidos.' } }],
        },
      ],
    },
  ],
};
