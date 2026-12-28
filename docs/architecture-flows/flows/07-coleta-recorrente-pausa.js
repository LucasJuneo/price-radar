/* ==========================================================================
   Fluxo 07 — Coleta Recorrente & Pausa Automática (Ciclo de Vida)
   - Ramo A: Coleta Recorrente (Scheduler/CronJob → Índice Parcial → Outbox → q.collector.scheduled)
   - Ramo B: Pausa Automática (Último seguidor remove item → status=paused, preserva histórico)
   ========================================================================== */

window.FLOW_DATA = {
  id: '07-coleta-recorrente-pausa',
  title: '07. Coleta Recorrente & Pausa Automática',
  subtitle: 'RF-09 / RF-10 / ADR-010 · Índice parcial active, fila scheduled separada e pausa automática sem perder histórico',
  allBranchesBanner:
    '<strong>Ciclo de vida sob demanda</strong> — Em cima: coletas periódicas só de ofertas ativas. Em baixo: pausa automática quando o último usuário para de acompanhar. Use 🚀 Simular Requisição!',
  canvas: {
    width: 2150,
    height: 820,
  },

  zones: [
    {
      id: 'zone-sched',
      label: '⏱️ Ramo A · Coleta Recorrente (Apenas Ofertas Ativas)',
      sublabel: 'Padrão 6h em produção · 2 min em dev · Fila de prioridade normal',
      color: '#38bdf8',
      branches: ['scheduled_run'],
      x: 15,
      y: 25,
      width: 2015,
      height: 300,
    },
    {
      id: 'zone-pause',
      label: '💤 Ramo B · Pausa Automática (Economia de Recursos)',
      sublabel: 'Para de coletar sem apagar 1 único ponto do histórico TimescaleDB',
      color: '#f59e0b',
      branches: ['auto_pause'],
      x: 15,
      y: 425,
      width: 1185,
      height: 300,
    },
  ],

  branches: [
    {
      id: 'scheduled_run',
      tag: 'Ramo A · Coleta Recorrente',
      label: 'Agendamento (CronJob)',
      description:
        'Scheduler consulta ofertas active com next_check_at vencido usando índice parcial, agenda via Outbox e publica em q.collector.scheduled.',
    },
    {
      id: 'auto_pause',
      tag: 'Ramo B · Economia de Recursos',
      label: 'Pausa Automática',
      description:
        'Quando o último usuário remove uma oferta de todas as listas, ela muda para paused (sai do índice parcial active), preservando o histórico.',
    },
  ],

  nodes: [
    {
      id: 'scheduler',
      title: 'Scheduler / K8s CronJob',
      tech: 'Laravel Schedule → CronJob K8s',
      layer: 'core',
      layerLabel: 'Agendador · Ramo A',
      icon: '⏱️',
      phase: 'Fase 1/4 · Agendamento',
      phaseNumber: 1,
      status: 'planned',
      branches: ['scheduled_run'],
      x: 40,
      y: 65,
      summary: 'Dispara periodicamente o comando que seleciona ofertas ativas prontas para nova checagem.',
      adrs: ['ADR-010'],
      repoPath: 'apps/api/app/Console/Commands/',
      concepts: ['k8s-cronjob'],
      roleInFlow:
        'Acorda a cada minuto para buscar lotes de store_listings vencidas (next_check_at <= NOW()) e enfileirá-las sem bloquear a API HTTP.',
      problemSolved:
        'Mantém o agendamento centralizado no dono do banco (Laravel) e facilmente observável/escalável via CronJob no Kubernetes.',
      whyUsed:
        'Evita espalhar timers ou polling de banco dentro dos serviços stateless em Go.',
      failureImpact:
        'Se uma execução do CronJob atrasar 1 minuto, a próxima execução captura automaticamente todas as ofertas com next_check_at vencido.',
      technicalDetails: [
        'Em dev: <code>check_interval_minutes = 2</code>. Em prod: <code>360</code> (6h).',
      ],
    },
    {
      id: 'pg-due',
      title: 'PostgreSQL (Índice Parcial)',
      tech: 'WHERE status = active + Outbox',
      layer: 'data',
      layerLabel: 'Persistência · Ramo A',
      icon: '🗄️',
      sharedResource: 'Mesmo Banco · PostgreSQL',
      phase: 'Fase 1 · Fundação',
      phaseNumber: 1,
      status: 'planned',
      branches: ['scheduled_run'],
      x: 470,
      y: 65,
      summary: 'Usa índice parcial WHERE status=active para achar ofertas vencidas, avança next_check_at e grava Outbox.',
      adrs: ['ADR-005', 'ADR-012'],
      repoPath: 'apps/api/database/migrations/',
      concepts: ['partial-index', 'outbox-pattern'],
      roleInFlow:
        'Seleciona ofertas elegíveis em sub-milissegundo usando o índice parcial (ignorando ofertas paused), avança next_check_at para evitar duplo agendamento e grava price.check.scheduled em outbox_events.',
      problemSolved:
        'Mesmo com milhares de ofertas pausadas acumuladas ao longo dos anos, a query do Scheduler continua minúscula e instantânea.',
      whyUsed:
        'Índice parcial + Outbox na mesma transação garante que cada oferta só seja enfileirada 1 vez por ciclo.',
      failureImpact:
        'Se a transação falhar, next_check_at não avança e a oferta é pega no minuto seguinte.',
      technicalDetails: [
        'Índice: <code>CREATE INDEX idx_due ON store_listings (next_check_at) WHERE status = \'active\'</code>.',
      ],
    },
    {
      id: 'outbox-sched',
      title: 'Outbox Relay Worker',
      tech: 'Laravel · SKIP LOCKED',
      layer: 'core',
      layerLabel: 'Core Domain · Ramo A',
      icon: '🔁',
      phase: 'Fase 2 · Assincronismo',
      phaseNumber: 2,
      status: 'planned',
      branches: ['scheduled_run'],
      x: 900,
      y: 65,
      summary: 'Publica os lotes de price.check.scheduled no RabbitMQ com segurança.',
      adrs: ['ADR-012'],
      repoPath: 'apps/api/app/Console/Commands/',
      concepts: ['outbox-pattern', 'skip-locked'],
      roleInFlow:
        'Despacha os eventos agendados da tabela outbox_events para o Topic Exchange priceradar.events.',
      problemSolved:
        'Garante entrega confiável mesmo se o broker reiniciar durante uma janela de pico.',
      whyUsed:
        'Reaproveita o mesmo worker Outbox já usado nos Fluxos 01 e 04.',
      failureImpact:
        'Eventos aguardam seguros em outbox_events até o worker retornar.',
      technicalDetails: [
        'Routing Key: <code>price.check.scheduled</code>.',
      ],
    },
    {
      id: 'rmq-sched',
      title: 'RabbitMQ (q.collector.scheduled)',
      tech: 'Fila Recorrente · KEDA > 20',
      layer: 'queue',
      layerLabel: 'Mensageria · Ramo A',
      icon: '🐇',
      phase: 'Fase 2 · Assincronismo',
      phaseNumber: 2,
      status: 'planned',
      branches: ['scheduled_run'],
      x: 1330,
      y: 65,
      summary: 'Fila separada da q.collector.immediate para nunca atrasar novos cadastros de usuários.',
      adrs: ['ADR-005', 'ADR-008'],
      repoPath: 'infra/docker/rabbitmq/',
      concepts: ['rabbitmq'],
      roleInFlow:
        'Armazena as coletas periódicas em lote. Quando a fila ultrapassa 20 mensagens, o KEDA escala réplicas do Go Collector automaticamente.',
      problemSolved:
        'Isola tráfego em lote (scheduled) do tráfego interativo (immediate).',
      whyUsed:
        'Controle fino de SLA entre cadastro de usuário e manutenção periódica.',
      failureImpact:
        'Mensagens duráveis aguardam em disco.',
      technicalDetails: [
        'Fila: <code>q.collector.scheduled</code> (KEDA threshold = 20).',
      ],
    },
    {
      id: 'collector-sched',
      title: 'Go Collector Worker (→ Fluxo 02)',
      tech: 'Consome q.collector.scheduled',
      layer: 'go',
      layerLabel: 'Handoff · Fluxo 02',
      icon: '⚡',
      phase: 'Fase 2 · Go Workers',
      phaseNumber: 2,
      status: 'planned',
      branches: ['scheduled_run'],
      x: 1760,
      y: 65,
      summary: 'Executa a coleta recorrente com Lock/Rate Limit e Circuit Breaker (continua no Fluxo 02).',
      adrs: ['ADR-001', 'ADR-002'],
      repoPath: 'apps/workers/cmd/collector/',
      concepts: ['go-workers'],
      linkToFlow: { href: '02-coleta-precos.html', label: 'Continuar no Fluxo 02 — Coleta de Preços →' },
      roleInFlow:
        'Consome a fila scheduled e segue exatamente o mesmo pipeline resiliente de adapters e Circuit Breaker do Fluxo 02.',
      problemSolved:
        'Mantém o histórico de preços atualizado continuamente sem esforço manual.',
      whyUsed:
        'Reaproveitamento total do mesmo binário stateless em Go.',
      failureImpact:
        'Falhas seguem para Retry TTL e DLQ (Fluxo 08).',
      technicalDetails: [
        'Prioriza <code>q.collector.immediate</code> antes de drenar <code>q.collector.scheduled</code>.',
      ],
    },

    /* --- Ramo B: Pausa Automática --- */
    {
      id: 'user-del',
      title: 'Usuário Remove Item da Lista',
      tech: 'DELETE /watchlists/{id}/items/{itemId}',
      layer: 'client',
      layerLabel: 'Cliente · Ramo B',
      icon: '🗑️',
      phase: 'Fase 1 · Fundação',
      phaseNumber: 1,
      status: 'planned',
      branches: ['auto_pause'],
      x: 40,
      y: 465,
      summary: 'Usuário remove uma oferta que não deseja mais acompanhar em sua watchlist.',
      adrs: ['ADR-009', 'ADR-010'],
      repoPath: 'apps/web/',
      concepts: ['react-ts'],
      roleInFlow:
        'Envia DELETE autenticado removendo apenas o vínculo daquela watchlist (nunca apaga o catálogo global diretamente).',
      problemSolved:
        'Permite que cada usuário gerencie suas listas sem afetar outros seguidores da mesma oferta.',
      whyUsed:
        'Separação entre catálogo global (store_listings) e listas privadas (watchlist_items).',
      failureImpact:
        'Se a rede falhar, o item permanece na lista até o usuário tentar novamente.',
      technicalDetails: [
        'Endpoint: <code>DELETE /api/v1/watchlists/{id}/items/{itemId}</code>.',
      ],
    },
    {
      id: 'core-check-followers',
      title: 'Core API (Checa Seguidores)',
      tech: 'COUNT(watchlist_items) == 0?',
      layer: 'core',
      layerLabel: 'Core Domain · Ramo B',
      icon: '🔍',
      phase: 'Fase 1 · Fundação',
      phaseNumber: 1,
      status: 'planned',
      branches: ['auto_pause'],
      x: 470,
      y: 465,
      summary: 'Remove o vínculo e verifica se ainda resta algum outro usuário acompanhando aquela oferta.',
      adrs: ['ADR-010'],
      repoPath: 'apps/api/app/Services/',
      concepts: ['laravel-sanctum', 'global-deduplication'],
      roleInFlow:
        'Na mesma transação do DELETE em watchlist_items, verifica EXISTS (SELECT 1 FROM watchlist_items WHERE store_listing_id = :id). Se for o último seguidor, pausa a oferta.',
      problemSolved:
        'Evita desperdiçar CPU, rede e cota de rate-limit coletando produtos que ninguém mais quer ver.',
      whyUsed:
        'Regra de negócio simples e atômica garantida dentro da Core API.',
      failureImpact:
        'Se outros usuários ainda seguirem a oferta, ela permanece active normalmente.',
      technicalDetails: [
        '<code>0 seguidores restantes</code> → muda status para <code>paused</code>.',
      ],
    },
    {
      id: 'pg-pause',
      title: 'Oferta Pausada (Histórico Intacto)',
      tech: 'status = paused · Sai do Índice Parcial',
      layer: 'response',
      layerLabel: 'Persistência · Ramo B',
      icon: '💤',
      sharedResource: 'Mesmo Banco · PostgreSQL',
      phase: 'Fase 1 · Fundação',
      phaseNumber: 1,
      status: 'planned',
      branches: ['auto_pause'],
      x: 900,
      y: 465,
      summary: 'status vira paused (sai automaticamente do índice active), mas todo o histórico no TimescaleDB fica salvo!',
      adrs: ['ADR-009', 'ADR-010'],
      repoPath: 'apps/api/database/migrations/',
      concepts: ['partial-index', 'timescaledb'],
      linkToFlow: { href: '01-cadastro-produto-link.html', label: 'Ver reativação automática no Fluxo 01 →' },
      roleInFlow:
        'Atualiza store_listings.status = "paused". O Scheduler para de coletar imediatamente, mas todos os price_snapshots no TimescaleDB são preservados — se alguém cadastrar esse link no futuro (Fluxo 01), ela volta para active com histórico completo!',
      problemSolved:
        'Economiza 100% das coletas de itens abandonados sem jogar fora dados históricos valiosos.',
      whyUsed:
        'Combina economia operacional com memória histórica instantânea.',
      failureImpact:
        'Nenhum dado de série temporal é perdido.',
      technicalDetails: [
        '<code>UPDATE store_listings SET status = \'paused\' WHERE id = 42</code>.',
        'Sai automaticamente do índice <code>WHERE status = \'active\'</code>.',
      ],
    },
  ],

  edges: [
    { id: 'sc-e1', from: 'scheduler', to: 'pg-due', fromSide: 'right', toSide: 'left', flowType: 'sync', protocol: 'SQL Partial Index', phaseNumber: 1, status: 'planned', branches: ['scheduled_run'], label: 'Busca active vencidas', description: 'Seleciona store_listings com status=active e next_check_at <= NOW() usando o índice parcial.', rationale: 'Query ultrarrápida ignorando todas as ofertas pausadas.', payload: `SELECT id, store_id, external_id, canonical_url\nFROM store_listings\nWHERE status = 'active' AND next_check_at <= NOW()\nLIMIT 100;` },
    { id: 'sc-e2', from: 'pg-due', to: 'outbox-sched', fromSide: 'right', toSide: 'left', flowType: 'async', protocol: 'Outbox Polling', phaseNumber: 2, status: 'planned', branches: ['scheduled_run'], label: 'SKIP LOCKED', description: 'Outbox Relay lê os eventos price.check.scheduled gravados pelo Scheduler.', rationale: 'Consistência transacional entre avanço de next_check_at e publicação na fila.', payload: `SELECT * FROM outbox_events WHERE status = 'pending' FOR UPDATE SKIP LOCKED LIMIT 50;` },
    { id: 'sc-e3', from: 'outbox-sched', to: 'rmq-sched', fromSide: 'right', toSide: 'left', flowType: 'async', protocol: 'AMQP Publish', phaseNumber: 2, status: 'planned', branches: ['scheduled_run'], label: 'price.check.scheduled', description: 'Publica no Topic Exchange direcionando para a fila de prioridade normal q.collector.scheduled.', rationale: 'Nunca compete com q.collector.immediate de novos cadastros.', payload: `Routing Key: price.check.scheduled\nQueue: q.collector.scheduled` },
    { id: 'sc-e4', from: 'rmq-sched', to: 'collector-sched', fromSide: 'right', toSide: 'left', flowType: 'async', protocol: 'AMQP Consumer', phaseNumber: 2, status: 'planned', branches: ['scheduled_run'], label: 'q.collector.scheduled', description: 'Go Collector consome e segue para o pipeline completo de coleta (Fluxo 02).', rationale: 'Mesmo worker resiliente atende coletas imediatas e agendadas.', payload: `Queue: q.collector.scheduled -> Go Collector (Fluxo 02)` },
    { id: 'sc-e5', from: 'user-del', to: 'core-check-followers', fromSide: 'right', toSide: 'left', flowType: 'sync', protocol: 'HTTP DELETE', phaseNumber: 1, status: 'planned', branches: ['auto_pause'], label: 'DELETE /items/{itemId}', description: 'Remove o vínculo da watchlist do usuário e checa se restaram outros seguidores.', rationale: 'Mantém privacidade por usuário e controle global de demanda.', payload: `DELETE /api/v1/watchlists/12/items/89 HTTP/1.1` },
    { id: 'sc-e6', from: 'core-check-followers', to: 'pg-pause', fromSide: 'right', toSide: 'left', flowType: 'response', protocol: 'SQL UPDATE paused', phaseNumber: 1, status: 'planned', branches: ['auto_pause'], label: '0 seguidores → paused', description: 'Marca store_listing como paused mantendo 100% dos price_snapshots no TimescaleDB.', rationale: 'Zero coletas desperdiçadas e reativação instantânea no futuro.', payload: `UPDATE store_listings SET status = 'paused' WHERE id = 42;\n-- price_snapshots preservados integralmente!` },
  ],

  steps: [
    { nodeId: 'pg-due', highlightNodeId: 'scheduler', edgeId: 'sc-e1', branches: ['scheduled_run'], title: '1A. Scheduler consulta índice parcial active', explanation: 'Seleciona apenas ofertas ativas com next_check_at vencido, avança o próximo horário e grava Outbox.' },
    { nodeId: 'rmq-sched', highlightNodeId: 'outbox-sched', edgeId: 'sc-e3', branches: ['scheduled_run'], title: '2A. Outbox Relay publica em q.collector.scheduled', explanation: 'Coletas periódicas vão para fila separada da prioritária.' },
    { nodeId: 'collector-sched', highlightNodeId: 'rmq-sched', edgeId: 'sc-e4', branches: ['scheduled_run'], title: '3A. Go Collector consome (Handoff → Fluxo 02)', explanation: 'Worker em Go executa a coleta com lock, rate-limit e Circuit Breaker.' },
    { nodeId: 'core-check-followers', highlightNodeId: 'user-del', edgeId: 'sc-e5', branches: ['auto_pause'], title: '1B. Último seguidor remove oferta da watchlist', explanation: 'Core API deleta o watchlist_item e verifica que 0 seguidores restam.' },
    { nodeId: 'pg-pause', highlightNodeId: 'core-check-followers', edgeId: 'sc-e6', branches: ['auto_pause'], title: '2B. Oferta vira paused — histórico intacto!', explanation: 'Sai do índice parcial active e para de ser coletada, mas mantém toda a série temporal salva.' },
  ],

  simulations: [
    {
      id: 'sim-sched-run', branch: 'scheduled_run', title: '⏱️ Ciclo Recorrente (Índice Parcial → Fila)',
      inputUrl: 'CronJob (a cada 1 min) → 12 ofertas active vencidas', traceId: '77112233445566778899aabbccddeeff',
      description: 'Veja o Scheduler usando o índice parcial WHERE status=active para agendar apenas ofertas com seguidores ativos.',
      hops: [
        { fromNode: 'scheduler', toNode: 'pg-due', edgeId: 'sc-e1', packetLabel: 'Index Scan', title: '1. CronJob consulta índice parcial active', explanation: 'De 500 ofertas no banco, 380 estão paused e são ignoradas instantaneamente; 12 estão vencidas.', dataSnapshot: `SELECT id FROM store_listings WHERE status='active' AND next_check_at <= NOW();\n-- Index Scan (idx_due): 12 ofertas encontradas em 1.1ms!`, monitors: [{ title: '🗄️ PostgreSQL (Índice Parcial)', badge: '12 vencidas', rows: [{ label: 'Ativas vencidas', text: '12 ofertas → next_check_at += 6h', updated: true }, { label: 'Pausadas (ignoradas)', text: '380 ofertas fora do índice' }] }] },
        { fromNode: 'pg-due', toNode: 'outbox-sched', edgeId: 'sc-e2', packetLabel: 'Outbox x12', title: '2. Outbox Relay captura lote de 12 eventos', explanation: 'FOR UPDATE SKIP LOCKED lê os 12 eventos price.check.scheduled.', dataSnapshot: `outbox_events: 12 registros price.check.scheduled -> LOCKED`, monitors: [{ title: '🔁 Outbox Relay', badge: '12 eventos', note: 'Publicando no Topic Exchange.' }] },
        { fromNode: 'outbox-sched', toNode: 'rmq-sched', edgeId: 'sc-e3', packetLabel: 'scheduled', title: '3. Publicado em q.collector.scheduled', explanation: 'Fila recorrente recebe 12 jobs sem atrasar q.collector.immediate.', dataSnapshot: `Queue q.collector.scheduled: 0 -> 12`, monitors: [{ title: '🐇 RabbitMQ', badge: 'scheduled: 12', note: 'q.collector.immediate continua livre (0ms espera).' }] },
        { fromNode: 'rmq-sched', toNode: 'collector-sched', edgeId: 'sc-e4', packetLabel: '→ Fluxo 02', title: '4. Go Collector inicia coleta recorrente', explanation: 'Goroutines drenam os 12 jobs seguindo o Fluxo 02.', dataSnapshot: `Go Collector consumindo q.collector.scheduled...`, monitors: [{ title: '⚡ Go Collector', badge: 'Em execução', preview: { tone: 'success', title: '✅ Ciclo agendado com sucesso', text: 'Apenas ofertas com seguidores ativos foram coletadas.' } }] },
      ],
    },
    {
      id: 'sim-sched-pause', branch: 'auto_pause', title: '💤 Pausa Automática (Último Seguidor)',
      inputUrl: 'DELETE /api/v1/watchlists/12/items/89 (listing #42)', traceId: '88223344556677889900aabbccddeeff',
      description: 'O último usuário remove o PS5 da sua lista. Veja o sistema pausar as coletas mantendo o histórico salvo.',
      hops: [
        { fromNode: 'user-del', toNode: 'core-check-followers', edgeId: 'sc-e5', packetLabel: 'DELETE item', title: '1. Último usuário remove o item da watchlist', explanation: 'Core API deleta watchlist_items #89 e checa seguidores restantes de listing #42.', dataSnapshot: `DELETE FROM watchlist_items WHERE id = 89;\nSELECT COUNT(*) FROM watchlist_items WHERE store_listing_id = 42; -- Resultado: 0`, monitors: [{ title: '👥 Seguidores (#42)', badge: '0 restantes', rows: [{ label: 'watchlist_items', text: 'Nenhum usuário acompanhando listing #42', updated: true }] }] },
        { fromNode: 'core-check-followers', toNode: 'pg-pause', edgeId: 'sc-e6', packetLabel: 'status=paused', title: '2. Oferta #42 muda para paused (histórico salvo!)', explanation: 'Sai imediatamente do índice parcial active (Scheduler nunca mais coleta), mas os 90 dias de histórico no TimescaleDB continuam intactos.', dataSnapshot: `UPDATE store_listings SET status = 'paused' WHERE id = 42;\n-- price_snapshots: 360 pontos preservados!`, monitors: [{ title: '🗄️ PostgreSQL + TimescaleDB', badge: 'PAUSED 💤', preview: { tone: 'pending', title: '💤 Coletas pausadas automaticamente', text: 'Zero desperdício de recursos · Histórico 100% preservado para reativação futura.' } }] },
      ],
    },
  ],
};
