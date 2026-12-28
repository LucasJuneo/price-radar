/* ==========================================================================
   Fluxo 02 — Coleta de Preços nas Lojas (Go Collector Worker)
   - Ramo A: Coleta com Sucesso (200 OK → price.collected → Fluxo 03)
   - Ramo B: Proteção Redis (Lock Concorrente ou Rate Limit → Requeue/Skip)
   - Ramo C: Falha / Chaos (429/5xx/Timeout → Circuit Breaker + Retry/DLQ)
   ========================================================================== */

window.FLOW_DATA = {
  id: '02-coleta-precos',
  title: '02. Coleta de Preços (Go Collector)',
  subtitle: 'RF-09 / RF-16 / ADR-002 / ADR-012 · Lock & Rate Limit no Redis, Store Adapters, Circuit Breaker e Mock Marketplace',
  allBranchesBanner:
    '<strong>3 desfechos simultâneos</strong> — Coleta 200 OK (price.collected), Bloqueio por Lock/Rate Limit no Redis e Falha/Chaos (Circuit Breaker + Retry). Use 🚀 Simular Requisição!',
  canvas: {
    width: 2480,
    height: 940,
  },

  zones: [
    {
      id: 'zone-external-io',
      label: '🛡️ Acesso Externo Protegido',
      sublabel: 'Timeout explícito + StoreAdapter + Circuit Breaker por loja',
      color: '#06b6d4',
      branches: ['success_collect', 'chaos_failure'],
      x: 1265,
      y: 165,
      width: 740,
      height: 295,
    },
  ],

  branches: [
    {
      id: 'success_collect',
      tag: 'Ramo A · Coleta 200 OK',
      label: 'Coleta com Sucesso',
      description:
        'Lock adquirido, rate limit OK, StoreAdapter extrai preço/EAN/estoque da loja e publica price.collected no RabbitMQ (libera lock no Redis).',
    },
    {
      id: 'rate_or_lock',
      tag: 'Ramo B · Proteção de Concorrência',
      label: 'Lock / Rate Limit',
      description:
        'Se outro worker já estiver coletando a mesma oferta (lock ocupado) ou a loja atingiu o limite de req/min, a chamada externa é evitada.',
    },
    {
      id: 'chaos_failure',
      tag: 'Ramo C · Resiliência & Chaos',
      label: 'Falha / Circuit Breaker',
      description:
        'Erros 429, 500 ou timeout abrem o Circuit Breaker da loja e encaminham a mensagem para Retry com TTL ou price.check.failed.',
    },
  ],

  nodes: [
    {
      id: 'rmq-in',
      title: 'RabbitMQ (Filas de Coleta)',
      tech: 'q.collector.immediate / scheduled',
      layer: 'queue',
      layerLabel: 'Mensageria · Entrada',
      icon: '🐇',
      phase: 'Fase 2 · Assincronismo',
      phaseNumber: 2,
      status: 'planned',
      x: 30,
      y: 350,
      summary: 'Entrega jobs de coleta prioritários (cadastro) e recorrentes (Scheduler) via AMQP.',
      adrs: ['ADR-005', 'ADR-010'],
      repoPath: 'infra/docker/rabbitmq/',
      concepts: ['rabbitmq'],
      linkToFlow: { href: '01-cadastro-produto-link.html', label: '← Voltar ao Fluxo 01 (Cadastro)' },
      roleInFlow:
        'Ponto de entrada do coletor: despacha mensagens das filas q.collector.immediate (alta prioridade) e q.collector.scheduled com prefetch controlado.',
      problemSolved:
        'Permite absorver picos de milhares de ofertas sem derrubar o coletor e dá prioridade para novos cadastros de usuários.',
      whyUsed:
        'RabbitMQ fornece ACK manual (só remove da fila após processar), prefetch por worker e métrica de profundidade para o KEDA escalar pods.',
      failureImpact:
        'Se todos os Go Workers caírem, as mensagens permanecem duráveis no disco do RabbitMQ aguardando o retorno dos workers.',
      technicalDetails: [
        '<code>q.collector.immediate</code>: KEDA escala quando fila &gt; 5.',
        '<code>q.collector.scheduled</code>: KEDA escala quando fila &gt; 20.',
        'Headers obrigatórios: <code>event_id</code>, <code>traceparent</code> e <code>x-retry-count</code>.',
      ],
    },
    {
      id: 'go-collector',
      title: 'Go Collector Worker',
      tech: 'Go · Pool de Goroutines',
      layer: 'go',
      layerLabel: 'Serviço Go · Stateless',
      icon: '⚡',
      phase: 'Fase 2 · Go Workers',
      phaseNumber: 2,
      status: 'planned',
      x: 450,
      y: 350,
      summary: 'Consome eventos em paralelo com goroutines leves, sem acesso direto ao PostgreSQL.',
      adrs: ['ADR-001', 'ADR-010'],
      repoPath: 'apps/workers/cmd/collector/',
      concepts: ['go-workers'],
      roleInFlow:
        'Orquestra a coleta: extrai o traceparent do header AMQP para continuar o trace distribuído, valida lock e rate limit no Redis e seleciona o StoreAdapter da loja.',
      problemSolved:
        'Tira 100% do I/O lento de rede (scraping/HTTP externo) do PHP-FPM, rodando com ~15–20 MB de memória por container.',
      whyUsed:
        'Go foi escolhido (ADR-001) justamente pela concorrência nativa leve e alinhamento com o ecossistema Cloud-Native.',
      failureImpact:
        'Se um worker morrer no meio da coleta sem enviar ACK, o RabbitMQ reentrega a mensagem automaticamente para outra réplica e o lock no Redis expira em 60s.',
      technicalDetails: [
        '100% stateless: não tem credencial nem conexão com o PostgreSQL.',
        'Concorrência limitada pelo <code>prefetch</code> do canal AMQP.',
      ],
    },
    {
      id: 'redis-guard',
      title: 'Redis (Lock + Rate Limit)',
      tech: 'SET NX EX + Token Bucket',
      layer: 'data',
      layerLabel: 'Coordenação · Redis',
      icon: '🔐',
      phase: 'Fase 2 · Resiliência',
      phaseNumber: 2,
      status: 'planned',
      x: 870,
      y: 350,
      summary: 'Adquire lock:listing:{id} (TTL 60s) e checa ratelimit:store:{slug} antes de chamar a loja.',
      adrs: ['ADR-005', 'ADR-012'],
      repoPath: 'apps/workers/internal/redis/',
      concepts: ['redis-lock', 'rate-limiting'],
      conceptNotes: {
        'redis-lock': 'Evita que duas réplicas do Go Collector batam na mesma oferta no mesmo segundo.',
        'rate-limiting': 'Controla o teto de requisições/minuto por loja somando TODAS as réplicas de workers.',
      },
      roleInFlow:
        'Porteiro distribuído: primeiro tenta travar lock:listing:{id} (evita duplicidade simultânea) e depois consome 1 ficha de ratelimit:store:{slug} (evita tomar HTTP 429 da loja).',
      problemSolved:
        'Coordena dezenas de réplicas paralelas do Go Collector sem precisar consultar o banco relacional.',
      whyUsed:
        'Operações atômicas em sub-milissegundo no Redis com TTL automático garantem que travas nunca fiquem presas eternamente.',
      failureImpact:
        'Se o Redis ficar indisponível, o worker pode aplicar fallback conservador (NACK com requeue curto) em vez de bombardear a loja sem controle.',
      technicalDetails: [
        'Lock: <code>lock:listing:{id}</code> (TTL 60s + liberação segura por token único).',
        'Rate limit: <code>ratelimit:store:{slug}</code> (ex: 30 req/min).',
      ],
    },
    {
      id: 'lock-requeue',
      title: 'Skip / Requeue Seguro',
      tech: 'Proteção Anti-Flood',
      layer: 'error',
      layerLabel: 'Desvio · Ramo B',
      icon: '⏸️',
      phase: 'Fase 2 · Resiliência',
      phaseNumber: 2,
      status: 'planned',
      branches: ['rate_or_lock'],
      x: 1300,
      y: 660,
      summary: 'Lock ocupado → descarta duplicata (ACK); Rate limit excedido → agenda retry curto sem bater na loja.',
      adrs: ['ADR-012'],
      repoPath: 'apps/workers/cmd/collector/',
      concepts: ['redis-lock', 'rate-limiting'],
      roleInFlow:
        'Trata os dois bloqueios do Redis de forma inteligente: se o lock já está ocupado, outro worker já está coletando essa oferta (então dá ACK e evita trabalho duplo); se foi rate limit, devolve para fila de atraso curto.',
      problemSolved:
        'Protege a reputação do coletor contra banimentos (429) e evita desperdício de CPU/rede em coletas simultâneas redundantes.',
      whyUsed:
        'Falhar antes de fazer a requisição HTTP externa é infinitamente mais barato do que sobrecarregar o marketplace.',
      failureImpact:
        'Nenhuma requisição externa é disparada e a oferta continua saudável aguardando a próxima janela disponível.',
      technicalDetails: [
        'Lock ocupado → log estruturado + ACK (já há coleta em andamento).',
        'Rate limit estourado → encaminha para Retry 1 (TTL 30s).',
      ],
    },
    {
      id: 'store-adapter',
      title: 'Store Adapter + Circuit Breaker',
      tech: 'MegaStore / TechAPI / Bargain + gobreaker',
      layer: 'go',
      layerLabel: 'Conector · Go',
      icon: '🔌',
      phase: 'Fase 2 · Go Workers',
      phaseNumber: 2,
      status: 'planned',
      branches: ['success_collect', 'chaos_failure'],
      x: 1300,
      y: 205,
      summary: 'Seleciona o adapter da loja (JSON-LD, JSON ou HTML CSS) protegido por Circuit Breaker.',
      adrs: ['ADR-002', 'ADR-012'],
      repoPath: 'apps/workers/internal/adapters/',
      concepts: ['store-adapter', 'circuit-breaker'],
      conceptNotes: {
        'store-adapter': 'Cada loja implementa Fetch(ctx, req) (*PriceObservation, error) devolvendo preço em centavos (int64).',
        'circuit-breaker': 'Se a loja falhar seguidamente (ex: 5 erros 500), o disjuntor abre e evita novas chamadas até o cooldown.',
      },
      roleInFlow:
        'Verifica se o Circuit Breaker da loja está fechado, executa o GET HTTP com timeout explícito e faz o parse específico (JSON-LD na MegaStore, JSON na TechAPI ou HTML CSS na BargainShop).',
      problemSolved:
        'Desacopla as regras de parsing de cada loja e isola falhas: uma loja fora do ar não trava a coleta das outras duas.',
      whyUsed:
        'O padrão Adapter permite plugar conectores reais no futuro sem reescrever o worker.',
      failureImpact:
        'Se o HTML da loja mudar (erro de parse permanente), o adapter classifica como erro permanente e envia direto para DLQ/price.check.failed sem ficar tentando à toa.',
      technicalDetails: [
        '<code>MegaStoreAdapter</code>: extrai <code>&lt;script type="application/ld+json"&gt;</code> + EAN.',
        '<code>TechAPIAdapter</code>: JSON REST + EAN.',
        '<code>BargainShopAdapter</code>: HTML CSS <strong>sem EAN</strong> (exercita merge manual).',
      ],
    },
    {
      id: 'mock-mkt',
      title: 'Mock Marketplace Service',
      tech: 'Go HTTP · 3 Lojas + Chaos',
      layer: 'edge',
      layerLabel: 'Fonte Externa',
      icon: '🏪',
      phase: 'Fase 1 · Fundação',
      phaseNumber: 1,
      status: 'planned',
      branches: ['success_collect', 'chaos_failure'],
      x: 1730,
      y: 205,
      summary: 'Serve as 3 lojas simuladas com oscilação contínua de preços e endpoints /admin/chaos.',
      adrs: ['ADR-002'],
      repoPath: 'apps/mock-marketplace/',
      concepts: ['mock-marketplace'],
      roleInFlow:
        'Responde às requisições HTTP dos adapters simulando páginas HTML com JSON-LD, APIs JSON e cenários de caos (HTTP 429, 500, latência artificial ou produto esgotado).',
      problemSolved:
        'Elimina dependência de bloqueios anti-bot externos durante o estudo e permite reproduzir falhas reais sob demanda.',
      whyUsed:
        'Escrito em Go no mesmo monorepo, sobe em milissegundos no Docker Compose e alimenta séries temporais automaticamente.',
      failureImpact:
        'Se o Mock cair ou tiver chaos 500 ativado, o Circuit Breaker no Go Collector entra em ação e aciona o Ramo C.',
      technicalDetails: [
        'Rotas: <code>/stores/megastore/...</code>, <code>/stores/techapi/...</code>, <code>/stores/bargain/...</code>.',
        'Chaos: <code>POST /admin/chaos/{store}</code> (injeta 429/500/latência).',
      ],
    },
    {
      id: 'rmq-collected',
      title: 'RabbitMQ (price.collected)',
      tech: 'Handoff → Fluxo 03 (Ingestão)',
      layer: 'response',
      layerLabel: 'Sucesso · Ramo A',
      icon: '✅',
      phase: 'Fase 2 · Assincronismo',
      phaseNumber: 2,
      status: 'planned',
      branches: ['success_collect'],
      x: 2180,
      y: 65,
      summary: 'Publica preço em centavos, título, EAN e estoque; libera o lock no Redis e dá ACK.',
      adrs: ['ADR-005', 'ADR-010'],
      repoPath: 'apps/workers/cmd/collector/',
      concepts: ['rabbitmq'],
      linkToFlow: { href: '03-ingestao-normalizacao-ean.html', label: 'Continuar no Fluxo 03 — Ingestão & EAN →' },
      roleInFlow:
        'Recebe o evento price.collected (com preço em int64 centavos, EAN, estoque, latência e traceparent) e o roteia para q.core.price_ingested, onde o Core Consumer (Fluxo 03) fará a gravação no TimescaleDB.',
      problemSolved:
        'Mantém o Go Collector 100% desacoplado do schema do PostgreSQL: ele só entrega a observação coletada.',
      whyUsed:
        'Garante que picos de coleta não sobrecarreguem o banco de dados diretamente — o Core Consumer drena no seu ritmo.',
      failureImpact:
        'Se o envio do evento falhar, o worker não envia ACK na mensagem original e libera o lock no Redis para nova tentativa segura.',
      technicalDetails: [
        'Routing Key: <code>price.collected</code> → <code>q.core.price_ingested</code>.',
        'Preço trafegado em centavos (<code>price_cents: 329990</code>) para evitar erro de float.',
      ],
    },
    {
      id: 'rmq-failed',
      title: 'Retry TTL / price.check.failed',
      tech: 'Handoff → Fluxo 08 (Retry & DLQ)',
      layer: 'error',
      layerLabel: 'Falha · Ramo C',
      icon: '🔥',
      phase: 'Fase 2 · Resiliência',
      phaseNumber: 2,
      status: 'planned',
      branches: ['chaos_failure'],
      x: 2180,
      y: 410,
      summary: 'Erro transitório (429/5xx/timeout) → Retry exponencial (30s→2m→10m); permanente → DLQ + falha.',
      adrs: ['ADR-012'],
      repoPath: 'apps/workers/cmd/collector/',
      concepts: ['circuit-breaker', 'rabbitmq'],
      linkToFlow: { href: '08-retry-dlq-chaos.html', label: 'Continuar no Fluxo 08 — Retry, DLQ & Chaos →' },
      roleInFlow:
        'Classifica a falha: erros transitórios seguem para filas de retry com TTL progressivo; após 3 falhas ou erro permanente (404/parse), publica price.check.failed (incrementa consecutive_failures) e envia à DLQ.',
      problemSolved:
        'Evita perder ofertas por instabilidades momentâneas de rede sem criar loops infinitos de erro.',
      whyUsed:
        'Backoff exponencial via filas TTL no RabbitMQ não exige plugins proprietários e é totalmente observável.',
      failureImpact:
        'A mensagem problemática fica isolada na DLQ (q.collector.dlq) para inspeção sem travar o restante das ofertas.',
      technicalDetails: [
        'Transitório: Retry 1 (30s) → Retry 2 (2m) → Retry 3 (10m).',
        'Permanente / 4ª falha: <code>q.collector.dlq</code> + <code>price.check.failed</code>.',
      ],
    },
  ],

  edges: [
    {
      id: 'c-e1', from: 'rmq-in', to: 'go-collector', fromSide: 'right', toSide: 'left',
      flowType: 'async', protocol: 'AMQP Consumer', phaseNumber: 2, status: 'planned',
      label: 'price.check.*',
      description: 'O Go Collector consome jobs de q.collector.immediate ou q.collector.scheduled com ACK manual.',
      rationale: 'Permite paralelismo controlado via prefetch e autoscaling baseado em fila (KEDA).',
      payload: `{\n  "event_id": "0194b1a0-7c4d-7e01-9f33-001122334455",\n  "payload": {\n    "store_listing_id": 42,\n    "store_slug": "megastore",\n    "canonical_url": "http://mock-marketplace:8080/stores/megastore/products/ps5-slim-1tb"\n  }\n}`,
    },
    {
      id: 'c-e2', from: 'go-collector', to: 'redis-guard', fromSide: 'right', toSide: 'left',
      flowType: 'sync', protocol: 'Redis TCP', phaseNumber: 2, status: 'planned',
      label: 'Lock + Rate Limit',
      description: 'Tenta adquirir lock:listing:42 (SET NX EX 60) e verifica o limite ratelimit:store:megastore.',
      rationale: 'Garante exclusividade por oferta e respeito ao RPM configurado por loja em ambiente distribuído.',
      payload: `SET lock:listing:42 "worker-pod-2:uuid" NX EX 60\n-- OK (Lock adquirido)\n\nINCR ratelimit:store:megastore:202612281605\n-- 14 / 30 req/min (Permitido)`,
    },
    {
      id: 'c-e3-ok', from: 'redis-guard', to: 'store-adapter', fromSide: 'right', toSide: 'left',
      flowType: 'sync', protocol: 'In-Process Go', phaseNumber: 2, status: 'planned',
      branches: ['success_collect', 'chaos_failure'],
      label: 'Liberado → Adapter',
      description: 'Com lock adquirido e cota disponível, o worker aciona o StoreAdapter da loja protegido pelo Circuit Breaker.',
      rationale: 'Só chegamos à camada HTTP externa após passar pelas travas de concorrência e rate limit.',
      payload: `adapter := registry.Get("megastore") // MegaStoreAdapter\ncb := breakers.Get("megastore")      // State: CLOSED`,
    },
    {
      id: 'c-e3-block', from: 'redis-guard', to: 'lock-requeue', fromSide: 'right', toSide: 'left',
      flowType: 'error', protocol: 'Redis Guard', phaseNumber: 2, status: 'planned',
      branches: ['rate_or_lock'],
      label: 'Lock Ocupado / 429 Local',
      labelOffsetY: 12,
      description: 'Lock já pertence a outro worker ou a loja atingiu o teto de requisições por minuto.',
      rationale: 'Evita requisições duplicadas e banimento preventivo sem gastar chamada HTTP.',
      payload: `SET lock:listing:42 ... NX EX 60 -> nil (já em uso)\nOU\nratelimit:store:megastore -> 31/30 (excedido -> Retry 30s)`,
    },
    {
      id: 'c-e4-http', from: 'store-adapter', to: 'mock-mkt', fromSide: 'right', toSide: 'left',
      flowType: 'sync', protocol: 'HTTP GET', phaseNumber: 1, status: 'planned',
      branches: ['success_collect', 'chaos_failure'],
      label: 'GET /stores/{slug}/...',
      description: 'Requisição HTTP com timeout explícito buscando HTML (JSON-LD/CSS) ou JSON da loja.',
      rationale: 'Timeouts curtos e contexto cancelável impedem goroutines presas indefinidamente.',
      payload: `GET http://mock-marketplace:8080/stores/megastore/products/ps5-slim-1tb HTTP/1.1\nUser-Agent: PriceRadarCollector/1.0\nTimeout: 5s`,
    },
    {
      id: 'c-e5-pub', from: 'mock-mkt', to: 'rmq-collected', fromSide: 'right', toSide: 'left',
      flowType: 'response', protocol: 'AMQP Publish', phaseNumber: 2, status: 'planned',
      branches: ['success_collect'],
      label: '200 OK → price.collected',
      description: 'Parser extrai preço (em centavos), título, EAN e estoque; publica price.collected e libera o lock no Redis.',
      rationale: 'Entrega o dado normalizado de forma assíncrona para o Laravel gravar no TimescaleDB.',
      payload: `{\n  "event_id": "0194b1a0-8f12-7b22-a111-998877665544",\n  "schema_version": 1,\n  "payload": {\n    "store_listing_id": 42,\n    "title": "PlayStation 5 Slim 1TB Edição Digital",\n    "ean": "0711719577123",\n    "price_cents": 329990,\n    "in_stock": true,\n    "latency_ms": 145\n  }\n}`,
    },
    {
      id: 'c-e5-err', from: 'mock-mkt', to: 'rmq-failed', fromSide: 'right', toSide: 'left',
      flowType: 'error', protocol: 'Retry / DLQ', phaseNumber: 2, status: 'planned',
      branches: ['chaos_failure'],
      label: '429 / 500 / Timeout',
      description: 'Falha externa contabilizada no Circuit Breaker; libera lock e roteia para Retry TTL ou price.check.failed.',
      rationale: 'Mantém resiliência sem perder mensagens e sem martelar uma loja fora do ar.',
      payload: `HTTP/1.1 500 Internal Server Error (Chaos Injected)\nCircuitBreaker[megastore]: failures=5 -> STATE: OPEN\nAction: NACK -> q.collector.retry.30s (x-retry-count: 1)`,
    },
  ],

  steps: [
    { nodeId: 'rmq-in', edgeId: 'c-e1', title: '1. Job chega da fila RabbitMQ', explanation: 'O Go Collector consome price.check.immediate (ou scheduled) carregando o store_listing_id, URL canônica e traceparent.' },
    { nodeId: 'redis-guard', highlightNodeId: 'go-collector', edgeId: 'c-e2', title: '2. Lock Distribuído + Rate Limit no Redis', explanation: 'Antes de tocar na rede externa, o worker adquire lock:listing:42 (60s) e valida o teto de req/min da loja em ratelimit:store:megastore.' },
    { nodeId: 'store-adapter', highlightNodeId: 'redis-guard', edgeId: 'c-e3-ok', branches: ['success_collect', 'chaos_failure'], title: '3A. Seleção do StoreAdapter + Circuit Breaker', explanation: 'O worker verifica se o Circuit Breaker da loja está CLOSED e seleciona o adapter correspondente (JSON-LD, API JSON ou HTML CSS).' },
    { nodeId: 'mock-mkt', highlightNodeId: 'store-adapter', edgeId: 'c-e4-http', branches: ['success_collect', 'chaos_failure'], title: '4A. Requisição HTTP ao Mock Marketplace', explanation: 'O adapter faz GET com timeout explícito na loja simulada e faz o parse do preço em centavos, título, estoque e EAN.' },
    { nodeId: 'rmq-collected', highlightNodeId: 'mock-mkt', edgeId: 'c-e5-pub', branches: ['success_collect'], title: '5A. Publica price.collected e libera lock', explanation: 'Com os dados extraídos, publica price.collected no RabbitMQ (seguindo para o Fluxo 03), libera o lock no Redis e envia ACK.' },
    { nodeId: 'lock-requeue', highlightNodeId: 'redis-guard', edgeId: 'c-e3-block', branches: ['rate_or_lock'], title: '3B. Proteção Redis evita chamada externa', explanation: 'Se o lock já estava ocupado ou a loja atingiu o limite de req/min, o worker evita a chamada HTTP e faz skip/requeue seguro.' },
    { nodeId: 'rmq-failed', highlightNodeId: 'mock-mkt', edgeId: 'c-e5-err', branches: ['chaos_failure'], title: '5C. Falha 429/500 → Circuit Breaker + Retry', explanation: 'Falhas repetidas abrem o Circuit Breaker da loja e encaminham a mensagem para backoff exponencial (30s → 2m → 10m) ou DLQ.' },
  ],

  simulations: [
    {
      id: 'sim-col-ok',
      branch: 'success_collect',
      title: '✅ Coleta MegaStore (200 OK com EAN)',
      inputUrl: 'price.check.immediate → megastore / ps5-slim-1tb (#42)',
      traceId: '4bf92f3577b34da6a3ce929d0e0e4736',
      description: 'Acompanhe o Go Collector pegando o job #42 do Fluxo 01, adquirindo lock no Redis, lendo JSON-LD na MegaStore e publicando price.collected.',
      hops: [
        {
          fromNode: 'rmq-in', toNode: 'go-collector', edgeId: 'c-e1', packetLabel: 'AMQP Job',
          title: '1. Go Collector consome job #42',
          explanation: 'Uma goroutine disponível recebe o evento price.check.immediate vindo do Fluxo 01.',
          dataSnapshot: `event_id: "0194b1a0-7c4d..."\nstore_listing_id: 42\nstore_slug: "megastore"\nurl: "http://mock-marketplace:8080/stores/megastore/products/ps5-slim-1tb"`,
          monitors: [
            { title: '🔐 Redis (Lock & Rate Limit)', badge: 'Aguardando', rows: [{ label: 'lock:listing:42', text: 'livre' }, { label: 'ratelimit:megastore', text: '13 / 30 req/min' }] },
            { title: '⚡ Circuit Breaker', badge: 'CLOSED', note: 'MegaStore saudável (0 falhas consecutivas).' },
            { title: '🐇 RabbitMQ (Saída)', badge: 'price.collected: 0', note: 'Nenhum evento publicado ainda.' },
          ],
        },
        {
          fromNode: 'go-collector', toNode: 'redis-guard', edgeId: 'c-e2', packetLabel: 'SET NX EX',
          title: '2. Lock adquirido + Rate Limit OK no Redis',
          explanation: 'O worker trava lock:listing:42 por 60s e consome 1 unidade do limite de requisições da MegaStore.',
          dataSnapshot: `SET lock:listing:42 "pod-1:9f2a" NX EX 60 -> OK\nINCR ratelimit:store:megastore -> 14 / 30`,
          monitors: [
            { title: '🔐 Redis (Lock & Rate Limit)', badge: 'LOCKED', rows: [{ label: 'lock:listing:42', text: 'TRAVADO por pod-1 (TTL 60s)', updated: true }, { label: 'ratelimit:megastore', text: '14 / 30 req/min (OK)', updated: true }] },
            { title: '⚡ Circuit Breaker', badge: 'CLOSED', note: 'Pronto para executar chamada externa.' },
            { title: '🐇 RabbitMQ (Saída)', badge: 'price.collected: 0', note: 'Aguardando resposta da loja.' },
          ],
        },
        {
          fromNode: 'redis-guard', toNode: 'store-adapter', edgeId: 'c-e3-ok', packetLabel: 'Adapter',
          title: '3. MegaStoreAdapter selecionado',
          explanation: 'O registry resolve store_slug="megastore" para o MegaStoreAdapter (parser HTML + JSON-LD schema.org/Product).',
          dataSnapshot: `Adapter: MegaStoreAdapter\nCircuitBreaker[megastore]: CLOSED\nTimeout: 5s`,
          monitors: [
            { title: '🔐 Redis (Lock & Rate Limit)', badge: 'LOCKED', rows: [{ label: 'lock:listing:42', text: 'TRAVADO por pod-1' }] },
            { title: '⚡ Circuit Breaker', badge: 'CLOSED', note: 'Passagem liberada para o GET HTTP.' },
            { title: '🐇 RabbitMQ (Saída)', badge: 'price.collected: 0', note: 'Aguardando extração.' },
          ],
        },
        {
          fromNode: 'store-adapter', toNode: 'mock-mkt', edgeId: 'c-e4-http', packetLabel: 'HTTP GET',
          title: '4. GET na MegaStore retorna HTML com JSON-LD',
          explanation: 'A loja responde 200 OK em 145ms. O parser extrai R$ 3.299,90 (329990 centavos), estoque=true e EAN 0711719577123.',
          dataSnapshot: `HTTP/1.1 200 OK (145ms)\n<script type="application/ld+json">\n  "name": "PlayStation 5 Slim 1TB Edição Digital",\n  "gtin13": "0711719577123",\n  "offers": { "price": "3299.90", "availability": "InStock" }\n</script>`,
          monitors: [
            { title: '🔐 Redis (Lock & Rate Limit)', badge: 'LOCKED', rows: [{ label: 'lock:listing:42', text: 'TRAVADO por pod-1' }] },
            { title: '⚡ Circuit Breaker', badge: 'CLOSED ✓', note: 'Sucesso registrado (latência 145ms).' },
            { title: '🐇 RabbitMQ (Saída)', badge: 'Preparando...', note: 'Convertendo preço para int64 centavos (329990).' },
          ],
        },
        {
          fromNode: 'mock-mkt', toNode: 'rmq-collected', edgeId: 'c-e5-pub', packetLabel: 'price.collected',
          title: '5. Publica price.collected + libera Lock no Redis',
          explanation: 'Evento publicado em q.core.price_ingested com o mesmo traceparent, lock liberado no Redis e ACK enviado. Segue para o Fluxo 03!',
          dataSnapshot: `Routing Key: price.collected\n{\n  "store_listing_id": 42,\n  "ean": "0711719577123",\n  "price_cents": 329990,\n  "in_stock": true\n}`,
          monitors: [
            { title: '🔐 Redis (Lock & Rate Limit)', badge: 'LIBERADO ✓', rows: [{ label: 'lock:listing:42', text: 'DEL seguro (token verificado)', updated: true }] },
            { title: '⚡ Circuit Breaker', badge: 'CLOSED ✓', note: 'MegaStore 100% saudável.' },
            { title: '🐇 RabbitMQ (Saída)', badge: 'q.core.price_ingested: 1', note: 'Pronto para o Core Consumer (Fluxo 03)!', preview: { tone: 'success', title: '✅ Coleta concluída (145ms)', text: 'PS5 Slim 1TB · R$ 3.299,90 · EAN 0711719577123' } },
          ],
        },
      ],
    },
    {
      id: 'sim-col-lock',
      branch: 'rate_or_lock',
      title: '🔐 Proteção Redis (Lock Ocupado)',
      inputUrl: 'price.check.scheduled → megastore / ps5-slim-1tb (#42)',
      traceId: '88aa1122bb33cc44dd55ee66ff778899',
      description: 'O Scheduler disparou uma checagem no mesmo segundo em que outro worker já estava coletando a oferta #42. Veja o Redis barrar a duplicata.',
      hops: [
        {
          fromNode: 'rmq-in', toNode: 'go-collector', edgeId: 'c-e1', packetLabel: 'Scheduled',
          title: '1. Pod-2 recebe coleta agendada da oferta #42',
          explanation: 'Enquanto o Pod-1 ainda está coletando #42, o Pod-2 recebe uma mensagem agendada para a mesma oferta.',
          dataSnapshot: `worker: "go-collector-pod-2"\nstore_listing_id: 42\ntrigger: "scheduled"`,
          monitors: [
            { title: '🔐 Redis (Lock & Rate Limit)', badge: 'OCUPADO', rows: [{ label: 'lock:listing:42', text: 'Em uso por go-collector-pod-1 (TTL 47s)' }] },
            { title: '🏪 Chamadas HTTP à Loja', badge: '0', note: 'Ainda não consultou a loja.' },
          ],
        },
        {
          fromNode: 'go-collector', toNode: 'redis-guard', edgeId: 'c-e2', packetLabel: 'SET NX EX',
          title: '2. Pod-2 tenta adquirir lock:listing:42',
          explanation: 'O comando SET NX falha imediatamente porque a chave já existe no Redis.',
          dataSnapshot: `SET lock:listing:42 "pod-2:aa11" NX EX 60\n-> (nil) // Lock já pertence ao pod-1!`,
          monitors: [
            { title: '🔐 Redis (Lock & Rate Limit)', badge: 'BLOQUEADO', rows: [{ label: 'lock:listing:42', text: 'Recusado: já existe coleta ativa!', updated: true }] },
            { title: '🏪 Chamadas HTTP à Loja', badge: '0', note: 'Nenhuma requisição disparada.' },
          ],
        },
        {
          fromNode: 'redis-guard', toNode: 'lock-requeue', edgeId: 'c-e3-block', packetLabel: 'Skip + ACK',
          title: '3. Descarte seguro sem tocar na loja',
          explanation: 'Como o Pod-1 já vai publicar o preço atualizado da oferta #42, o Pod-2 registra log estruturado e dá ACK, economizando banda e evitando 429.',
          dataSnapshot: `level: "info"\nmsg: "skipping duplicate concurrent collection"\nstore_listing_id: 42\naction: "ACK"`,
          monitors: [
            { title: '🔐 Redis (Lock & Rate Limit)', badge: 'PROTEGIDO', rows: [{ label: 'lock:listing:42', text: 'Permanece intacto com pod-1' }] },
            { title: '🏪 Chamadas HTTP à Loja', badge: '0 ✓', preview: { tone: 'pending', title: '⏸️ Coleta duplicada evitada', text: 'Zero chamadas redundantes à MegaStore.' } },
          ],
        },
      ],
    },
    {
      id: 'sim-col-chaos',
      branch: 'chaos_failure',
      title: '🔥 Chaos 500 + Circuit Breaker Aberto',
      inputUrl: 'price.check.scheduled → megastore (Chaos 500 ativo)',
      traceId: 'cc00112233445566778899aabbccddee',
      description: 'O Mock Marketplace está retornando HTTP 500. Veja o Circuit Breaker abrir e rotear a mensagem para Retry com TTL de 30s.',
      hops: [
        {
          fromNode: 'rmq-in', toNode: 'go-collector', edgeId: 'c-e1', packetLabel: 'AMQP Job',
          title: '1. Worker consome job durante falha da MegaStore',
          explanation: 'A MegaStore já falhou 4 vezes seguidas; esta é a 5ª tentativa.',
          dataSnapshot: `store_listing_id: 42\nstore_slug: "megastore"\nx-retry-count: 0`,
          monitors: [
            { title: '⚡ Circuit Breaker', badge: 'CLOSED (4/5 falhas)', note: 'Próxima falha abrirá o disjuntor!' },
            { title: '🐇 RabbitMQ (Retry)', badge: 'q.collector.retry.30s: 0', note: 'Fila de retry vazia.' },
          ],
        },
        {
          fromNode: 'go-collector', toNode: 'redis-guard', edgeId: 'c-e2', packetLabel: 'Lock OK',
          title: '2. Lock e Rate Limit liberados',
          explanation: 'Redis permite a tentativa normalmente.',
          dataSnapshot: `lock:listing:42 -> OK\nratelimit:megastore -> 8 / 30`,
          monitors: [
            { title: '⚡ Circuit Breaker', badge: 'CLOSED (4/5 falhas)', note: 'Ainda permitindo tentativa.' },
            { title: '🐇 RabbitMQ (Retry)', badge: 'q.collector.retry.30s: 0', note: 'Aguardando resposta HTTP.' },
          ],
        },
        {
          fromNode: 'redis-guard', toNode: 'store-adapter', edgeId: 'c-e3-ok', packetLabel: 'Adapter',
          title: '3. Chamada passa pelo MegaStoreAdapter',
          explanation: 'Adapter dispara GET contra o Mock Marketplace.',
          dataSnapshot: `GET /stores/megastore/products/ps5-slim-1tb`,
          monitors: [
            { title: '⚡ Circuit Breaker', badge: 'CLOSED (4/5 falhas)', note: 'Executando chamada monitorada.' },
          ],
        },
        {
          fromNode: 'store-adapter', toNode: 'mock-mkt', edgeId: 'c-e4-http', packetLabel: 'HTTP 500',
          title: '4. Mock Marketplace injeta HTTP 500',
          explanation: 'O endpoint de Chaos responde 500 Internal Server Error. O Circuit Breaker atinge 5/5 falhas e muda para OPEN!',
          dataSnapshot: `HTTP/1.1 500 Internal Server Error\n{ "chaos": "simulated_store_outage" }`,
          monitors: [
            { title: '⚡ Circuit Breaker', badge: 'OPEN 🔴', rows: [{ label: 'megastore', text: '5/5 falhas → DISJUNTOR ABERTO por 30s', updated: true }] },
          ],
        },
        {
          fromNode: 'mock-mkt', toNode: 'rmq-failed', edgeId: 'c-e5-err', packetLabel: 'Retry 30s',
          title: '5. Lock liberado + mensagem enviada para Retry 1 (30s)',
          explanation: 'Erro 500 é transitório: o worker libera o lock no Redis e encaminha a mensagem para q.collector.retry.30s (x-retry-count=1). Novas chamadas à MegaStore falharão rápido sem travar goroutines.',
          dataSnapshot: `DEL lock:listing:42\nPublish -> q.collector.retry.30s (TTL: 30000ms, x-retry-count: 1)`,
          monitors: [
            { title: '⚡ Circuit Breaker', badge: 'OPEN 🔴', note: 'MegaStore isolada; TechAPI e BargainShop continuam 100% normais!' },
            { title: '🐇 RabbitMQ (Retry)', badge: 'q.collector.retry.30s: 1', preview: { tone: 'error', title: '🔥 Retry agendado (30s)', text: 'Sem perda de mensagem; após 3 falhas vai para DLQ.' } },
          ],
        },
      ],
    },
  ],
};
