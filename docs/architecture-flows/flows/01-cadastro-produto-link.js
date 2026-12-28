/* ==========================================================================
   Fluxo 01 — Cadastro de Produto por Link (3 Caminhos Simultâneos)
   - Ramo A: Oferta Inédita (Assíncrono + Outbox + RabbitMQ + 202 Accepted)
   - Ramo B: Oferta Já Existente (Deduplicação Global + TimescaleDB + 200 OK)
   - Ramo C: Validação & Falhas (400 / 422 Anti-SSRF / 500)

   Para atualizar o progresso no código, altere `status` em cada bloco/conexão:
   'planned' | 'in_progress' | 'implemented'
   ========================================================================== */

window.FLOW_DATA = {
  id: '01-cadastro-produto-link',
  title: '01. Cadastro de Produto por Link',
  subtitle: 'RF-06 · 3 caminhos simultâneos: Oferta Inédita (Outbox), Deduplicação Global e Erros (4xx/5xx)',
  canvas: {
    width: 2820,
    height: 960,
  },

  zones: [
    {
      id: 'zone-async-bg',
      label: '⚡ Background Assíncrono',
      sublabel: 'Usuário já recebeu 202 Accepted (não espera esta etapa)',
      color: '#a855f7',
      branches: ['new_listing'],
      x: 1665,
      y: 285,
      width: 1120,
      height: 295,
    },
  ],

  branches: [
    {
      id: 'new_listing',
      tag: 'Ramo A · Assíncrono + Outbox',
      label: 'Oferta Inédita',
      description:
        'URL nunca monitorada: PostgreSQL grava store_listing (pending) + outbox_event na mesma TX, responde 202 Accepted e o pipeline assíncrono em background publica na fila prioritária.',
    },
    {
      id: 'deduplicated',
      tag: 'Ramo B · Deduplicação Global',
      label: 'Deduplicada',
      description:
        'Oferta já existe por (store_id, external_id): vincula à watchlist, consulta histórico no TimescaleDB e devolve 200 OK imediato sem acionar fila.',
    },
    {
      id: 'error_path',
      tag: 'Ramo C · Validação & Falhas',
      label: 'Erros (4xx / 5xx)',
      description:
        'Link malformado (400), loja fora da allowlist anti-SSRF (422) ou erro inesperado (500): bloqueado na Core API com feedback claro no cliente.',
    },
  ],

  nodes: [
    /* --- Entrada Comum --- */
    {
      id: 'web-in',
      title: 'Web App (Envio do Link)',
      tech: 'React + TypeScript',
      layer: 'client',
      layerLabel: 'Cliente · Entrada',
      icon: '🖥️',
      phase: 'Fase 1 · Fundação',
      phaseNumber: 1,
      status: 'planned',
      x: 30,
      y: 360,
      summary: 'Usuário cola o link da loja e escolhe a watchlist; envia POST com Bearer Token.',
      adrs: ['ADR-001', 'ADR-011'],
      repoPath: 'apps/web/',
      concepts: ['react-ts'],
      roleInFlow:
        'Ponto de partida: coleta a URL informada pelo usuário e o ID da watchlist selecionada, e dispara POST /api/v1/watchlists/{id}/items autenticado via Sanctum.',
      problemSolved:
        'Padroniza o envio do link com validação básica de formulário antes de acionar o backend e mantém o token stateless no header Authorization.',
      whyUsed:
        'React + TypeScript permite tipar os 3 possíveis desfechos (202 Accepted, 200 OK e erros 4xx/5xx) com segurança em tempo de compilação.',
      failureImpact:
        'Se o usuário perder internet antes da requisição sair, o formulário mantém a URL preenchida e permite tentar novamente sem criar estado inconsistente no servidor.',
      technicalDetails: [
        'Header: <code>Authorization: Bearer &lt;sanctum_token&gt;</code>.',
        'Body JSON: <code>{ "url": "...", "custom_label": "..." }</code>.',
      ],
    },
    {
      id: 'ingress',
      title: 'Ingress / Reverse Proxy',
      tech: 'NGINX / Traefik',
      layer: 'edge',
      layerLabel: 'Entrada',
      icon: '🛡️',
      phase: 'Fase 1/4 · Borda',
      phaseNumber: 1,
      status: 'planned',
      x: 470,
      y: 360,
      summary: 'Terminação TLS, roteamento de /api/* para a Core API e isolamento da borda.',
      adrs: ['ADR-008'],
      repoPath: 'infra/docker/ · price-radar-gitops',
      concepts: ['ingress'],
      roleInFlow:
        'Recebe a chamada HTTPS do navegador e encaminha tudo que começa com /api/* para a Core API em Laravel, mantendo /events/* separado para o Go SSE Gateway.',
      problemSolved:
        'Centraliza HTTPS/TLS e protege os containers internos contra exposição direta.',
      whyUsed:
        'Padrão de produção em Docker e Kubernetes (Ingress / Gateway API), preservando headers de rastreamento como traceparent.',
      failureImpact:
        'Se o Ingress cair ou a Core API estiver inacessível atrás dele, o proxy responde 502/503 imediatamente sem acumular requisições presas no cliente.',
      technicalDetails: [
        'Roteia <code>/api/*</code> → Core API (Laravel).',
        'Preserva/inicia cabeçalho W3C <code>traceparent</code>.',
      ],
    },
    {
      id: 'core-api',
      title: 'Core API (Validação & Decisão)',
      tech: 'PHP 8.4 / Laravel + Sanctum',
      layer: 'core',
      layerLabel: 'Core Domain',
      icon: '⚙️',
      phase: 'Fase 1 · Fundação',
      phaseNumber: 1,
      status: 'planned',
      x: 840,
      y: 360,
      summary: 'Valida allowlist anti-SSRF, canonicaliza URL, extrai external_id e decide entre os 3 caminhos.',
      adrs: ['ADR-001', 'ADR-003', 'ADR-010', 'ADR-011'],
      repoPath: 'apps/api/',
      concepts: ['laravel-sanctum', 'anti-ssrf', 'url-canonicalization'],
      conceptNotes: {
        'anti-ssrf': 'Se o domínio não estiver na tabela stores, interrompe imediatamente e segue para o Ramo C (Erro 422).',
        'url-canonicalization': 'Remove ?utm_*, ?ref= e extrai external_id antes de checar se a oferta já existe no banco.',
      },
      roleInFlow:
        'Nó central de decisão: autentica o usuário, valida o domínio contra SSRF, limpa parâmetros de rastreio da URL, extrai o external_id e verifica no banco se (store_id, external_id) já existe — ramificando o fluxo em Oferta Inédita, Deduplicada ou Erro.',
      problemSolved:
        'Impede ataques SSRF, elimina links duplicados por parâmetros de campanha e centraliza todas as regras de domínio em um único dono do banco.',
      whyUsed:
        'Laravel acelera regras de validação, autenticação stateless (Sanctum) e controle transacional no PostgreSQL (ADR-010).',
      failureImpact:
        'Se a Core API cair no meio do processamento antes do COMMIT no banco, nenhuma linha é gravada e o cliente recebe 500/502 podendo reenviar o link com segurança.',
      technicalDetails: [
        '1. Domínio inválido ou URL quebrada → <strong>Ramo C (400 / 422)</strong>.',
        '2. Par <code>(store_id, external_id)</code> encontrado → <strong>Ramo B (Deduplicada)</strong>.',
        '3. Par inédito → <strong>Ramo A (Inédita + Outbox)</strong>.',
      ],
    },

    /* --- Ramo A: Oferta Inédita (Assíncrono) --- */
    {
      id: 'pg-new',
      title: 'PostgreSQL (Relacional + Outbox)',
      tech: 'Transação ACID · Sem TimescaleDB',
      layer: 'data',
      layerLabel: 'Persistência · Ramo A',
      icon: '🗄️',
      sharedResource: 'Mesmo Banco · PostgreSQL',
      phase: 'Fase 1 · Fundação',
      phaseNumber: 1,
      status: 'planned',
      branches: ['new_listing'],
      x: 1270,
      y: 35,
      summary: 'Transação ACID grava store_listing (pending), watchlist_item e outbox_event juntos.',
      adrs: ['ADR-005', 'ADR-010', 'ADR-012'],
      repoPath: 'apps/api/database/migrations/',
      concepts: ['postgresql', 'outbox-pattern'],
      conceptNotes: {
        postgresql: 'Neste ramo atua apenas o PostgreSQL relacional (o TimescaleDB não entra ainda porque não há nenhum preço coletado).',
        'outbox-pattern': 'Gravar outbox_events na MESMA transação SQL da oferta impede perder o evento se o RabbitMQ estiver fora do ar.',
      },
      roleInFlow:
        'Executa uma única transação ACID inserindo 3 registros de uma vez: a oferta em store_listings (status=pending), o vínculo em watchlist_items e o evento pendente em outbox_events.',
      problemSolved:
        'Elimina o problema de Dual Write (gravar no banco e falhar ao publicar no RabbitMQ) e garante consistência mesmo sob falhas parciais.',
      whyUsed:
        'PostgreSQL garante atomicidade ACID e suporta índice UNIQUE (store_id, external_id) contra cadastros concorrentes duplicados.',
      failureImpact:
        'Se o PostgreSQL cair durante a escrita, a transação sofre ROLLBACK total (nem oferta nem evento Outbox são gravados) e a Core API devolve HTTP 500 — zero dados órfãos.',
      technicalDetails: [
        '<code>store_listings</code>: nasce com <code>status = \'pending\'</code>.',
        '<code>watchlist_items</code>: vincula a oferta à lista do usuário.',
        '<code>outbox_events</code>: registra <code>price.check.immediate</code> + <code>traceparent</code>.',
      ],
    },
    {
      id: 'ui-202',
      title: 'Cliente: Card Pending (202)',
      tech: 'UI React · Estado Assíncrono',
      layer: 'response',
      layerLabel: 'Cliente · Retorno A',
      icon: '⏳',
      phase: 'Fase 1 · Fundação',
      phaseNumber: 1,
      status: 'planned',
      branches: ['new_listing'],
      x: 1700,
      y: 25,
      summary: 'Exibe card em estado "Coletando preço..." (pending) e aguarda push SSE em tempo real.',
      adrs: ['ADR-010', 'ADR-013'],
      repoPath: 'apps/web/',
      concepts: ['http-202', 'react-ts'],
      conceptNotes: {
        'http-202': 'Avisa ao navegador que o cadastro deu certo, mas a primeira coleta está acontecendo em segundo plano.',
      },
      roleInFlow:
        'Mostra imediatamente o novo item na watchlist do usuário com um skeleton/badge "Coletando..." sem travar a interface. Assim que o Go Collector terminar (Fluxo 02), o SSE (Fluxo 06) atualiza esse card para active.',
      problemSolved:
        'UX rápida e responsiva mesmo quando a loja externa demora segundos para responder ou precisa de retry.',
      whyUsed:
        'Deixa explícito para o usuário que o pedido foi salvo com segurança e está sendo processado.',
      failureImpact:
        'Se o usuário fechar a aba logo após receber 202, a coleta continua normalmente em background; ao voltar depois, o produto já estará ativo com o preço coletado.',
      technicalDetails: [
        'Status HTTP: <code>202 Accepted</code>.',
        'Renderiza card com <code>status: "pending"</code> e <code>deduplicated: false</code>.',
      ],
    },
    {
      id: 'outbox-relay',
      title: 'Outbox Relay Worker',
      tech: 'Laravel Worker (SKIP LOCKED)',
      layer: 'core',
      layerLabel: 'Core Domain · Background',
      icon: '🔁',
      phase: 'Fase 2 · Assincronismo',
      phaseNumber: 2,
      status: 'planned',
      branches: ['new_listing'],
      x: 1700,
      y: 325,
      summary: 'Lê outbox_events pendentes com SKIP LOCKED e publica no RabbitMQ com segurança.',
      adrs: ['ADR-012'],
      repoPath: 'apps/api/app/Console/Commands/',
      concepts: ['outbox-pattern', 'skip-locked'],
      conceptNotes: {
        'outbox-pattern': 'É a "segunda metade" do Outbox: tira os eventos da tabela local e garante a entrega no RabbitMQ.',
        'skip-locked': 'Permite rodar várias réplicas do Relay em paralelo sem publicar o mesmo evento duas vezes.',
      },
      roleInFlow:
        'Lê lotes de eventos pending da tabela outbox_events, publica cada um no RabbitMQ com Publisher Confirms mantendo o traceparent original e marca status = published.',
      problemSolved:
        'Desacopla a disponibilidade do RabbitMQ do cadastro HTTP: se o broker cair temporariamente, os eventos aguardam seguros no Postgres e são entregues na volta.',
      whyUsed:
        'Simples de operar, sem precisar de infraestrutura extra de CDC (como Debezium) nesta etapa, mantendo garantia at-least-once.',
      failureImpact:
        'Se o Outbox Relay cair, os cadastros HTTP continuam funcionando 100%! Os eventos ficam acumulados com segurança em outbox_events e são despachados assim que o worker reiniciar.',
      technicalDetails: [
        '<code>SELECT ... FROM outbox_events WHERE status = \'pending\' FOR UPDATE SKIP LOCKED LIMIT 50</code>.',
        'Propaga <code>event_id (UUIDv7)</code> e <code>traceparent</code> nos headers AMQP.',
      ],
    },
    {
      id: 'rabbitmq',
      title: 'RabbitMQ',
      tech: 'Exchange priceradar.events',
      layer: 'queue',
      layerLabel: 'Mensageria · Background',
      icon: '🐇',
      phase: 'Fase 2 · Assincronismo',
      phaseNumber: 2,
      status: 'planned',
      branches: ['new_listing'],
      x: 2110,
      y: 325,
      summary: 'Roteia price.check.immediate para a fila prioritária q.collector.immediate.',
      adrs: ['ADR-005', 'ADR-010', 'ADR-012'],
      repoPath: 'infra/docker/rabbitmq/',
      concepts: ['rabbitmq'],
      roleInFlow:
        'Recebe o evento no Topic Exchange priceradar.events e roteia para a fila dedicada de alta prioridade q.collector.immediate.',
      problemSolved:
        'Impede que o cadastro de um usuário em tempo real fique preso atrás de milhares de coletas agendadas (q.collector.scheduled).',
      whyUsed:
        'Roteamento flexível por routing key, filas duráveis, suporte a retry TTL/DLQ e métrica nativa para KEDA.',
      failureImpact:
        'Se o RabbitMQ cair, o cadastro na API NÃO falha! O Outbox Relay mantém os eventos como pending no PostgreSQL e tenta republicar até o broker voltar.',
      technicalDetails: [
        'Exchange: <code>priceradar.events</code> (topic, durável).',
        'Routing Key: <code>price.check.immediate</code> → <code>q.collector.immediate</code>.',
      ],
    },
    {
      id: 'collector-next',
      title: 'Go Collector Worker',
      tech: 'Go (Handoff → Fluxo 02)',
      layer: 'go',
      layerLabel: 'Handoff · Go',
      icon: '⚡',
      phase: 'Fase 2 · Go Workers',
      phaseNumber: 2,
      status: 'planned',
      branches: ['new_listing'],
      x: 2510,
      y: 325,
      summary: 'Consome q.collector.immediate imediatamente para fazer a primeira coleta do produto.',
      adrs: ['ADR-001', 'ADR-002', 'ADR-010'],
      repoPath: 'apps/workers/cmd/collector/',
      concepts: ['go-workers'],
      linkToFlow: { href: '02-coleta-precos.html', label: 'Continuar no Fluxo 02 — Coleta de Preços →' },
      roleInFlow:
        'Continuação direta para o Fluxo 02 (Coleta de Preços): consome a mensagem prioritária, checa lock/rate-limit no Redis e busca preço, título e EAN via StoreAdapter.',
      problemSolved:
        'Mantém o PHP-FPM livre de chamadas HTTP externas lentas, aproveitando goroutines leves em Go.',
      whyUsed:
        'Baixíssimo consumo de RAM, imagens enxutas e escala horizontal rápida via KEDA.',
      failureImpact:
        'Se o Go Collector cair ou demorar, a mensagem permanece durável na fila q.collector.immediate (e o KEDA pode subir novas réplicas automaticamente).',
      technicalDetails: [
        '100% stateless (não acessa PostgreSQL diretamente).',
        'Publica <code>price.collected</code> ao concluir.',
      ],
    },

    /* --- Ramo B: Oferta Já Existente (Deduplicação) --- */
    {
      id: 'pg-dedup',
      title: 'PostgreSQL + TimescaleDB',
      tech: 'Vínculo + Histórico Existente',
      layer: 'data',
      layerLabel: 'Persistência · Ramo B',
      icon: '📊',
      sharedResource: 'Mesmo Banco · PostgreSQL',
      phase: 'Fase 1 · Fundação',
      phaseNumber: 1,
      status: 'planned',
      branches: ['deduplicated'],
      x: 1270,
      y: 360,
      summary: 'Vincula watchlist_item à oferta existente, reativa se paused e lê histórico no TimescaleDB.',
      adrs: ['ADR-003', 'ADR-005', 'ADR-009'],
      repoPath: 'apps/api/database/migrations/',
      concepts: ['postgresql', 'timescaledb', 'global-deduplication'],
      conceptNotes: {
        timescaledb: 'AQUI o TimescaleDB entra em ação: como a oferta já tem coletas anteriores, lemos os snapshots/estatísticas da hypertable price_snapshots para devolver o histórico na hora!',
        'global-deduplication': 'Não cria nova store_listing nem insere em outbox_events — economiza fila e requisições na loja.',
      },
      roleInFlow:
        'Reaproveita a store_listing já existente encontrada por (store_id, external_id): insere apenas o vínculo em watchlist_items, muda status de paused → active se necessário e consulta o preço atual + histórico no TimescaleDB.',
      problemSolved:
        'Evita duplicar coletas e armazenamento quando vários usuários acompanham o mesmo produto, entregando histórico acumulado desde o primeiro segundo.',
      whyUsed:
        'Combina consistência relacional do PostgreSQL com consultas temporais rápidas da hypertable do TimescaleDB no mesmo banco.',
      failureImpact:
        'Se o banco cair aqui, a transação de vínculo sofre rollback e o cliente recebe HTTP 500; o histórico já salvo de outros usuários permanece intacto.',
      technicalDetails: [
        'Zero linhas criadas em <code>outbox_events</code> (não passa pelo RabbitMQ).',
        'Se <code>status == \'paused\'</code>, reativa para <code>active</code>.',
        'Lê histórico prévio em <code>price_snapshots</code> (TimescaleDB).',
      ],
    },
    {
      id: 'ui-200',
      title: 'Cliente: Histórico Imediato (200)',
      tech: 'UI React · Ativo na Hora',
      layer: 'response',
      layerLabel: 'Cliente · Retorno B',
      icon: '✅',
      phase: 'Fase 1 · Fundação',
      phaseNumber: 1,
      status: 'planned',
      branches: ['deduplicated'],
      x: 1700,
      y: 650,
      summary: 'Renderiza card já ativo com preço atual, disponibilidade e gráfico histórico imediato.',
      adrs: ['ADR-003', 'ADR-009'],
      repoPath: 'apps/web/',
      concepts: ['global-deduplication', 'react-ts'],
      roleInFlow:
        'Recebe 200 OK com os dados completos da oferta já monitorada e exibe imediatamente o card ativo com preço atual e acesso ao gráfico histórico, sem precisar esperar fila ou SSE.',
      problemSolved:
        'Entrega experiência instantânea para o usuário quando o produto já era acompanhado no catálogo global.',
      whyUsed:
        'HTTP 200 OK sinaliza que o recurso já está pronto e completo no payload de resposta.',
      failureImpact:
        'Se a conexão do navegador cair após o COMMIT, o item já está vinculado à watchlist e aparece normalmente quando o usuário recarregar a página.',
      technicalDetails: [
        'Status HTTP: <code>200 OK</code>.',
        'Payload traz <code>deduplicated: true</code> e <code>current_price_cents</code>.',
      ],
    },

    /* --- Ramo C: Erros & Validação --- */
    {
      id: 'ui-error',
      title: 'Cliente: Erro (400 / 422 / 500)',
      tech: 'UI React · Tratamento de Falha',
      layer: 'error',
      layerLabel: 'Cliente · Retorno C',
      icon: '⚠️',
      phase: 'Fase 1 · Fundação',
      phaseNumber: 1,
      status: 'planned',
      branches: ['error_path'],
      x: 1270,
      y: 675,
      summary: 'Exibe alerta claro (URL inválida, loja não suportada anti-SSRF ou falha interna) sem gravar lixo.',
      adrs: ['ADR-011'],
      repoPath: 'apps/web/',
      concepts: ['anti-ssrf', 'react-ts'],
      conceptNotes: {
        'anti-ssrf': 'Links de domínios desconhecidos ou IPs internos recebem HTTP 422 com mensagem amigável listando as lojas suportadas.',
      },
      roleInFlow:
        'Interpreta o código de erro retornado pela Core API e exibe feedback acionável no formulário/toast sem adicionar nenhum item quebrado à watchlist.',
      problemSolved:
        'Evita frustração silenciosa do usuário e garante que falhas de validação ou indisponibilidade do banco sejam comunicadas com transparência.',
      whyUsed:
        'Separar visualmente erros 4xx (erro do cliente/domínio) de 5xx (falha interna) facilita o diagnóstico e o tratamento na interface.',
      failureImpact:
        'Este bloco já é o próprio tratamento de falha: nenhum dado inválido chega ao banco nem entra na fila RabbitMQ.',
      technicalDetails: [
        '<code>400 Bad Request</code>: JSON/URL malformados.',
        '<code>422 Unprocessable Entity</code>: loja fora da allowlist anti-SSRF ou item já está nessa watchlist.',
        '<code>500 Internal Server Error</code>: erro inesperado / rollback automático da transação.',
      ],
    },
  ],

  edges: [
    {
      id: 'e1',
      from: 'web-in',
      to: 'ingress',
      fromSide: 'right',
      toSide: 'left',
      flowType: 'sync',
      protocol: 'HTTPS / REST',
      phaseNumber: 1,
      status: 'planned',
      label: 'POST /watchlists/{id}/items',
      description: 'O navegador envia a URL do produto colada pelo usuário e o token Bearer Sanctum.',
      rationale: 'Requisição REST documentada em OpenAPI 3.1, com autenticação stateless.',
      payload: `POST /api/v1/watchlists/12/items HTTP/1.1
Authorization: Bearer 1|eyJ0eXAiOiJKV1QiLC...
Content-Type: application/json

{
  "url": "https://megastore.mock/products/ps5-slim-1tb?utm_source=insta&ref=123",
  "custom_label": "PS5 Digital Sala"
}`,
    },
    {
      id: 'e2',
      from: 'ingress',
      to: 'core-api',
      fromSide: 'right',
      toSide: 'left',
      flowType: 'sync',
      protocol: 'HTTP Proxy',
      phaseNumber: 1,
      status: 'planned',
      label: 'Proxy /api/*',
      description: 'O Ingress termina TLS e roteia a requisição para o serviço interno da Core API.',
      rationale: 'Isola containers internos da borda pública e separa /api/* de /events/* (SSE).',
      payload: `Upstream: http://core-api:8000/api/v1/watchlists/12/items
X-Forwarded-Proto: https
traceparent: 00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01`,
    },
    {
      id: 'e3-new',
      from: 'core-api',
      to: 'pg-new',
      fromSide: 'right',
      toSide: 'left',
      flowType: 'sync',
      protocol: 'SQL Transaction',
      phaseNumber: 1,
      status: 'planned',
      branches: ['new_listing'],
      label: 'Inédita · TX + Outbox',
      labelOffsetY: -14,
      description: 'Par (store_id, external_id) não existe: grava store_listing (pending), watchlist_item e outbox_event na mesma TX ACID.',
      rationale: 'Elimina Dual Write garantindo que o evento de fila só exista se a oferta for commitada no banco.',
      payload: `BEGIN;
INSERT INTO store_listings (store_id, external_id, canonical_url, status)
  VALUES (1, 'ps5-slim-1tb', 'http://mock-marketplace:8080/stores/megastore/products/ps5-slim-1tb', 'pending');
INSERT INTO watchlist_items (watchlist_id, store_listing_id, custom_label)
  VALUES (12, 42, 'PS5 Digital Sala');
INSERT INTO outbox_events (event_id, routing_key, payload, headers, status)
  VALUES ('0194b1a0-7c4d-7e01-9f33-001122334455', 'price.check.immediate', '{...}', '{"traceparent":"..."}', 'pending');
COMMIT;`,
    },
    {
      id: 'e3-dedup',
      from: 'core-api',
      to: 'pg-dedup',
      fromSide: 'right',
      toSide: 'left',
      flowType: 'sync',
      protocol: 'SQL + TimescaleDB',
      phaseNumber: 1,
      status: 'planned',
      branches: ['deduplicated'],
      label: 'Já Existe · Deduplicar',
      description: 'Encontra store_listing existente, cria vínculo em watchlist_items (reativa se paused) e consulta histórico no TimescaleDB.',
      rationale: 'Reaproveita histórico e evita coletas duplicadas na loja externa.',
      payload: `BEGIN;
SELECT id, status, current_price_cents
  FROM store_listings
  WHERE store_id = 1 AND external_id = 'ps5-slim-1tb';
-- Encontrado: id = 42
UPDATE store_listings SET status = 'active' WHERE id = 42 AND status = 'paused';
INSERT INTO watchlist_items (watchlist_id, store_listing_id, custom_label)
  VALUES (12, 42, 'PS5 Digital Sala');
COMMIT;`,
    },
    {
      id: 'e3-err',
      from: 'core-api',
      to: 'ui-error',
      fromSide: 'right',
      toSide: 'left',
      flowType: 'error',
      protocol: 'HTTP 4xx / 5xx',
      phaseNumber: 1,
      status: 'planned',
      branches: ['error_path'],
      label: '400 / 422 / 500 (Erro)',
      labelOffsetY: 14,
      description: 'Rejeita URLs fora da allowlist anti-SSRF (422), payloads inválidos (400) ou falhas inesperadas (500).',
      rationale: 'Falhar rápido na camada de validação protege o banco e os workers contra dados inválidos ou ataques SSRF.',
      payload: `HTTP/1.1 422 Unprocessable Entity
Content-Type: application/json

{
  "error": "unsupported_store_domain",
  "message": "O domínio informado não pertence a uma loja suportada.",
  "supported_stores": ["megastore.mock", "techapi.mock", "bargain.mock"]
}`,
    },
    {
      id: 'e4-202',
      from: 'pg-new',
      to: 'ui-202',
      fromSide: 'right',
      toSide: 'left',
      flowType: 'response',
      protocol: 'HTTP 202 Accepted',
      phaseNumber: 1,
      status: 'planned',
      branches: ['new_listing'],
      label: '202 Accepted (pending)',
      description: 'Logo após o COMMIT da transação, a Core API devolve 202 Accepted para o cliente exibir o card como pending.',
      rationale: 'O usuário não espera o scraping da loja externa; a atualização real chega depois via SSE.',
      payload: `HTTP/1.1 202 Accepted
Content-Type: application/json

{
  "watchlist_item_id": 89,
  "store_listing_id": 42,
  "status": "pending",
  "deduplicated": false
}`,
    },
    {
      id: 'e5-outbox',
      from: 'pg-new',
      to: 'outbox-relay',
      fromSide: 'right',
      toSide: 'left',
      flowType: 'async',
      protocol: 'Outbox Polling',
      phaseNumber: 2,
      status: 'planned',
      branches: ['new_listing'],
      label: 'SKIP LOCKED',
      labelOffsetY: 12,
      description: 'Em paralelo ao retorno HTTP, o Outbox Relay captura o evento pendente no Postgres sem travar outros workers.',
      rationale: 'FOR UPDATE SKIP LOCKED permite escalar o Relay horizontalmente sem duplicação simultânea.',
      payload: `SELECT id, event_id, routing_key, payload, headers
FROM outbox_events
WHERE status = 'pending'
ORDER BY id ASC
FOR UPDATE SKIP LOCKED
LIMIT 50;`,
    },
    {
      id: 'e4-200',
      from: 'pg-dedup',
      to: 'ui-200',
      fromSide: 'right',
      toSide: 'left',
      flowType: 'response',
      protocol: 'HTTP 200 OK',
      phaseNumber: 1,
      status: 'planned',
      branches: ['deduplicated'],
      label: '200 OK (Histórico)',
      description: 'Devolve imediatamente o preço atual e o resumo do histórico já existente no TimescaleDB.',
      rationale: 'Fluxo encerra aqui sem precisar acionar Outbox, RabbitMQ ou Go Collector.',
      payload: `HTTP/1.1 200 OK
Content-Type: application/json

{
  "watchlist_item_id": 90,
  "store_listing_id": 42,
  "status": "active",
  "deduplicated": true,
  "current_price_cents": 329990,
  "currency": "BRL",
  "in_stock": true
}`,
    },
    {
      id: 'e6-rmq',
      from: 'outbox-relay',
      to: 'rabbitmq',
      fromSide: 'right',
      toSide: 'left',
      flowType: 'async',
      protocol: 'AMQP 0-9-1',
      phaseNumber: 2,
      status: 'planned',
      branches: ['new_listing'],
      label: 'price.check.immediate',
      description: 'Publica o evento versionado no Topic Exchange carregando event_id (UUIDv7) e traceparent.',
      rationale: 'Garante idempotência no consumer e continuidade do trace distribuído no Grafana Tempo.',
      payload: `{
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
}`,
    },
    {
      id: 'e7-col',
      from: 'rabbitmq',
      to: 'collector-next',
      fromSide: 'right',
      toSide: 'left',
      flowType: 'async',
      protocol: 'AMQP Consumer',
      phaseNumber: 2,
      status: 'planned',
      branches: ['new_listing'],
      label: 'q.collector.immediate',
      description: 'A fila prioritária entrega imediatamente o job ao Go Collector Worker (continua no Fluxo 02).',
      rationale: 'Isola cadastros de usuários em tempo real das coletas periódicas em lote.',
      payload: `Queue: q.collector.immediate
Routing Key: price.check.immediate
Headers:
  event_id: 0194b1a0-7c4d-7e01-9f33-001122334455
  traceparent: 00-4bf92f3577b34da6a3ce929d0e0e4736-...
  x-retry-count: 0`,
    },
  ],

  steps: [
    {
      nodeId: 'web-in',
      edgeId: 'e1',
      title: '1. Usuário cola o link na watchlist',
      explanation: 'O Dashboard React envia POST /api/v1/watchlists/{id}/items com o link da loja e o Bearer Token do Sanctum.',
    },
    {
      nodeId: 'ingress',
      edgeId: 'e2',
      title: '2. Ingress roteia /api/* para a Core API',
      explanation: 'O Reverse Proxy faz terminação TLS e encaminha a chamada REST para o Laravel, mantendo o tráfego SSE isolado.',
    },
    {
      nodeId: 'core-api',
      edgeId: 'e3-new',
      branches: ['new_listing'],
      title: '3A. Oferta Inédita → TX ACID + Outbox',
      explanation: 'A Core API valida o domínio (anti-SSRF), canonicaliza a URL e vê que (store_id, external_id) não existe. Grava store_listing (pending), watchlist_item e outbox_event na mesma transação do PostgreSQL.',
    },
    {
      nodeId: 'ui-202',
      highlightNodeId: 'pg-new',
      edgeId: 'e4-202',
      branches: ['new_listing'],
      title: '4A. Cliente recebe 202 Accepted (pending)',
      explanation: 'Logo após o commit no Postgres, o cliente recebe 202 Accepted e exibe o card como "Coletando..." — a partir daqui tudo no quadro roxo roda em background.',
    },
    {
      nodeId: 'outbox-relay',
      highlightNodeId: 'pg-new',
      edgeId: 'e5-outbox',
      branches: ['new_listing'],
      title: '5A. [Background] Outbox Relay usa SKIP LOCKED',
      explanation: 'Em paralelo, o Outbox Relay lê outbox_events pendentes usando FOR UPDATE SKIP LOCKED para publicar com segurança no RabbitMQ.',
    },
    {
      nodeId: 'rabbitmq',
      highlightNodeId: 'outbox-relay',
      edgeId: 'e6-rmq',
      branches: ['new_listing'],
      title: '6A. [Background] Publicação em priceradar.events',
      explanation: 'O evento price.check.immediate é publicado no Topic Exchange com event_id (UUIDv7) e traceparent para observabilidade ponta a ponta.',
    },
    {
      nodeId: 'collector-next',
      highlightNodeId: 'rabbitmq',
      edgeId: 'e7-col',
      branches: ['new_listing'],
      title: '7A. [Background] Fila prioritária → Go Collector',
      explanation: 'A fila q.collector.immediate dispara imediatamente o Go Collector Worker (detalhado no Fluxo 02 — Coleta de Preços).',
    },
    {
      nodeId: 'pg-dedup',
      highlightNodeId: 'core-api',
      edgeId: 'e3-dedup',
      branches: ['deduplicated'],
      title: '3B. Deduplicada → Vínculo + Histórico TimescaleDB',
      explanation: 'Como (store_id, external_id) já existe, a Core API apenas cria o vínculo em watchlist_items, reativa a oferta se estava paused e lê o histórico existente no TimescaleDB — sem criar evento Outbox.',
    },
    {
      nodeId: 'ui-200',
      highlightNodeId: 'pg-dedup',
      edgeId: 'e4-200',
      branches: ['deduplicated'],
      title: '4B. Cliente recebe 200 OK com histórico na hora',
      explanation: 'O card já aparece ativo com preço atual e gráfico histórico acumulado imediatamente.',
    },
    {
      nodeId: 'ui-error',
      highlightNodeId: 'core-api',
      edgeId: 'e3-err',
      branches: ['error_path'],
      title: '3C. Erro 400 / 422 / 500 tratado no Cliente',
      explanation: 'Se o link for inválido (400), de uma loja fora da allowlist anti-SSRF (422) ou ocorrer erro interno (500), a Core API interrompe o fluxo e o React exibe o feedback adequado sem gravar dados inconsistentes.',
    },
  ],

  simulations: [
    {
      id: 'sim-new',
      branch: 'new_listing',
      title: '🆕 Produto Novo (Oferta Inédita)',
      inputUrl: 'https://megastore.mock/products/ps5-slim-1tb?utm_source=insta&ref=123',
      traceId: '4bf92f3577b34da6a3ce929d0e0e4736',
      description: 'Acompanhe uma URL suja sendo limpa, gravada em transação ACID + Outbox, liberando a tela com 202 Accepted e seguindo em background até o Go Collector.',
      hops: [
        {
          fromNode: 'web-in', toNode: 'ingress', edgeId: 'e1', packetLabel: 'POST /items',
          title: '1. Envio do link pelo navegador',
          explanation: 'O usuário cola o link com parâmetros de campanha (?utm_source=insta&ref=123). O React envia o POST com Bearer Token.',
          dataSnapshot: `POST /api/v1/watchlists/12/items\n{\n  "url": "https://megastore.mock/products/ps5-slim-1tb?utm_source=insta&ref=123",\n  "custom_label": "PS5 Digital Sala"\n}`,
          dbRows: [],
          queueCount: 0,
          queueNote: 'Ainda não chegou ao backend.',
          uiState: { tone: '', title: 'Enviando link...', text: 'Botão "Adicionar" em estado de envio.' },
        },
        {
          fromNode: 'ingress', toNode: 'core-api', edgeId: 'e2', packetLabel: 'Proxy /api/*',
          title: '2. Ingress encaminha com trace_id',
          explanation: 'O NGINX/Traefik termina o TLS e repassa a chamada para a Core API preservando o header traceparent.',
          dataSnapshot: `Upstream: http://core-api:8000/api/v1/watchlists/12/items\ntraceparent: 00-4bf92f3577b34da6a3ce929d0e0e4736-...`,
          dbRows: [],
          queueCount: 0,
          queueNote: 'Nenhuma mensagem publicada.',
          uiState: { tone: '', title: 'Enviando link...', text: 'Aguardando resposta da Core API.' },
        },
        {
          fromNode: 'core-api', toNode: 'pg-new', edgeId: 'e3-new', packetLabel: 'TX ACID',
          title: '3. Canonicalização + Transação ACID + Outbox',
          explanation: 'A Core API valida megastore.mock na allowlist, limpa ?utm_source/&ref, extrai external_id = "ps5-slim-1tb", vê que é inédito e grava 3 tabelas na mesma transação.',
          dataSnapshot: `canonical_url: "http://mock-marketplace:8080/stores/megastore/products/ps5-slim-1tb"\nexternal_id:   "ps5-slim-1tb"  (INÉDITO)\n\nBEGIN -> INSERT store_listings, watchlist_items, outbox_events -> COMMIT`,
          dbRows: [
            { table: 'store_listings', text: '#42 | ps5-slim-1tb | status: pending', updated: true },
            { table: 'watchlist_items', text: '#89 | watchlist: 12 -> listing: #42', updated: true },
            { table: 'outbox_events', text: '#104 | price.check.immediate | status: pending', updated: true },
          ],
          queueCount: 0,
          queueNote: 'Evento salvo seguro no Postgres (ainda não foi ao RabbitMQ).',
          uiState: { tone: '', title: 'Processando...', text: 'Transação commitada no PostgreSQL.' },
        },
        {
          fromNode: 'pg-new', toNode: 'ui-202', edgeId: 'e4-202', packetLabel: '202 Accepted',
          title: '4. Usuário liberado imediatamente (202 Accepted)',
          explanation: 'Logo após o COMMIT, a API devolve 202 Accepted. A tela do usuário já exibe o card em estado pending — ele NÃO espera a loja externa responder.',
          dataSnapshot: `HTTP/1.1 202 Accepted\n{\n  "store_listing_id": 42,\n  "status": "pending",\n  "deduplicated": false\n}`,
          dbRows: [
            { table: 'store_listings', text: '#42 | ps5-slim-1tb | status: pending' },
            { table: 'watchlist_items', text: '#89 | watchlist: 12 -> listing: #42' },
            { table: 'outbox_events', text: '#104 | price.check.immediate | status: pending' },
          ],
          queueCount: 0,
          queueNote: 'Usuário já liberado! Próxima etapa roda em background.',
          uiState: { tone: 'pending', title: '⏳ PS5 Digital Sala — Coletando preço...', text: 'Card adicionado na watchlist (status: pending). Atualizará via SSE assim que coletar.' },
        },
        {
          fromNode: 'pg-new', toNode: 'outbox-relay', edgeId: 'e5-outbox', packetLabel: 'SKIP LOCKED',
          title: '5. [Background] Outbox Relay captura o evento',
          explanation: 'O Outbox Relay executa SELECT ... FOR UPDATE SKIP LOCKED e captura o evento #104 sem disputar com outras réplicas.',
          dataSnapshot: `SELECT * FROM outbox_events\nWHERE status = 'pending'\nFOR UPDATE SKIP LOCKED LIMIT 50;\n-- Capturado: #104 (price.check.immediate)`,
          dbRows: [
            { table: 'store_listings', text: '#42 | ps5-slim-1tb | status: pending' },
            { table: 'watchlist_items', text: '#89 | watchlist: 12 -> listing: #42' },
            { table: 'outbox_events', text: '#104 | price.check.immediate | LOCKED pelo Relay', updated: true },
          ],
          queueCount: 0,
          queueNote: 'Relay preparando publicação AMQP com Publisher Confirms.',
          uiState: { tone: 'pending', title: '⏳ PS5 Digital Sala — Coletando preço...', text: 'Usuário já pode navegar normalmente pela aplicação.' },
        },
        {
          fromNode: 'outbox-relay', toNode: 'rabbitmq', edgeId: 'e6-rmq', packetLabel: 'AMQP Pub',
          title: '6. [Background] Publicado na fila prioritária',
          explanation: 'O Relay publica price.check.immediate no Topic Exchange priceradar.events, marca outbox_events como published e a fila q.collector.immediate recebe a mensagem!',
          dataSnapshot: `Exchange: priceradar.events\nRouting Key: price.check.immediate\nHeaders: { event_id: "0194b1a0...", traceparent: "00-4bf92f35..." }`,
          dbRows: [
            { table: 'store_listings', text: '#42 | ps5-slim-1tb | status: pending' },
            { table: 'watchlist_items', text: '#89 | watchlist: 12 -> listing: #42' },
            { table: 'outbox_events', text: '#104 | price.check.immediate | status: published ✓', updated: true },
          ],
          queueCount: 1,
          queueNote: '1 mensagem aguardando consumo imediato na fila prioritária!',
          uiState: { tone: 'pending', title: '⏳ PS5 Digital Sala — Coletando preço...', text: 'Evento enfileirado em q.collector.immediate.' },
        },
        {
          fromNode: 'rabbitmq', toNode: 'collector-next', edgeId: 'e7-col', packetLabel: 'Consume Go',
          title: '7. [Background] Go Collector consome (Handoff → Fluxo 02)',
          explanation: 'O Go Collector consome a mensagem da fila (contador volta para 0) e inicia a coleta na MegaStore. Fim do Fluxo 01 — continua no Fluxo 02!',
          dataSnapshot: `Consumer: go-collector-worker\nStatus: Job #42 (ps5-slim-1tb) em execução\nPróximo passo: Fluxo 02 — Coleta de Preços`,
          dbRows: [
            { table: 'store_listings', text: '#42 | ps5-slim-1tb | status: pending (aguardando price.collected)' },
            { table: 'watchlist_items', text: '#89 | watchlist: 12 -> listing: #42' },
            { table: 'outbox_events', text: '#104 | status: published ✓' },
          ],
          queueCount: 0,
          queueNote: 'Mensagem consumida pelo Go Collector (fila vazia novamente).',
          uiState: { tone: 'pending', title: '⏳ PS5 Digital Sala — Buscando na MegaStore...', text: 'Assim que o Go Collector retornar, o SSE atualizará este card para Ativo!' },
        },
      ],
    },
    {
      id: 'sim-dedup',
      branch: 'deduplicated',
      title: '♻️ Produto Já Cadastrado (Deduplicado)',
      inputUrl: 'https://megastore.mock/products/iphone-15-128gb?ref=promo',
      traceId: '9ac10e2211b44fa9b8de112233445566',
      description: 'Outro usuário já monitora esse iPhone. Veja a Core API deduplicar por (store_id, external_id), ler o histórico no TimescaleDB e devolver 200 OK sem tocar na fila.',
      hops: [
        {
          fromNode: 'web-in', toNode: 'ingress', edgeId: 'e1', packetLabel: 'POST /items',
          title: '1. Envio do link de um produto já conhecido',
          explanation: 'O usuário cola o link do iPhone 15 com parâmetro ?ref=promo.',
          dataSnapshot: `POST /api/v1/watchlists/12/items\n{\n  "url": "https://megastore.mock/products/iphone-15-128gb?ref=promo"\n}`,
          dbRows: [
            { table: 'store_listings (prévio)', text: '#18 | iphone-15-128gb | status: active | R$ 4.199,00' },
          ],
          queueCount: 0,
          queueNote: 'Nenhuma mensagem na fila.',
          uiState: { tone: '', title: 'Enviando link...', text: 'Verificando produto no servidor.' },
        },
        {
          fromNode: 'ingress', toNode: 'core-api', edgeId: 'e2', packetLabel: 'Proxy /api/*',
          title: '2. Ingress encaminha para a Core API',
          explanation: 'Roteamento padrão /api/* com TLS terminado e traceparent propagado.',
          dataSnapshot: `Upstream: http://core-api:8000/api/v1/watchlists/12/items\ntraceparent: 00-9ac10e2211b44fa9b8de112233445566-...`,
          dbRows: [
            { table: 'store_listings (prévio)', text: '#18 | iphone-15-128gb | status: active | R$ 4.199,00' },
          ],
          queueCount: 0,
          queueNote: 'Nenhuma mensagem na fila.',
          uiState: { tone: '', title: 'Enviando link...', text: 'Core API limpando URL e checando deduplicação.' },
        },
        {
          fromNode: 'core-api', toNode: 'pg-dedup', edgeId: 'e3-dedup', packetLabel: 'Deduplicar',
          title: '3. Oferta encontrada + leitura no TimescaleDB',
          explanation: 'Após remover ?ref=promo, a Core API encontra store_listing #18 já existente! Apenas cria o vínculo em watchlist_items e consulta o histórico prévio no TimescaleDB — 0 eventos Outbox.',
          dataSnapshot: `external_id: "iphone-15-128gb" -> ENCONTRADO (#18)\nINSERT INTO watchlist_items (12, 18);\nSELECT * FROM price_snapshots WHERE store_listing_id = 18; -- TimescaleDB`,
          dbRows: [
            { table: 'store_listings', text: '#18 | iphone-15-128gb | status: active (reaproveitado!)' },
            { table: 'watchlist_items', text: '#90 | watchlist: 12 -> listing: #18', updated: true },
            { table: 'timescaledb', text: '30 dias de price_snapshots lidos (média: R$ 4.490,00)', updated: true },
          ],
          queueCount: 0,
          queueNote: 'Zero eventos Outbox/RabbitMQ — economia total de coleta!',
          uiState: { tone: '', title: 'Histórico encontrado!', text: 'Preparando resposta 200 OK com dados completos.' },
        },
        {
          fromNode: 'pg-dedup', toNode: 'ui-200', edgeId: 'e4-200', packetLabel: '200 OK',
          title: '4. Card ativo na hora com gráfico histórico (200 OK)',
          explanation: 'O fluxo encerra de forma síncrona com 200 OK: o usuário já vê preço atual e gráfico histórico completo no mesmo instante!',
          dataSnapshot: `HTTP/1.1 200 OK\n{\n  "store_listing_id": 18,\n  "status": "active",\n  "deduplicated": true,\n  "current_price_cents": 419900\n}`,
          dbRows: [
            { table: 'store_listings', text: '#18 | iphone-15-128gb | status: active' },
            { table: 'watchlist_items', text: '#90 | watchlist: 12 -> listing: #18 ✓' },
            { table: 'outbox_events', text: '0 registros criados (não foi necessário)' },
          ],
          queueCount: 0,
          queueNote: 'Fila permanece em 0 — fluxo encerrado com sucesso.',
          uiState: { tone: 'success', title: '✅ iPhone 15 128GB — R$ 4.199,00', text: 'Card já ativo com gráfico histórico de 30 dias disponível imediatamente!' },
        },
      ],
    },
    {
      id: 'sim-error',
      branch: 'error_path',
      title: '🚫 Erro Anti-SSRF (Domínio Inválido)',
      inputUrl: 'http://localhost:5432/admin',
      traceId: '7ff01c9900a14bb2c111998877665544',
      description: 'Simula uma tentativa maliciosa ou link de loja não suportada. Veja a Core API bloquear antes de tocar no banco ou na fila.',
      hops: [
        {
          fromNode: 'web-in', toNode: 'ingress', edgeId: 'e1', packetLabel: 'POST /items',
          title: '1. Envio de URL suspeita (localhost)',
          explanation: 'Um usuário tenta enviar http://localhost:5432/admin (tentativa clássica de SSRF mirando o banco interno).',
          dataSnapshot: `POST /api/v1/watchlists/12/items\n{\n  "url": "http://localhost:5432/admin"\n}`,
          dbRows: [],
          queueCount: 0,
          queueNote: 'Nenhuma mensagem na fila.',
          uiState: { tone: '', title: 'Enviando link...', text: 'Requisição enviada ao servidor.' },
        },
        {
          fromNode: 'ingress', toNode: 'core-api', edgeId: 'e2', packetLabel: 'Proxy /api/*',
          title: '2. Ingress encaminha para a Core API',
          explanation: 'O proxy entrega o JSON para a camada de validação da Core API.',
          dataSnapshot: `Upstream: http://core-api:8000/api/v1/watchlists/12/items\nURL recebida: "http://localhost:5432/admin"`,
          dbRows: [],
          queueCount: 0,
          queueNote: 'Nenhuma mensagem na fila.',
          uiState: { tone: '', title: 'Validando domínio...', text: 'Core API verificando allowlist de lojas.' },
        },
        {
          fromNode: 'core-api', toNode: 'ui-error', edgeId: 'e3-err', packetLabel: '422 SSRF',
          title: '3. Bloqueado pela Allowlist Anti-SSRF (HTTP 422)',
          explanation: 'O domínio "localhost" não está na tabela stores. A Core API rejeita imediatamente com 422 — nenhuma linha é gravada no Postgres e nenhum worker Go é acionado!',
          dataSnapshot: `HTTP/1.1 422 Unprocessable Entity\n{\n  "error": "unsupported_store_domain",\n  "message": "Domínio não suportado (bloqueio anti-SSRF).",\n  "supported_stores": ["megastore.mock", "techapi.mock", "bargain.mock"]\n}`,
          dbRows: [],
          queueCount: 0,
          queueNote: '0 mensagens publicadas — workers 100% protegidos contra SSRF.',
          uiState: { tone: 'error', title: '⚠️ HTTP 422 — Loja não suportada', text: 'O domínio informado não pertence a uma loja permitida. Nenhum item foi adicionado à watchlist.' },
        },
      ],
    },
  ],
};
