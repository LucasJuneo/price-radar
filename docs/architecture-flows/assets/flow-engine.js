/* ==========================================================================
   Price Radar — Interactive Architecture Flow Engine v2
   - Simultaneous multi-branch layout with optional Highlight/Focus filter
   - 2-tab Inspector Drawer: "Neste Fluxo" + "Aprender (Tecnologias & Padrões)"
   - Clickable concept chips linked to shared window.GLOSSARY
   - Step-by-step guided walkthrough, SVG energy streams, Pan & Zoom
   ========================================================================== */

(function () {
  'use strict';

  const FLOW_COLORS = {
    sync: '#38bdf8',
    async: '#a855f7',
    response: '#10b981',
    realtime: '#14b8a6',
    error: '#f97316',
  };

  const LAYER_COLORS = {
    client: '#38bdf8',
    edge: '#6366f1',
    core: '#f43f5e',
    data: '#3b82f6',
    queue: '#a855f7',
    go: '#06b6d4',
    obs: '#eab308',
    response: '#10b981',
    error: '#f97316',
  };

  const STATUS_LABELS = {
    implemented: 'Implementado',
    in_progress: 'Em progresso',
    planned: 'Planejado',
  };

  const NODE_W = 236;

  const state = {
    data: null,
    focusBranch: 'all', // 'all' or branch id
    previewMode: 'real', // 'real' | 'phase1' | 'all'
    selectedType: null, // 'node' | 'edge' | null
    selectedId: null,
    drawerTab: 'flow', // 'flow' | 'learn'
    focusedConcept: null,
    paused: false,
    stepMode: false,
    stepIndex: -1,
    stepTimer: null,
    simMode: false,
    simPresetId: null,
    simRunning: false,
    simPaused: false,
    simHopIndex: -1,
    simSpeed: 1,
    simRafId: null,
    simTimeoutId: null,
    scale: 1,
    panX: 0,
    panY: 0,
    dragging: false,
    dragStartX: 0,
    dragStartY: 0,
    nodeHeights: {},
  };

  const els = {};

  function init() {
    if (!window.FLOW_DATA) {
      document.body.innerHTML =
        '<div style="padding:32px;color:#f87171;font-family:sans-serif">Erro: window.FLOW_DATA não encontrado.</div>';
      return;
    }
    state.data = window.FLOW_DATA;
    if (state.data.simulations && state.data.simulations.length) {
      state.simPresetId = state.data.simulations[0].id;
    }
    buildShell();
    renderZones();
    renderNodes();
    measureNodes();
    renderEdges();
    updateUIState();
    fitToViewport(false);
    bindEvents();
  }

  /* ------------------------------------------------------------------------
     DOM Shell
     ------------------------------------------------------------------------ */
  function buildShell() {
    const d = state.data;
    document.title = `${d.title} — Price Radar Arquitetura`;

    const branchBtns = (d.branches || [])
      .map(
        (br) =>
          `<button class="seg-btn" data-branch="${br.id}" title="${escapeHtml(br.description)}">${escapeHtml(
            br.label
          )}</button>`
      )
      .join('');

    const hasSims = d.simulations && d.simulations.length > 0;

    document.body.innerHTML = `
      <header class="topbar">
        <div class="topbar-left">
          <a class="back-btn" href="index.html">← Hub de Fluxos</a>
          <div class="flow-title-group">
            <div class="flow-title-row">
              <h1 class="flow-title">${escapeHtml(d.title)}</h1>
              <span class="progress-pill" id="progressPill">
                <span class="dot"></span>
                <span id="progressText">0/0 implementados</span>
              </span>
            </div>
            <div class="flow-subtitle">${escapeHtml(d.subtitle || '')}</div>
          </div>
        </div>

        <div class="topbar-controls">
          ${
            branchBtns
              ? `<div class="segmented" id="branchSwitcher">
                  <span class="segmented-label">Foco:</span>
                  <button class="seg-btn active" data-branch="all">Todos</button>
                  ${branchBtns}
                </div>`
              : ''
          }
          <div class="segmented" id="previewSwitcher">
            <span class="segmented-label">Visual:</span>
            <button class="seg-btn active" data-preview="real" title="Mostra o status real atual do repositório">Status Real</button>
            <button class="seg-btn" data-preview="partial" title="Simula implementação parcial (etapa inicial concluída)">Parcial</button>
            <button class="seg-btn" data-preview="all" title="Simula todo o fluxo implementado com energia ativa">Ver Energia (100%)</button>
          </div>
        </div>
      </header>

      <div class="scenario-banner" id="scenarioBanner"></div>

      <main class="viewport" id="viewport">
        <div class="stage" id="stage" style="width:${d.canvas.width}px;height:${d.canvas.height}px;">
          <div id="zonesLayer"></div>
          <svg class="edges-svg" id="edgesSvg" width="${d.canvas.width}" height="${d.canvas.height}">
            <defs>
              <filter id="energyGlow" x="-50%" y="-50%" width="200%" height="200%">
                <feGaussianBlur stdDeviation="3.2" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
              ${Object.entries(FLOW_COLORS)
                .map(
                  ([key, color]) => `
                <marker id="arrow-${key}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse">
                  <path d="M 1 1.5 L 8.5 5 L 1 8.5 z" fill="${color}" />
                </marker>`
                )
                .join('')}
              <marker id="arrow-planned" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 1 1.5 L 8.5 5 L 1 8.5 z" fill="#64748b" />
              </marker>
            </defs>
            <g id="edgesLayer"></g>
            <g id="simPacketLayer"></g>
          </svg>
          <div id="edgeLabelsLayer"></div>
          <div id="nodesLayer"></div>
        </div>
      </main>

      <aside class="drawer" id="drawer" aria-hidden="true">
        <div class="drawer-header">
          <div>
            <div class="drawer-kicker" id="drawerKicker"></div>
            <h2 class="drawer-title" id="drawerTitle"></h2>
            <div class="drawer-subtitle" id="drawerSubtitle"></div>
          </div>
          <button class="drawer-close" id="drawerClose" title="Fechar painel (Esc)">×</button>
        </div>
        <div class="drawer-tabs" id="drawerTabs" style="display:none">
          <button class="drawer-tab active" data-tab="flow">⚡ Neste Fluxo</button>
          <button class="drawer-tab" data-tab="learn">📚 Aprender (Tech & Padrões)</button>
        </div>
        <div class="drawer-body" id="drawerBody"></div>
      </aside>

      <div class="bottom-bar" id="bottomBar">
        <div class="bar-group">
          ${hasSims ? `<button class="sim-launch-btn" id="btnSimOpen" title="Escolher um cenário e acompanhar uma requisição do início ao fim">🚀 Simular Requisição</button><div class="bar-divider"></div>` : ''}
          <button class="tool-btn" id="btnPlayPause" title="Pausar/Retomar animação de fluxo">⏸ Pausar</button>
          <div class="bar-divider"></div>
          <button class="tool-btn" id="btnStepToggle" title="Percorrer o fluxo passo a passo">▶ Passo a Passo</button>
          <button class="tool-btn" id="btnStepPrev" style="display:none">← Anterior</button>
          <span class="step-indicator" id="stepIndicator" style="display:none">1 / 1</span>
          <button class="tool-btn" id="btnStepNext" style="display:none">Próximo →</button>
          <button class="tool-btn" id="btnStepAuto" style="display:none">⟳ Auto</button>
        </div>

        <div class="bar-group legend-group">
          <span class="legend-item"><span class="legend-line sync"></span> Síncrono</span>
          <span class="legend-item"><span class="legend-line async"></span> Assíncrono</span>
          <span class="legend-item"><span class="legend-line response"></span> Resposta</span>
          <span class="legend-item"><span class="legend-line error"></span> Erro</span>
          <span class="legend-item"><span class="legend-line planned"></span> Planejado</span>
        </div>

        <div class="bar-group">
          <button class="tool-btn" id="btnZoomOut" title="Diminuir zoom">−</button>
          <span class="step-indicator" id="zoomLabel" style="min-width:48px">100%</span>
          <button class="tool-btn" id="btnZoomIn" title="Aumentar zoom">+</button>
          <button class="tool-btn" id="btnZoomFit" title="Ajustar à tela">Ajustar</button>
        </div>
      </div>
    `;

    [
      'viewport', 'stage', 'zonesLayer', 'edgesSvg', 'edgesLayer', 'simPacketLayer', 'edgeLabelsLayer', 'nodesLayer',
      'drawer', 'drawerTabs', 'drawerKicker', 'drawerTitle', 'drawerSubtitle', 'drawerBody',
      'bottomBar', 'scenarioBanner', 'progressPill', 'progressText',
      'btnSimOpen', 'btnPlayPause', 'btnStepToggle', 'btnStepPrev', 'btnStepNext', 'btnStepAuto',
      'stepIndicator', 'zoomLabel',
    ].forEach((id) => (els[id] = document.getElementById(id)));
  }

  function renderZones() {
    els.zonesLayer.innerHTML = '';
    for (const z of state.data.zones || []) {
      const el = document.createElement('div');
      el.className = 'flow-zone';
      el.dataset.zoneId = z.id;
      el.style.left = `${z.x}px`;
      el.style.top = `${z.y}px`;
      el.style.width = `${z.width}px`;
      el.style.height = `${z.height}px`;
      el.style.setProperty('--zone-color', z.color || '#a855f7');
      el.innerHTML = `
        <div class="flow-zone-header">
          <span>${escapeHtml(z.label)}</span>
          ${z.sublabel ? `<span class="flow-zone-sub">· ${escapeHtml(z.sublabel)}</span>` : ''}
        </div>
      `;
      els.zonesLayer.appendChild(el);
    }
  }

  /* ------------------------------------------------------------------------
     Helpers: Status, Branch Focus, Active Steps
     ------------------------------------------------------------------------ */
  function getEffectiveStatus(item) {
    if (state.previewMode === 'all') return 'implemented';
    if (state.previewMode === 'partial' || state.previewMode === 'phase1') {
      const phases = state.data.nodes.map((n) => n.phaseNumber || 1);
      const minPhase = Math.min(...phases);
      const p = item.phaseNumber || minPhase;
      if (p <= minPhase) return 'implemented';
      if (p === minPhase + 1) return 'in_progress';
      return 'planned';
    }
    return item.status || 'planned';
  }

  function isInFocusedBranch(item) {
    if (state.focusBranch === 'all') return true;
    if (!item.branches || item.branches.length === 0) return true;
    return item.branches.includes(state.focusBranch);
  }

  function getActiveSteps() {
    const steps = state.data.steps || [];
    if (state.focusBranch === 'all') return steps;
    return steps.filter((s) => !s.branches || s.branches.includes(state.focusBranch));
  }

  /* ------------------------------------------------------------------------
     Render Nodes
     ------------------------------------------------------------------------ */
  function renderNodes() {
    const glossary = window.GLOSSARY || {};
    els.nodesLayer.innerHTML = '';

    for (const node of state.data.nodes) {
      const accent = LAYER_COLORS[node.layer] || '#38bdf8';
      const el = document.createElement('div');
      el.className = 'node-card';
      el.dataset.nodeId = node.id;
      el.style.left = `${node.x}px`;
      el.style.top = `${node.y}px`;
      el.style.setProperty('--node-accent', accent);

      const chipsHtml = (node.concepts || [])
        .map((cid) => {
          const entry = glossary[cid];
          const label = (entry && entry.shortName) || (entry && entry.name.split(' (')[0]) || cid;
          return `<button type="button" class="concept-chip" data-chip-concept="${cid}" title="Aprender sobre ${escapeHtml(
            (entry && entry.name) || cid
          )}">📚 ${escapeHtml(label)}</button>`;
        })
        .join('');

      el.innerHTML = `
        <span class="node-step-badge"></span>
        <div class="node-top">
          <span class="node-layer-badge">
            <span class="node-icon-box">${node.icon || '◆'}</span>
            ${escapeHtml(node.layerLabel)}
          </span>
          <span class="node-status-tag" data-status-tag></span>
        </div>
        ${node.sharedResource ? `<div class="node-shared-tag">🔗 ${escapeHtml(node.sharedResource)}</div>` : ''}
        <div class="node-title">${escapeHtml(node.title)}</div>
        <div class="node-tech">${escapeHtml(node.tech)}</div>
        <div class="node-summary">${escapeHtml(node.summary)}</div>
        ${chipsHtml ? `<div class="node-chips">${chipsHtml}</div>` : ''}
        <div class="node-footer">
          <span>${escapeHtml(node.phase || '')}</span>
          <span class="click-hint">Detalhes →</span>
        </div>
      `;

      el.addEventListener('click', (e) => {
        e.stopPropagation();
        const chip = e.target.closest('[data-chip-concept]');
        if (state.stepMode) exitStepMode(false);
        if (chip) {
          selectItem('node', node.id, 'learn', chip.dataset.chipConcept);
        } else {
          selectItem('node', node.id, 'flow', null);
        }
      });

      els.nodesLayer.appendChild(el);
    }
  }

  function measureNodes() {
    for (const node of state.data.nodes) {
      const el = els.nodesLayer.querySelector(`[data-node-id="${node.id}"]`);
      if (el) state.nodeHeights[node.id] = el.offsetHeight;
    }
  }

  /* ------------------------------------------------------------------------
     SVG Geometry & Render Edges
     ------------------------------------------------------------------------ */
  function getAnchorPoint(node, side) {
    const h = state.nodeHeights[node.id] || 180;
    switch (side) {
      case 'left': return { x: node.x, y: node.y + h / 2 };
      case 'right': return { x: node.x + NODE_W, y: node.y + h / 2 };
      case 'top': return { x: node.x + NODE_W / 2, y: node.y };
      case 'bottom': return { x: node.x + NODE_W / 2, y: node.y + h };
      default: return { x: node.x + NODE_W / 2, y: node.y + h / 2 };
    }
  }

  function computeBezierPath(edge, nodeMap) {
    const p1 = getAnchorPoint(nodeMap[edge.from], edge.fromSide || 'right');
    const p2 = getAnchorPoint(nodeMap[edge.to], edge.toSide || 'left');
    const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    const curve = edge.curveOffset != null ? edge.curveOffset : Math.min(115, Math.max(55, dist * 0.34));

    const c1 = { x: p1.x, y: p1.y };
    const c2 = { x: p2.x, y: p2.y };
    if (edge.fromSide === 'right') c1.x += curve;
    if (edge.fromSide === 'left') c1.x -= curve;
    if (edge.fromSide === 'top') c1.y -= curve;
    if (edge.fromSide === 'bottom') c1.y += curve;
    if (edge.toSide === 'right') c2.x += curve;
    if (edge.toSide === 'left') c2.x -= curve;
    if (edge.toSide === 'top') c2.y -= curve;
    if (edge.toSide === 'bottom') c2.y += curve;

    return {
      d: `M ${p1.x} ${p1.y} C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${p2.x} ${p2.y}`,
      midX: 0.125 * p1.x + 0.375 * c1.x + 0.375 * c2.x + 0.125 * p2.x + (edge.labelOffsetX || 0),
      midY: 0.125 * p1.y + 0.375 * c1.y + 0.375 * c2.y + 0.125 * p2.y + (edge.labelOffsetY || 0),
    };
  }

  function renderEdges() {
    els.edgesLayer.innerHTML = '';
    els.edgeLabelsLayer.innerHTML = '';
    const nodeMap = {};
    state.data.nodes.forEach((n) => (nodeMap[n.id] = n));
    const svgNS = 'http://www.w3.org/2000/svg';

    for (const edge of state.data.edges) {
      const { d, midX, midY } = computeBezierPath(edge, nodeMap);
      const color = FLOW_COLORS[edge.flowType] || FLOW_COLORS.sync;
      const pathId = `path-${edge.id}`;

      const g = document.createElementNS(svgNS, 'g');
      g.classList.add('edge-group', `flow-${edge.flowType || 'sync'}`);
      g.dataset.edgeId = edge.id;
      g.style.setProperty('--edge-color', color);

      const bg = document.createElementNS(svgNS, 'path');
      bg.setAttribute('id', pathId);
      bg.setAttribute('d', d);
      bg.classList.add('edge-pipe-bg');

      const stream = document.createElementNS(svgNS, 'path');
      stream.setAttribute('d', d);
      stream.classList.add('edge-energy-stream');

      const hit = document.createElementNS(svgNS, 'path');
      hit.setAttribute('d', d);
      hit.classList.add('edge-hit-area');
      hit.addEventListener('click', (e) => {
        e.stopPropagation();
        if (state.stepMode) exitStepMode(false);
        selectItem('edge', edge.id, 'flow', null);
      });

      g.appendChild(bg);
      g.appendChild(stream);

      const particleCount = edge.flowType === 'async' ? 2 : 3;
      const dur = edge.flowType === 'async' ? 2.6 : edge.flowType === 'response' ? 2.3 : 2.1;
      for (let i = 0; i < particleCount; i++) {
        const circle = document.createElementNS(svgNS, 'circle');
        circle.setAttribute('r', edge.flowType === 'async' ? '4.2' : '3.4');
        circle.setAttribute('fill', color);
        circle.setAttribute('filter', 'url(#energyGlow)');
        circle.classList.add('energy-particle');

        const anim = document.createElementNS(svgNS, 'animateMotion');
        anim.setAttribute('dur', `${dur}s`);
        anim.setAttribute('begin', `${((dur / particleCount) * i).toFixed(2)}s`);
        anim.setAttribute('repeatCount', 'indefinite');
        const mpath = document.createElementNS(svgNS, 'mpath');
        mpath.setAttributeNS('http://www.w3.org/1999/xlink', 'xlink:href', `#${pathId}`);
        mpath.setAttribute('href', `#${pathId}`);
        anim.appendChild(mpath);
        circle.appendChild(anim);
        g.appendChild(circle);
      }

      g.appendChild(hit);
      els.edgesLayer.appendChild(g);

      const labelEl = document.createElement('button');
      labelEl.type = 'button';
      labelEl.className = 'edge-label';
      labelEl.dataset.edgeId = edge.id;
      labelEl.style.left = `${midX}px`;
      labelEl.style.top = `${midY}px`;
      labelEl.style.setProperty('--edge-color', color);
      labelEl.innerHTML = `<span class="step-dot"></span><span data-edge-text>${escapeHtml(edge.label)}</span>`;
      labelEl.addEventListener('click', (e) => {
        e.stopPropagation();
        if (state.stepMode) exitStepMode(false);
        selectItem('edge', edge.id, 'flow', null);
      });
      els.edgeLabelsLayer.appendChild(labelEl);
    }
  }

  /* ------------------------------------------------------------------------
     Update Visual State
     ------------------------------------------------------------------------ */
  function updateUIState() {
    const d = state.data;
    const activeSteps = getActiveSteps();
    const currentStep = state.stepMode && state.stepIndex >= 0 ? activeSteps[state.stepIndex] : null;

    // Banner (auto-hide during active simulation or step mode so it never overlaps zoomed cards)
    if (state.stepMode || (state.simMode && state.simHopIndex >= 0)) {
      els.scenarioBanner.style.display = 'none';
    } else {
      els.scenarioBanner.style.display = 'block';
      if (state.focusBranch === 'all') {
        const allBanner = state.data.allBranchesBanner ||
          'Clique em qualquer bloco ou tag 📚 para aprender, ou use 🚀 Simular Requisição na barra inferior.';
        els.scenarioBanner.innerHTML = `
          <div class="banner-tag">Visão Completa · Todos os Caminhos</div>
          <div>${allBanner}</div>
        `;
      } else {
        const br = (d.branches || []).find((b) => b.id === state.focusBranch);
        if (br) {
          els.scenarioBanner.innerHTML = `
            <div class="banner-tag">${escapeHtml(br.tag || 'Ramo em Destaque')}</div>
            <div><strong>${escapeHtml(br.label)}</strong> — ${escapeHtml(br.description)}</div>
          `;
        }
      }
    }

    document.querySelectorAll('#branchSwitcher .seg-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.branch === state.focusBranch);
    });

    document.querySelectorAll('#previewSwitcher .seg-btn').forEach((btn) => {
      const isAct = btn.dataset.preview === state.previewMode;
      btn.classList.toggle('active', isAct);
      btn.classList.toggle('highlight-preview', isAct && state.previewMode !== 'real');
    });

    // Zones
    for (const z of d.zones || []) {
      const zEl = els.zonesLayer.querySelector(`[data-zone-id="${z.id}"]`);
      if (zEl) zEl.classList.toggle('dimmed', !isInFocusedBranch(z));
    }

    const activeSim = state.simMode ? getCurrentSim() : null;
    const activeHop = activeSim && state.simHopIndex >= 0 ? activeSim.hops[state.simHopIndex] : null;

    // Nodes
    let implCount = 0;
    for (const node of d.nodes) {
      const el = els.nodesLayer.querySelector(`[data-node-id="${node.id}"]`);
      const eff = getEffectiveStatus(node);
      if (eff === 'implemented') implCount++;

      const inBranch = isInFocusedBranch(node);
      const isSel = !state.simMode && state.selectedType === 'node' && state.selectedId === node.id;
      const isStep = (currentStep && currentStep.nodeId === node.id) || (activeHop && activeHop.toNode === node.id);
      const isDimByStep =
        (state.stepMode && currentStep && !isStep && currentStep.highlightNodeId !== node.id) ||
        (state.simMode && activeHop && activeHop.toNode !== node.id && activeHop.fromNode !== node.id && !inBranch);

      el.classList.remove(
        'status-planned', 'status-in_progress', 'status-implemented',
        'selected', 'step-active', 'dimmed'
      );
      el.classList.add(`status-${eff}`);
      if (isSel) el.classList.add('selected');
      if (isStep) el.classList.add('step-active');
      if (!inBranch || isDimByStep) el.classList.add('dimmed');

      const st = el.querySelector('[data-status-tag]');
      st.className = `node-status-tag ${eff}`;
      st.textContent = STATUS_LABELS[eff];

      const badge = el.querySelector('.node-step-badge');
      badge.textContent =
        currentStep && currentStep.nodeId === node.id
          ? String(state.stepIndex + 1)
          : activeHop && activeHop.toNode === node.id
          ? String(state.simHopIndex + 1)
          : '';
    }

    const pct = Math.round((implCount / d.nodes.length) * 100);
    els.progressText.textContent =
      state.previewMode === 'real'
        ? `${implCount}/${d.nodes.length} implementados (${pct}%)`
        : `Preview: ${implCount}/${d.nodes.length} ativos (${pct}%)`;
    els.progressPill.classList.toggle('has-progress', implCount > 0);

    // Edges
    for (const edge of d.edges) {
      const g = els.edgesLayer.querySelector(`[data-edge-id="${edge.id}"]`);
      const labelEl = els.edgeLabelsLayer.querySelector(`[data-edge-id="${edge.id}"]`);
      const eff = getEffectiveStatus(edge);
      const inBranch = isInFocusedBranch(edge);
      const isSel = !state.simMode && state.selectedType === 'edge' && state.selectedId === edge.id;
      const isStep = (currentStep && currentStep.edgeId === edge.id) || (activeHop && activeHop.edgeId === edge.id);
      const isDimByStep = state.stepMode && currentStep && !isStep;

      g.querySelector('.edge-energy-stream').setAttribute(
        'marker-end',
        eff === 'planned' ? 'url(#arrow-planned)' : `url(#arrow-${edge.flowType || 'sync'})`
      );

      [g, labelEl].forEach((t) => {
        t.classList.remove(
          'status-planned', 'status-in_progress', 'status-implemented',
          'selected', 'step-active', 'dimmed'
        );
        t.classList.add(`status-${eff}`);
        if (isSel) t.classList.add('selected');
        if (isStep) t.classList.add('step-active');
        if (!inBranch || isDimByStep) t.classList.add('dimmed');
      });

      const stepIdx = activeSteps.findIndex((s) => s.edgeId === edge.id);
      const dot = labelEl.querySelector('.step-dot');
      if (state.stepMode && stepIdx >= 0) {
        labelEl.classList.add('has-step-num');
        dot.textContent = String(stepIdx + 1);
      } else {
        labelEl.classList.remove('has-step-num');
      }
    }

    if (els.btnSimOpen) {
      els.btnSimOpen.classList.toggle('active', state.simMode);
    }

    if (state.simMode) {
      els.drawerTabs.style.display = 'none';
      renderSimulationDrawer();
    } else if (state.stepMode && currentStep) {
      els.drawerTabs.style.display = 'none';
      renderStepDrawer(currentStep, state.stepIndex, activeSteps.length);
    } else if (state.selectedType && state.selectedId) {
      renderSelectionDrawer(state.selectedType, state.selectedId);
    }
  }

  /* ------------------------------------------------------------------------
     Inspector Drawer (2 Tabs: Neste Fluxo + Aprender)
     ------------------------------------------------------------------------ */
  function selectItem(type, id, tab = 'flow', focusedConcept = null) {
    state.selectedType = type;
    state.selectedId = id;
    state.drawerTab = tab;
    state.focusedConcept = focusedConcept;
    openDrawer();
    updateUIState();

    if (tab === 'learn' && focusedConcept) {
      setTimeout(() => {
        const card = els.drawerBody.querySelector(`[data-glossary-card="${focusedConcept}"]`);
        if (card) card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }, 60);
    }
  }

  function openDrawer() {
    els.drawer.classList.add('open');
    els.drawer.setAttribute('aria-hidden', 'false');
    els.viewport.classList.add('drawer-open');
    els.bottomBar.classList.add('drawer-open');
  }

  function closeDrawer() {
    state.selectedType = null;
    state.selectedId = null;
    state.focusedConcept = null;
    if (state.simMode) exitSimulation(false);
    els.drawer.classList.remove('open');
    els.drawer.setAttribute('aria-hidden', 'true');
    els.viewport.classList.remove('drawer-open');
    els.bottomBar.classList.remove('drawer-open');
    if (state.stepMode) exitStepMode(false);
    updateUIState();
  }

  function renderSelectionDrawer(type, id) {
    if (type === 'node') {
      const node = state.data.nodes.find((n) => n.id === id);
      if (!node) return;
      const accent = LAYER_COLORS[node.layer] || '#38bdf8';
      const eff = getEffectiveStatus(node);
      const hasConcepts = node.concepts && node.concepts.length > 0;

      els.drawer.style.setProperty('--drawer-accent', accent);
      els.drawerKicker.textContent = `${node.layerLabel} · Bloco do Fluxo`;
      els.drawerTitle.textContent = node.title;
      els.drawerSubtitle.textContent = node.tech;

      els.drawerTabs.style.display = hasConcepts ? 'flex' : 'none';
      els.drawerTabs.querySelectorAll('.drawer-tab').forEach((t) => {
        t.classList.toggle('active', t.dataset.tab === state.drawerTab);
      });

      if (state.drawerTab === 'learn' && hasConcepts) {
        renderLearnTab(node);
      } else {
        renderFlowTab(node, eff);
      }
    } else if (type === 'edge') {
      const edge = state.data.edges.find((e) => e.id === id);
      if (!edge) return;
      const color = FLOW_COLORS[edge.flowType] || '#38bdf8';
      const eff = getEffectiveStatus(edge);

      els.drawer.style.setProperty('--drawer-accent', color);
      els.drawerTabs.style.display = 'none';
      els.drawerKicker.textContent = `Conexão · ${edge.protocol || edge.flowType}`;
      els.drawerTitle.textContent = edge.label;
      els.drawerSubtitle.textContent = `${edge.from} → ${edge.to}`;

      els.drawerBody.innerHTML = `
        <div class="drawer-badges">
          <span class="meta-badge">Status: <strong>${STATUS_LABELS[eff]}</strong></span>
          <span class="meta-badge">Protocolo: ${escapeHtml(edge.protocol || edge.flowType)}</span>
        </div>
        <div class="info-section">
          <h4>📦 O que trafega nesta conexão</h4>
          <p>${edge.description}</p>
        </div>
        <div class="info-section">
          <h4>🛡️ Por que funciona assim</h4>
          <p>${edge.rationale}</p>
        </div>
        ${
          edge.payload
            ? `<div class="info-section">
                <h4>📄 Contrato / Exemplo de Payload</h4>
                <div class="code-block">${highlightCode(edge.payload)}</div>
              </div>`
            : ''
        }
      `;
    }
  }

  function renderFlowTab(node, eff) {
    const detailsList = (node.technicalDetails || []).map((i) => `<li>${i}</li>`).join('');
    els.drawerBody.innerHTML = `
      <div class="drawer-badges">
        <span class="meta-badge">Status: <strong style="color:${
          eff === 'implemented' ? '#34d399' : eff === 'in_progress' ? '#fbbf24' : '#94a3b8'
        }">${STATUS_LABELS[eff]}</strong></span>
        ${node.phase ? `<span class="meta-badge">${escapeHtml(node.phase)}</span>` : ''}
        ${node.sharedResource ? `<span class="meta-badge">🔗 ${escapeHtml(node.sharedResource)}</span>` : ''}
        ${(node.adrs || []).map((a) => `<span class="meta-badge">${escapeHtml(a)}</span>`).join('')}
      </div>

      <div class="info-section">
        <h4>⚡ O que faz neste fluxo</h4>
        <p>${node.roleInFlow}</p>
      </div>

      <div class="info-section">
        <h4>🎯 Qual problema resolve aqui</h4>
        <p>${node.problemSolved}</p>
      </div>

      <div class="info-section">
        <h4>🧠 Por que usamos esta escolha</h4>
        <p>${node.whyUsed}</p>
      </div>

      ${
        node.failureImpact
          ? `<div class="info-section failure-section">
              <h4>💥 E se este componente cair agora?</h4>
              <p>${node.failureImpact}</p>
            </div>`
          : ''
      }

      ${
        detailsList
          ? `<div class="info-section">
              <h4>🔧 Detalhes Técnicos neste Ramo</h4>
              <ul>${detailsList}</ul>
            </div>`
          : ''
      }

      ${
        node.linkToFlow
          ? `<a class="handoff-link-btn" href="${escapeHtml(node.linkToFlow.href)}">🔗 ${escapeHtml(
              node.linkToFlow.label
            )}</a>`
          : ''
      }

      ${
        node.repoPath
          ? `<div class="info-section">
              <h4>📁 Localização Planejada no Repositório</h4>
              <p><code>${escapeHtml(node.repoPath)}</code></p>
            </div>`
          : ''
      }
    `;
  }

  function renderLearnTab(node) {
    const glossary = window.GLOSSARY || {};
    const cardsHtml = (node.concepts || [])
      .map((cid) => {
        const entry = glossary[cid];
        if (!entry) return '';
        const note = node.conceptNotes && node.conceptNotes[cid];
        const isFocused = state.focusedConcept === cid;
        return `
          <div class="glossary-card ${isFocused ? 'focused' : ''}" data-glossary-card="${cid}" style="--card-accent:${entry.accent || '#38bdf8'}">
            <div class="glossary-cat">${escapeHtml(entry.category)}</div>
            <div class="glossary-name">${escapeHtml(entry.name)}</div>
            <div class="glossary-block"><strong>O que é:</strong> ${escapeHtml(entry.whatIs)}</div>
            <div class="glossary-block"><strong>Por que existe:</strong> ${escapeHtml(entry.whyExists)}</div>
            <div class="glossary-block"><strong>No Price Radar:</strong> ${escapeHtml(entry.inPriceRadar)}</div>
            ${note ? `<div class="glossary-flow-note"><strong>📍 Neste card específico:</strong> ${escapeHtml(note)}</div>` : ''}
          </div>
        `;
      })
      .join('');

    els.drawerBody.innerHTML =
      cardsHtml || '<div class="info-section"><p>Nenhum conceito cadastrado para este bloco.</p></div>';
  }

  function renderStepDrawer(step, index, total) {
    const node = state.data.nodes.find((n) => n.id === step.nodeId);
    const edge = state.data.edges.find((e) => e.id === step.edgeId);
    const accent = (edge && FLOW_COLORS[edge.flowType]) || (node && LAYER_COLORS[node.layer]) || '#38bdf8';

    els.drawer.style.setProperty('--drawer-accent', accent);
    els.drawerKicker.textContent = `Passo ${index + 1} de ${total} · Modo Guiado`;
    els.drawerTitle.textContent = step.title;
    els.drawerSubtitle.textContent = node ? `${node.title} (${node.tech})` : '';

    const payload = step.payload || (edge && edge.payload);
    els.drawerBody.innerHTML = `
      <div class="info-section">
        <h4>🔍 O que acontece neste passo</h4>
        <p>${step.explanation}</p>
      </div>
      ${
        node && node.failureImpact
          ? `<div class="info-section failure-section">
              <h4>💥 E se ${escapeHtml(node.title)} cair aqui?</h4>
              <p>${node.failureImpact}</p>
            </div>`
          : ''
      }
      ${
        node
          ? `<div class="info-section">
              <h4>🎯 Problema resolvido por ${escapeHtml(node.title)}</h4>
              <p>${node.problemSolved}</p>
            </div>`
          : ''
      }
      ${
        payload
          ? `<div class="info-section">
              <h4>📄 Contrato / Operação nesta etapa</h4>
              <div class="code-block">${highlightCode(payload)}</div>
            </div>`
          : ''
      }
    `;
  }

  /* ------------------------------------------------------------------------
     Step-by-Step Controls & Smooth Camera Auto-Focus
     ------------------------------------------------------------------------ */
  function focusCurrentStepCamera() {
    const steps = getActiveSteps();
    const step = steps[state.stepIndex];
    if (!step) return;
    focusCameraOnNode(step.nodeId);
  }

  function focusCameraOnNode(nodeId) {
    const node = state.data.nodes.find((n) => n.id === nodeId);
    if (!node) return;
    const vw = els.viewport.clientWidth;
    const vh = els.viewport.clientHeight;
    if (!vw || !vh) return;
    const h = state.nodeHeights[node.id] || 200;
    const cx = node.x + NODE_W / 2;
    const cy = node.y + h / 2;
    const targetScale = Math.max(0.76, Math.min(0.95, state.scale < 0.72 ? 0.82 : state.scale));
    state.scale = targetScale;
    state.panX = vw / 2 - cx * targetScale;
    state.panY = vh / 2 - cy * targetScale;
    applyTransform(true);
  }

  function enterStepMode() {
    const steps = getActiveSteps();
    if (!steps.length) return;
    state.stepMode = true;
    state.stepIndex = 0;
    state.selectedType = null;
    state.selectedId = null;

    els.btnStepToggle.classList.add('active');
    els.btnStepToggle.textContent = '✕ Sair do Passo a Passo';
    els.btnStepPrev.style.display = 'inline-flex';
    els.btnStepNext.style.display = 'inline-flex';
    els.btnStepAuto.style.display = 'inline-flex';
    els.stepIndicator.style.display = 'inline-block';

    openDrawer();
    updateStepControls();
    updateUIState();
    setTimeout(focusCurrentStepCamera, 80);
  }

  function exitStepMode(shouldCloseDrawer = true) {
    stopAutoStep();
    state.stepMode = false;
    state.stepIndex = -1;

    els.btnStepToggle.classList.remove('active');
    els.btnStepToggle.textContent = '▶ Passo a Passo';
    els.btnStepPrev.style.display = 'none';
    els.btnStepNext.style.display = 'none';
    els.btnStepAuto.style.display = 'none';
    els.stepIndicator.style.display = 'none';

    if (shouldCloseDrawer) {
      els.drawer.classList.remove('open');
      els.viewport.classList.remove('drawer-open');
      els.bottomBar.classList.remove('drawer-open');
      setTimeout(() => fitToViewport(true), 80);
    }
    updateUIState();
  }

  function updateStepControls() {
    const steps = getActiveSteps();
    els.stepIndicator.textContent = `${state.stepIndex + 1} / ${steps.length}`;
    els.btnStepPrev.disabled = state.stepIndex <= 0;
    els.btnStepNext.disabled = state.stepIndex >= steps.length - 1;
  }

  function toggleAutoStep() {
    if (state.stepTimer) {
      stopAutoStep();
      return;
    }
    els.btnStepAuto.classList.add('active');
    els.btnStepAuto.textContent = '⏸ Auto';
    state.stepTimer = setInterval(() => {
      const steps = getActiveSteps();
      state.stepIndex = state.stepIndex < steps.length - 1 ? state.stepIndex + 1 : 0;
      updateStepControls();
      updateUIState();
      focusCurrentStepCamera();
    }, 3400);
  }

  function stopAutoStep() {
    if (state.stepTimer) {
      clearInterval(state.stepTimer);
      state.stepTimer = null;
    }
    if (els.btnStepAuto) {
      els.btnStepAuto.classList.remove('active');
      els.btnStepAuto.textContent = '⟳ Auto';
    }
  }

  /* ------------------------------------------------------------------------
     Sequential Live Simulation Engine
     ------------------------------------------------------------------------ */
  function getCurrentSim() {
    const sims = state.data.simulations || [];
    return sims.find((s) => s.id === state.simPresetId) || sims[0] || null;
  }

  function openSimulationPanel() {
    if (state.stepMode) exitStepMode(false);
    stopSimulationTimers();
    clearSimPacket();
    state.simMode = true;
    state.simRunning = false;
    state.simPaused = false;
    state.simHopIndex = -1;
    state.selectedType = null;
    state.selectedId = null;
    openDrawer();
    updateUIState();
  }

  function exitSimulation(shouldCloseDrawer = true) {
    stopSimulationTimers();
    clearSimPacket();
    state.simMode = false;
    state.simRunning = false;
    state.simPaused = false;
    state.simHopIndex = -1;
    if (shouldCloseDrawer) {
      els.drawer.classList.remove('open');
      els.viewport.classList.remove('drawer-open');
      els.bottomBar.classList.remove('drawer-open');
      setTimeout(() => fitToViewport(true), 80);
    }
    updateUIState();
  }

  function stopSimulationTimers() {
    if (state.simRafId) {
      cancelAnimationFrame(state.simRafId);
      state.simRafId = null;
    }
    if (state.simTimeoutId) {
      clearTimeout(state.simTimeoutId);
      state.simTimeoutId = null;
    }
  }

  function clearSimPacket() {
    if (els.simPacketLayer) els.simPacketLayer.innerHTML = '';
  }

  function startSimulation() {
    const sim = getCurrentSim();
    if (!sim || !sim.hops.length) return;
    stopSimulationTimers();
    state.simRunning = true;
    state.simPaused = false;
    state.simHopIndex = 0;
    state.focusBranch = sim.branch || 'all';
    if (state.previewMode === 'real') state.previewMode = 'all';
    runCurrentSimHop();
  }

  function runCurrentSimHop() {
    const sim = getCurrentSim();
    if (!sim) return;
    const hop = sim.hops[state.simHopIndex];
    if (!hop) {
      state.simRunning = false;
      clearSimPacket();
      updateUIState();
      return;
    }

    updateUIState();
    focusCameraOnNode(hop.toNode);

    const pathEl = document.getElementById(`path-${hop.edgeId}`);
    const edge = state.data.edges.find((e) => e.id === hop.edgeId);
    const color = (edge && FLOW_COLORS[edge.flowType]) || '#10b981';

    if (pathEl && typeof pathEl.getTotalLength === 'function') {
      animateSimPacket(pathEl, color, hop.packetLabel || 'REQ', () => {
        if (!state.simMode || state.simPaused) return;
        const pauseMs = Math.round(2100 / state.simSpeed);
        state.simTimeoutId = setTimeout(() => {
          if (!state.simMode || state.simPaused) return;
          if (state.simHopIndex < sim.hops.length - 1) {
            state.simHopIndex++;
            runCurrentSimHop();
          } else {
            state.simRunning = false;
            updateUIState();
          }
        }, pauseMs);
      });
    }
  }

  function animateSimPacket(pathEl, color, label, onArrive) {
    stopSimulationTimers();
    clearSimPacket();
    const svgNS = 'http://www.w3.org/2000/svg';
    const totalLen = pathEl.getTotalLength();
    const travelMs = Math.round(1150 / state.simSpeed);

    const g = document.createElementNS(svgNS, 'g');
    const halo = document.createElementNS(svgNS, 'circle');
    halo.setAttribute('r', '13');
    halo.setAttribute('fill', color);
    halo.setAttribute('opacity', '0.28');
    halo.setAttribute('filter', 'url(#energyGlow)');

    const orb = document.createElementNS(svgNS, 'circle');
    orb.setAttribute('r', '7');
    orb.setAttribute('fill', '#ffffff');
    orb.setAttribute('stroke', color);
    orb.setAttribute('stroke-width', '3');

    const tagBg = document.createElementNS(svgNS, 'rect');
    tagBg.setAttribute('x', '-44');
    tagBg.setAttribute('y', '-30');
    tagBg.setAttribute('width', '88');
    tagBg.setAttribute('height', '18');
    tagBg.setAttribute('rx', '9');
    tagBg.setAttribute('fill', '#080c16');
    tagBg.setAttribute('stroke', color);
    tagBg.setAttribute('stroke-width', '1.2');

    const tagText = document.createElementNS(svgNS, 'text');
    tagText.setAttribute('x', '0');
    tagText.setAttribute('y', '-18');
    tagText.setAttribute('text-anchor', 'middle');
    tagText.setAttribute('fill', '#f8fafc');
    tagText.setAttribute('font-size', '10');
    tagText.setAttribute('font-family', 'monospace');
    tagText.setAttribute('font-weight', '700');
    tagText.textContent = label;

    g.appendChild(halo);
    g.appendChild(orb);
    g.appendChild(tagBg);
    g.appendChild(tagText);
    els.simPacketLayer.appendChild(g);

    const startTime = performance.now();
    function tick(now) {
      if (!state.simMode || state.simPaused) return;
      const t = Math.min(1, (now - startTime) / travelMs);
      const eased = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      const pt = pathEl.getPointAtLength(eased * totalLen);
      g.setAttribute('transform', `translate(${pt.x}, ${pt.y})`);
      if (t < 1) {
        state.simRafId = requestAnimationFrame(tick);
      } else {
        state.simRafId = null;
        if (onArrive) onArrive();
      }
    }
    state.simRafId = requestAnimationFrame(tick);
  }

  function renderSimulationDrawer() {
    const sims = state.data.simulations || [];
    const sim = getCurrentSim();
    if (!sim) return;

    const started = state.simHopIndex >= 0;
    const hop = started ? sim.hops[state.simHopIndex] : null;
    const isFinished = started && !state.simRunning && state.simHopIndex === sim.hops.length - 1;

    els.drawer.style.setProperty('--drawer-accent', '#10b981');
    els.drawerKicker.textContent = started
      ? `Simulação Sequencial · Etapa ${state.simHopIndex + 1} de ${sim.hops.length}`
      : 'Simulação ao Vivo · Escolha o Cenário';
    els.drawerTitle.textContent = started ? sim.title : 'Simular Requisição';
    els.drawerSubtitle.textContent = started ? `trace_id: ${sim.traceId}` : '1 exemplo real do início ao fim';

    if (!started) {
      const presetsHtml = sims
        .map(
          (s) => `
          <button type="button" class="sim-preset-card ${s.id === sim.id ? 'selected' : ''}" data-sim-preset="${s.id}">
            <div class="sim-preset-title">${escapeHtml(s.title)}</div>
            <div class="sim-preset-url">${escapeHtml(s.inputUrl)}</div>
          </button>`
        )
        .join('');

      els.drawerBody.innerHTML = `
        <div class="info-section">
          <h4>1. Escolha o cenário antes de iniciar</h4>
          <p style="margin-bottom:10px">${escapeHtml(sim.description)}</p>
          <div class="sim-preset-list">${presetsHtml}</div>
        </div>

        <div class="info-section">
          <h4>2. Velocidade & Execução</h4>
          <div class="sim-controls-row" style="margin-bottom:10px">
            <button type="button" class="sim-action-btn primary" id="simBtnStart">▶ Iniciar Simulação</button>
            <button type="button" class="sim-action-btn" data-sim-speed="0.5" style="${state.simSpeed === 0.5 ? 'border-color:#38bdf8;color:#7dd3fc' : ''}">0.5x</button>
            <button type="button" class="sim-action-btn" data-sim-speed="1" style="${state.simSpeed === 1 ? 'border-color:#38bdf8;color:#7dd3fc' : ''}">1x</button>
            <button type="button" class="sim-action-btn" data-sim-speed="1.5" style="${state.simSpeed === 1.5 ? 'border-color:#38bdf8;color:#7dd3fc' : ''}">1.5x</button>
          </div>
          <p style="font-size:12px;color:var(--text-muted)">A requisição trafega <strong>uma etapa por vez</strong> (sequencial), atualizando Banco, Fila e Tela do Usuário ao vivo.</p>
        </div>
      `;
    } else {
      let monitorsHtml = '';
      if (hop.monitors && hop.monitors.length) {
        monitorsHtml = hop.monitors
          .map((m) => {
            const rowsHtml = (m.rows || [])
              .map(
                (r) =>
                  `<div class="sim-db-row ${r.updated ? 'updated' : ''}">${
                    r.label ? `<strong>${escapeHtml(r.label)}</strong>: ` : ''
                  }${escapeHtml(r.text)}</div>`
              )
              .join('');
            const previewHtml = m.preview
              ? `<div class="sim-ui-preview ${escapeHtml(m.preview.tone || '')}">
                  <div style="font-weight:700;margin-bottom:3px;color:var(--text-primary)">${escapeHtml(
                    m.preview.title
                  )}</div>
                  <div>${escapeHtml(m.preview.text)}</div>
                </div>`
              : '';
            return `
              <div class="sim-state-box">
                <div class="sim-state-title">
                  <span>${escapeHtml(m.title)}</span>
                  ${m.badge ? `<span class="sim-queue-pill">${escapeHtml(m.badge)}</span>` : ''}
                </div>
                ${rowsHtml}
                ${previewHtml}
                ${m.note ? `<div style="font-size:11.5px;color:var(--text-secondary)">${escapeHtml(m.note)}</div>` : ''}
              </div>
            `;
          })
          .join('');
      } else {
        const dbRowsHtml =
          hop.dbRows && hop.dbRows.length
            ? hop.dbRows
                .map(
                  (r) =>
                    `<div class="sim-db-row ${r.updated ? 'updated' : ''}"><strong>${escapeHtml(r.table)}</strong>: ${escapeHtml(
                      r.text
                    )}</div>`
                )
                .join('')
            : '<div class="sim-db-row empty">Nenhuma escrita no banco até esta etapa.</div>';
        const uiState = hop.uiState || { tone: '', title: 'Aguardando resposta...', text: 'Formulário enviado.' };
        monitorsHtml = `
          <div class="sim-state-box">
            <div class="sim-state-title"><span>🗄️ PostgreSQL (Estado ao Vivo)</span></div>
            ${dbRowsHtml}
          </div>
          <div class="sim-state-box">
            <div class="sim-state-title">
              <span>🐇 RabbitMQ (Fila)</span>
              <span class="sim-queue-pill">${escapeHtml(hop.queueName || 'q.collector.immediate')}: ${hop.queueCount ?? 0}</span>
            </div>
            <div style="font-size:11.5px;color:var(--text-secondary)">${escapeHtml(hop.queueNote || 'Nenhuma mensagem na fila.')}</div>
          </div>
          <div class="sim-state-box">
            <div class="sim-state-title"><span>🖥️ Tela do Usuário (React)</span></div>
            <div class="sim-ui-preview ${escapeHtml(uiState.tone || '')}">
              <div style="font-weight:700;margin-bottom:3px;color:var(--text-primary)">${escapeHtml(uiState.title)}</div>
              <div>${escapeHtml(uiState.text)}</div>
            </div>
          </div>
        `;
      }

      els.drawerBody.innerHTML = `
        <div class="sim-controls-row">
          ${
            isFinished
              ? `<button type="button" class="sim-action-btn primary" id="simBtnRestart">↺ Rodar Novamente</button>`
              : `<button type="button" class="sim-action-btn primary" id="simBtnPauseResume">${
                  state.simPaused ? '▶ Continuar' : '⏸ Pausar'
                }</button>`
          }
          <button type="button" class="sim-action-btn" id="simBtnNext" ${
            state.simHopIndex >= sim.hops.length - 1 ? 'disabled' : ''
          }>⏭ Próximo</button>
          <button type="button" class="sim-action-btn" id="simBtnChange">Trocar Cenário</button>
        </div>

        <div class="info-section">
          <h4>${escapeHtml(hop.title)}</h4>
          <p>${escapeHtml(hop.explanation)}</p>
        </div>

        <div class="sim-state-box">
          <div class="sim-state-title"><span>📦 Dado em Trânsito</span><span>${escapeHtml(hop.packetLabel || '')}</span></div>
          <div class="code-block">${highlightCode(hop.dataSnapshot)}</div>
        </div>

        ${monitorsHtml}
      `;
    }

    // Bind dynamic buttons inside simulation drawer
    els.drawerBody.querySelectorAll('[data-sim-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.simPresetId = btn.dataset.simPreset;
        const chosen = getCurrentSim();
        if (chosen && chosen.branch) state.focusBranch = chosen.branch;
        updateUIState();
      });
    });

    els.drawerBody.querySelectorAll('[data-sim-speed]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.simSpeed = parseFloat(btn.dataset.simSpeed);
        updateUIState();
      });
    });

    const startBtn = document.getElementById('simBtnStart');
    if (startBtn) startBtn.addEventListener('click', startSimulation);

    const restartBtn = document.getElementById('simBtnRestart');
    if (restartBtn) restartBtn.addEventListener('click', startSimulation);

    const pauseBtn = document.getElementById('simBtnPauseResume');
    if (pauseBtn) {
      pauseBtn.addEventListener('click', () => {
        state.simPaused = !state.simPaused;
        if (state.simPaused) {
          stopSimulationTimers();
          updateUIState();
        } else {
          runCurrentSimHop();
        }
      });
    }

    const nextBtn = document.getElementById('simBtnNext');
    if (nextBtn) {
      nextBtn.addEventListener('click', () => {
        stopSimulationTimers();
        state.simPaused = false;
        if (state.simHopIndex < sim.hops.length - 1) {
          state.simHopIndex++;
          state.simRunning = true;
          runCurrentSimHop();
        }
      });
    }

    const changeBtn = document.getElementById('simBtnChange');
    if (changeBtn) {
      changeBtn.addEventListener('click', () => {
        stopSimulationTimers();
        clearSimPacket();
        state.simRunning = false;
        state.simPaused = false;
        state.simHopIndex = -1;
        state.focusBranch = 'all';
        fitToViewport(true);
        updateUIState();
      });
    }
  }

  /* ------------------------------------------------------------------------
     Pan & Zoom
     ------------------------------------------------------------------------ */
  function applyTransform(smooth = false) {
    els.stage.classList.toggle('smooth-camera', !!smooth);
    els.stage.style.transform = `translate(${state.panX}px, ${state.panY}px) scale(${state.scale})`;
    els.zoomLabel.textContent = `${Math.round(state.scale * 100)}%`;
  }

  function fitToViewport(smooth = false) {
    const vw = els.viewport.clientWidth;
    const vh = els.viewport.clientHeight;
    const cw = state.data.canvas.width;
    const ch = state.data.canvas.height;
    const padX = 40;
    const padTop = 78;
    const padBottom = 80;

    state.scale = Math.max(0.36, Math.min(1.02, Math.min((vw - padX * 2) / cw, (vh - padTop - padBottom) / ch)));
    state.panX = (vw - cw * state.scale) / 2;
    state.panY = padTop + (vh - padTop - padBottom - ch * state.scale) / 2;
    applyTransform(smooth);
  }

  /* ------------------------------------------------------------------------
     Event Listeners
     ------------------------------------------------------------------------ */
  function bindEvents() {
    document.querySelectorAll('#branchSwitcher .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.focusBranch = btn.dataset.branch;
        if (state.stepMode) {
          state.stepIndex = 0;
          updateStepControls();
        }
        updateUIState();
      });
    });

    document.querySelectorAll('#previewSwitcher .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.previewMode = btn.dataset.preview;
        updateUIState();
      });
    });

    els.drawerTabs.querySelectorAll('.drawer-tab').forEach((tabBtn) => {
      tabBtn.addEventListener('click', () => {
        state.drawerTab = tabBtn.dataset.tab;
        state.focusedConcept = null;
        updateUIState();
      });
    });

    document.getElementById('drawerClose').addEventListener('click', closeDrawer);
    els.viewport.addEventListener('click', () => {
      if (!state.dragging && !state.stepMode && state.selectedId) closeDrawer();
    });

    els.btnPlayPause.addEventListener('click', () => {
      state.paused = !state.paused;
      document.body.classList.toggle('animations-paused', state.paused);
      if (state.paused) {
        els.edgesSvg.pauseAnimations();
        els.btnPlayPause.textContent = '▶ Retomar';
        els.btnPlayPause.classList.add('active');
      } else {
        els.edgesSvg.unpauseAnimations();
        els.btnPlayPause.textContent = '⏸ Pausar';
        els.btnPlayPause.classList.remove('active');
      }
    });

    if (els.btnSimOpen) {
      els.btnSimOpen.addEventListener('click', () => {
        if (state.simMode) exitSimulation(true);
        else openSimulationPanel();
      });
    }

    els.btnStepToggle.addEventListener('click', () => (state.stepMode ? exitStepMode(true) : enterStepMode()));
    els.btnStepPrev.addEventListener('click', () => {
      stopAutoStep();
      if (state.stepIndex > 0) {
        state.stepIndex--;
        updateStepControls();
        updateUIState();
        focusCurrentStepCamera();
      }
    });
    els.btnStepNext.addEventListener('click', () => {
      stopAutoStep();
      if (state.stepIndex < getActiveSteps().length - 1) {
        state.stepIndex++;
        updateStepControls();
        updateUIState();
        focusCurrentStepCamera();
      }
    });
    els.btnStepAuto.addEventListener('click', toggleAutoStep);

    document.getElementById('btnZoomIn').addEventListener('click', () => {
      state.scale = Math.min(1.6, +(state.scale + 0.1).toFixed(2));
      applyTransform(true);
    });
    document.getElementById('btnZoomOut').addEventListener('click', () => {
      state.scale = Math.max(0.35, +(state.scale - 0.1).toFixed(2));
      applyTransform(true);
    });
    document.getElementById('btnZoomFit').addEventListener('click', () => fitToViewport(true));

    let moved = false;
    els.viewport.addEventListener('mousedown', (e) => {
      if (e.target.closest('.node-card, .edge-label')) return;
      state.dragging = true;
      moved = false;
      state.dragStartX = e.clientX - state.panX;
      state.dragStartY = e.clientY - state.panY;
    });
    window.addEventListener('mousemove', (e) => {
      if (!state.dragging) return;
      moved = true;
      state.panX = e.clientX - state.dragStartX;
      state.panY = e.clientY - state.dragStartY;
      applyTransform();
    });
    window.addEventListener('mouseup', () => {
      if (state.dragging) setTimeout(() => (state.dragging = false), moved ? 40 : 0);
    });
    els.viewport.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const newScale = Math.max(0.35, Math.min(1.6, +(state.scale + (e.deltaY < 0 ? 0.08 : -0.08)).toFixed(2)));
        const rect = els.viewport.getBoundingClientRect();
        const mx = e.clientX - rect.left;
        const my = e.clientY - rect.top;
        state.panX = mx - ((mx - state.panX) / state.scale) * newScale;
        state.panY = my - ((my - state.panY) / state.scale) * newScale;
        state.scale = newScale;
        applyTransform();
      },
      { passive: false }
    );
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeDrawer();
      if (state.stepMode && e.key === 'ArrowRight') els.btnStepNext.click();
      if (state.stepMode && e.key === 'ArrowLeft') els.btnStepPrev.click();
    });
    window.addEventListener('resize', fitToViewport);
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function highlightCode(text) {
    return escapeHtml(text)
      .replace(/"([^"]+)"(\s*:)/g, '<span class="code-key">"$1"</span>$2')
      .replace(/:\s*"([^"]*)"/g, ': <span class="code-str">"$1"</span>')
      .replace(/:\s*(\d+)/g, ': <span class="code-num">$1</span>')
      .replace(/:\s*(true|false|null)/g, ': <span class="code-bool">$1</span>');
  }

  document.addEventListener('DOMContentLoaded', init);
})();
