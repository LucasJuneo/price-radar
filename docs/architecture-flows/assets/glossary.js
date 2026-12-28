/* ==========================================================================
   Price Radar — Glossário Global de Tecnologias e Padrões Arquiteturais
   Reaproveitado automaticamente por todos os fluxos no painel "Aprender"
   e na aba "Glossário do Projeto" do Hub (index.html).
   ========================================================================== */

window.GLOSSARY = {
  'react-ts': {
    name: 'React + TypeScript (Vite)',
    category: 'Tecnologia · Frontend',
    accent: '#38bdf8',
    whatIs:
      'Biblioteca JavaScript para interfaces reativas (React) combinada com tipagem estática (TypeScript) e bundler ultrarrápido (Vite).',
    whyExists:
      'Permite atualizar partes específicas da tela (como um card mudando de pending para active) sem recarregar a página, enquanto o TypeScript garante que os campos esperados da API não quebrem em silêncio.',
    inPriceRadar:
      'Usado no Dashboard (apps/web/) para gerenciar watchlists, cadastrar links, renderizar gráficos históricos e receber alertas em tempo real via SSE.',
    flows: [
      { label: 'Fluxo 01 · Cadastro', href: '01-cadastro-produto-link.html' },
      { label: 'Fluxo 03 · Ingestão & EAN', href: '03-ingestao-normalizacao-ean.html' },
    ],
  },

  'ingress': {
    name: 'Ingress / Reverse Proxy (NGINX / Traefik)',
    category: 'Infraestrutura · Borda',
    accent: '#6366f1',
    whatIs:
      'Camada de entrada que recebe todas as requisições externas (HTTPS) e as direciona internamente para o serviço correto com base no caminho da URL.',
    whyExists:
      'Evita expor serviços internos diretamente na internet, centraliza certificados TLS/HTTPS (cert-manager) e permite aplicar limites de taxa e roteamento fino.',
    inPriceRadar:
      'Separa /api/* (tráfego REST rápido para o Laravel) de /events/* (conexões longas SSE para o Go SSE Gateway).',
    flows: [{ label: 'Fluxo 01 · Cadastro', href: '01-cadastro-produto-link.html' }],
  },

  'laravel-sanctum': {
    name: 'PHP 8.4 / Laravel + Sanctum',
    category: 'Tecnologia · Backend Core',
    accent: '#f43f5e',
    whatIs:
      'Framework backend maduro em PHP para regras de negócio, ORM, validações e APIs REST, com o pacote Sanctum fornecendo autenticação via Bearer Token stateless.',
    whyExists:
      'Acelera a construção de domínios ricos (usuários, listas, regras de alerta, migrações de banco) com convenções claras e ecossistema estável.',
    inPriceRadar:
      'É o único dono do banco PostgreSQL/TimescaleDB (ADR-010). Concentra todo o domínio de negócio e delega tarefas pesadas de rede/concorrência para workers em Go.',
    flows: [
      { label: 'Fluxo 01 · Cadastro', href: '01-cadastro-produto-link.html' },
      { label: 'Fluxo 03 · Ingestão & EAN', href: '03-ingestao-normalizacao-ean.html' },
      { label: 'Fluxo 04 · Alertas', href: '04-alertas-notificacoes.html' },
    ],
  },

  'anti-ssrf': {
    name: 'Proteção Anti-SSRF (Domain Allowlist)',
    category: 'Padrão de Segurança',
    accent: '#ef4444',
    whatIs:
      'SSRF (Server-Side Request Forgery) é um ataque onde um usuário envia uma URL maliciosa (ex: http://169.254.169.254 ou http://localhost:5432) para enganar o servidor e fazê-lo acessar serviços internos.',
    whyExists:
      'Como o Price Radar recebe links informados pelo usuário e depois um worker faz requisições HTTP nesses links, aceitar qualquer URL seria uma brecha crítica de segurança.',
    inPriceRadar:
      'A Core API só aceita domínios explicitamente cadastrados na tabela stores (allowlist) com StoreAdapter conhecido — qualquer outro link retorna HTTP 422 antes de tocar no banco ou na fila.',
    flows: [{ label: 'Fluxo 01 · Cadastro', href: '01-cadastro-produto-link.html' }],
  },

  'url-canonicalization': {
    name: 'Canonicalização de URL',
    category: 'Padrão de Dados',
    accent: '#f43f5e',
    whatIs:
      'Processo de normalizar uma URL removendo parâmetros irrelevantes (como ?utm_source=..., ?ref=afiliado, fragmentos #) e extraindo o identificador estável do produto na loja (external_id).',
    whyExists:
      'Sem canonicalização, dois usuários colando o mesmo produto com links de campanhas diferentes criariam ofertas duplicadas e desperdício de coleta.',
    inPriceRadar:
      'Transforma links sujos em um par único (store_id, external_id) + canonical_url limpa antes de consultar o banco.',
    flows: [{ label: 'Fluxo 01 · Cadastro', href: '01-cadastro-produto-link.html' }],
  },

  'global-deduplication': {
    name: 'Deduplicação Global de Ofertas',
    category: 'Padrão de Arquitetura',
    accent: '#10b981',
    whatIs:
      'Estratégia onde o catálogo de ofertas (store_listings) é compartilhado internamente: se 500 usuários monitoram o mesmo PS5 na mesma loja, existe apenas 1 oferta coletada periodicamente.',
    whyExists:
      'Reduz drasticamente chamadas HTTP às lojas (evitando bloqueios/rate limit), economiza banco de dados e entrega histórico instantâneo para novos seguidores.',
    inPriceRadar:
      'Garantida pelo índice UNIQUE (store_id, external_id) no PostgreSQL. Cada usuário mantém sua privacidade pois só enxerga itens vinculados às suas próprias watchlists.',
    flows: [{ label: 'Fluxo 01 · Cadastro', href: '01-cadastro-produto-link.html' }],
  },

  'postgresql': {
    name: 'PostgreSQL',
    category: 'Tecnologia · Banco Relacional',
    accent: '#3b82f6',
    whatIs:
      'Banco de dados relacional open-source reconhecido por confiabilidade, transações ACID estritas, índices avançados (parciais, únicos) e suporte a JSONB.',
    whyExists:
      'Ideal para dados transacionais que exigem consistência forte: usuários, watchlists, regras de alerta, unicidade de ofertas e controle de filas Outbox.',
    inPriceRadar:
      'Armazena todas as tabelas de domínio e infraestrutura (outbox_events, processed_events), sob propriedade exclusiva do Laravel.',
    flows: [
      { label: 'Fluxo 01 · Cadastro', href: '01-cadastro-produto-link.html' },
      { label: 'Fluxo 03 · Ingestão & EAN', href: '03-ingestao-normalizacao-ean.html' },
      { label: 'Fluxo 04 · Alertas', href: '04-alertas-notificacoes.html' },
    ],
  },

  'timescaledb': {
    name: 'TimescaleDB (Extensão de Séries Temporais)',
    category: 'Tecnologia · Time-Series',
    accent: '#06b6d4',
    whatIs:
      'Extensão nativa do PostgreSQL especializada em séries temporais (dados indexados por data/hora, como histórico de preços coletados ao longo de meses).',
    whyExists:
      'Em tabelas comuns, consultas de histórico (ex: "média de preço dos últimos 30 dias" em milhões de registros) ficam lentas. O TimescaleDB particiona os dados automaticamente por tempo (Hypertables) e pré-calcula agregações (Continuous Aggregates).',
    inPriceRadar:
      'Particiona price_snapshots em chunks de 7 dias e mantém a view materializada price_daily_stats para gráficos rápidos e cálculo da média de 30 dias nos alertas.',
    flows: [
      { label: 'Fluxo 01 · Cadastro', href: '01-cadastro-produto-link.html' },
      { label: 'Fluxo 03 · Ingestão & EAN', href: '03-ingestao-normalizacao-ean.html' },
      { label: 'Fluxo 04 · Alertas', href: '04-alertas-notificacoes.html' },
    ],
  },

  'outbox-pattern': {
    name: 'Transactional Outbox Pattern',
    category: 'Padrão de Consistência Distribuída',
    accent: '#a855f7',
    whatIs:
      'Padrão onde, em vez de publicar direto no RabbitMQ durante a requisição HTTP, o serviço grava o evento numa tabela local (outbox_events) dentro da MESMA transação SQL do dado de negócio. Um worker separado (Relay) lê essa tabela e publica no broker.',
    whyExists:
      'Resolve o problema de "Dual Write": não existe transação atômica entre PostgreSQL e RabbitMQ. Sem Outbox, se o RabbitMQ cair ou a aplicação reiniciar após o COMMIT no banco, o evento se perde para sempre.',
    inPriceRadar:
      'Usado no cadastro de oferta inédita (price.check.immediate) e no disparo de alertas (alert.triggered), garantindo entrega confiável at-least-once.',
    flows: [
      { label: 'Fluxo 01 · Cadastro', href: '01-cadastro-produto-link.html' },
      { label: 'Fluxo 04 · Alertas', href: '04-alertas-notificacoes.html' },
    ],
  },

  'skip-locked': {
    name: 'FOR UPDATE SKIP LOCKED',
    category: 'Padrão SQL · Concorrência',
    accent: '#a855f7',
    whatIs:
      'Cláusula SQL do PostgreSQL que trava as linhas selecionadas para o worker atual e faz outros workers paralelos "pularem" essas linhas em vez de ficarem esperando o lock liberar.',
    whyExists:
      'Permite escalar vários processos do Outbox Relay simultaneamente sem que dois workers leiam e publiquem o mesmo evento ao mesmo tempo, e sem causar gargalo de fila de espera no banco.',
    inPriceRadar:
      'O Outbox Relay usa SELECT ... WHERE status = pending FOR UPDATE SKIP LOCKED LIMIT 50 para processar lotes com segurança em paralelo.',
    flows: [
      { label: 'Fluxo 01 · Cadastro', href: '01-cadastro-produto-link.html' },
      { label: 'Fluxo 04 · Alertas', href: '04-alertas-notificacoes.html' },
    ],
  },

  'rabbitmq': {
    name: 'RabbitMQ (Topic Exchange)',
    category: 'Tecnologia · Mensageria',
    accent: '#a855f7',
    whatIs:
      'Message broker (sistema de filas) que desacopla quem produz um evento de quem o processa, usando Exchanges (roteadores) e Queues (filas) via protocolo AMQP.',
    whyExists:
      'Absorve picos de carga, permite priorizar filas (ex: cadastro imediato vs. coleta agendada), oferece retries com backoff e Dead Letter Queues (DLQ) para mensagens com falha.',
    inPriceRadar:
      'O Topic Exchange priceradar.events conecta Laravel e Go Workers usando routing keys versionadas (price.check.*, price.collected, alert.triggered, notification.result).',
    flows: [
      { label: 'Fluxo 01 · Cadastro', href: '01-cadastro-produto-link.html' },
      { label: 'Fluxo 02 · Coleta', href: '02-coleta-precos.html' },
      { label: 'Fluxo 03 · Ingestão & EAN', href: '03-ingestao-normalizacao-ean.html' },
      { label: 'Fluxo 04 · Alertas', href: '04-alertas-notificacoes.html' },
    ],
  },

  'go-workers': {
    name: 'Go (Golang) Workers',
    category: 'Tecnologia · Serviços Assíncronos',
    accent: '#06b6d4',
    whatIs:
      'Linguagem compilada de tipagem estática criada para alta concorrência (goroutines leves), baixo consumo de memória e binários Docker minúsculos (~15–20 MB).',
    whyExists:
      'Enquanto o PHP/Laravel é ótimo para o domínio HTTP/ORM, tarefas de I/O massivo em paralelo (coletar centenas de lojas simultaneamente, enviar webhooks ou manter conexões SSE) consomem muito menos recursos em Go.',
    inPriceRadar:
      'Os serviços em Go (Collector, Notifier, SSE Gateway) são 100% stateless e nunca acessam o PostgreSQL diretamente — comunicam-se apenas por RabbitMQ, Redis e HTTP.',
    flows: [
      { label: 'Fluxo 01 · Cadastro', href: '01-cadastro-produto-link.html' },
      { label: 'Fluxo 02 · Coleta', href: '02-coleta-precos.html' },
      { label: 'Fluxo 04 · Alertas', href: '04-alertas-notificacoes.html' },
    ],
  },

  'http-202': {
    name: 'HTTP 202 Accepted (Resposta Assíncrona)',
    category: 'Padrão REST / UX',
    accent: '#10b981',
    whatIs:
      'Código de status HTTP que significa: "recebi e validei seu pedido com sucesso, mas o processamento pesado terminará em segundo plano".',
    whyExists:
      'Evita deixar o usuário preso em um loading infinito enquanto o servidor consulta sites externos lentos (que podem levar segundos ou sofrer retry).',
    inPriceRadar:
      'Retornado quando a oferta é inédita: a UI já exibe o card como pending e atualiza sozinha via SSE assim que o Go Collector concluir a primeira coleta.',
    flows: [{ label: 'Fluxo 01 · Cadastro', href: '01-cadastro-produto-link.html' }],
  },

  /* --- Novos conceitos (Onda 1: Fluxos 02, 03 e 04) --- */
  'redis-lock': {
    name: 'Distributed Lock no Redis',
    category: 'Padrão de Concorrência Distribuída',
    accent: '#ef4444',
    whatIs:
      'Trava temporária em memória (chave Redis com SET NX EX + token único de liberação) que impede dois workers diferentes de processarem o mesmo recurso ao mesmo tempo.',
    whyExists:
      'Se o Scheduler agendar uma coleta no mesmo instante em que um usuário pediu coleta imediata, dois Go Workers poderiam bater na mesma URL da loja simultaneamente.',
    inPriceRadar:
      'Chave lock:listing:{store_listing_id} (TTL 60s) no Go Collector garante que apenas 1 goroutine colete aquela oferta por vez.',
    flows: [{ label: 'Fluxo 02 · Coleta', href: '02-coleta-precos.html' }],
  },

  'rate-limiting': {
    name: 'Rate Limiting Distribuído por Loja',
    category: 'Padrão de Resiliência',
    accent: '#f59e0b',
    whatIs:
      'Controle centralizado no Redis (Token Bucket / Sliding Window) que limita quantas requisições por minuto todos os workers somados podem fazer contra um mesmo domínio.',
    whyExists:
      'Sem rate limit global, escalar 10 réplicas do Go Collector bombardearia a mesma loja simultaneamente, disparando bloqueios HTTP 429 (Too Many Requests).',
    inPriceRadar:
      'Chave ratelimit:store:{store_slug} respeita o campo rate_limit_rpm configurado por loja (ex: 30 req/min).',
    flows: [{ label: 'Fluxo 02 · Coleta', href: '02-coleta-precos.html' }],
  },

  'store-adapter': {
    name: 'Padrão Adapter / Strategy (StoreAdapter)',
    category: 'Padrão de Design',
    accent: '#06b6d4',
    whatIs:
      'Interface comum (StoreAdapter) com uma implementação específica para cada loja, isolando como os dados são extraídos (HTML JSON-LD, API REST JSON ou CSS selectors).',
    whyExists:
      'Cada marketplace tem seu próprio formato de página/API. O padrão Adapter permite adicionar novas lojas (ou trocar mocks por APIs reais) sem alterar o motor principal do coletor.',
    inPriceRadar:
      'MegaStoreAdapter (JSON-LD com EAN), TechAPIAdapter (JSON com EAN) e BargainShopAdapter (HTML CSS sem EAN) devolvem o mesmo struct PriceObservation.',
    flows: [{ label: 'Fluxo 02 · Coleta', href: '02-coleta-precos.html' }],
  },

  'circuit-breaker': {
    name: 'Circuit Breaker por Loja',
    category: 'Padrão de Resiliência',
    accent: '#f97316',
    whatIs:
      'Mecanismo de proteção (Closed → Open → Half-Open) que "abre o disjuntor" e interrompe chamadas contra uma loja que está falhando repetidamente (5xx / timeouts), evitando efeito cascata.',
    whyExists:
      'Se uma loja externa ficar fora do ar, continuar tentando centenas de requisições com timeout de 10s trava goroutines e desperdiça recursos. O disjuntor falha rápido e testa novamente depois de um intervalo.',
    inPriceRadar:
      'Implementado por store_slug no Go Collector (ex: sony/gobreaker), isolando falhas da MegaStore sem afetar coletas na TechAPI ou BargainShop.',
    flows: [{ label: 'Fluxo 02 · Coleta', href: '02-coleta-precos.html' }],
  },

  'mock-marketplace': {
    name: 'Mock Marketplace Service (+ Chaos)',
    category: 'Infraestrutura · Simulador',
    accent: '#6366f1',
    whatIs:
      'Serviço HTTP próprio em Go que simula 3 lojas realistas (HTML JSON-LD, API REST JSON e HTML simples sem EAN), com oscilação contínua de preços e injeção controlada de falhas.',
    whyExists:
      'Permite estudar scraping, normalização, séries temporais, retries, Circuit Breaker e alertas sem depender de bloqueios anti-bot de lojas reais.',
    inPriceRadar:
      'Serve megastore.mock, techapi.mock e bargain.mock + endpoints /admin/chaos para injetar 429, 500, latência e quedas súbitas de preço.',
    flows: [{ label: 'Fluxo 02 · Coleta', href: '02-coleta-precos.html' }],
  },

  'idempotency': {
    name: 'Idempotência por event_id (UUIDv7)',
    category: 'Padrão de Consistência Distribuída',
    accent: '#10b981',
    whatIs:
      'Garantia de que processar a mesma mensagem 2 ou 3 vezes (comum em entregas at-least-once de filas) produz exatamente o mesmo efeito de processá-la 1 única vez.',
    whyExists:
      'Em sistemas com RabbitMQ + Outbox, uma reconexão de rede pode reentregar uma mensagem já processada. Sem idempotência, gravaríamos snapshots duplicados ou dispararíamos alertas repetidos.',
    inPriceRadar:
      'Tabela processed_events (PK: event_id + consumer_name) no PostgreSQL verificada dentro da transação do Core Consumer.',
    flows: [
      { label: 'Fluxo 03 · Ingestão & EAN', href: '03-ingestao-normalizacao-ean.html' },
      { label: 'Fluxo 04 · Alertas', href: '04-alertas-notificacoes.html' },
    ],
  },

  'ean-gtin': {
    name: 'Normalização de Catálogo por EAN / GTIN',
    category: 'Padrão de Dados',
    accent: '#38bdf8',
    whatIs:
      'Uso do código de barras internacional único do produto (EAN-13 / GTIN) extraído de metadados schema.org/Product (JSON-LD) ou APIs para identificar que duas ofertas em lojas diferentes são o mesmo produto físico.',
    whyExists:
      'Títulos de produtos variam muito entre lojas ("PS5 Slim Digital" vs "Console PlayStation 5 1TB"). O EAN permite agrupar ofertas automaticamente sob 1 único Product canônico para comparar preços lado a lado.',
    inPriceRadar:
      'Coluna products.ean com índice UNIQUE parcial (WHERE ean IS NOT NULL). Quando ausente (BargainShop), nasce um produto provisório elegível para merge manual.',
    flows: [{ label: 'Fluxo 03 · Ingestão & EAN', href: '03-ingestao-normalizacao-ean.html' }],
  },

  'continuous-aggregate': {
    name: 'Continuous Aggregate (TimescaleDB)',
    category: 'Tecnologia · Time-Series',
    accent: '#06b6d4',
    whatIs:
      'View materializada incremental do TimescaleDB que pré-calcula estatísticas por janela de tempo (ex: min, max e média diária de preço) automaticamente conforme novos dados chegam.',
    whyExists:
      'Calcular médias de 30 dias ou gráficos de 90 dias lendo milhões de linhas brutas a cada acesso sobrecarregaria o banco.',
    inPriceRadar:
      'A view price_daily_stats acelera os gráficos históricos do dashboard e alimenta instantaneamente a média de 30 dias usada nas regras de alerta de queda percentual.',
    flows: [
      { label: 'Fluxo 03 · Ingestão & EAN', href: '03-ingestao-normalizacao-ean.html' },
      { label: 'Fluxo 04 · Alertas', href: '04-alertas-notificacoes.html' },
    ],
  },

  'manual-merge': {
    name: 'Fallback Manual Assistido (/merge)',
    category: 'Padrão de Domínio',
    accent: '#f59e0b',
    whatIs:
      'Fluxo onde ofertas coletadas sem código EAN/GTIN nascem em um Product provisório e podem ser vinculadas manualmente pelo usuário a um produto canônico existente.',
    whyExists:
      'No mundo real nem toda loja publica EAN estruturado. Sem fallback assistido, ofertas da BargainShop nunca poderiam ser comparadas com ofertas da MegaStore ou TechAPI.',
    inPriceRadar:
      'Endpoint POST /api/v1/listings/{id}/merge move a store_listing para o Product canônico escolhido pelo usuário.',
    flows: [{ label: 'Fluxo 03 · Ingestão & EAN', href: '03-ingestao-normalizacao-ean.html' }],
  },

  'cache-invalidation': {
    name: 'Invalidação de Cache Orientada a Eventos',
    category: 'Padrão de Performance',
    accent: '#ef4444',
    whatIs:
      'Em vez de esperar o TTL do cache expirar, o serviço que grava um novo preço remove explicitamente a chave de cache afetada no Redis assim que a transação confirma.',
    whyExists:
      'Mantém listas públicas (/s/{slug}) ultrarrápidas em Redis sem exibir preços defasados após uma coleta recente.',
    inPriceRadar:
      'Após gravar price_snapshots, o Core Consumer invalida cache:public_list:{share_slug} das watchlists públicas que contêm aquela oferta.',
    flows: [{ label: 'Fluxo 03 · Ingestão & EAN', href: '03-ingestao-normalizacao-ean.html' }],
  },

  'alert-cooldown': {
    name: 'Cooldown / Deduplicação de Alertas',
    category: 'Padrão de Domínio',
    accent: '#f59e0b',
    whatIs:
      'Janela mínima configurável (padrão 24h) entre dois disparos consecutivos da mesma regra de alerta enquanto o preço permanecer abaixo da meta.',
    whyExists:
      'Sem cooldown, uma oferta coletada a cada 2 minutos ou 6 horas bombardearia o e-mail e o Discord do usuário com dezenas de alertas repetidos pelo mesmo desconto.',
    inPriceRadar:
      'Colunas cooldown_hours e last_triggered_at em alert_rules avaliadas pelo motor de alertas antes de gravar in_app_notifications e alert.triggered.',
    flows: [{ label: 'Fluxo 04 · Alertas', href: '04-alertas-notificacoes.html' }],
  },

  'channel-strategy': {
    name: 'Channel Adapters / Strategy (Notificações)',
    category: 'Padrão de Design',
    accent: '#06b6d4',
    whatIs:
      'Interface comum ChannelSender no Go Notification Worker com implementações plugáveis para cada canal de entrega (EmailSender, WebhookSender, DiscordWebhookSender).',
    whyExists:
      'Permite adicionar novos canais (ex: Telegram, Slack, Push) sem alterar o consumo da fila RabbitMQ nem o motor de avaliação de regras no Laravel.',
    inPriceRadar:
      'Cada usuário habilita seus canais em notification_channels (com config criptografada) e o Go Notifier despacha apenas para os canais ativos.',
    flows: [{ label: 'Fluxo 04 · Alertas', href: '04-alertas-notificacoes.html' }],
  },

  'hmac-webhook': {
    name: 'Assinatura HMAC-SHA256 em Webhooks',
    category: 'Padrão de Segurança',
    accent: '#ef4444',
    whatIs:
      'Assinatura criptográfica enviada no header X-Signature-256 calculada sobre o corpo JSON usando um segredo compartilhado entre remetente e destinatário.',
    whyExists:
      'Permite que o sistema externo que recebe o webhook confirme que a requisição realmente veio do Price Radar e não foi adulterada no caminho.',
    inPriceRadar:
      'O WebhookSender em Go assina cada POST com HMAC-SHA256 quando o usuário configura um secret no canal de webhook.',
    flows: [{ label: 'Fluxo 04 · Alertas', href: '04-alertas-notificacoes.html' }],
  },

  'in-app-notifications': {
    name: 'Notificação In-App + Auditoria de Entrega',
    category: 'Padrão de Produto & Auditoria',
    accent: '#10b981',
    whatIs:
      'Persistência do alerta em tabela própria (in_app_notifications) para sino/badge na interface + registro de sucesso/falha por canal externo (alert_deliveries).',
    whyExists:
      'Mesmo se um servidor SMTP ou webhook externo falhar, o usuário nunca perde o histórico do alerta dentro do dashboard, e a equipe consegue auditar entregas com erro.',
    inPriceRadar:
      'Core Consumer grava in_app_notifications + publica no Redis Pub/Sub (SSE) imediatamente, e depois audita notification.result em alert_deliveries.',
    flows: [{ label: 'Fluxo 04 · Alertas', href: '04-alertas-notificacoes.html' }],
  },

  /* --- Novos conceitos (Onda 2: Fluxos 05, 06, 07 e 08) --- */
  'cache-aside': {
    name: 'Padrão Cache-Aside (Lazy Loading)',
    category: 'Padrão de Performance',
    accent: '#ef4444',
    whatIs:
      'Estratégia de cache onde a aplicação consulta o Redis primeiro (Cache Hit); se não encontrar (Cache Miss), busca no PostgreSQL, grava o resultado no Redis com TTL e responde ao cliente.',
    whyExists:
      'Listas públicas compartilhadas em redes sociais podem receber milhares de acessos simultâneos de visitantes. Atender direto da memória do Redis (< 2ms) protege o banco de dados.',
    inPriceRadar:
      'Chave cache:public_list:{share_slug} (TTL 5 min) combinada com invalidação explícita quando um item da lista recebe novo preço.',
    flows: [{ label: 'Fluxo 05 · Listas Públicas', href: '05-listas-publicas-cache.html' }],
  },

  'sse-gateway': {
    name: 'Server-Sent Events (Go SSE Gateway)',
    category: 'Tecnologia · Tempo Real',
    accent: '#14b8a6',
    whatIs:
      'Protocolo HTTP padrão (text/event-stream) para envio unidirecional contínuo de eventos do servidor para o navegador (EventSource), com reconexão automática nativa.',
    whyExists:
      'Diferente de WebSockets (bidirecionais e mais complexos), SSE trafega sobre HTTP comum, atravessa proxies facilmente e é perfeito para notificações e atualizações de preço em tempo real.',
    inPriceRadar:
      'Um serviço dedicado em Go (apps/workers/cmd/sse-gateway) mantém milhares de conexões abertas com baixíssima RAM, mantendo o PHP-FPM do Laravel 100% livre de conexões longas (ADR-013).',
    flows: [{ label: 'Fluxo 06 · Tempo Real (SSE)', href: '06-tempo-real-sse.html' }],
  },

  'sse-ticket': {
    name: 'Ticket Efêmero de Uso Único (GETDEL)',
    category: 'Padrão de Segurança',
    accent: '#10b981',
    whatIs:
      'Token aleatório de curta duração (TTL 30s) salvo no Redis e consumido atomicamente com GETDEL no instante em que o navegador abre a conexão EventSource.',
    whyExists:
      'A API nativa EventSource do navegador não permite enviar headers customizados como Authorization: Bearer. Passar o Bearer Token na URL exporia a credencial em logs de proxy e histórico.',
    inPriceRadar:
      'React pede POST /auth/sse-ticket ao Laravel (autenticado via Sanctum), recebe o ticket curto e abre GET /events/stream?ticket=... no Go SSE Gateway.',
    flows: [{ label: 'Fluxo 06 · Tempo Real (SSE)', href: '06-tempo-real-sse.html' }],
  },

  'redis-pubsub': {
    name: 'Redis Pub/Sub',
    category: 'Tecnologia · Mensageria Leve',
    accent: '#ef4444',
    whatIs:
      'Mecanismo de publicação e assinatura em memória no Redis onde produtores enviam mensagens efêmeras para canais e todos os assinantes conectados recebem em sub-milissegundos.',
    whyExists:
      'Permite desacoplar o Laravel (que processa regras e grava no banco) de múltiplas réplicas do Go SSE Gateway (que seguram as conexões abertas dos navegadores).',
    inPriceRadar:
      'Laravel publica em pubsub:user:{user_id}:events (listing.updated / alert.created) e o Go SSE Gateway encaminha para as abas abertas daquele usuário.',
    flows: [{ label: 'Fluxo 06 · Tempo Real (SSE)', href: '06-tempo-real-sse.html' }],
  },

  'k8s-cronjob': {
    name: 'Laravel Scheduler / Kubernetes CronJob',
    category: 'Infraestrutura · Agendamento',
    accent: '#6366f1',
    whatIs:
      'Agendador periódico que executa tarefas recorrentes (ex: a cada minuto) para selecionar ofertas vencidas (next_check_at <= NOW()) e enfileirá-las para nova coleta.',
    whyExists:
      'Centraliza o controle de cadência no dono do banco (Laravel) sem deixar loops de polling rodando nos workers em Go.',
    inPriceRadar:
      'Roda via Laravel Scheduler em dev e evolui para Kubernetes CronJob na Fase 4, publicando na fila de menor prioridade q.collector.scheduled.',
    flows: [{ label: 'Fluxo 07 · Recorrente & Pausa', href: '07-coleta-recorrente-pausa.html' }],
  },

  'partial-index': {
    name: 'Índice Parcial no PostgreSQL (WHERE status = active)',
    category: 'Padrão SQL · Performance',
    accent: '#3b82f6',
    whatIs:
      'Índice criado apenas sobre um subconjunto de linhas que satisfazem uma condição (ex: WHERE status = active), ignorando ofertas pausadas ou com erro.',
    whyExists:
      'Mantém o índice minúsculo na memória RAM mesmo que 80% das ofertas antigas estejam pausadas, tornando a busca do Scheduler por next_check_at instantânea.',
    inPriceRadar:
      'Índice parcial em store_listings (next_check_at) WHERE status = active (architecture.md).',
    flows: [{ label: 'Fluxo 07 · Recorrente & Pausa', href: '07-coleta-recorrente-pausa.html' }],
  },

  'retry-ttl-dlq': {
    name: 'Retry Exponencial com TTL + Dead Letter Queue (DLQ)',
    category: 'Padrão de Resiliência',
    accent: '#f97316',
    whatIs:
      'Estratégia no RabbitMQ usando filas de atraso com TTL progressivo (30s → 2m → 10m) que devolvem a mensagem ao Exchange quando o tempo expira, e encaminham para uma Dead Letter Queue (DLQ) após esgotar tentativas ou em erros permanentes.',
    whyExists:
      'Permite absorver instabilidades passageiras de rede/loja sem precisar de plugins proprietários e evita que uma mensagem quebrada trave a fila principal em loop infinito.',
    inPriceRadar:
      'Controlado pelo header x-retry-count (0 → 1 → 2 → 3 → q.collector.dlq) + publicação de price.check.failed para auditoria no Laravel.',
    flows: [{ label: 'Fluxo 08 · Retry, DLQ & Chaos', href: '08-retry-dlq-chaos.html' }],
  },

  'chaos-engineering': {
    name: 'Chaos Engineering (Injeção Controlada de Falhas)',
    category: 'Padrão de Engenharia',
    accent: '#ef4444',
    whatIs:
      'Prática de injetar falhas reais de forma controlada (latência, HTTP 429, HTTP 500, timeouts) para validar se retries, Circuit Breaker, DLQ e alertas funcionam de verdade antes de ir para produção.',
    whyExists:
      'Resiliência que nunca foi testada sob falha real é apenas teoria no papel.',
    inPriceRadar:
      'Endpoints /admin/chaos/{store} no Mock Marketplace permitem forçar 429, 500, timeout e queda brusca de preço em 1 comando.',
    flows: [{ label: 'Fluxo 08 · Retry, DLQ & Chaos', href: '08-retry-dlq-chaos.html' }],
  },

  opentelemetry: {
    name: 'OpenTelemetry (OTel SDK + Collector)',
    category: 'Tecnologia · Observabilidade',
    accent: '#38bdf8',
    whatIs:
      'Padrão aberto (CNCF) de instrumentação de código e coleta de telemetria (traces, métricas e logs) via protocolo OTLP, usando um OTel Collector central para rotear dados aos backends.',
    whyExists:
      'Evita vendor lock-in e unifica a observabilidade de linguagens diferentes (PHP/Laravel + Go) em um único pipeline padronizado.',
    inPriceRadar:
      'Todos os serviços (Core API, Core Consumer, Go Collector, Go Notifier e Go SSE Gateway) enviam spans e métricas via OTLP para o OTel Collector (Fase 3 / ADR-008).',
    flows: [{ label: 'Fluxo 09 · Observabilidade (OTel + LGTM)', href: '09-observabilidade-otel-lgtm.html' }],
  },

  'w3c-traceparent': {
    name: 'W3C Trace Context (traceparent)',
    category: 'Padrão · Tracing Distribuído',
    accent: '#a855f7',
    whatIs:
      'Header padronizado (traceparent: 00-{trace_id}-{span_id}-01) propagado entre chamadas HTTP e mensagens AMQP para ligar spans de serviços distintos na mesma árvore de execução.',
    whyExists:
      'Sem propagação de contexto por filas assíncronas, um erro no Go Collector ou no Go Notifier ficaria desconectado da requisição HTTP original no Laravel.',
    inPriceRadar:
      'Nasce no Laravel (POST /watchlists/{id}/items), é salvo nos headers de outbox_events, viaja no RabbitMQ até o Go Collector, retorna no price.collected e chega ao Go Notifier.',
    flows: [{ label: 'Fluxo 09 · Observabilidade (OTel + LGTM)', href: '09-observabilidade-otel-lgtm.html' }],
  },

  prometheus: {
    name: 'Prometheus (Métricas & Alerting)',
    category: 'Tecnologia · Observabilidade',
    accent: '#f97316',
    whatIs:
      'Banco de séries temporais focado em métricas numéricas (contadores, histogramas de latência e gauges) coletadas por scraping ou remote-write.',
    whyExists:
      'Permite responder rapidamente "o sistema está saudável agora?" com SLIs de taxa de erro, latência p95 e profundidade de filas.',
    inPriceRadar:
      'Armazena métricas de negócio (priceradar_collections_total, priceradar_alerts_triggered_total) e técnicas (latência por adapter, estado do Circuit Breaker, conexões SSE ativas).',
    flows: [
      { label: 'Fluxo 09 · Observabilidade (OTel + LGTM)', href: '09-observabilidade-otel-lgtm.html' },
      { label: 'Fluxo 10 · CI/CD, GitOps & KEDA', href: '10-cicd-gitops-keda.html' },
    ],
  },

  loki: {
    name: 'Grafana Loki (Logs Estruturados)',
    category: 'Tecnologia · Observabilidade',
    accent: '#10b981',
    whatIs:
      'Sistema de agregação de logs inspirado no Prometheus que indexa apenas metadados/labels (service, env, level) em vez do texto completo, reduzindo custo de armazenamento.',
    whyExists:
      'Centraliza logs JSON de múltiplos pods PHP e Go para busca rápida filtrando por trace_id, event_id ou store_listing_id.',
    inPriceRadar:
      'Coleta logs JSON estruturados em stdout de todos os serviços, permitindo saltar de um span lento no Tempo direto para os logs exatos daquela execução.',
    flows: [{ label: 'Fluxo 09 · Observabilidade (OTel + LGTM)', href: '09-observabilidade-otel-lgtm.html' }],
  },

  'grafana-tempo': {
    name: 'Grafana Tempo (Distributed Tracing)',
    category: 'Tecnologia · Observabilidade',
    accent: '#a855f7',
    whatIs:
      'Backend de tracing distribuído de alta escala que armazena traces completos (árvore de spans com duração de cada etapa) recebidos via OTLP.',
    whyExists:
      'Mostra o "raio-X" temporal de uma jornada inteira (waterfall), revelando exatamente qual serviço, query SQL ou loja causou lentidão ou falha.',
    inPriceRadar:
      'Exibe a jornada completa de um cadastro de link passando por Laravel → Outbox → RabbitMQ → Go Collector → Core Consumer → Go Notifier sob um único trace_id.',
    flows: [{ label: 'Fluxo 09 · Observabilidade (OTel + LGTM)', href: '09-observabilidade-otel-lgtm.html' }],
  },

  grafana: {
    name: 'Grafana (Stack LGTM Unificada)',
    category: 'Tecnologia · Observabilidade',
    accent: '#f59e0b',
    whatIs:
      'Plataforma de visualização que unifica Métricas (Prometheus), Logs (Loki) e Traces (Tempo) em dashboards interativos com correlação por clique (Exemplars / Derived Fields).',
    whyExists:
      'Elimina a troca de ferramentas durante incidentes: você vê o pico de erro no gráfico, clica no exemplar e abre o trace e os logs correspondentes na mesma tela.',
    inPriceRadar:
      'Hospeda dashboards técnicos (filas, Circuit Breaker, latência p95) e de negócio (coletas por loja, alertas disparados, entregas por canal).',
    flows: [{ label: 'Fluxo 09 · Observabilidade (OTel + LGTM)', href: '09-observabilidade-otel-lgtm.html' }],
  },

  'github-actions': {
    name: 'GitHub Actions (CI com Filtros paths)',
    category: 'Infraestrutura · CI/CD',
    accent: '#38bdf8',
    whatIs:
      'Motor de automação de pipelines de Integração Contínua (lint, testes, build Docker e publicação no GHCR) disparado por pull requests e merges.',
    whyExists:
      'Em um monorepo poliglota, usar filtros paths evita recompilar o Go quando só o React mudou — economizando minutos de CI e acelerando feedback.',
    inPriceRadar:
      'Roda pipelines independentes por diretório (apps/core-api, apps/workers, apps/web), gera imagens Docker multi-stage non-root e publica no GitHub Container Registry (GHCR).',
    flows: [{ label: 'Fluxo 10 · CI/CD, GitOps & KEDA', href: '10-cicd-gitops-keda.html' }],
  },

  'trivy-gitleaks': {
    name: 'Trivy & Gitleaks (DevSecOps no CI)',
    category: 'Padrão · Segurança CI/CD',
    accent: '#ef4444',
    whatIs:
      'Ferramentas automatizadas de segurança no pipeline: Gitleaks bloqueia vazamento de credenciais/tokens no Git; Trivy escaneia vulnerabilidades (CVEs) em dependências e imagens Docker.',
    whyExists:
      'Intercepta segredos acidentais e CVEs críticas antes que a imagem chegue ao registry ou ao cluster Kubernetes.',
    inPriceRadar:
      'Executados obrigatoriamente no GitHub Actions antes do push da imagem para o GHCR (ADR-008).',
    flows: [{ label: 'Fluxo 10 · CI/CD, GitOps & KEDA', href: '10-cicd-gitops-keda.html' }],
  },

  'argocd-gitops': {
    name: 'ArgoCD & GitOps (price-radar-gitops)',
    category: 'Infraestrutura · CD / GitOps',
    accent: '#f97316',
    whatIs:
      'Controlador Kubernetes que monitora continuamente um repositório Git de manifestos/Helm e reconcilia o cluster automaticamente para refletir o estado declarado no Git.',
    whyExists:
      'Substitui deploys manuais (kubectl apply) por histórico auditável em Git, rollback instantâneo via git revert e detecção automática de drift no cluster.',
    inPriceRadar:
      'Após o CI publicar a nova tag no GHCR, atualiza o repo separado LucasJuneo/price-radar-gitops (ADR-006), e o ArgoCD faz o rollout seguro no Kubernetes.',
    flows: [{ label: 'Fluxo 10 · CI/CD, GitOps & KEDA', href: '10-cicd-gitops-keda.html' }],
  },

  'keda-autoscaling': {
    name: 'KEDA (Kubernetes Event-Driven Autoscaling)',
    category: 'Infraestrutura · Autoscaling',
    accent: '#10b981',
    whatIs:
      'Autoscaler para Kubernetes que escala pods com base em métricas externas orientadas a eventos (como profundidade de filas RabbitMQ), inclusive escalando até zero quando ocioso.',
    whyExists:
      'HPA padrão baseado só em CPU reage tarde demais a picos de fila; escalar diretamente pelo tamanho da fila RabbitMQ garante vazão imediata sem desperdiçar RAM em períodos calmos.',
    inPriceRadar:
      'ScaledObjects monitoram q.collector.immediate (> 5 msgs), q.collector.scheduled (> 20 msgs) e q.notifier.dispatch (> 10 msgs) para escalar os workers Go (architecture.md).',
    flows: [{ label: 'Fluxo 10 · CI/CD, GitOps & KEDA', href: '10-cicd-gitops-keda.html' }],
  },

  'terraform-iac': {
    name: 'Terraform (Infraestrutura como Código)',
    category: 'Infraestrutura · IaC',
    accent: '#8b5cf6',
    whatIs:
      'Ferramenta declarativa de Infraestrutura como Código (IaC) para provisionar, versionar e destruir recursos de nuvem (VMs, cluster K8s, rede, DNS) de forma reprodutível.',
    whyExists:
      'Evita cliques manuais no console da nuvem e permite subir e destruir o ambiente sob demanda em minutos — essencial para controlar custos de nuvem.',
    inPriceRadar:
      'Vive em infra/terraform/ (Fase 5 / ADR-008) para subir o cluster sob demanda (GCP Spot VM com k3s ou GKE Zonal Free Tier) e destruir ao fim da sessão.',
    flows: [{ label: 'Fluxo 10 · CI/CD, GitOps & KEDA', href: '10-cicd-gitops-keda.html' }],
  },
};
