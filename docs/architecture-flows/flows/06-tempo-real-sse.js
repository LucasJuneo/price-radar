/* ==========================================================================
   Fluxo 06 — Atualizações em Tempo Real (Go SSE Gateway + Redis Pub/Sub)
   - Ramo A: Handshake Seguro por Ticket Efêmero (TTL 30s + GETDEL)
   - Ramo B: Push em Tempo Real (Core Consumer → Redis Pub/Sub → SSE → React)
   - Ramo C: Ticket Inválido / Expirado (401 Unauthorized)
   ========================================================================== */

window.FLOW_DATA = {
  id: '06-tempo-real-sse',
  title: '06. Tempo Real (Go SSE Gateway)',
  subtitle: 'RF-15 / ADR-013 · Autenticação por ticket efêmero (GETDEL), Redis Pub/Sub e stream SSE mantendo PHP-FPM livre',
  allBranchesBanner:
    '<strong>2 fases + segurança</strong> — Parte A (Handshake com ticket de uso único 30s), Parte B (Push em tempo real via Redis Pub/Sub) e Rejeição 401. Use 🚀 Simular Requisição!',
  canvas: {
    width: 2480,
    height: 820,
  },

  zones: [
    {
      id: 'zone-sse-handshake',
      label: '🔐 Parte A · Handshake Seguro (Ticket Uso Único 30s)',
      sublabel: 'Evita expor Bearer Token na URL do EventSource',
      color: '#38bdf8',
      branches: ['handshake', 'invalid_ticket'],
      x: 15,
      y: 25,
      width: 2015,
      height: 300,
    },
    {
      id: 'zone-sse-push',
      label: '⚡ Parte B · Push em Tempo Real (Pub/Sub → Browser)',
      sublabel: 'PHP-FPM 100% livre de conexões abertas',
      color: '#14b8a6',
      branches: ['realtime_push'],
      x: 435,
      y: 425,
      width: 1610,
      height: 300,
    },
  ],

  branches: [
    {
      id: 'handshake',
      tag: 'Parte A · Conexão Segura',
      label: 'Handshake (Ticket 30s)',
      description:
        'React pede um ticket curto ao Laravel, que salva no Redis (TTL 30s). O Go SSE Gateway consome via GETDEL e abre stream text/event-stream.',
    },
    {
      id: 'realtime_push',
      tag: 'Parte B · Entrega Instantânea',
      label: 'Push em Tempo Real',
      description:
        'Core Consumer publica listing.updated ou alert.created no Redis Pub/Sub; o Go SSE Gateway empurra instantaneamente para o React.',
    },
    {
      id: 'invalid_ticket',
      tag: 'Segurança · Uso Único',
      label: 'Ticket Expirado (401)',
      description:
        'Se o ticket já passou de 30s ou já foi consumido por GETDEL, o Go SSE Gateway rejeita com 401 Unauthorized.',
    },
  ],

  nodes: [
    {
      id: 'react-auth',
      title: 'Web App (Solicita Ticket)',
      tech: 'React · POST /auth/sse-ticket',
      layer: 'client',
      layerLabel: 'Cliente · Parte A',
      icon: '🖥️',
      phase: 'Fase 2 · Tempo Real',
      phaseNumber: 2,
      status: 'planned',
      branches: ['handshake', 'invalid_ticket'],
      x: 40,
      y: 65,
      summary: 'Ao entrar no dashboard, pede um ticket efêmero usando o Bearer Token Sanctum normal.',
      adrs: ['ADR-011', 'ADR-013'],
      repoPath: 'apps/web/',
      concepts: ['sse-ticket', 'react-ts'],
      roleInFlow:
        'Chama POST /api/v1/auth/sse-ticket enviando Authorization: Bearer no header e, ao receber o ticket curto, abre new EventSource("/events/stream?ticket=...").',
      problemSolved:
        'Contorna a limitação nativa do EventSource (que não aceita header Authorization) sem vazar o Bearer Token definitivo na query string.',
      whyUsed:
        'Padrão seguro recomendado para autenticar streams SSE/WebSocket em arquiteturas com Bearer Token.',
      failureImpact:
        'Se a conexão SSE cair depois, o cliente simplesmente pede um novo ticket e reconecta automaticamente.',
      technicalDetails: [
        '1. <code>POST /api/v1/auth/sse-ticket</code> (Bearer no header).',
        '2. <code>new EventSource("/events/stream?ticket=" + ticket)</code>.',
      ],
    },
    {
      id: 'core-ticket',
      title: 'Core API (Emite Ticket)',
      tech: 'Laravel Sanctum · 32 bytes random',
      layer: 'core',
      layerLabel: 'Core Domain · Parte A',
      icon: '🎟️',
      phase: 'Fase 2 · Tempo Real',
      phaseNumber: 2,
      status: 'planned',
      branches: ['handshake', 'invalid_ticket'],
      x: 470,
      y: 65,
      summary: 'Valida o Bearer Token, gera um ticket aleatório curto e grava no Redis com TTL 30s.',
      adrs: ['ADR-013'],
      repoPath: 'apps/api/app/Http/Controllers/',
      concepts: ['sse-ticket', 'laravel-sanctum'],
      roleInFlow:
        'Autentica o usuário no Sanctum, gera um token efêmero de alta entropia, grava sse:ticket:{token} -> user_id (EX 30) no Redis e devolve o ticket ao navegador.',
      problemSolved:
        'Mantém toda a lógica de autenticação no Laravel sem precisar compartilhar segredos de sessão/banco com o Go SSE Gateway.',
      whyUsed:
        'Resposta rápida (< 5ms) que libera imediatamente o worker PHP-FPM.',
      failureImpact:
        'Se o Redis cair, o endpoint retorna 503 e o dashboard continua funcionando normalmente via REST (sem tempo real).',
      technicalDetails: [
        '<code>SET sse:ticket:{random_token} {user_id} EX 30</code>.',
      ],
    },
    {
      id: 'redis-ticket',
      title: 'Redis (Ticket Efêmero)',
      tech: 'sse:ticket:{token} · TTL 30s',
      layer: 'data',
      layerLabel: 'Redis · Parte A',
      icon: '🔑',
      sharedResource: 'Mesmo Redis',
      phase: 'Fase 2 · Tempo Real',
      phaseNumber: 2,
      status: 'planned',
      branches: ['handshake', 'invalid_ticket'],
      x: 900,
      y: 65,
      summary: 'Guarda o mapeamento temporário ticket → user_id por 30s até ser consumido via GETDEL.',
      adrs: ['ADR-005', 'ADR-013'],
      repoPath: 'apps/workers/cmd/sse-gateway/',
      concepts: ['sse-ticket'],
      roleInFlow:
        'Atua como ponte stateless de autenticação entre Laravel e Go: o ticket expira automaticamente em 30s e só pode ser lido 1 vez (GETDEL).',
      problemSolved:
        'Previne replay attacks caso a URL do stream apareça em logs de proxy.',
      whyUsed:
        'GETDEL é atômico no Redis (lê e apaga em 1 única operação).',
      failureImpact:
        'Sem o ticket no Redis, o Go SSE Gateway rejeita com 401 (fail-closed).',
      technicalDetails: [
        'Operação atômica: <code>GETDEL sse:ticket:{token}</code> → retorna <code>user_id</code> e apaga a chave.',
      ],
    },
    {
      id: 'ingress-sse',
      title: 'Ingress (Rota /events/*)',
      tech: 'NGINX / Traefik · No Buffering',
      layer: 'edge',
      layerLabel: 'Entrada · Stream',
      icon: '🛡️',
      phase: 'Fase 2/4 · Borda',
      phaseNumber: 2,
      status: 'planned',
      branches: ['handshake', 'invalid_ticket'],
      x: 1330,
      y: 65,
      summary: 'Roteia /events/* direto para o Go SSE Gateway com proxy_buffering off e timeouts longos.',
      adrs: ['ADR-008', 'ADR-013'],
      repoPath: 'infra/docker/ · price-radar-gitops',
      concepts: ['ingress', 'sse-gateway'],
      roleInFlow:
        'Direciona GET /events/stream?ticket=... para o Go SSE Gateway com buffering desativado para que cada evento SSE chegue imediatamente ao navegador.',
      problemSolved:
        'Sem proxy_buffering off, proxies HTTP seguram chunks SSE na memória e o usuário não vê atualizações em tempo real.',
      whyUsed:
        'Isola tráfego de conexões longas (/events/*) do tráfego REST curto (/api/*).',
      failureImpact:
        'Se o proxy reiniciar, o EventSource do navegador reconecta sozinho.',
      technicalDetails: [
        '<code>proxy_buffering off;</code> + <code>X-Accel-Buffering: no</code>.',
      ],
    },
    {
      id: 'go-sse',
      title: 'Go SSE Gateway (Handshake)',
      tech: 'Go · GETDEL + Heartbeat 25s',
      layer: 'go',
      layerLabel: 'Serviço Go · Parte A',
      icon: '📡',
      sharedResource: 'Mesmo Go SSE Gateway',
      phase: 'Fase 2 · Go Workers',
      phaseNumber: 2,
      status: 'planned',
      branches: ['handshake', 'invalid_ticket'],
      x: 1760,
      y: 65,
      summary: 'Consome o ticket (GETDEL), abre stream text/event-stream, assina Redis Pub/Sub e envia ping a cada 25s.',
      adrs: ['ADR-001', 'ADR-013'],
      repoPath: 'apps/workers/cmd/sse-gateway/',
      concepts: ['sse-gateway', 'sse-ticket', 'go-workers'],
      roleInFlow:
        'Valida e consome o ticket via GETDEL; se válido, devolve Content-Type: text/event-stream, assina pubsub:user:{user_id}:events no Redis e envia ": ping" a cada 25s para manter a conexão viva.',
      problemSolved:
        'Segura milhares de conexões abertas simultâneas com poucos MB de RAM usando goroutines, sem travar workers do PHP-FPM.',
      whyUsed:
        'Go foi escolhido justamente para workloads concorrentes de conexões longas.',
      failureImpact:
        'Se um pod do SSE Gateway reiniciar, o navegador reconecta automaticamente em outro pod saudável.',
      technicalDetails: [
        'Headers: <code>Content-Type: text/event-stream</code>, <code>Cache-Control: no-cache</code>.',
        'Heartbeat: <code>: ping\\n\\n</code> a cada 25 segundos.',
      ],
    },
    {
      id: 'sse-401',
      title: 'Rejeitado (401 Unauthorized)',
      tech: 'Ticket Expirado ou Reutilizado',
      layer: 'error',
      layerLabel: 'Segurança · Ramo C',
      icon: '🚫',
      phase: 'Fase 2 · Segurança',
      phaseNumber: 2,
      status: 'planned',
      branches: ['invalid_ticket'],
      x: 2195,
      y: 65,
      summary: 'GETDEL retornou nil: conexão recusada imediatamente sem abrir stream nem assinar Pub/Sub.',
      adrs: ['ADR-013'],
      repoPath: 'apps/workers/cmd/sse-gateway/',
      concepts: ['sse-ticket'],
      roleInFlow:
        'Bloqueia tentativas de reutilização de ticket ou links expirados há mais de 30 segundos.',
      problemSolved:
        'Impede acesso não autorizado ao stream privado de eventos de outro usuário.',
      whyUsed:
        'Segurança fail-closed com zero estado em disco.',
      failureImpact:
        'Se for um cliente legítimo cujo ticket expirou, basta pedir um novo ticket em /auth/sse-ticket.',
      technicalDetails: [
        'Status HTTP: <code>401 Unauthorized</code>.',
      ],
    },

    /* --- Parte B: Push em Tempo Real --- */
    {
      id: 'core-pub-event',
      title: 'Core Consumer (Publica Evento)',
      tech: 'Laravel · listing.updated / alert.created',
      layer: 'core',
      layerLabel: 'Produtor · Parte B',
      icon: '⚙️',
      phase: 'Fase 2 · Tempo Real',
      phaseNumber: 2,
      status: 'planned',
      branches: ['realtime_push'],
      x: 470,
      y: 465,
      summary: 'Após gravar novo preço (Fluxo 03) ou alerta (Fluxo 04), publica no canal Pub/Sub do usuário.',
      adrs: ['ADR-013'],
      repoPath: 'apps/api/app/Services/',
      concepts: ['redis-pubsub', 'laravel-sanctum'],
      linkToFlow: { href: '03-ingestao-normalizacao-ean.html', label: '← Ver origem no Fluxo 03 (Ingestão)' },
      roleInFlow:
        'Envia um JSON enxuto para o canal pubsub:user:{user_id}:events assim que o COMMIT no PostgreSQL confirma.',
      problemSolved:
        'Não precisa saber em qual pod/servidor o usuário está conectado — o Redis Pub/Sub faz o fan-out.',
      whyUsed:
        'Desacopla totalmente o backend PHP dos clientes conectados.',
      failureImpact:
        'Se o usuário estiver desconectado, a mensagem Pub/Sub é descartada sem erro — o dado já está persistido no PostgreSQL.',
      technicalDetails: [
        'Eventos: <code>listing.updated</code> e <code>alert.created</code>.',
      ],
    },
    {
      id: 'redis-pubsub',
      title: 'Redis Pub/Sub',
      tech: 'pubsub:user:{user_id}:events',
      layer: 'data',
      layerLabel: 'Mensageria · Parte B',
      icon: '📢',
      sharedResource: 'Mesmo Redis',
      phase: 'Fase 2 · Tempo Real',
      phaseNumber: 2,
      status: 'planned',
      branches: ['realtime_push'],
      x: 900,
      y: 465,
      summary: 'Encaminha instantaneamente a mensagem para todas as réplicas do Go SSE Gateway assinadas naquele usuário.',
      adrs: ['ADR-005', 'ADR-013'],
      repoPath: 'apps/workers/cmd/sse-gateway/',
      concepts: ['redis-pubsub'],
      roleInFlow:
        'Faz broadcast em sub-milissegundo para qualquer réplica do Go SSE Gateway que tenha abas abertas daquele user_id.',
      problemSolved:
        'Permite escalar horizontalmente várias réplicas do Go SSE Gateway (um usuário pode ter 2 abas em pods diferentes e ambas atualizam juntas!).',
      whyUsed:
        'Latência mínima e zero overhead de persistência para notificações efêmeras de UI.',
      failureImpact:
        'Não armazena fila offline (o histórico real está no PostgreSQL).',
      technicalDetails: [
        '<code>PUBLISH pubsub:user:7:events \'{"type":"listing.updated",...}\'</code>.',
      ],
    },
    {
      id: 'go-sse-push',
      title: 'Go SSE Gateway (Stream)',
      tech: 'Escreve evento SSE + Flush()',
      layer: 'go',
      layerLabel: 'Serviço Go · Parte B',
      icon: '🌊',
      sharedResource: 'Mesmo Go SSE Gateway',
      phase: 'Fase 2 · Go Workers',
      phaseNumber: 2,
      status: 'planned',
      branches: ['realtime_push'],
      x: 1330,
      y: 465,
      summary: 'Recebe do Pub/Sub e escreve event: listing.updated / alert.created direto na conexão HTTP aberta.',
      adrs: ['ADR-013'],
      repoPath: 'apps/workers/cmd/sse-gateway/',
      concepts: ['sse-gateway', 'redis-pubsub'],
      roleInFlow:
        'Formata a mensagem no padrão SSE (event: + data: + \\n\\n) e chama http.Flusher.Flush() para entrega imediata ao navegador.',
      problemSolved:
        'Entrega atualizações ao vivo sem polling HTTP repetitivo do frontend.',
      whyUsed:
        'Escalável para milhares de streams concorrentes com uso mínimo de CPU.',
      failureImpact:
        'Se a escrita falhar (aba fechada), encerra a goroutine e cancela a assinatura no Redis limpando memória.',
      technicalDetails: [
        'Formato: <code>event: listing.updated\\ndata: {...}\\n\\n</code>.',
      ],
    },
    {
      id: 'react-live',
      title: 'Web App (UI Atualizada ao Vivo)',
      tech: 'React · EventSource Listener',
      layer: 'response',
      layerLabel: 'Cliente · Resultado',
      icon: '✨',
      phase: 'Fase 2 · Tempo Real',
      phaseNumber: 2,
      status: 'planned',
      branches: ['realtime_push'],
      x: 1760,
      y: 465,
      summary: 'Card muda de pending → active com o preço novo e o sino de alerta acende sem recarregar a página!',
      adrs: ['ADR-013'],
      repoPath: 'apps/web/',
      concepts: ['sse-gateway', 'react-ts'],
      roleInFlow:
        'Escuta listing.updated e alert.created no EventSource e atualiza o estado React (cache de query/cards + contador do sino de notificações) instantaneamente.',
      problemSolved:
        'Fecha com chave de ouro o cadastro assíncrono (Fluxo 01): o card pending vira active sozinho diante dos olhos do usuário.',
      whyUsed:
        'API nativa EventSource já vem no navegador sem precisar instalar bibliotecas pesadas.',
      failureImpact:
        'Se a aba estava fechada, o estado atualizado é carregado normalmente via REST ao reabrir.',
      technicalDetails: [
        '<code>es.addEventListener("listing.updated", ...)</code>.',
        '<code>es.addEventListener("alert.created", ...)</code>.',
      ],
    },
  ],

  edges: [
    { id: 's-e1', from: 'react-auth', to: 'core-ticket', fromSide: 'right', toSide: 'left', flowType: 'sync', protocol: 'POST /auth/sse-ticket', phaseNumber: 2, status: 'planned', branches: ['handshake', 'invalid_ticket'], label: 'POST /auth/sse-ticket', description: 'Envia Bearer Token Sanctum no header para pedir um ticket curto de conexão SSE.', rationale: 'Nunca trafega Bearer Token definitivo na URL do EventSource.', payload: `POST /api/v1/auth/sse-ticket HTTP/1.1\nAuthorization: Bearer 1|eyJ0eXAiOiJKV1QiLC...` },
    { id: 's-e2', from: 'core-ticket', to: 'redis-ticket', fromSide: 'right', toSide: 'left', flowType: 'sync', protocol: 'Redis SET EX 30', phaseNumber: 2, status: 'planned', branches: ['handshake', 'invalid_ticket'], label: 'SET ticket (30s)', description: 'Salva sse:ticket:{token} -> user_id com expiração de 30 segundos.', rationale: 'Janela curta reduz risco de exposição.', payload: `SET sse:ticket:tk_9f8a7b6c 7 EX 30 -> OK\nResposta ao React: { "ticket": "tk_9f8a7b6c", "expires_in": 30 }` },
    { id: 's-e3', from: 'redis-ticket', to: 'ingress-sse', fromSide: 'right', toSide: 'left', flowType: 'realtime', protocol: 'EventSource GET', phaseNumber: 2, status: 'planned', branches: ['handshake', 'invalid_ticket'], label: 'GET /events/stream?ticket=', description: 'React abre EventSource passando apenas o ticket efêmero na query string.', rationale: 'Compatível com a API padrão EventSource dos navegadores.', payload: `GET /events/stream?ticket=tk_9f8a7b6c HTTP/1.1\nAccept: text/event-stream` },
    { id: 's-e4', from: 'ingress-sse', to: 'go-sse', fromSide: 'right', toSide: 'left', flowType: 'realtime', protocol: 'GETDEL + Stream', phaseNumber: 2, status: 'planned', branches: ['handshake', 'invalid_ticket'], label: 'GETDEL + Abre Stream', description: 'Go SSE Gateway valida/apaga o ticket atomicamente no Redis e mantém a conexão aberta com heartbeat 25s.', rationale: 'Garante uso único e mantém o PHP-FPM fora de conexões longas.', payload: `GETDEL sse:ticket:tk_9f8a7b6c -> "7" (user_id=7)\nSUBSCRIBE pubsub:user:7:events\nHTTP/1.1 200 OK · Content-Type: text/event-stream` },
    { id: 's-e4-err', from: 'go-sse', to: 'sse-401', fromSide: 'right', toSide: 'left', flowType: 'error', protocol: 'HTTP 401', phaseNumber: 2, status: 'planned', branches: ['invalid_ticket'], label: 'GETDEL nil → 401', description: 'Ticket já consumido ou expirado após 30s é rejeitado imediatamente.', rationale: 'Proteção contra replay de URLs de stream.', payload: `GETDEL sse:ticket:tk_expirado -> (nil)\nHTTP/1.1 401 Unauthorized` },
    { id: 's-e5', from: 'core-pub-event', to: 'redis-pubsub', fromSide: 'right', toSide: 'left', flowType: 'realtime', protocol: 'Redis PUBLISH', phaseNumber: 2, status: 'planned', branches: ['realtime_push'], label: 'PUBLISH user:7:events', description: 'Laravel publica atualização de oferta ou alerta no canal Pub/Sub do usuário.', rationale: 'Fan-out instantâneo para todas as réplicas do Go SSE Gateway.', payload: `PUBLISH pubsub:user:7:events '{"type":"listing.updated","store_listing_id":42,"status":"active","price_cents":329990}'` },
    { id: 's-e6', from: 'redis-pubsub', to: 'go-sse-push', fromSide: 'right', toSide: 'left', flowType: 'realtime', protocol: 'Pub/Sub Push', phaseNumber: 2, status: 'planned', branches: ['realtime_push'], label: 'Sub Delivery (< 1ms)', description: 'Redis entrega a mensagem para o pod Go que segura a conexão do usuário 7.', rationale: 'Sem polling no banco nem no Redis.', payload: `Channel: pubsub:user:7:events\nPayload: {"type":"listing.updated",...}` },
    { id: 's-e7', from: 'go-sse-push', to: 'react-live', fromSide: 'right', toSide: 'left', flowType: 'response', protocol: 'text/event-stream', phaseNumber: 2, status: 'planned', branches: ['realtime_push'], label: 'SSE Flush → UI', description: 'Go escreve o chunk SSE e dá Flush(); o React atualiza o card e o badge imediatamente.', rationale: 'Tempo real fluido sem WebSocket complexo.', payload: `event: listing.updated\ndata: {"store_listing_id":42,"status":"active","price_cents":329990}\n\n` },
  ],

  steps: [
    { nodeId: 'core-ticket', highlightNodeId: 'react-auth', edgeId: 's-e1', branches: ['handshake'], title: '1A. React pede ticket curto com Bearer Token', explanation: 'POST /api/v1/auth/sse-ticket autenticado via Sanctum.' },
    { nodeId: 'redis-ticket', highlightNodeId: 'core-ticket', edgeId: 's-e2', branches: ['handshake'], title: '2A. Ticket salvo no Redis com TTL 30s', explanation: 'sse:ticket:tk_9f8a7b6c -> user_id 7.' },
    { nodeId: 'go-sse', highlightNodeId: 'ingress-sse', edgeId: 's-e4', branches: ['handshake'], title: '3A. Go SSE Gateway consome via GETDEL e abre stream', explanation: 'Ticket apagado no ato (uso único), stream text/event-stream aberto e canal pubsub:user:7:events assinado.' },
    { nodeId: 'redis-pubsub', highlightNodeId: 'core-pub-event', edgeId: 's-e5', branches: ['realtime_push'], title: '1B. Core Consumer publica listing.updated no Pub/Sub', explanation: 'Assim que o preço é gravado no banco, Laravel envia PUBLISH para o canal do usuário.' },
    { nodeId: 'go-sse-push', highlightNodeId: 'redis-pubsub', edgeId: 's-e6', branches: ['realtime_push'], title: '2B. Go SSE Gateway recebe em < 1ms', explanation: 'A réplica conectada ao usuário 7 recebe o payload instantaneamente.' },
    { nodeId: 'react-live', highlightNodeId: 'go-sse-push', edgeId: 's-e7', branches: ['realtime_push'], title: '3B. Card muda de pending → active sem F5!', explanation: 'EventSource no React atualiza o preço e acende o badge de alerta ao vivo.' },
    { nodeId: 'sse-401', highlightNodeId: 'go-sse', edgeId: 's-e4-err', branches: ['invalid_ticket'], title: '1C. Ticket reutilizado/expirado → 401 Unauthorized', explanation: 'GETDEL retorna nil e o gateway recusa a conexão.' },
  ],

  simulations: [
    {
      id: 'sim-sse-hand', branch: 'handshake', title: '🔐 Handshake Seguro (Ticket TTL 30s + GETDEL)',
      inputUrl: 'POST /auth/sse-ticket → GET /events/stream?ticket=tk_9f8a7b6c', traceId: '66aa11bb22cc33dd44ee55ff66778899',
      description: 'Veja como o React abre o stream SSE com segurança sem nunca expor o Bearer Token definitivo na URL.',
      hops: [
        { fromNode: 'react-auth', toNode: 'core-ticket', edgeId: 's-e1', packetLabel: 'POST Ticket', title: '1. React solicita ticket com Bearer no header', explanation: 'Sanctum valida o usuário #7.', dataSnapshot: `POST /api/v1/auth/sse-ticket\nAuthorization: Bearer 1|eyJ0eXAi...`, monitors: [{ title: '🔑 Redis (Tickets)', badge: 'Vazio', note: 'Nenhum ticket emitido ainda.' }] },
        { fromNode: 'core-ticket', toNode: 'redis-ticket', edgeId: 's-e2', packetLabel: 'SET EX 30', title: '2. Laravel grava ticket efêmero no Redis (30s)', explanation: 'Ticket tk_9f8a7b6c mapeado para user_id=7.', dataSnapshot: `SET sse:ticket:tk_9f8a7b6c "7" EX 30 -> OK`, monitors: [{ title: '🔑 Redis (Tickets)', badge: 'TTL 30s', rows: [{ label: 'sse:ticket:tk_9f8a7b6c', text: 'user_id = 7 (expira em 30s)', updated: true }] }] },
        { fromNode: 'redis-ticket', toNode: 'ingress-sse', edgeId: 's-e3', packetLabel: 'EventSource', title: '3. React abre EventSource via /events/stream', explanation: 'Ingress encaminha com proxy_buffering off.', dataSnapshot: `GET /events/stream?ticket=tk_9f8a7b6c\nAccept: text/event-stream`, monitors: [{ title: '📡 Conexão SSE', badge: 'Conectando...', note: 'Aguardando validação GETDEL no Go.' }] },
        { fromNode: 'ingress-sse', toNode: 'go-sse', edgeId: 's-e4', packetLabel: 'GETDEL ✓', title: '4. GETDEL consome ticket e abre Stream SSE!', explanation: 'Ticket apagado atomicamente, canal pubsub:user:7:events assinado e heartbeat 25s iniciado.', dataSnapshot: `GETDEL sse:ticket:tk_9f8a7b6c -> "7" (apagado!)\nSUBSCRIBE pubsub:user:7:events\nHTTP/1.1 200 OK`, monitors: [{ title: '🔑 Redis (Tickets)', badge: 'Consumido ✓', note: 'Chave apagada — não pode ser reutilizada.' }, { title: '📡 Conexão SSE', badge: 'ABERTA 🟢', preview: { tone: 'success', title: '🟢 Stream SSE conectado (user #7)', text: 'PHP-FPM 100% livre · Go segurando conexão + ping 25s.' } }] },
      ],
    },
    {
      id: 'sim-sse-push', branch: 'realtime_push', title: '⚡ Push ao Vivo (pending → active + Alerta)',
      inputUrl: 'PUBLISH pubsub:user:7:events → listing.updated', traceId: '4bf92f3577b34da6a3ce929d0e0e4736',
      description: 'Acompanhe o preço R$ 3.299,90 saindo do Core Consumer até atualizar o card na tela do usuário em tempo real.',
      hops: [
        { fromNode: 'core-pub-event', toNode: 'redis-pubsub', edgeId: 's-e5', packetLabel: 'PUBLISH', title: '1. Core Consumer publica no canal do usuário #7', explanation: 'Logo após gravar o preço no TimescaleDB, Laravel publica no Redis Pub/Sub.', dataSnapshot: `PUBLISH pubsub:user:7:events '{"type":"listing.updated","status":"active","price_cents":329990}'`, monitors: [{ title: '📢 Redis Pub/Sub', badge: '1 assinante', note: 'go-sse-gateway-pod-1 ouvindo user:7.' }] },
        { fromNode: 'redis-pubsub', toNode: 'go-sse-push', edgeId: 's-e6', packetLabel: 'Sub Push', title: '2. Go SSE Gateway recebe em < 1ms', explanation: 'Goroutine do usuário #7 recebe a mensagem e formata o frame SSE.', dataSnapshot: `event: listing.updated\ndata: {"store_listing_id":42,"status":"active","price_cents":329990}`, monitors: [{ title: '📡 Go SSE Gateway', badge: 'Flush()', note: 'Empurrando chunk pela conexão HTTP aberta.' }] },
        { fromNode: 'go-sse-push', toNode: 'react-live', edgeId: 's-e7', packetLabel: 'SSE Frame', title: '3. React atualiza card sem recarregar a página!', explanation: 'O card "PS5 Digital Sala" sai de ⏳ Coletando para ✅ R$ 3.299,90 instantaneamente!', dataSnapshot: `EventSource.on("listing.updated") -> setState(active, R$ 3.299,90)`, monitors: [{ title: '🖥️ Tela do Usuário', badge: 'Ao Vivo ✨', preview: { tone: 'success', title: '✅ PS5 Digital Sala — R$ 3.299,90 (MegaStore)', text: 'Atualizado automaticamente de pending → active via SSE!' } }] },
      ],
    },
    {
      id: 'sim-sse-401', branch: 'invalid_ticket', title: '🚫 Ticket Reutilizado / Expirado (401)',
      inputUrl: 'GET /events/stream?ticket=tk_9f8a7b6c (2ª tentativa)', traceId: '00998877665544332211ffeeddccbbaa',
      description: 'Alguém tenta reutilizar um ticket que já foi consumido pelo GETDEL. Veja o bloqueio 401.',
      hops: [
        { fromNode: 'go-sse', toNode: 'sse-401', edgeId: 's-e4-err', packetLabel: '401 Recusado', title: '1. GETDEL retorna nil → 401 Unauthorized', explanation: 'Como o ticket é de uso único e TTL 30s, a segunda tentativa falha imediatamente.', dataSnapshot: `GETDEL sse:ticket:tk_9f8a7b6c -> (nil)\nHTTP/1.1 401 Unauthorized`, monitors: [{ title: '🛡️ Segurança SSE', badge: '401', preview: { tone: 'error', title: '🚫 Conexão recusada (401)', text: 'Ticket já usado ou expirado — stream não aberto.' } }] },
      ],
    },
  ],
};
