/* ==========================================================================
   Fluxo 08 — Resiliência, Retry Exponencial, DLQ & Chaos Engineering
   - Ramo A: Erro Transitório (429/5xx/Timeout) → Retry TTL (30s → 2m → 10m) → Recuperação
   - Ramo B: 4ª Falha ou Erro Permanente (404/Parse) → DLQ + price.check.failed → Core Consumer
   - Ramo C: Injeção de Chaos (/admin/chaos) no Mock Marketplace
   ========================================================================== */

window.FLOW_DATA = {
  id: '08-retry-dlq-chaos',
  title: '08. Retry Exponencial, DLQ & Chaos',
  subtitle: 'RF-17 / RNF-03 / ADR-012 · Filas TTL (30s → 2m → 10m), Dead Letter Queue, Circuit Breaker e Chaos Engineering',
  allBranchesBanner:
    '<strong>Resiliência ponta a ponta</strong> — Backoff exponencial via filas TTL (sem plugins proprietários), isolamento em DLQ e testes com /admin/chaos. Use 🚀 Simular Requisição!',
  canvas: {
    width: 2520,
    height: 920,
  },

  zones: [
    {
      id: 'zone-retry-ttl',
      label: '⏳ Ramo A · Backoff Exponencial via Filas TTL (RabbitMQ Nativo)',
      sublabel: 'Quando o TTL expira, a mensagem volta automaticamente ao Exchange priceradar.events',
      color: '#f59e0b',
      branches: ['transient_retry'],
      x: 865,
      y: 115,
      width: 1620,
      height: 295,
    },
  ],

  branches: [
    {
      id: 'transient_retry',
      tag: 'Ramo A · Erro Transitório (429 / 5xx / Timeout)',
      label: 'Retry Exponencial',
      description:
        'Falhas passageiras avançam x-retry-count por filas de atraso com TTL crescente (30s → 2m → 10m) até a loja se recuperar.',
    },
    {
      id: 'dlq_permanent',
      tag: 'Ramo B · Falha Permanente ou 4ª Tentativa',
      label: 'Dead Letter Queue (DLQ)',
      description:
        'Erros permanentes (404 / HTML quebrado) ou esgotamento das 3 tentativas vão para q.collector.dlq e disparam price.check.failed.',
    },
    {
      id: 'chaos_control',
      tag: 'Ramo C · Testes Controlados',
      label: 'Injeção de Chaos',
      description:
        'Endpoints /admin/chaos no Mock Marketplace simulam 429, 500 e timeouts sob demanda para validar a resiliência em dev.',
    },
  ],

  nodes: [
    {
      id: 'chaos-admin',
      title: 'Chaos Control (/admin/chaos)',
      tech: 'Mock Marketplace · Fault Injection',
      layer: 'error',
      layerLabel: 'Teste · Ramo C',
      icon: '🧪',
      phase: 'Fase 1/2 · Chaos',
      phaseNumber: 1,
      status: 'planned',
      branches: ['chaos_control'],
      x: 30,
      y: 65,
      summary: 'Permite injetar HTTP 429, 500, latência de 8s ou estoque zerado em qualquer loja simulada.',
      adrs: ['ADR-002'],
      repoPath: 'apps/mock-marketplace/',
      concepts: ['chaos-engineering', 'mock-marketplace'],
      roleInFlow:
        'Ferramenta de estudo e validação: ativa cenários de falha realistas (ex: MegaStore retornando 500 por 60s) para testar retries, Circuit Breaker, DLQ e métricas Prometheus.',
      problemSolved:
        'Permite provar que a arquitetura resiliente funciona de verdade sem esperar um incidente real acontecer.',
      whyUsed:
        'Testabilidade determinística em ambiente local/Codespaces.',
      failureImpact:
        'Apenas ambiente de estudo/dev; desligado com 1 chamada POST /admin/chaos/reset.',
      technicalDetails: [
        '<code>POST /admin/chaos/megastore { "mode": "http_500", "rate": 1.0 }</code>.',
      ],
    },
    {
      id: 'rmq-main',
      title: 'Fila Principal (q.collector.*)',
      tech: 'Exchange priceradar.events',
      layer: 'queue',
      layerLabel: 'Mensageria · Entrada',
      icon: '🐇',
      phase: 'Fase 2 · Resiliência',
      phaseNumber: 2,
      status: 'planned',
      x: 30,
      y: 375,
      summary: 'Fila principal de coleta; recebe tanto jobs novos (x-retry-count=0) quanto retornos das filas de Retry.',
      adrs: ['ADR-005', 'ADR-012'],
      repoPath: 'infra/docker/rabbitmq/',
      concepts: ['rabbitmq', 'retry-ttl-dlq'],
      linkToFlow: { href: '02-coleta-precos.html', label: '← Voltar ao Fluxo 02 (Go Collector)' },
      roleInFlow:
        'Entrega mensagens ao Go Collector carregando o contador x-retry-count no header AMQP.',
      problemSolved:
        'Permite reprocessar mensagens após o backoff TTL usando o mesmo consumer sem código duplicado.',
      whyUsed:
        'Topologia 100% nativa do RabbitMQ (DLX + TTL) sem plugins proprietários.',
      failureImpact:
        'Mensagens persistem em disco até confirmação (ACK).',
      technicalDetails: [
        'Header chave: <code>x-retry-count</code> (0, 1, 2, 3).',
      ],
    },
    {
      id: 'collector-err',
      title: 'Go Collector (Classifica Erro)',
      tech: 'Circuit Breaker + Error Classifier',
      layer: 'go',
      layerLabel: 'Decisão · Go',
      icon: '⚡',
      phase: 'Fase 2 · Resiliência',
      phaseNumber: 2,
      status: 'planned',
      x: 460,
      y: 375,
      summary: 'Diferencia erro transitório (429/5xx/timeout → Retry TTL) de erro permanente (404/parse → DLQ direto).',
      adrs: ['ADR-012'],
      repoPath: 'apps/workers/cmd/collector/',
      concepts: ['circuit-breaker', 'retry-ttl-dlq', 'go-workers'],
      roleInFlow:
        'Analisa a causa da falha: se for transitória e x-retry-count < 3, encaminha para a próxima fila de Retry; se for permanente (404/parse) ou 4ª falha, envia direto para DLQ + price.check.failed.',
      problemSolved:
        'Evita desperdiçar 3 tentativas em erros permanentes (ex: produto removido 404) enquanto dá chance de recuperação a falhas passageiras.',
      whyUsed:
        'Classificação explícita de erros é a base de qualquer sistema orientado a eventos maduro.',
      failureImpact:
        'Sempre libera o lock no Redis antes de encerrar a tentativa com erro.',
      technicalDetails: [
        'Transitório: <code>429</code>, <code>500/502/503/504</code>, <code>timeout</code>, <code>CircuitBreakerOpen</code>.',
        'Permanente: <code>404</code>, <code>410</code>, <code>parse_error</code>.',
      ],
    },
    {
      id: 'retry-1',
      title: 'Retry 1 (TTL 30s)',
      tech: 'q.collector.retry.30s · count=1',
      layer: 'edge',
      layerLabel: 'Backoff · 1ª Falha',
      icon: '⏱️',
      phase: 'Fase 2 · Resiliência',
      phaseNumber: 2,
      status: 'planned',
      branches: ['transient_retry'],
      x: 900,
      y: 155,
      summary: 'Segura a mensagem por 30 segundos (sem consumer) e devolve ao Exchange quando o TTL expira.',
      adrs: ['ADR-012'],
      repoPath: 'infra/docker/rabbitmq/',
      concepts: ['retry-ttl-dlq'],
      roleInFlow:
        'Primeiro degrau de backoff: resolve rapidamente picos breves de latência ou 429 momentâneo.',
      problemSolved:
        'Evita tentar novamente 1 milissegundo depois (retry storm) enquanto a loja ainda está sobrecarregada.',
      whyUsed:
        'Fila morta temporária com x-message-ttl=30000 e x-dead-letter-exchange=priceradar.events.',
      failureImpact:
        'Se falhar de novo na volta, avança para Retry 2 (2 min).',
      technicalDetails: [
        '<code>x-message-ttl: 30000</code> · <code>x-retry-count: 1</code>.',
      ],
    },
    {
      id: 'retry-2',
      title: 'Retry 2 (TTL 2 min)',
      tech: 'q.collector.retry.2m · count=2',
      layer: 'edge',
      layerLabel: 'Backoff · 2ª Falha',
      icon: '⏳',
      phase: 'Fase 2 · Resiliência',
      phaseNumber: 2,
      status: 'planned',
      branches: ['transient_retry'],
      x: 1340,
      y: 155,
      summary: 'Aguarda 2 minutos antes de devolver ao Exchange (dá tempo para a loja ou Circuit Breaker recuperar).',
      adrs: ['ADR-012'],
      repoPath: 'infra/docker/rabbitmq/',
      concepts: ['retry-ttl-dlq'],
      roleInFlow:
        'Segundo degrau exponencial (4x maior que o primeiro) para instabilidades médias.',
      problemSolved:
        'Dá respiro suficiente para janelas de rate-limit (1 min) ou reinicializações breves da loja.',
      whyUsed:
        'Progressão exponencial reduz pressão sobre serviços degradados.',
      failureImpact:
        'Se falhar novamente, segue para Retry 3 (10 min).',
      technicalDetails: [
        '<code>x-message-ttl: 120000</code> · <code>x-retry-count: 2</code>.',
      ],
    },
    {
      id: 'retry-3',
      title: 'Retry 3 (TTL 10 min)',
      tech: 'q.collector.retry.10m · count=3',
      layer: 'edge',
      layerLabel: 'Backoff · 3ª Falha',
      icon: '⌛',
      phase: 'Fase 2 · Resiliência',
      phaseNumber: 2,
      status: 'planned',
      branches: ['transient_retry'],
      x: 1780,
      y: 155,
      summary: 'Última tentativa após 10 minutos; se falhar novamente (4ª falha), segue para a DLQ.',
      adrs: ['ADR-012'],
      repoPath: 'infra/docker/rabbitmq/',
      concepts: ['retry-ttl-dlq'],
      roleInFlow:
        'Último degrau de recuperação automática antes de desistir e isolar a mensagem na DLQ.',
      problemSolved:
        'Absorve quedas de vários minutos sem intervenção humana.',
      whyUsed:
        'Limita o número máximo de tentativas (3 retries) para não ciclar mensagens quebradas para sempre.',
      failureImpact:
        'Na 4ª falha, vai para q.collector.dlq + price.check.failed.',
      technicalDetails: [
        '<code>x-message-ttl: 600000</code> · <code>x-retry-count: 3</code>.',
      ],
    },
    {
      id: 'retry-ok',
      title: 'Recuperado! (price.collected)',
      tech: 'Volta ao Fluxo 03 com Sucesso',
      layer: 'response',
      layerLabel: 'Sucesso · Ramo A',
      icon: '✅',
      phase: 'Fase 2 · Resiliência',
      phaseNumber: 2,
      status: 'planned',
      branches: ['transient_retry'],
      x: 2220,
      y: 155,
      summary: 'A loja voltou ao normal: a coleta é concluída e o preço segue normalmente para o Fluxo 03!',
      adrs: ['ADR-012'],
      repoPath: 'apps/workers/cmd/collector/',
      concepts: ['retry-ttl-dlq'],
      linkToFlow: { href: '03-ingestao-normalizacao-ean.html', label: 'Continuar no Fluxo 03 (Ingestão) →' },
      roleInFlow:
        'Quando a tentativa após o backoff tem sucesso (200 OK), o evento price.collected é publicado normalmente e consecutive_failures é zerado.',
      problemSolved:
        'Recuperação 100% automática e transparente para o usuário.',
      whyUsed:
        'Resiliência real sem perda de dados.',
      failureImpact:
        'Nenhuma perda de observação.',
      technicalDetails: [
        'Core Consumer zera <code>consecutive_failures = 0</code> ao receber <code>price.collected</code>.',
      ],
    },
    {
      id: 'dlq-queue',
      title: 'Dead Letter Queue (q.collector.dlq)',
      tech: 'Exchange priceradar.dlx',
      layer: 'error',
      layerLabel: 'Isolamento · Ramo B',
      icon: '☠️',
      phase: 'Fase 2 · Resiliência',
      phaseNumber: 2,
      status: 'planned',
      branches: ['dlq_permanent'],
      x: 900,
      y: 585,
      summary: 'Armazena mensagens que esgotaram os 3 retries ou falharam permanentemente (404 / parse).',
      adrs: ['ADR-005', 'ADR-012'],
      repoPath: 'infra/docker/rabbitmq/',
      concepts: ['retry-ttl-dlq'],
      roleInFlow:
        'Isola mensagens problemáticas com todos os headers (erro, x-retry-count, traceparent) para inspeção humana e replay controlado após correção.',
      problemSolved:
        'Impede que uma "poison message" trave o processamento de milhares de ofertas saudáveis.',
      whyUsed:
        'Padrão ouro de operabilidade em arquiteturas orientadas a eventos.',
      failureImpact:
        'Métricas Prometheus alertam no Grafana sempre que a profundidade da DLQ for maior que 0.',
      technicalDetails: [
        'Exchange: <code>priceradar.dlx</code> → <code>q.collector.dlq</code>.',
      ],
    },
    {
      id: 'core-failed',
      title: 'Core Consumer (price.check.failed)',
      tech: 'consecutive_failures → status=error',
      layer: 'core',
      layerLabel: 'Auditoria · Ramo B',
      icon: '🚨',
      phase: 'Fase 2 · Resiliência',
      phaseNumber: 2,
      status: 'planned',
      branches: ['dlq_permanent'],
      x: 1340,
      y: 585,
      summary: 'Incrementa consecutive_failures no PostgreSQL; ao atingir limite, marca oferta como error e avisa UI via SSE.',
      adrs: ['ADR-010', 'ADR-012'],
      repoPath: 'apps/api/app/Console/Commands/',
      concepts: ['laravel-sanctum', 'postgresql'],
      roleInFlow:
        'Consome q.core.price_failed, incrementa store_listings.consecutive_failures e, caso atinja o teto (ou seja 404 definitivo), muda status para error e notifica o usuário via SSE.',
      problemSolved:
        'Mantém o usuário informado quando um link quebrou ou um produto saiu de linha, em vez de deixar o card travado silenciosamente.',
      whyUsed:
        'Apenas o Laravel altera o status da oferta no PostgreSQL (ADR-010).',
      failureImpact:
        'Histórico anterior no TimescaleDB permanece preservado mesmo com status=error.',
      technicalDetails: [
        'Fila: <code>q.core.price_failed</code>.',
        'Atualiza <code>consecutive_failures++</code> e <code>status = \'error\'</code>.',
      ],
    },
  ],

  edges: [
    { id: 'r-e0', from: 'chaos-admin', to: 'collector-err', fromSide: 'right', toSide: 'top', flowType: 'error', protocol: 'Chaos Fault', phaseNumber: 1, status: 'planned', branches: ['chaos_control'], label: 'Injeta 429 / 500 / Timeout', description: 'Mock Marketplace passa a retornar falhas controladas para validar a resiliência.', rationale: 'Permite testar todo o fluxo de retry e DLQ sob demanda.', payload: `POST /admin/chaos/megastore\n{ "mode": "http_500", "duration_sec": 90 }` },
    { id: 'r-e1', from: 'rmq-main', to: 'collector-err', fromSide: 'right', toSide: 'left', flowType: 'async', protocol: 'AMQP Consumer', phaseNumber: 2, status: 'planned', label: 'Consome Job (retry=N)', description: 'Go Collector recebe a mensagem e tenta coletar na loja.', rationale: 'Header x-retry-count controla em qual tentativa a mensagem está.', payload: `Headers: { x-retry-count: 0, traceparent: "00-..." }` },
    { id: 'r-e2-r1', from: 'collector-err', to: 'retry-1', fromSide: 'right', toSide: 'left', flowType: 'error', protocol: 'Retry TTL 30s', phaseNumber: 2, status: 'planned', branches: ['transient_retry'], label: '1ª Falha → TTL 30s', description: 'Erro transitório (429/5xx/timeout) envia mensagem para q.collector.retry.30s.', rationale: 'Primeiro backoff curto sem plugins proprietários.', payload: `Publish -> q.collector.retry.30s (x-retry-count: 1)` },
    { id: 'r-e3-r2', from: 'retry-1', to: 'retry-2', fromSide: 'right', toSide: 'left', flowType: 'error', protocol: 'Retry TTL 2m', phaseNumber: 2, status: 'planned', branches: ['transient_retry'], label: '2ª Falha → TTL 2m', description: 'Após expirar 30s e falhar de novo, avança para q.collector.retry.2m.', rationale: 'Backoff exponencial alivia a loja em degradação.', payload: `Publish -> q.collector.retry.2m (x-retry-count: 2)` },
    { id: 'r-e4-r3', from: 'retry-2', to: 'retry-3', fromSide: 'right', toSide: 'left', flowType: 'error', protocol: 'Retry TTL 10m', phaseNumber: 2, status: 'planned', branches: ['transient_retry'], label: '3ª Falha → TTL 10m', description: 'Após 2 min e nova falha, vai para a última janela de 10 minutos.', rationale: 'Última chance automática antes da DLQ.', payload: `Publish -> q.collector.retry.10m (x-retry-count: 3)` },
    { id: 'r-e5-ok', from: 'retry-3', to: 'retry-ok', fromSide: 'right', toSide: 'left', flowType: 'response', protocol: 'Recuperação', phaseNumber: 2, status: 'planned', branches: ['transient_retry'], label: 'Loja Voltou → 200 OK', description: 'Quando a loja se recupera em qualquer degrau, a coleta completa e publica price.collected.', rationale: 'Zero perda de dados em instabilidades transitórias.', payload: `HTTP 200 OK -> Publish price.collected (consecutive_failures = 0)` },
    { id: 'r-e2-dlq', from: 'collector-err', to: 'dlq-queue', fromSide: 'right', toSide: 'left', flowType: 'error', protocol: 'DLX Routing', phaseNumber: 2, status: 'planned', branches: ['dlq_permanent'], label: '4ª Falha ou 404 → DLQ', labelOffsetY: 12, description: 'Esgotou 3 retries ou recebeu erro permanente (404/parse): isolado em q.collector.dlq.', rationale: 'Evita loop infinito e preserva evidências para diagnóstico.', payload: `Exchange: priceradar.dlx -> Queue: q.collector.dlq\nReason: HTTP 404 Not Found (permanent)` },
    { id: 'r-e3-fail', from: 'dlq-queue', to: 'core-failed', fromSide: 'right', toSide: 'left', flowType: 'async', protocol: 'price.check.failed', phaseNumber: 2, status: 'planned', branches: ['dlq_permanent'], label: 'price.check.failed', description: 'Evento de falha atualiza consecutive_failures e status=error no PostgreSQL.', rationale: 'Mantém banco e interface sincronizados com o estado real da oferta.', payload: `UPDATE store_listings SET consecutive_failures = consecutive_failures + 1, status = 'error' WHERE id = 42;` },
  ],

  steps: [
    { nodeId: 'collector-err', highlightNodeId: 'rmq-main', edgeId: 'r-e1', title: '1. Go Collector enfrenta falha na loja', explanation: 'Ao tentar coletar, o adapter recebe 429/500/timeout (transitório) ou 404/parse (permanente).' },
    { nodeId: 'retry-1', highlightNodeId: 'collector-err', edgeId: 'r-e2-r1', branches: ['transient_retry'], title: '2A. 1ª Falha Transitória → Retry 1 (30s)', explanation: 'Mensagem vai para q.collector.retry.30s com x-retry-count=1.' },
    { nodeId: 'retry-2', highlightNodeId: 'retry-1', edgeId: 'r-e3-r2', branches: ['transient_retry'], title: '3A. 2ª Falha → Retry 2 (2 minutos)', explanation: 'Se ainda falhar após 30s, sobe o backoff para 2 minutos.' },
    { nodeId: 'retry-3', highlightNodeId: 'retry-2', edgeId: 'r-e4-r3', branches: ['transient_retry'], title: '4A. 3ª Falha → Retry 3 (10 minutos)', explanation: 'Última tentativa automática após 10 minutos.' },
    { nodeId: 'retry-ok', highlightNodeId: 'retry-3', edgeId: 'r-e5-ok', branches: ['transient_retry'], title: '5A. Loja recuperada → price.collected!', explanation: 'Coleta concluída com sucesso sem intervenção manual.' },
    { nodeId: 'dlq-queue', highlightNodeId: 'collector-err', edgeId: 'r-e2-dlq', branches: ['dlq_permanent'], title: '2B. 4ª Falha ou 404 → Dead Letter Queue', explanation: 'Mensagem isolada em q.collector.dlq para inspeção.' },
    { nodeId: 'core-failed', highlightNodeId: 'dlq-queue', edgeId: 'r-e3-fail', branches: ['dlq_permanent'], title: '3B. Core Consumer marca oferta como error', explanation: 'Incrementa consecutive_failures e notifica o usuário via SSE.' },
  ],

  simulations: [
    {
      id: 'sim-retry-recover', branch: 'transient_retry', title: '⏳ Backoff Exponencial → Recuperação',
      inputUrl: 'MegaStore com HTTP 429 temporário → recupera após Retry', traceId: '8800112233445566778899aabbccddee',
      description: 'Veja uma mensagem falhando com 429, passando pelos degraus de TTL e se recuperando automaticamente.',
      hops: [
        { fromNode: 'rmq-main', toNode: 'collector-err', edgeId: 'r-e1', packetLabel: 'Tentativa 1', title: '1. Coleta recebe HTTP 429 Too Many Requests', explanation: 'Erro classificado como TRANSITÓRIO (x-retry-count = 0).', dataSnapshot: `HTTP/1.1 429 Too Many Requests\nx-retry-count: 0 -> enviar para Retry 1 (30s)`, monitors: [{ title: '⏳ Backoff TTL', badge: 'count: 0 → 1', note: 'Vai aguardar 30 segundos.' }] },
        { fromNode: 'collector-err', toNode: 'retry-1', edgeId: 'r-e2-r1', packetLabel: 'TTL 30s', title: '2. Mensagem aguarda 30s em q.collector.retry.30s', explanation: 'Sem travar nenhum worker: o próprio RabbitMQ segura a mensagem por 30s.', dataSnapshot: `Queue: q.collector.retry.30s\nTTL: 30.000ms | x-retry-count: 1`, monitors: [{ title: '⏳ Backoff TTL', badge: '30s', rows: [{ label: 'q.collector.retry.30s', text: '1 mensagem aguardando expiração', updated: true }] }] },
        { fromNode: 'retry-1', toNode: 'retry-2', edgeId: 'r-e3-r2', packetLabel: 'TTL 2m', title: '3. Ainda em 429 → sobe para Retry 2 (2 minutos)', explanation: 'TTL expirou, voltou ao Exchange, ainda recebeu 429 → avança para q.collector.retry.2m.', dataSnapshot: `Queue: q.collector.retry.2m\nTTL: 120.000ms | x-retry-count: 2`, monitors: [{ title: '⏳ Backoff TTL', badge: '2 min', rows: [{ label: 'q.collector.retry.2m', text: '1 mensagem (4x mais tempo de respiro)', updated: true }] }] },
        { fromNode: 'retry-2', toNode: 'retry-3', edgeId: 'r-e4-r3', packetLabel: 'TTL 10m', title: '4. Último degrau: Retry 3 (10 minutos)', explanation: 'Janela final de recuperação automática antes da DLQ.', dataSnapshot: `Queue: q.collector.retry.10m\nTTL: 600.000ms | x-retry-count: 3`, monitors: [{ title: '⏳ Backoff TTL', badge: '10 min', note: 'Última tentativa automática.' }] },
        { fromNode: 'retry-3', toNode: 'retry-ok', edgeId: 'r-e5-ok', packetLabel: '200 OK ✓', title: '5. Loja recuperada — Coleta concluída!', explanation: 'Na volta dos 10 minutos, a MegaStore responde 200 OK! price.collected segue para o Fluxo 03.', dataSnapshot: `HTTP/1.1 200 OK\nPublish -> price.collected`, monitors: [{ title: '✅ Resultado', badge: 'Recuperado', preview: { tone: 'success', title: '✅ Recuperação automática concluída!', text: 'Nenhuma mensagem perdida · zero intervenção humana.' } }] },
      ],
    },
    {
      id: 'sim-dlq-404', branch: 'dlq_permanent', title: '☠️ Erro Permanente (404) → DLQ Direto',
      inputUrl: 'MegaStore retorna HTTP 404 (produto removido do catálogo)', traceId: '99112233445566778899aabbccddeeff',
      description: 'Um produto saiu do ar permanentemente (404). Veja o coletor pular os retries e isolar direto na DLQ + marcar status=error.',
      hops: [
        { fromNode: 'rmq-main', toNode: 'collector-err', edgeId: 'r-e1', packetLabel: 'HTTP 404', title: '1. Loja retorna HTTP 404 Not Found', explanation: '404 é erro PERMANENTE: tentar de novo em 30s/2m/10m não vai ressuscitar a página.', dataSnapshot: `HTTP/1.1 404 Not Found\nClassificação: PERMANENT_ERROR -> Pular Retries`, monitors: [{ title: '☠️ DLQ', badge: '0', note: 'Encaminhando direto para priceradar.dlx.' }] },
        { fromNode: 'collector-err', toNode: 'dlq-queue', edgeId: 'r-e2-dlq', packetLabel: '→ DLQ', title: '2. Isolado em q.collector.dlq', explanation: 'Mensagem preservada na DLQ com trace_id e causa do erro para inspeção.', dataSnapshot: `Queue: q.collector.dlq (1 msg)\nReason: http_404_not_found`, monitors: [{ title: '☠️ DLQ', badge: 'q.collector.dlq: 1', rows: [{ label: 'listing #42', text: 'Isolado na DLQ (sem retry storm)', updated: true }] }] },
        { fromNode: 'dlq-queue', toNode: 'core-failed', edgeId: 'r-e3-fail', packetLabel: 'check.failed', title: '3. Core Consumer marca oferta como status=error', explanation: 'Atualiza consecutive_failures e muda status para error (saindo do Scheduler) + avisa o usuário na UI.', dataSnapshot: `UPDATE store_listings SET status='error', consecutive_failures=1 WHERE id=42;`, monitors: [{ title: '🗄️ PostgreSQL', badge: 'status: error', preview: { tone: 'error', title: '🚨 Oferta marcada como Indisponível (404)', text: 'Histórico preservado · UI avisa que o link não existe mais.' } }] },
      ],
    },
  ],
};
