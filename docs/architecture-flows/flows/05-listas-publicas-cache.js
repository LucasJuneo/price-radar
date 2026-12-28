/* ==========================================================================
   Fluxo 05 — Listas Públicas Compartilháveis & Estratégia de Cache Redis
   - Ramo A: Cache HIT (Redis responde em < 2ms sem tocar no PostgreSQL)
   - Ramo B: Cache MISS (Consulta PostgreSQL + TimescaleDB e popula Redis TTL 5m)
   - Ramo C: Invalidação Orientada a Eventos (Novo preço ou edição → DEL no Redis)
   ========================================================================== */

window.FLOW_DATA = {
  id: '05-listas-publicas-cache',
  title: '05. Listas Públicas & Cache Redis',
  subtitle: 'RF-04 / RF-05 / RNF-05 / ADR-009 · URL compartilhável /s/{slug}, Cache-Aside (TTL 5m) e invalidação por evento',
  allBranchesBanner:
    '<strong>3 caminhos simultâneos</strong> — Cache HIT (< 2ms no Redis), Cache MISS (PostgreSQL + TimescaleDB) e Invalidação Orientada a Eventos. Use 🚀 Simular Requisição!',
  canvas: {
    width: 2480,
    height: 920,
  },

  zones: [
    {
      id: 'zone-inv',
      label: '🔄 Invalidação Orientada a Eventos',
      sublabel: 'Roda sempre que um preço muda ou o dono edita a watchlist',
      color: '#f97316',
      branches: ['invalidation'],
      x: 825,
      y: 610,
      width: 730,
      height: 275,
    },
  ],

  branches: [
    {
      id: 'cache_hit',
      tag: 'Ramo A · Cache HIT (< 2ms)',
      label: 'Cache HIT',
      description:
        'A chave cache:public_list:{share_slug} está quente no Redis: devolve JSON pronto instantaneamente sem fazer nenhuma query SQL.',
    },
    {
      id: 'cache_miss',
      tag: 'Ramo B · Cache MISS + Fill',
      label: 'Cache MISS',
      description:
        'Chave ausente ou expirada: consulta PostgreSQL + TimescaleDB (comparativo + séries temporais), grava no Redis (TTL 5 min) e responde ao visitante.',
    },
    {
      id: 'invalidation',
      tag: 'Ramo C · Consistência do Cache',
      label: 'Invalidação por Evento',
      description:
        'Quando o Core Consumer grava um novo preço ou o dono altera a lista, executa DEL cache:public_list:{slug} para evitar preços antigos.',
    },
  ],

  nodes: [
    {
      id: 'visitor',
      title: 'Visitante (Sem Login)',
      tech: 'Browser · Rota /s/{slug}',
      layer: 'client',
      layerLabel: 'Cliente · Público',
      icon: '🌍',
      phase: 'Fase 1 · Fundação',
      phaseNumber: 1,
      status: 'planned',
      branches: ['cache_hit', 'cache_miss'],
      x: 30,
      y: 220,
      summary: 'Acessa URL pública compartilhada (/s/setup-pc-lucas) sem precisar criar conta ou enviar token.',
      adrs: ['ADR-009'],
      repoPath: 'apps/web/',
      concepts: ['react-ts'],
      roleInFlow:
        'Dispara GET /api/v1/public/lists/{shareSlug} sem header Authorization para visualizar produtos, menor preço entre lojas e gráficos históricos da lista compartilhada.',
      problemSolved:
        'Permite compartilhar listas temáticas (ex: "Setup PC", "Casa Nova") em grupos ou redes sociais mantendo listas privadas 100% protegidas.',
      whyUsed:
        'Rotas públicas são o principal ponto de pico de leitura da aplicação — candidatas perfeitas para cache em memória.',
      failureImpact:
        'Se o share_slug não existir ou a lista tiver sido tornada privada, a API retorna 404 Not Found sem vazar metadados.',
      technicalDetails: [
        'Rota pública no React: <code>/s/{shareSlug}</code>.',
        'Endpoint REST sem Sanctum: <code>GET /api/v1/public/lists/{shareSlug}</code>.',
      ],
    },
    {
      id: 'ingress-pub',
      title: 'Ingress / Reverse Proxy',
      tech: 'NGINX / Traefik',
      layer: 'edge',
      layerLabel: 'Entrada · Borda',
      icon: '🛡️',
      phase: 'Fase 1/4 · Borda',
      phaseNumber: 1,
      status: 'planned',
      branches: ['cache_hit', 'cache_miss'],
      x: 450,
      y: 220,
      summary: 'Terminação TLS e roteamento público de /api/v1/public/* para a Core API.',
      adrs: ['ADR-008'],
      repoPath: 'infra/docker/ · price-radar-gitops',
      concepts: ['ingress'],
      roleInFlow:
        'Encaminha requisições públicas HTTPS para a Core API com proteção básica de borda contra rajadas abusivas.',
      problemSolved:
        'Protege a infraestrutura interna em acessos anônimos de alto volume.',
      whyUsed:
        'Centraliza TLS e rate-limit de borda.',
      failureImpact:
        'Se o backend estiver indisponível, retorna 502/503 rapidamente.',
      technicalDetails: [
        'Roteia <code>/api/v1/public/*</code> → Core API.',
      ],
    },
    {
      id: 'core-pub',
      title: 'Core API (Endpoint Público)',
      tech: 'Laravel · Cache-Aside',
      layer: 'core',
      layerLabel: 'Core Domain',
      icon: '⚙️',
      phase: 'Fase 1 · Fundação',
      phaseNumber: 1,
      status: 'planned',
      branches: ['cache_hit', 'cache_miss'],
      x: 860,
      y: 220,
      summary: 'Valida o slug e consulta primeiro o Redis (Cache-Aside) antes de tocar no PostgreSQL.',
      adrs: ['ADR-005', 'ADR-009'],
      repoPath: 'apps/api/app/Http/Controllers/',
      concepts: ['laravel-sanctum', 'cache-aside'],
      roleInFlow:
        'Recebe GET /api/v1/public/lists/{shareSlug}, monta a chave cache:public_list:{shareSlug} e consulta o Redis. Só vai ao PostgreSQL se der Cache MISS.',
      problemSolved:
        'Evita executar joins pesados de watchlists + products + TimescaleDB a cada visitante anônimo.',
      whyUsed:
        'Cache-Aside é simples, explícito e fácil de invalidar por evento.',
      failureImpact:
        'Se o Redis estiver fora do ar, o endpoint faz fallback automático (degradação graciosa) consultando direto o PostgreSQL!',
      technicalDetails: [
        'Verifica <code>is_public = true</code> (listas privadas retornam <code>404</code>).',
      ],
    },
    {
      id: 'redis-cache',
      title: 'Redis (Cache de Listas)',
      tech: 'cache:public_list:{slug} · TTL 5m',
      layer: 'data',
      layerLabel: 'Cache · Memória',
      icon: '⚡',
      sharedResource: 'Mesmo Redis · Cache',
      phase: 'Fase 1 · Fundação',
      phaseNumber: 1,
      status: 'planned',
      branches: ['cache_hit', 'cache_miss'],
      x: 1280,
      y: 220,
      summary: 'Retorna JSON pronto em < 2ms (HIT) ou sinaliza MISS para consulta no banco.',
      adrs: ['ADR-005'],
      repoPath: 'apps/api/app/Services/Cache/',
      concepts: ['cache-aside', 'cache-invalidation'],
      roleInFlow:
        'Armazena o payload JSON serializado da lista pública (produtos, menor preço atual e estatísticas 30d) com TTL de 5 minutos.',
      problemSolved:
        'Suporta picos de milhares de leituras/segundo com latência de sub-milissegundo e custo mínimo de CPU.',
      whyUsed:
        'Prefixo isolado cache:public_list:* evita colisão com locks, rate-limit e Pub/Sub no mesmo Redis.',
      failureImpact:
        'Em caso de queda do Redis, a API ignora o cache e atende pelo PostgreSQL sem derrubar a página pública.',
      technicalDetails: [
        'Chave: <code>cache:public_list:{share_slug}</code>.',
        'TTL: <code>300 segundos</code> (5 minutos) como rede de segurança além da invalidação ativa.',
      ],
    },
    {
      id: 'ui-hit',
      title: 'Visitante: Resposta Instantânea',
      tech: '200 OK · X-Cache: HIT (~2ms)',
      layer: 'response',
      layerLabel: 'Cliente · Retorno A',
      icon: '🚀',
      phase: 'Fase 1 · Fundação',
      phaseNumber: 1,
      status: 'planned',
      branches: ['cache_hit'],
      x: 1720,
      y: 45,
      summary: 'Página pública renderiza produtos, comparativo entre lojas e gráficos em milissegundos.',
      adrs: ['ADR-009'],
      repoPath: 'apps/web/',
      concepts: ['cache-aside', 'react-ts'],
      roleInFlow:
        'Recebe o JSON direto da memória do Redis com 0 queries executadas no PostgreSQL.',
      problemSolved:
        'Entrega carregamento quase instantâneo mesmo quando uma lista viraliza.',
      whyUsed:
        'Máxima eficiência de infraestrutura.',
      failureImpact:
        'Se um preço mudou há 1 segundo, o Ramo C (Invalidação) já terá limpado a chave no Redis.',
      technicalDetails: [
        'Header diagnóstico: <code>X-Cache: HIT</code> · <code>0 SQL queries</code>.',
      ],
    },
    {
      id: 'pg-pub',
      title: 'PostgreSQL + TimescaleDB',
      tech: 'Consulta + SET Redis (TTL 5m)',
      layer: 'data',
      layerLabel: 'Persistência · Ramo B',
      icon: '🗄️',
      phase: 'Fase 1 · Fundação',
      phaseNumber: 1,
      status: 'planned',
      branches: ['cache_miss'],
      x: 1720,
      y: 345,
      summary: 'Busca watchlist pública, ofertas agrupadas e séries em price_daily_stats; salva no Redis (5 min).',
      adrs: ['ADR-005', 'ADR-009'],
      repoPath: 'apps/api/app/Services/',
      concepts: ['postgresql', 'timescaledb', 'continuous-aggregate'],
      roleInFlow:
        'No Cache MISS, executa a consulta completa no PostgreSQL + Continuous Aggregate price_daily_stats do TimescaleDB, serializa o JSON e grava no Redis com EX 300.',
      problemSolved:
        'Popula o cache sob demanda apenas para listas realmente acessadas (lazy loading).',
      whyUsed:
        'price_daily_stats mantém até o Cache MISS rápido (~25–45ms).',
      failureImpact:
        'Se o banco falhar durante o MISS, a API devolve HTTP 500/503.',
      technicalDetails: [
        'Filtra estritamente <code>WHERE share_slug = :slug AND is_public = true</code>.',
        'Executa <code>SET cache:public_list:{slug} "{...}" EX 300</code>.',
      ],
    },
    {
      id: 'ui-miss',
      title: 'Visitante: Resposta + Cache Quente',
      tech: '200 OK · X-Cache: MISS (~35ms)',
      layer: 'response',
      layerLabel: 'Cliente · Retorno B',
      icon: '✅',
      phase: 'Fase 1 · Fundação',
      phaseNumber: 1,
      status: 'planned',
      branches: ['cache_miss'],
      x: 2170,
      y: 345,
      summary: 'Primeiro visitante recebe dados frescos do banco e aquece o cache para os próximos 5 minutos.',
      adrs: ['ADR-009'],
      repoPath: 'apps/web/',
      concepts: ['cache-aside'],
      roleInFlow:
        'Renderiza a lista pública completa; todos os visitantes seguintes nos próximos 5 minutos cairão no Ramo A (Cache HIT).',
      problemSolved:
        'Amortiza o custo da consulta SQL entre centenas ou milhares de acessos subsequentes.',
      whyUsed:
        'Padrão clássico de escalabilidade de leitura.',
      failureImpact:
        'Sem impacto para o visitante.',
      technicalDetails: [
        'Header diagnóstico: <code>X-Cache: MISS</code>.',
      ],
    },
    {
      id: 'core-consumer-inv',
      title: 'Core Consumer / Edição da Lista',
      tech: 'Novo Preço ou PATCH /watchlists/{id}',
      layer: 'core',
      layerLabel: 'Evento · Ramo C',
      icon: '🔄',
      phase: 'Fase 2 · Consistência',
      phaseNumber: 2,
      status: 'planned',
      branches: ['invalidation'],
      x: 860,
      y: 650,
      summary: 'Sempre que chega novo preço (Fluxo 03) ou o dono edita a lista, dispara invalidação explícita.',
      adrs: ['ADR-005'],
      repoPath: 'apps/api/app/Services/',
      concepts: ['cache-invalidation'],
      linkToFlow: { href: '03-ingestao-normalizacao-ean.html', label: '← Ver gatilho no Fluxo 03 (Ingestão)' },
      roleInFlow:
        'Identifica os share_slugs das watchlists públicas que contêm a oferta atualizada e envia DEL para o Redis.',
      problemSolved:
        'Evita mostrar preços desatualizados por até 5 minutos após uma promoção relâmpago ser coletada.',
      whyUsed:
        'Invalidação por evento combina velocidade de cache com frescor quase em tempo real.',
      failureImpact:
        'Mesmo se o DEL falhar por instabilidade momentânea no Redis, o TTL de 5 minutos garante consistência eventual automática.',
      technicalDetails: [
        'Disparado em: <code>price.collected</code>, <code>POST/DELETE items</code> e <code>PATCH watchlist</code>.',
      ],
    },
    {
      id: 'redis-inv',
      title: 'Redis (DEL cache:public_list)',
      tech: 'Invalidação Instantânea',
      layer: 'error',
      layerLabel: 'Cache · Ramo C',
      icon: '🧹',
      sharedResource: 'Mesmo Redis · Cache',
      phase: 'Fase 2 · Consistência',
      phaseNumber: 2,
      status: 'planned',
      branches: ['invalidation'],
      x: 1280,
      y: 650,
      summary: 'Remove a chave antiga do Redis; o próximo visitante reconstrói o cache com o preço atualizado.',
      adrs: ['ADR-005'],
      repoPath: 'apps/api/app/Services/Cache/',
      concepts: ['cache-invalidation'],
      roleInFlow:
        'Executa DEL cache:public_list:{share_slug}, garantindo que a próxima leitura busque o preço novo no banco.',
      problemSolved:
        'Mantém o cache sincronizado com o estado real do PostgreSQL/TimescaleDB.',
      whyUsed:
        'DEL é O(1) e mais simples/seguro do que tentar atualizar JSON parcial em memória.',
      failureImpact:
        'TTL de 300s atua como rede de segurança.',
      technicalDetails: [
        '<code>DEL cache:public_list:setup-pc-lucas</code>.',
      ],
    },
  ],

  edges: [
    { id: 'p-e1', from: 'visitor', to: 'ingress-pub', fromSide: 'right', toSide: 'left', flowType: 'sync', protocol: 'HTTPS GET', phaseNumber: 1, status: 'planned', branches: ['cache_hit', 'cache_miss'], label: 'GET /s/{shareSlug}', description: 'Visitante abre URL compartilhada sem autenticação.', rationale: 'Acesso público livre para leitura de listas marcadas como is_public=true.', payload: `GET /api/v1/public/lists/setup-pc-lucas HTTP/1.1\nAccept: application/json` },
    { id: 'p-e2', from: 'ingress-pub', to: 'core-pub', fromSide: 'right', toSide: 'left', flowType: 'sync', protocol: 'HTTP Proxy', phaseNumber: 1, status: 'planned', branches: ['cache_hit', 'cache_miss'], label: 'Proxy /api/v1/public/*', description: 'Ingress encaminha requisição pública para o Laravel.', rationale: 'Mantém borda unificada com TLS.', payload: `Upstream: http://core-api:8000/api/v1/public/lists/setup-pc-lucas` },
    { id: 'p-e3', from: 'core-pub', to: 'redis-cache', fromSide: 'right', toSide: 'left', flowType: 'sync', protocol: 'Redis GET', phaseNumber: 1, status: 'planned', branches: ['cache_hit', 'cache_miss'], label: 'GET cache:public_list', description: 'Core API busca a chave no Redis antes de consultar o banco.', rationale: 'Padrão Cache-Aside reduz carga no PostgreSQL em até 99%.', payload: `GET cache:public_list:setup-pc-lucas` },
    { id: 'p-e4-hit', from: 'redis-cache', to: 'ui-hit', fromSide: 'right', toSide: 'left', flowType: 'response', protocol: 'Cache HIT (< 2ms)', phaseNumber: 1, status: 'planned', branches: ['cache_hit'], label: 'HIT → 200 OK (~2ms)', description: 'Chave encontrada! JSON devolvido diretamente da memória do Redis.', rationale: 'Zero queries SQL no banco de dados.', payload: `HTTP/1.1 200 OK\nX-Cache: HIT\n{ "name": "Setup PC", "items": [ ... ] }` },
    { id: 'p-e4-miss', from: 'redis-cache', to: 'pg-pub', fromSide: 'right', toSide: 'left', flowType: 'sync', protocol: 'Cache MISS → SQL', phaseNumber: 1, status: 'planned', branches: ['cache_miss'], label: 'MISS → Consulta SQL', description: 'Chave ausente no Redis: consulta PostgreSQL + TimescaleDB e grava o resultado com TTL 5m.', rationale: 'Lazy loading evita aquecer listas que ninguém está acessando.', payload: `SELECT w.*, sl.*, p.* FROM watchlists w ...\n-- Em seguida: SET cache:public_list:setup-pc-lucas '{...}' EX 300` },
    { id: 'p-e5-miss', from: 'pg-pub', to: 'ui-miss', fromSide: 'right', toSide: 'left', flowType: 'response', protocol: 'HTTP 200 OK', phaseNumber: 1, status: 'planned', branches: ['cache_miss'], label: '200 OK (Cache Quente)', description: 'Retorna os dados recém-montados e deixa o cache pronto para os próximos visitantes.', rationale: 'Próximos acessos serão atendidos em < 2ms pelo Ramo A.', payload: `HTTP/1.1 200 OK\nX-Cache: MISS\nCache-Control: public, max-age=60` },
    { id: 'p-e6-inv', from: 'core-consumer-inv', to: 'redis-inv', fromSide: 'right', toSide: 'left', flowType: 'error', protocol: 'Redis DEL', phaseNumber: 2, status: 'planned', branches: ['invalidation'], label: 'DEL cache:public_list:{slug}', description: 'Remove o cache imediatamente após novo preço ou alteração na watchlist.', rationale: 'Elimina dados obsoletos sem depender apenas da expiração do TTL.', payload: `DEL cache:public_list:setup-pc-lucas\n-> (integer) 1` },
  ],

  steps: [
    { nodeId: 'visitor', edgeId: 'p-e1', branches: ['cache_hit', 'cache_miss'], title: '1. Visitante abre /s/setup-pc-lucas', explanation: 'Qualquer pessoa com o link acessa a lista pública sem precisar de login.' },
    { nodeId: 'core-pub', highlightNodeId: 'ingress-pub', edgeId: 'p-e3', branches: ['cache_hit', 'cache_miss'], title: '2. Core API consulta Redis primeiro', explanation: 'Padrão Cache-Aside verifica cache:public_list:setup-pc-lucas antes de tocar no PostgreSQL.' },
    { nodeId: 'ui-hit', highlightNodeId: 'redis-cache', edgeId: 'p-e4-hit', branches: ['cache_hit'], title: '3A. Cache HIT — 200 OK em ~2ms!', explanation: 'JSON servido direto da memória do Redis com zero queries SQL.' },
    { nodeId: 'pg-pub', highlightNodeId: 'redis-cache', edgeId: 'p-e4-miss', branches: ['cache_miss'], title: '3B. Cache MISS — Consulta PostgreSQL + TimescaleDB', explanation: 'Monta produtos, menor preço e série temporal, e salva no Redis com TTL de 5 minutos.' },
    { nodeId: 'ui-miss', highlightNodeId: 'pg-pub', edgeId: 'p-e5-miss', branches: ['cache_miss'], title: '4B. Resposta entregue e cache aquecido', explanation: 'Os próximos visitantes nos próximos 5 minutos serão atendidos via Cache HIT.' },
    { nodeId: 'redis-inv', highlightNodeId: 'core-consumer-inv', edgeId: 'p-e6-inv', branches: ['invalidation'], title: '1C. Novo preço invalida o cache imediatamente', explanation: 'Core Consumer executa DEL cache:public_list:setup-pc-lucas para garantir dados frescos.' },
  ],

  simulations: [
    {
      id: 'sim-pub-hit', branch: 'cache_hit', title: '🚀 Cache HIT (< 2ms · 0 Queries SQL)',
      inputUrl: 'GET /api/v1/public/lists/setup-pc-lucas', traceId: '5511aa22bb33cc44dd55ee66ff778800',
      description: 'Lista já está quente no Redis. Veja a resposta voltar em 2ms sem tocar no PostgreSQL.',
      hops: [
        { fromNode: 'visitor', toNode: 'ingress-pub', edgeId: 'p-e1', packetLabel: 'GET /s/slug', title: '1. Visitante acessa link compartilhado', explanation: 'Chamada pública sem Bearer Token.', dataSnapshot: `GET /api/v1/public/lists/setup-pc-lucas`, monitors: [{ title: '🔴 Redis', badge: 'QUENTE', rows: [{ label: 'cache:public_list:setup-pc-lucas', text: 'Presente (TTL restante: 242s)' }] }, { title: '🗄️ PostgreSQL', badge: '0 queries', note: 'Intocado.' }] },
        { fromNode: 'ingress-pub', toNode: 'core-pub', edgeId: 'p-e2', packetLabel: 'Proxy', title: '2. Ingress encaminha para Core API', explanation: 'Roteamento público /api/v1/public/*.', dataSnapshot: `Upstream: core-api:8000`, monitors: [{ title: '🔴 Redis', badge: 'QUENTE', note: 'Pronto para servir em memória.' }] },
        { fromNode: 'core-pub', toNode: 'redis-cache', edgeId: 'p-e3', packetLabel: 'Redis GET', title: '3. Core API executa GET no Redis', explanation: 'Encontrado em 0.6ms!', dataSnapshot: `GET cache:public_list:setup-pc-lucas -> HIT (4.2 KB JSON)`, monitors: [{ title: '🔴 Redis', badge: 'HIT ✓', rows: [{ label: 'Latência', text: '0.6 ms', updated: true }] }, { title: '🗄️ PostgreSQL', badge: '0 queries ✓', note: 'Economia total de banco!' }] },
        { fromNode: 'redis-cache', toNode: 'ui-hit', edgeId: 'p-e4-hit', packetLabel: '200 HIT', title: '4. Lista pública renderizada em ~2ms', explanation: 'Visitante vê comparativo e gráficos instantaneamente.', dataSnapshot: `HTTP/1.1 200 OK\nX-Cache: HIT`, monitors: [{ title: '🌍 Visitante', badge: '2ms', preview: { tone: 'success', title: '🚀 Setup PC — Carregado em 2ms (HIT)', text: 'Zero queries no PostgreSQL!' } }] },
      ],
    },
    {
      id: 'sim-pub-miss', branch: 'cache_miss', title: '🗄️ Cache MISS + Aquecimento (TTL 5m)',
      inputUrl: 'GET /api/v1/public/lists/setup-pc-lucas (cache frio)', traceId: '6622bb33cc44dd55ee66ff7788990011',
      description: 'Primeira visita após expiração ou invalidação: busca no PostgreSQL + TimescaleDB e grava no Redis.',
      hops: [
        { fromNode: 'core-pub', toNode: 'redis-cache', edgeId: 'p-e3', packetLabel: 'Redis GET', title: '1. Chave não encontrada no Redis (MISS)', explanation: 'GET retorna nil — precisa montar o payload no banco.', dataSnapshot: `GET cache:public_list:setup-pc-lucas -> (nil) MISS`, monitors: [{ title: '🔴 Redis', badge: 'MISS', note: 'Chave ausente.' }] },
        { fromNode: 'redis-cache', toNode: 'pg-pub', edgeId: 'p-e4-miss', packetLabel: 'SQL + SET', title: '2. Consulta PostgreSQL + TimescaleDB e salva no Redis', explanation: 'Lê itens, preços atuais e price_daily_stats (32ms) e executa SET ... EX 300.', dataSnapshot: `SELECT ... FROM watchlists + price_daily_stats (32ms)\nSET cache:public_list:setup-pc-lucas "{...}" EX 300`, monitors: [{ title: '🗄️ PostgreSQL + TimescaleDB', badge: '32ms', rows: [{ label: 'Query', text: 'Lista + 6 produtos + séries 30d', updated: true }] }, { title: '🔴 Redis', badge: 'POPULADO ✓', rows: [{ label: 'TTL', text: '300s (5 minutos)', updated: true }] }] },
        { fromNode: 'pg-pub', toNode: 'ui-miss', edgeId: 'p-e5-miss', packetLabel: '200 MISS', title: '3. Visitante atendido e cache aquecido', explanation: 'Os próximos acessos cairão em Cache HIT (< 2ms).', dataSnapshot: `HTTP/1.1 200 OK\nX-Cache: MISS`, monitors: [{ title: '🌍 Visitante', badge: '35ms', preview: { tone: 'success', title: '✅ Setup PC carregado (cache aquecido!)', text: 'Próximos visitantes receberão em ~2ms.' } }] },
      ],
    },
    {
      id: 'sim-pub-inv', branch: 'invalidation', title: '🧹 Invalidação Orientada a Eventos',
      inputUrl: 'price.collected → PS5 caiu de R$ 3.599 para R$ 3.299', traceId: '7733cc44dd55ee66ff77889900112233',
      description: 'Veja o Core Consumer apagar a chave no Redis no instante em que o novo preço é salvo.',
      hops: [
        { fromNode: 'core-consumer-inv', toNode: 'redis-inv', edgeId: 'p-e6-inv', packetLabel: 'Redis DEL', title: '1. DEL cache:public_list:setup-pc-lucas', explanation: 'Novo preço gravado no Fluxo 03 dispara DEL imediato. Próxima visita já verá R$ 3.299,90!', dataSnapshot: `DEL cache:public_list:setup-pc-lucas -> 1`, monitors: [{ title: '🔴 Redis', badge: 'INVALIDADO ✓', preview: { tone: 'pending', title: '🧹 Cache antigo removido!', text: 'Próxima leitura buscará o novo preço (R$ 3.299,90) sem esperar o TTL de 5 min.' } }] },
      ],
    },
  ],
};
