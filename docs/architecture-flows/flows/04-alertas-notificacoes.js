/* ==========================================================================
   Fluxo 04 — Motor de Alertas & Disparo de Notificações
   - Ramo A: Condição Atingida → In-App/SSE + Outbox → Go Notifier (SMTP/Discord/HMAC) → Auditoria
   - Ramo B: Regra em Cooldown (24h) → Suprimido (Anti-Spam)
   - Ramo C: Meta Não Atingida → Sem disparo
   ========================================================================== */

window.FLOW_DATA = {
  id: '04-alertas-notificacoes',
  title: '04. Motor de Alertas & Notificações',
  subtitle: 'RF-12 / RF-13 / RF-14 / ADR-004 / ADR-011 · Preço alvo, queda % vs. média 30d, Cooldown, Outbox e Channel Adapters em Go',
  allBranchesBanner:
    '<strong>3 desfechos simultâneos</strong> — Alerta Disparado (In-App + Canais Externos), Suprimido por Cooldown (anti-spam) e Meta Não Atingida. Use 🚀 Simular Requisição!',
  canvas: {
    width: 2900,
    height: 950,
  },

  zones: [
    {
      id: 'zone-notif-bg',
      label: '⚡ Background Assíncrono · Entrega em Canais Externos',
      sublabel: 'In-App/SSE já foi entregue; SMTP/Discord/Webhook rodam desacoplados em Go',
      color: '#a855f7',
      branches: ['alert_fired'],
      x: 875,
      y: 280,
      width: 1995,
      height: 300,
    },
  ],

  branches: [
    {
      id: 'alert_fired',
      tag: 'Ramo A · Alerta Disparado',
      label: 'Condição Atingida',
      description:
        'Preço bateu a meta (ou queda % vs. média 30d) fora do cooldown: grava in_app_notifications + Outbox alert.triggered, envia SSE e Go Notifier despacha para SMTP/Discord/Webhook.',
    },
    {
      id: 'cooldown_skip',
      tag: 'Ramo B · Proteção Anti-Spam',
      label: 'Em Cooldown (24h)',
      description:
        'O preço continua abaixo da meta, mas a regra já disparou recentemente dentro da janela de cooldown_hours — disparo suprimido.',
    },
    {
      id: 'no_trigger',
      tag: 'Ramo C · Sem Disparo',
      label: 'Meta Não Atingida',
      description:
        'O preço coletado permanece acima do preço alvo e sem queda percentual suficiente — nenhuma notificação é gerada.',
    },
  ],

  nodes: [
    {
      id: 'alert-eval',
      title: 'Motor de Alertas (Core Consumer)',
      tech: 'Laravel + TimescaleDB (avg_30d)',
      layer: 'core',
      layerLabel: 'Core Domain · Decisão',
      icon: '🔔',
      phase: 'Fase 2 · Alertas',
      phaseNumber: 2,
      status: 'planned',
      x: 30,
      y: 365,
      summary: 'Avalia alert_rules (preço alvo ou queda % vs. média 30d) e checa cooldown_hours.',
      adrs: ['ADR-004', 'ADR-011'],
      repoPath: 'apps/api/app/Services/Alerts/',
      concepts: ['laravel-sanctum', 'continuous-aggregate', 'alert-cooldown'],
      linkToFlow: { href: '03-ingestao-normalizacao-ean.html', label: '← Voltar ao Fluxo 03 (Ingestão & EAN)' },
      roleInFlow:
        'Busca todas as alert_rules ativas do Product canônico (ou da store_listing específica), compara current_price_cents contra target_price_cents ou contra a média de 30 dias (price_daily_stats do TimescaleDB) e verifica last_triggered_at + cooldown_hours.',
      problemSolved:
        'Permite criar alertas tanto para uma loja específica quanto para o Produto Canônico (dispara quando qualquer loja vinculada bater a meta).',
      whyUsed:
        'Usa a view pré-calculada price_daily_stats do TimescaleDB para calcular queda percentual em milissegundos.',
      failureImpact:
        'Se a avaliação falhar dentro da transação do Core Consumer, o evento volta à fila para reprocessamento idempotente.',
      technicalDetails: [
        'Regra 1: <code>current_price &lt;= target_price</code>.',
        'Regra 2: <code>current_price &lt;= avg_30d * (1 - drop_percentage / 100)</code>.',
        'Cooldown: bloqueia se <code>NOW() - last_triggered_at &lt; cooldown_hours</code>.',
      ],
    },
    {
      id: 'pg-alert-tx',
      title: 'PostgreSQL (In-App + Outbox)',
      tech: 'Transação ACID · alert.triggered',
      layer: 'data',
      layerLabel: 'Persistência · Ramo A',
      icon: '🗄️',
      phase: 'Fase 2 · Alertas',
      phaseNumber: 2,
      status: 'planned',
      branches: ['alert_fired'],
      x: 470,
      y: 45,
      summary: 'Grava in_app_notifications, atualiza last_triggered_at e registra outbox_events (alert.triggered).',
      adrs: ['ADR-005', 'ADR-012'],
      repoPath: 'apps/api/app/Services/Alerts/',
      concepts: ['postgresql', 'outbox-pattern', 'in-app-notifications'],
      roleInFlow:
        'Na mesma transação ACID, persiste a notificação interna em in_app_notifications (não lida), atualiza alert_rules.last_triggered_at = NOW() e insere o evento alert.triggered (com canais habilitados do usuário) em outbox_events.',
      problemSolved:
        'Garante que o alerta nunca se perca nem dispare duas vezes mesmo se o RabbitMQ ou o Go Notifier estiverem reiniciando.',
      whyUsed:
        'Transactional Outbox Pattern mantém consistência forte entre o estado do alerta no banco e o envio externo.',
      failureImpact:
        'Se o banco falhar, toda a transação sofre rollback (last_triggered_at não avança) e o alerta será reavaliado no retry.',
      technicalDetails: [
        'Insere em <code>in_app_notifications</code> (histórico permanente na UI).',
        'Atualiza <code>alert_rules.last_triggered_at = NOW()</code>.',
        'Grava <code>outbox_events</code> com routing key <code>alert.triggered</code>.',
      ],
    },
    {
      id: 'sse-inapp',
      title: 'Redis Pub/Sub → SSE In-App',
      tech: 'Badge em Tempo Real (→ Fluxo 06)',
      layer: 'response',
      layerLabel: 'Tempo Real · In-App',
      icon: '📲',
      phase: 'Fase 2 · Tempo Real',
      phaseNumber: 2,
      status: 'planned',
      branches: ['alert_fired'],
      x: 910,
      y: 25,
      summary: 'Publica alert.created em pubsub:user:{id}:events para o sino/toast acender na hora no React.',
      adrs: ['ADR-013'],
      repoPath: 'apps/workers/cmd/sse-gateway/',
      concepts: ['in-app-notifications'],
      linkToFlow: { href: '06-tempo-real-sse.html', label: 'Ver detalhes no Fluxo 06 — Tempo Real (SSE) →' },
      roleInFlow:
        'Entrega instantânea no dashboard web: o Core Consumer publica alert.created no canal Redis do usuário e o Go SSE Gateway empurra o evento ao navegador aberto.',
      problemSolved:
        'Feedback imediato no aplicativo sem depender de latência de servidores de e-mail ou webhooks externos.',
      whyUsed:
        'Redis Pub/Sub + Go SSE Gateway mantém o PHP-FPM livre de conexões abertas.',
      failureImpact:
        'Se o usuário estiver offline no momento, o alerta já está salvo em in_app_notifications e aparece no sino assim que ele fizer login.',
      technicalDetails: [
        'Canal: <code>pubsub:user:{user_id}:events</code>.',
        'Detalhado por completo no <strong>Fluxo 06 — Tempo Real (SSE)</strong>.',
      ],
    },
    {
      id: 'outbox-alert',
      title: 'Outbox Relay Worker',
      tech: 'Laravel Worker (SKIP LOCKED)',
      layer: 'core',
      layerLabel: 'Core Domain · Background',
      icon: '🔁',
      phase: 'Fase 2 · Assincronismo',
      phaseNumber: 2,
      status: 'planned',
      branches: ['alert_fired'],
      x: 910,
      y: 320,
      summary: 'Lê alert.triggered pendentes com SKIP LOCKED e publica no RabbitMQ com traceparent.',
      adrs: ['ADR-012'],
      repoPath: 'apps/api/app/Console/Commands/',
      concepts: ['outbox-pattern', 'skip-locked'],
      roleInFlow:
        'Captura os eventos alert.triggered em outbox_events usando FOR UPDATE SKIP LOCKED e publica no exchange priceradar.events mantendo o mesmo trace_id desde a coleta.',
      problemSolved:
        'Garante que nenhuma notificação externa seja perdida por queda momentânea do RabbitMQ.',
      whyUsed:
        'Mesmo mecanismo confiável já usado no Fluxo 01.',
      failureImpact:
        'Se o Relay cair, os alertas ficam seguros em outbox_events e são entregues assim que o worker voltar.',
      technicalDetails: [
        '<code>FOR UPDATE SKIP LOCKED</code> permite múltiplas réplicas sem duplicidade.',
      ],
    },
    {
      id: 'rmq-alert',
      title: 'RabbitMQ (q.notifier.dispatch)',
      tech: 'Routing Key: alert.triggered',
      layer: 'queue',
      layerLabel: 'Mensageria · Background',
      icon: '🐇',
      phase: 'Fase 2 · Assincronismo',
      phaseNumber: 2,
      status: 'planned',
      branches: ['alert_fired'],
      x: 1340,
      y: 320,
      summary: 'Enfileira disparos de alerta para o Go Notification Worker com autoscaling KEDA (> 10).',
      adrs: ['ADR-005', 'ADR-008'],
      repoPath: 'infra/docker/rabbitmq/',
      concepts: ['rabbitmq'],
      roleInFlow:
        'Recebe alert.triggered e entrega para q.notifier.dispatch. Em promoções relâmpago (ex: Black Friday com centenas de alertas), absorve o pico e aciona KEDA.',
      problemSolved:
        'Impede que lentidão em servidores SMTP ou Discord trave o Core Consumer de ingestão de preços.',
      whyUsed:
        'Isolamento total de falhas e retries independentes por fila.',
      failureImpact:
        'Mensagens duráveis aguardam em disco caso o Go Notifier esteja reiniciando.',
      technicalDetails: [
        'Fila: <code>q.notifier.dispatch</code> (KEDA escala quando fila &gt; 10).',
      ],
    },
    {
      id: 'go-notifier',
      title: 'Go Notification Worker',
      tech: 'Go · ChannelSender Strategy',
      layer: 'go',
      layerLabel: 'Serviço Go · Stateless',
      icon: '📨',
      phase: 'Fase 2 · Go Workers',
      phaseNumber: 2,
      status: 'planned',
      branches: ['alert_fired'],
      x: 1770,
      y: 320,
      summary: 'Consome alert.triggered e despacha para cada canal habilitado usando ChannelSender adapters.',
      adrs: ['ADR-001', 'ADR-004'],
      repoPath: 'apps/workers/cmd/notifier/',
      concepts: ['go-workers', 'channel-strategy', 'idempotency'],
      roleInFlow:
        'Percorre a lista de channels do payload (e-mail, Discord, Webhook) e chama a implementação correspondente da interface ChannelSender em paralelo com timeouts curtos.',
      problemSolved:
        'Permite adicionar novos canais de notificação (Telegram, Slack) plugando apenas um novo adapter sem alterar o core.',
      whyUsed:
        'Go é ideal para disparar dezenas de requisições HTTP/SMTP concorrentes com baixo consumo de memória.',
      failureImpact:
        'Se um canal falhar (ex: webhook fora do ar), os outros canais (ex: e-mail) ainda são entregues e a falha fica registrada na auditoria.',
      technicalDetails: [
        'Interface <code>ChannelSender</code>: <code>EmailSender</code>, <code>DiscordWebhookSender</code>, <code>WebhookSender</code>.',
      ],
    },
    {
      id: 'ext-channels',
      title: 'Canais (SMTP / Discord / HMAC)',
      tech: 'Mailpit · Discord Embed · X-Signature-256',
      layer: 'edge',
      layerLabel: 'Entrega Externa',
      icon: '🌐',
      phase: 'Fase 2 · Canais',
      phaseNumber: 2,
      status: 'planned',
      branches: ['alert_fired'],
      x: 2200,
      y: 320,
      summary: 'Envia e-mail (Mailpit/SMTP), embed formatado no Discord e Webhook assinado com HMAC-SHA256.',
      adrs: ['ADR-004'],
      repoPath: 'apps/workers/internal/notifier/',
      concepts: ['hmac-webhook', 'channel-strategy'],
      roleInFlow:
        'Efetua a entrega real nos destinos configurados pelo usuário: e-mail HTML/texto (Mailpit em dev), card embed no Discord com preço anterior/atual e link, ou POST assinado com header X-Signature-256.',
      problemSolved:
        'Avisa o usuário onde ele preferir, com autenticidade garantida por assinatura HMAC em integrações de webhook.',
      whyUsed:
        'Mailpit em dev permite inspecionar e-mails localmente sem risco de enviar spam real.',
      failureImpact:
        'Erros transitórios de rede (5xx/timeout) seguem para retry com TTL; erros 4xx (webhook inválido) são auditados como failed.',
      technicalDetails: [
        'Webhook: header <code>X-Signature-256: sha256=...</code>.',
        'Discord: embed com preço anterior, atual, economia e link direto.',
      ],
    },
    {
      id: 'audit-delivery',
      title: 'Auditoria (alert_deliveries)',
      tech: 'notification.result → PostgreSQL',
      layer: 'response',
      layerLabel: 'Auditoria · Ramo A',
      icon: '📋',
      phase: 'Fase 2 · Auditoria',
      phaseNumber: 2,
      status: 'planned',
      branches: ['alert_fired'],
      x: 2620,
      y: 320,
      summary: 'Go Notifier publica notification.result e Core Consumer grava status sent/failed em alert_deliveries.',
      adrs: ['ADR-010'],
      repoPath: 'apps/api/app/Console/Commands/',
      concepts: ['in-app-notifications', 'postgresql'],
      roleInFlow:
        'Fecha o ciclo de observabilidade de negócio: o Go Notifier publica notification.result no RabbitMQ e o Core Consumer registra sent ou failed (+ error_message) na tabela alert_deliveries.',
      problemSolved:
        'Mantém rastreabilidade completa de cada entrega sem dar acesso ao PostgreSQL para o Go Notifier.',
      whyUsed:
        'Respeita a propriedade única do banco (ADR-010) e alimenta métricas Prometheus priceradar_notifications_sent_total{channel, status}.',
      failureImpact:
        'Se a auditoria atrasar, o usuário já recebeu a notificação nos canais e o registro fica na fila q.core.notification_audit até ser gravado.',
      technicalDetails: [
        'Fila: <code>q.core.notification_audit</code> (routing key <code>notification.result</code>).',
        'Tabela: <code>alert_deliveries (status, error_message, sent_at)</code>.',
      ],
    },
    {
      id: 'cooldown-block',
      title: 'Suprimido por Cooldown (24h)',
      tech: 'Anti-Spam · last_triggered_at',
      layer: 'error',
      layerLabel: 'Desvio · Ramo B',
      icon: '⏳',
      phase: 'Fase 2 · Alertas',
      phaseNumber: 2,
      status: 'planned',
      branches: ['cooldown_skip'],
      x: 470,
      y: 365,
      summary: 'Preço continua abaixo da meta, mas a regra já disparou há menos de cooldown_hours — evita spam.',
      adrs: ['ADR-011'],
      repoPath: 'apps/api/app/Services/Alerts/',
      concepts: ['alert-cooldown'],
      roleInFlow:
        'Bloqueia novos disparos repetitivos enquanto o preço ficar oscilando abaixo da meta dentro da janela configurada (padrão 24h), evitando saturar o e-mail/Discord do usuário.',
      problemSolved:
        'Impede que coletas recorrentes gerem dezenas de notificações idênticas para a mesma promoção.',
      whyUsed:
        'Simples, determinístico e configurável por regra (cooldown_hours).',
      failureImpact:
        'O novo preço continua salvo normalmente no histórico e visível na UI; apenas o envio repetido é suprimido.',
      technicalDetails: [
        'Condição: <code>last_triggered_at + cooldown_hours &gt; NOW()</code>.',
      ],
    },
    {
      id: 'no-match',
      title: 'Meta Não Atingida',
      tech: 'Sem Notificação',
      layer: 'client',
      layerLabel: 'Desvio · Ramo C',
      icon: '➖',
      phase: 'Fase 2 · Alertas',
      phaseNumber: 2,
      status: 'planned',
      branches: ['no_trigger'],
      x: 470,
      y: 670,
      summary: 'Preço acima do target_price e queda menor que drop_percentage: encerra sem gravar alerta.',
      adrs: ['ADR-011'],
      repoPath: 'apps/api/app/Services/Alerts/',
      concepts: ['continuous-aggregate'],
      roleInFlow:
        'Caminho mais frequente em coletas normais: o histórico foi atualizado no Fluxo 03, nenhuma regra de alerta foi satisfeita e o processamento encerra imediatamente.',
      problemSolved:
        'Mantém zero ruído de notificação e zero uso desnecessário de fila/workers.',
      whyUsed:
        'Avaliação em memória rápida após leitura da média 30d.',
      failureImpact:
        'Nenhum efeito colateral.',
      technicalDetails: [
        'Ex: Preço R$ 3.599,00 &gt; Meta R$ 3.400,00 → sem disparo.',
      ],
    },
  ],

  edges: [
    {
      id: 'a-e1-fire', from: 'alert-eval', to: 'pg-alert-tx', fromSide: 'right', toSide: 'left',
      flowType: 'sync', protocol: 'SQL ACID TX', phaseNumber: 2, status: 'planned',
      branches: ['alert_fired'],
      label: 'Meta Batida → TX + Outbox',
      labelOffsetY: -12,
      description: 'Condição satisfeita fora do cooldown: grava in_app_notifications, atualiza last_triggered_at e insere outbox alert.triggered.',
      rationale: 'Garante consistência atômica entre controle de cooldown e enfileiramento da notificação.',
      payload: `BEGIN;\nINSERT INTO in_app_notifications (user_id, alert_rule_id, title, message) VALUES (...);\nUPDATE alert_rules SET last_triggered_at = NOW() WHERE id = 15;\nINSERT INTO outbox_events (routing_key, payload, status) VALUES ('alert.triggered', '{...}', 'pending');\nCOMMIT;`,
    },
    {
      id: 'a-e1-cool', from: 'alert-eval', to: 'cooldown-block', fromSide: 'right', toSide: 'left',
      flowType: 'error', protocol: 'Cooldown Guard', phaseNumber: 2, status: 'planned',
      branches: ['cooldown_skip'],
      label: 'Em Cooldown (< 24h)',
      description: 'Regra satisfeita, mas último disparo ocorreu dentro da janela cooldown_hours.',
      rationale: 'Evita spam no e-mail e Discord do usuário.',
      payload: `rule_id: 15 | last_triggered_at: "há 4h" | cooldown_hours: 24\n-> SUPRIMIDO (anti-spam)`,
    },
    {
      id: 'a-e1-none', from: 'alert-eval', to: 'no-match', fromSide: 'right', toSide: 'left',
      flowType: 'sync', protocol: 'Rule Eval', phaseNumber: 2, status: 'planned',
      branches: ['no_trigger'],
      label: 'Acima da Meta',
      labelOffsetY: 12,
      description: 'Preço atual não atingiu o valor alvo nem a queda percentual configurada.',
      rationale: 'Encerra o fluxo sem acionar Outbox nem notificadores.',
      payload: `current_price: R$ 3.599,00 | target_price: R$ 3.400,00 -> NO_TRIGGER`,
    },
    {
      id: 'a-e2-sse', from: 'pg-alert-tx', to: 'sse-inapp', fromSide: 'right', toSide: 'left',
      flowType: 'realtime', protocol: 'Redis Pub/Sub', phaseNumber: 2, status: 'planned',
      branches: ['alert_fired'],
      label: 'alert.created (SSE)',
      description: 'Publica no canal Redis do usuário para exibir toast/badge no navegador em tempo real.',
      rationale: 'Experiência instantânea no app enquanto e-mail/webhooks rodam em background.',
      payload: `PUBLISH pubsub:user:7:events '{"type":"alert.created","title":"PS5 baixou para R$ 3.299,90!"}'`,
    },
    {
      id: 'a-e2-outbox', from: 'pg-alert-tx', to: 'outbox-alert', fromSide: 'right', toSide: 'left',
      flowType: 'async', protocol: 'Outbox Polling', phaseNumber: 2, status: 'planned',
      branches: ['alert_fired'],
      label: 'SKIP LOCKED',
      labelOffsetY: 12,
      description: 'Outbox Relay captura o evento alert.triggered pendente com segurança em paralelo.',
      rationale: 'Entrega garantida at-least-once mesmo sob quedas do broker.',
      payload: `SELECT * FROM outbox_events WHERE status = 'pending' FOR UPDATE SKIP LOCKED LIMIT 50;`,
    },
    {
      id: 'a-e3-rmq', from: 'outbox-alert', to: 'rmq-alert', fromSide: 'right', toSide: 'left',
      flowType: 'async', protocol: 'AMQP Publish', phaseNumber: 2, status: 'planned',
      branches: ['alert_fired'],
      label: 'alert.triggered',
      description: 'Publica o evento com preço atual, meta, média 30d e lista de canais habilitados.',
      rationale: 'Carrega todos os dados necessários para o Go Notifier operar 100% stateless.',
      payload: `{\n  "event_id": "0194b1a0-9a33...",\n  "payload": {\n    "product_title": "PlayStation 5 Slim 1TB",\n    "current_price_cents": 329990,\n    "target_price_cents": 340000,\n    "channels": [\n      { "type": "email", "target": "user@example.com" },\n      { "type": "discord_webhook", "target": "https://discord.com/api/webhooks/..." }\n    ]\n  }\n}`,
    },
    {
      id: 'a-e4-go', from: 'rmq-alert', to: 'go-notifier', fromSide: 'right', toSide: 'left',
      flowType: 'async', protocol: 'AMQP Consumer', phaseNumber: 2, status: 'planned',
      branches: ['alert_fired'],
      label: 'q.notifier.dispatch',
      description: 'Go Notification Worker consome o alerta e seleciona os ChannelSender adapters.',
      rationale: 'Isola I/O de provedores externos de notificação em goroutines leves.',
      payload: `Queue: q.notifier.dispatch\nChannels to send: [email, discord_webhook]`,
    },
    {
      id: 'a-e5-ext', from: 'go-notifier', to: 'ext-channels', fromSide: 'right', toSide: 'left',
      flowType: 'sync', protocol: 'SMTP / HTTPS POST', phaseNumber: 2, status: 'planned',
      branches: ['alert_fired'],
      label: 'SMTP + Discord + HMAC',
      description: 'Despacha simultaneamente para Mailpit/SMTP, Discord Webhook e Webhook genérico com X-Signature-256.',
      rationale: 'Entrega plugável e segura com verificação criptográfica opcional.',
      payload: `POST https://cliente.app/webhook\nX-Signature-256: sha256=9f86d081884c7d659a2feaa0c55ad015...\n\nSMTP -> Mailpit (user@example.com) -> 250 OK`,
    },
    {
      id: 'a-e6-audit', from: 'ext-channels', to: 'audit-delivery', fromSide: 'right', toSide: 'left',
      flowType: 'response', protocol: 'notification.result', phaseNumber: 2, status: 'planned',
      branches: ['alert_fired'],
      label: 'notification.result',
      description: 'Publica o resultado de cada canal para auditoria em alert_deliveries no PostgreSQL.',
      rationale: 'Mantém histórico de entregas e erros para diagnóstico e métricas Prometheus.',
      payload: `{\n  "alert_event_id": 108,\n  "deliveries": [\n    { "channel": "email", "status": "sent" },\n    { "channel": "discord_webhook", "status": "sent" }\n  ]\n}`,
    },
  ],

  steps: [
    { nodeId: 'alert-eval', edgeId: 'a-e1-fire', branches: ['alert_fired'], title: '1A. Condição de alerta atingida!', explanation: 'PS5 caiu para R$ 3.299,90 (abaixo da meta de R$ 3.400,00 e fora do cooldown). Inicia TX ACID no PostgreSQL.' },
    { nodeId: 'sse-inapp', highlightNodeId: 'pg-alert-tx', edgeId: 'a-e2-sse', branches: ['alert_fired'], title: '2A. Alerta In-App em tempo real via SSE', explanation: 'Notificação gravada em in_app_notifications e enviada via Redis Pub/Sub para acender o badge no React.' },
    { nodeId: 'outbox-alert', highlightNodeId: 'pg-alert-tx', edgeId: 'a-e2-outbox', branches: ['alert_fired'], title: '3A. [Background] Outbox Relay captura alert.triggered', explanation: 'Em segundo plano, o Relay busca o evento pendente com FOR UPDATE SKIP LOCKED.' },
    { nodeId: 'rmq-alert', highlightNodeId: 'outbox-alert', edgeId: 'a-e3-rmq', branches: ['alert_fired'], title: '4A. [Background] Publicação em q.notifier.dispatch', explanation: 'Evento alert.triggered entra na fila dedicada do notificador.' },
    { nodeId: 'go-notifier', highlightNodeId: 'rmq-alert', edgeId: 'a-e4-go', branches: ['alert_fired'], title: '5A. [Background] Go Notifier seleciona Channel Adapters', explanation: 'Worker em Go percorre os canais ativos do usuário (EmailSender, DiscordWebhookSender, WebhookSender).' },
    { nodeId: 'ext-channels', highlightNodeId: 'go-notifier', edgeId: 'a-e5-ext', branches: ['alert_fired'], title: '6A. [Background] Entrega SMTP + Discord + Webhook HMAC', explanation: 'Dispara e-mail no Mailpit, embed no Discord e POST assinado com X-Signature-256.' },
    { nodeId: 'audit-delivery', highlightNodeId: 'ext-channels', edgeId: 'a-e6-audit', branches: ['alert_fired'], title: '7A. [Background] Auditoria em alert_deliveries', explanation: 'Go Notifier publica notification.result e o Core Consumer grava status sent/failed no banco.' },
    { nodeId: 'cooldown-block', highlightNodeId: 'alert-eval', edgeId: 'a-e1-cool', branches: ['cooldown_skip'], title: '1B. Alerta suprimido por Cooldown (24h)', explanation: 'A regra já disparou há poucas horas; o motor suprime para evitar spam.' },
    { nodeId: 'no-match', highlightNodeId: 'alert-eval', edgeId: 'a-e1-none', branches: ['no_trigger'], title: '1C. Meta não atingida — sem disparo', explanation: 'Preço acima da meta configurada; fluxo encerra sem acionar filas.' },
  ],

  simulations: [
    {
      id: 'sim-alert-fire',
      branch: 'alert_fired',
      title: '🔔 Meta Atingida (In-App + E-mail + Discord)',
      inputUrl: 'PS5 Slim · R$ 3.299,90 <= Meta R$ 3.400,00',
      traceId: '4bf92f3577b34da6a3ce929d0e0e4736',
      description: 'Acompanhe o alerta disparando na hora no In-App (SSE) e seguindo em background pelo Outbox + Go Notifier até Mailpit, Discord e auditoria.',
      hops: [
        {
          fromNode: 'alert-eval', toNode: 'pg-alert-tx', edgeId: 'a-e1-fire', packetLabel: 'TX Alerta',
          title: '1. Meta atingida! Grava In-App + Outbox na mesma TX',
          explanation: 'R$ 3.299,90 <= R$ 3.400,00 e cooldown livre! Grava in_app_notifications, marca last_triggered_at = NOW() e insere outbox alert.triggered.',
          dataSnapshot: `Rule #15 (target_price): 329990 <= 340000 -> MATCH!\nBEGIN -> INSERT in_app_notifications, UPDATE last_triggered_at, INSERT outbox_events -> COMMIT`,
          monitors: [
            { title: '🗄️ PostgreSQL', badge: 'TX Commit ✓', rows: [{ label: 'in_app_notifications', text: '#51 | "PS5 baixou para R$ 3.299,90!" (não lida)', updated: true }, { label: 'alert_rules #15', text: 'last_triggered_at = NOW() (cooldown 24h iniciado)', updated: true }, { label: 'outbox_events', text: '#201 | alert.triggered | status: pending', updated: true }] },
            { title: '📨 Canais Externos', badge: '0 enviados', note: 'Aguardando Outbox Relay.' },
          ],
        },
        {
          fromNode: 'pg-alert-tx', toNode: 'sse-inapp', edgeId: 'a-e2-sse', packetLabel: 'SSE Push',
          title: '2. Alerta In-App acende no navegador em tempo real',
          explanation: 'O sino de notificações no React acende imediatamente via Redis Pub/Sub + Go SSE Gateway.',
          dataSnapshot: `PUBLISH pubsub:user:7:events\n{\n  "type": "alert.created",\n  "title": "PS5 Slim atingiu R$ 3.299,90!"\n}`,
          monitors: [
            { title: '🖥️ Tela do Usuário (SSE)', badge: 'Tempo Real', preview: { tone: 'success', title: '🔔 Novo Alerta: PS5 Slim por R$ 3.299,90!', text: 'R$ 100,10 abaixo da sua meta (MegaStore).' } },
            { title: '📨 Canais Externos', badge: 'Em background', note: 'E-mail e Discord seguem pelo Outbox.' },
          ],
        },
        {
          fromNode: 'pg-alert-tx', toNode: 'outbox-alert', edgeId: 'a-e2-outbox', packetLabel: 'SKIP LOCKED',
          title: '3. [Background] Outbox Relay captura alert.triggered',
          explanation: 'O Relay seleciona o evento #201 usando FOR UPDATE SKIP LOCKED.',
          dataSnapshot: `SELECT * FROM outbox_events WHERE status = 'pending' FOR UPDATE SKIP LOCKED;\n-- Capturado: #201 (alert.triggered)`,
          monitors: [
            { title: '🗄️ PostgreSQL', badge: 'Outbox', rows: [{ label: 'outbox_events #201', text: 'LOCKED pelo Relay', updated: true }] },
            { title: '🐇 RabbitMQ', badge: 'q.notifier.dispatch: 0', note: 'Preparando publicação.' },
          ],
        },
        {
          fromNode: 'outbox-alert', toNode: 'rmq-alert', edgeId: 'a-e3-rmq', packetLabel: 'alert.triggered',
          title: '4. [Background] Publicado em q.notifier.dispatch',
          explanation: 'Outbox marcado como published e fila q.notifier.dispatch recebe o alerta.',
          dataSnapshot: `Routing Key: alert.triggered\nchannels: [email, discord_webhook]`,
          monitors: [
            { title: '🗄️ PostgreSQL', badge: 'Published ✓', rows: [{ label: 'outbox_events #201', text: 'status: published ✓', updated: true }] },
            { title: '🐇 RabbitMQ', badge: 'q.notifier.dispatch: 1', note: '1 alerta aguardando Go Notifier.' },
          ],
        },
        {
          fromNode: 'rmq-alert', toNode: 'go-notifier', edgeId: 'a-e4-go', packetLabel: 'Go Notifier',
          title: '5. [Background] Go Notifier instancia Channel Adapters',
          explanation: 'O worker consome da fila (contador volta a 0) e prepara EmailSender e DiscordWebhookSender.',
          dataSnapshot: `Worker: go-notifier-pod-1\nAdapters: [EmailSender, DiscordWebhookSender]`,
          monitors: [
            { title: '🐇 RabbitMQ', badge: 'q.notifier.dispatch: 0', note: 'Consumido pelo Go Notifier.' },
            { title: '📨 Canais Externos', badge: 'Enviando...', note: 'Disparando SMTP e Discord em paralelo.' },
          ],
        },
        {
          fromNode: 'go-notifier', toNode: 'ext-channels', edgeId: 'a-e5-ext', packetLabel: 'SMTP+Discord',
          title: '6. [Background] E-mail + Embed Discord entregues',
          explanation: 'Mailpit aceita o e-mail (250 OK) e o Discord recebe o embed colorido com o link da oferta (204 No Content).',
          dataSnapshot: `SMTP (Mailpit) -> 250 OK (user@example.com)\nDiscord Webhook -> 204 No Content (Embed enviado)`,
          monitors: [
            { title: '📨 Canais Externos', badge: '2/2 Entregues ✓', rows: [{ label: 'E-mail (Mailpit)', text: '250 OK · enviado', updated: true }, { label: 'Discord', text: '204 No Content · embed publicado', updated: true }] },
          ],
        },
        {
          fromNode: 'ext-channels', toNode: 'audit-delivery', edgeId: 'a-e6-audit', packetLabel: 'Auditoria',
          title: '7. [Background] Resultado auditado em alert_deliveries',
          explanation: 'Go Notifier publica notification.result e o Core Consumer grava o histórico final de entrega em alert_deliveries.',
          dataSnapshot: `INSERT INTO alert_deliveries (alert_rule_id=15, channel='email', status='sent')\nINSERT INTO alert_deliveries (alert_rule_id=15, channel='discord', status='sent')`,
          monitors: [
            { title: '📋 Auditoria (alert_deliveries)', badge: 'Completo ✓', preview: { tone: 'success', title: '✅ Ciclo ponta a ponta concluído!', text: 'In-App (SSE) + E-mail + Discord entregues e auditados.' } },
          ],
        },
      ],
    },
    {
      id: 'sim-alert-cool',
      branch: 'cooldown_skip',
      title: '⏳ Suprimido por Cooldown (Anti-Spam)',
      inputUrl: 'PS5 Slim · R$ 3.299,90 (já alertado há 4h)',
      traceId: '11223344556677889900aabbccddeeff',
      description: 'Duas horas depois, outra coleta vê o mesmo preço baixo. Veja o Cooldown de 24h evitar spam.',
      hops: [
        {
          fromNode: 'alert-eval', toNode: 'cooldown-block', edgeId: 'a-e1-cool', packetLabel: 'Cooldown 24h',
          title: '1. Preço abaixo da meta, mas dentro do Cooldown',
          explanation: 'last_triggered_at foi há apenas 4h e cooldown_hours = 24h. O motor bloqueia novo disparo para não incomodar o usuário.',
          dataSnapshot: `rule_id: 15\ncurrent_price: 329990 <= 340000 (TRUE)\nlast_triggered_at: há 4h (< 24h) -> SUPRIMIDO`,
          monitors: [
            { title: '⏳ Cooldown', badge: '20h restantes', preview: { tone: 'pending', title: '⏳ Spam evitado com sucesso', text: '0 e-mails duplicados · 0 mensagens no Discord.' } },
          ],
        },
      ],
    },
    {
      id: 'sim-alert-none',
      branch: 'no_trigger',
      title: '➖ Preço Acima da Meta (Sem Alerta)',
      inputUrl: 'PS5 Slim · R$ 3.599,00 > Meta R$ 3.400,00',
      traceId: 'aa00bb11cc22dd33ee44ff5566778899',
      description: 'Coleta normal onde o preço não atingiu a meta nem a queda percentual configurada.',
      hops: [
        {
          fromNode: 'alert-eval', toNode: 'no-match', edgeId: 'a-e1-none', packetLabel: 'Sem Alerta',
          title: '1. Meta não atingida — encerra imediatamente',
          explanation: 'R$ 3.599,00 está acima da meta (R$ 3.400,00) e apenas 2,2% abaixo da média 30d. Nenhuma fila é acionada.',
          dataSnapshot: `current_price: 359900\ntarget_price:  340000 -> FALSE\ndrop_vs_30d:   -2.2% (meta: -15%) -> FALSE`,
          monitors: [
            { title: '🔔 Motor de Alertas', badge: '0 disparos', preview: { tone: '', title: '➖ Nenhuma condição atingida', text: 'Preço salvo no histórico; aguardando próxima coleta.' } },
          ],
        },
      ],
    },
  ],
};
