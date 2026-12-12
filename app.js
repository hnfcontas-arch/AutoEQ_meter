/* AutoEQ Meter — interface, captura de áudio e gráficos */
(() => {
  'use strict';
  const D = window.DSP, G = D.GRID, $ = id => document.getElementById(id);
  // Cores dos gráficos (DESIGN.md): reservadas para dados. Não usam o azul de ação, o verde de "previsto" nem o âmbar do EQ.
  const COLORS = ['#ff6b8b', '#7aa7ff', '#c792ea', '#5fd3c6', '#f0a6ca', '#b8c4ff', '#e8a87c', '#9ad1ff'];
  const C = { target: '#e6e9ef', eq: '#f5c451', pred: '#4cc38a', grid: '#262b35', gridMajor: '#343b48', gridMinor: '#1f242c', axis: '#9aa3b2', bg: '#16181d' };
  const FONT = '"Segoe UI", -apple-system, BlinkMacSystemFont, system-ui, sans-serif';
  // Tema claro/escuro. Os gráficos são desenhados com as cores do tema escuro; no claro, ink() traduz cada cor:
  // cinzas têm a luminosidade invertida (fundo escuro → branco, texto claro → escuro) e cores de dados escurecem até L 42%,
  // para manter contraste sobre o branco. Assim nenhuma cor fixa no código de desenho precisa mudar.
  const isLight = () => document.documentElement.dataset.theme === 'light';
  const inkCache = new Map();
  function ink(c) {
    if (!isLight() || typeof c !== 'string' || c[0] !== '#') return c;
    let r = inkCache.get(c); if (r) return r;
    let h = c.slice(1); if (h.length <= 4) h = [...h].map(x => x + x).join('');
    const rgb = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255), a = h.length === 8 ? h.slice(6) : '';
    const mx = Math.max(...rgb), mn = Math.min(...rgb), L = (mx + mn) / 2, d = mx - mn, S = d ? d / (1 - Math.abs(2 * L - 1)) : 0;
    let H = 0; if (d) { const [R, G2, B] = rgb; H = mx === R ? ((G2 - B) / d) % 6 : mx === G2 ? (B - R) / d + 2 : (R - G2) / d + 4; H *= 60; if (H < 0) H += 360; }
    const cinza = d < 0.12; // pouca cor (fundo, grade, texto): inverte a luz; senão é cor de dado: escurece
    let L2 = cinza ? Math.min(0.97, Math.max(0.1, 1.04 - L)) : Math.min(L, 0.42), S2 = cinza ? S : Math.max(S, 0.6);
    const k = n => (n + H / 30) % 12, rgbDe = l => { const A2 = S2 * Math.min(l, 1 - l); return [0, 8, 4].map(n => l - A2 * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))); };
    const lum = v => v.map(x => x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4).reduce((s, x, i) => s + x * [0.2126, 0.7152, 0.0722][i], 0);
    let out = rgbDe(L2);
    if (!cinza) while (lum(out) > 0.22 && L2 > 0.15) out = rgbDe(L2 -= 0.01); // contraste ≥ 3,3:1 sobre o fundo claro (WCAG 1.4.11)
    r = '#' + out.map(v => Math.round(v * 255).toString(16).padStart(2, '0')).join('') + a;
    inkCache.set(c, r); return r;
  }
  function themeCanvas(ctx) { // passa toda cor do contexto 2D por ink()
    if (ctx.__ink) return; ctx.__ink = true;
    const proto = CanvasRenderingContext2D.prototype;
    for (const p of ['fillStyle', 'strokeStyle']) {
      const d = Object.getOwnPropertyDescriptor(proto, p);
      Object.defineProperty(ctx, p, { configurable: true, get() { return d.get.call(this); }, set(v) { d.set.call(this, ink(v)); } });
    }
  }
  const menos = v => (v < 0 ? '−' : '') + Math.abs(v); // sinal de menos tipográfico
  // título dentro do gráfico com fundo, para não se misturar às curvas
  function chartTitle(ctx, text, x, y) {
    const tw = ctx.measureText(text).width, col = ctx.fillStyle, al = ctx.textAlign;
    ctx.textAlign = 'left'; ctx.fillStyle = '#16181dd9'; ctx.fillRect(x - 4, y - 12, tw + 8, 16); ctx.fillStyle = col; ctx.fillText(text, x, y); ctx.textAlign = al;
  }

  // ---------------- Estado ----------------
  const st = {
    meas: [], active: null, cal: null, house: null, filters: [], range: null,
    show: { meas: true, target: true, eq: true, pred: true },
    lower: 'ph', y: null, fileMode: null,
    audio: null, live: null, busy: false,
  };
  let nextColor = 0;

  // ---------------- Persistência ----------------
  const SETTINGS = ['procSel', 'micSel', 'dspState', 'outLvl', 'sig', 'sweepLen', 'reps', 'fftPow', 'avgT', 'winL', 'winR', 'smView', 'tType', 'tLevel', 'tAuto',
    'lfCut', 'lfSlope', 'hfCut', 'hfSlope', 'roomCurve', 'lfRise', 'lfRiseS', 'lfRiseE', 'hfFall', 'hfFallS', 'fLo', 'fHi', 'maxF', 'maxBoost',
    'overallBoost', 'maxCut', 'flat', 'smEq', 'eqFs', 'narrow', 'varyQ', 'allowLS', 'allowHS', 'cross',
    'cSnr', 'cThd', 'cRep', 'cCoh', 'cPos', 'cRefl', 'cRt', 'rL', 'rW', 'rH', 'useW', 'noNull'];
  const val = id => { const e = $(id); return e.type === 'checkbox' ? e.checked : e.value; };
  const num = id => parseFloat($(id).value) || 0;
  function save() {
    stepsKick();
    try {
      const s = {}; SETTINGS.forEach(id => s[id] = val(id));
      localStorage.setItem('aeqm.settings', JSON.stringify(s));
      const typed = (k, v) => (v instanceof Float64Array || v instanceof Uint8Array) ? Array.from(v, x => Number.isFinite(x) ? +x.toPrecision(5) : 0) : v;
      localStorage.setItem('aeqm.data', JSON.stringify({
        meas: st.meas.map(m => ({ ...m, db: Array.from(m.db, v => +v.toFixed(3)), ir: undefined })),
        active: st.active, cal: st.cal, house: st.house, filters: st.filters, range: st.range, eqBasis: st.eqBasis, eqFor: st.eqFor, projectName: st.projectName, nextColor }, typed));
    } catch (e) { /* cota cheia: ignora */ }
  }
  function load() {
    try {
      const s = JSON.parse(localStorage.getItem('aeqm.settings') || '{}');
      for (const [k, v] of Object.entries(s)) { const e = $(k); if (!e) continue; if (e.type === 'checkbox') e.checked = v; else e.value = v; }
      const d = JSON.parse(localStorage.getItem('aeqm.data') || 'null');
      if (d) { st.meas = d.meas.map(m => ({ ...m, db: Float64Array.from(m.db) })); st.active = d.active; st.cal = d.cal; st.house = d.house; st.range = d.range || null; st.filters = d.filters || []; st.eqBasis = d.eqBasis; st.eqFor = d.eqFor; st.projectName = d.projectName || ''; nextColor = d.nextColor || 0; }
    } catch (e) { /* ignora */ }
  }

  // ---------------- Utilidades ----------------
  const toast = msg => { const t = $('toast'); t.textContent = msg; t.style.display = 'block'; clearTimeout(toast.h); toast.h = setTimeout(() => t.style.display = 'none', 2600); };
  const setStatus = s => $('status').textContent = s;
  const ic = name => `<svg class="ic" aria-hidden="true"><use href="#i-${name}"/></svg>`; // ícones do sprite em index.html
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const download = (name, text) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
  const fmtHz = f => f >= 1000 ? (f / 1000).toFixed(f >= 10000 ? 1 : 2).replace(/\.?0+$/, '') + 'k' : f.toFixed(f < 100 ? 1 : 0);
  const smoothArg = v => v === 'var' ? 'var' : +v;
  const activeMeas = () => st.meas.find(m => m.id === st.active) || null;

  let calGrid = null;
  function calCurve() {
    if (!st.cal) return null;
    if (!calGrid) calGrid = D.resampleToGrid(st.cal.f, st.cal.v, G);
    return calGrid;
  }
  function measDb(m) { // dados com calibração do microfone aplicada (só para medições feitas aqui)
    const c = m.source === 'mic' ? calCurve() : null;
    if (!c) return m.db;
    return m.db.map((v, i) => v - c[i]);
  }

  // ---------------- Qualidade ----------------
  function criteria(m) {
    return { fLo: m && m.xoRange ? m.xoRange[0] : num('fLo'), fHi: m && m.xoRange ? m.xoRange[1] : num('fHi'), minSnr: num('cSnr') || 30, maxThd: num('cThd') || 10, maxRep: num('cRep') || 1,
      cohThr: num('cCoh') || 0.7, maxSpatial: num('cPos') || 5, reflDb: num('cRefl') || -10, maxRt: num('cRt') || 0.6,
      calLoaded: !!st.cal, deviceLabel: (m && m.device) || '', room: { V: num('rL') * num('rW') * num('rH') } };
  }
  const qCache = new Map();
  function quality(m) {
    if (!m) return null;
    const c = criteria(m), key = m.id + '|' + JSON.stringify(c);
    if (!qCache.has(key)) { if (qCache.size > 30) qCache.clear(); qCache.set(key, D.assess({ ...m, db: measDb(m) }, c, G)); }
    return qCache.get(key);
  }
  const SEV = { err: '✖', warn: '⚠', info: 'ℹ' };
  const scoreColor = v => v >= 75 ? 'var(--ok)' : v >= 50 ? 'var(--warn)' : 'var(--bad)';
  function renderQuality() {
    const P = $('qPanel'), m = activeMeas();
    if (!m) { P.innerHTML = '<div class="hint">Faça ou selecione uma medição.</div>'; return; }
    const a = quality(m), q = m.q || {};
    const cp = a.components, fmtV = (v, u) => v === null ? '—' : !isFinite(v) ? 'nenhuma' : `${Math.abs(v) < 10 ? v.toFixed(2).replace('.', ',') : v.toFixed(0)}${u ? ' ' + u : ''}`;
    let h = `<div class="score"><b style="color:${scoreColor(a.score)}">${a.score}</b><div>Índice de qualidade (heurístico) · ${a.rating}<span style="display:block">Não é probabilidade nem % de acerto: é uma nota de triagem.</span></div></div>
      <div class="hint">Como sai o número: 100 × (0,4 + 0,6 × cobertura) − 25 por erro − 7 por alerta = ${cp.base.toFixed(0)} − ${cp.errPen} (${cp.errors} erro${cp.errors === 1 ? '' : 's'}) − ${cp.warnPen} (${cp.warnings} alerta${cp.warnings === 1 ? '' : 's'}) = <b>${a.score}</b>, limitado a 0–100. Cobertura = ${(cp.coverage * 100).toFixed(0)}% da faixa de ajuste com peso ≥ 0,5.</div>
      <table class="mini"><tr><th style="text-align:left">Critério verificável</th><th>Medido</th><th>Limite</th><th></th></tr>${a.criteria.map(c => `<tr><td style="text-align:left">${c.name}</td><td>${fmtV(c.value, c.unit)}</td><td>${c.limit.replace(".", ",")}${c.unit && c.value !== null ? ' ' + c.unit : ''}</td><td style="color:${c.ok === null ? 'var(--mut)' : c.ok ? 'var(--ok)' : 'var(--bad)'}">${c.ok === null ? 'não medido' : c.ok ? '✓' : '✖'}</td></tr>`).join('')}</table>`;
    if (m.source === 'demo' || m.source === 'file') h += `<div class="hint">${m.source === 'file' ? 'Medição importada' : 'Curva sintética'}: sem dados de SNR, distorção e coerência — a avaliação é parcial.</div>`;
    h += a.findings.map(f => `<div class="fd ${f.sev}"><b>${SEV[f.sev]} ${f.title}</b><small>${f.detail}</small></div>`).join('') || '<div class="fd info"><b>Nenhum problema encontrado</b></div>';
    if (q.rt && q.rt.length) {
      h += '<table class="mini"><tr><th>Oitava</th>' + q.rt.map(b => `<th>${b.f >= 1000 ? b.f / 1000 + 'k' : b.f}</th>`).join('') + '</tr>'
        + '<tr><td>RT60 (s)</td>' + q.rt.map(b => `<td>${b.t20 ? b.t20.toFixed(2) : '—'}</td>`).join('') + '</tr>'
        + '<tr><td>EDT (s)</td>' + q.rt.map(b => `<td>${b.edt ? b.edt.toFixed(2) : '—'}</td>`).join('') + '</tr>'
        + '<tr><td>C50 (dB)</td>' + q.rt.map(b => `<td>${isFinite(b.c50) ? b.c50.toFixed(0) : '—'}</td>`).join('') + '</tr></table>';
    }
    const L = num('rL'), W = num('rW'), H = num('rH');
    if (L > 0 || W > 0 || H > 0) {
      const modes = D.roomModes(L, W, H, 300);
      h += `<div class="hint">Modos axiais até 300 Hz (C=comprimento, L=largura, A=altura): ${modes.map(md => `${md.f.toFixed(0)}${md.dim}${md.n}`).join(' · ')}</div>`;
      const mid = (q.rt || []).filter(b => b.f >= 250 && b.f <= 1000 && b.t20).map(b => b.t20);
      if (L * W * H > 0 && mid.length) { const t = mid.reduce((x, y) => x + y) / mid.length; h += `<div class="hint">Volume ${(L * W * H).toFixed(1)} m³ · frequência de Schroeder ≈ ${Math.round(2000 * Math.sqrt(t / (L * W * H)))} Hz</div>`; }
    }
    P.innerHTML = h;
  }

  // ---------------- Curva-alvo ----------------
  function idxRange(lo, hi) { let a = G.findIndex(f => f >= lo); if (a < 0) a = 0; let b = G.length - 1; while (b > 0 && G[b] > hi) b--; return [a, b]; }
  function targetOpts() {
    const t = val('tType');
    return {
      lfCut: t === 'bass' ? (num('lfCut') || 80) : num('lfCut'), lfSlope: +val('lfSlope'),
      hfCut: t === 'sub' ? (num('hfCut') || 120) : num('hfCut'), hfSlope: +val('hfSlope'),
      lfRise: val('roomCurve') ? { gain: num('lfRise'), start: num('lfRiseS') || 25, end: num('lfRiseE') || 150 } : null,
      hfFall: val('roomCurve') ? { slope: num('hfFall'), start: num('hfFallS') || 1000 } : null,
      house: st.house,
    };
  }
  function computeTarget(m) {
    const shape = D.targetShape(targetOpts(), G);
    if (m && val('tAuto')) {
      const sm = D.smooth(measDb(m), smoothArg(val('smEq')), G);
      const [a, b] = idxRange(Math.max(num('fLo'), 20), Math.min(num('fHi'), 20000));
      $('tLevel').value = D.autoLevel(sm, shape, a, b).toFixed(1);
    }
    const lvl = num('tLevel');
    return shape.map(v => v + lvl);
  }

  // ---------------- Gráfico ----------------
  function setupCanvas(cv) {
    const r = cv.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
    if (cv.width !== Math.round(r.width * dpr) || cv.height !== Math.round(r.height * dpr)) { cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr); }
    const ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); themeCanvas(ctx);
    return { ctx, w: r.width, h: r.height };
  }
  const PAD = { l: 50, r: 14, t: 10, b: 22 };
  function freqAxes(ctx, w, h, y0, y1, yStep, yLabel = v => menos(+v.toFixed(0)), unit = 'dB') {
    const X = f => PAD.l + Math.log(f / 20) / Math.log(1000) * (w - PAD.l - PAD.r);
    const Y = v => PAD.t + (y1 - v) / (y1 - y0) * (h - PAD.t - PAD.b);
    ctx.fillStyle = C.bg; ctx.fillRect(0, 0, w, h);
    ctx.font = '11px ' + FONT; ctx.lineWidth = 1;
    for (const f of [20, 30, 40, 50, 60, 70, 80, 90, 100, 200, 300, 400, 500, 600, 700, 800, 900, 1000, 2000, 3000, 4000, 5000, 6000, 7000, 8000, 9000, 10000, 20000]) {
      const major = [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000].includes(f);
      ctx.strokeStyle = major ? C.gridMajor : C.gridMinor; ctx.beginPath(); ctx.moveTo(X(f), PAD.t); ctx.lineTo(X(f), h - PAD.b); ctx.stroke();
      if (major) { ctx.fillStyle = C.axis; ctx.textAlign = 'center'; ctx.fillText(f < 1000 ? String(f) : f / 1000 + 'k', X(f), h - 6); }
    }
    const vTop = Math.floor(y1 / yStep) * yStep;
    for (let v = Math.ceil(y0 / yStep) * yStep; v <= y1; v += yStep) {
      ctx.strokeStyle = v === 0 && unit === 'dB' ? C.gridMajor : C.grid; ctx.beginPath(); ctx.moveTo(PAD.l, Y(v)); ctx.lineTo(w - PAD.r, Y(v)); ctx.stroke();
      ctx.fillStyle = C.axis; ctx.textAlign = 'right'; ctx.fillText(yLabel(v) + (v === vTop && unit ? ' ' + unit : ''), PAD.l - 6, Y(v) + 4);
    }
    ctx.textAlign = 'right'; ctx.fillStyle = C.axis; ctx.fillText('Hz', PAD.l - 18, h - 6);
    return { X, Y };
  }
  function curve(ctx, X, Y, data, color, width = 1.5, dash = null, fLo = 20, fHi = 20000) {
    ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = width; if (dash) ctx.setLineDash(dash);
    ctx.beginPath(); let started = false;
    for (let i = 0; i < G.length; i++) {
      const f = G[i]; if (f < fLo || f > fHi || !isFinite(data[i])) continue;
      const x = X(f), y = Y(data[i]);
      if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
    }
    ctx.stroke(); ctx.restore();
  }

  let lastTop = null;
  function drawTop() {
    if (st.mode === 'xover' && window.XO) return window.XO.drawTop();
    const { ctx, w, h } = setupCanvas($('top'));
    const m = activeMeas(), target = computeTarget(m);
    const sv = smoothArg(val('smView'));
    if (!st.y) { const c = num('tLevel'); st.y = [c - 35, c + 20]; }
    const [y0, y1] = st.y;
    const { X, Y } = freqAxes(ctx, w, h, y0, y1, (y1 - y0) > 60 ? 10 : 5);
    const eq = D.eqDb(st.filters, +val('eqFs'), G);
    const series = {};
    if (st.range) { ctx.fillStyle = '#3da9fc12'; ctx.fillRect(X(st.range[0]), PAD.t, X(st.range[1]) - X(st.range[0]), h - PAD.t - PAD.b); }
    if (m) { // trechos de baixa confiança (vermelho) e cancelamentos (roxo)
      const a = quality(m);
      for (let i = 0; i < G.length - 1; i++) {
        if (G[i] < 20 || G[i] > 20000) continue;
        const x0 = X(G[i]), x1 = X(G[i + 1]) + 0.5;
        if (a.noBoost[i]) { ctx.fillStyle = '#a78bfa30'; ctx.fillRect(x0, PAD.t, x1 - x0, h - PAD.t - PAD.b); }
        else if (a.weight[i] < 0.5) { ctx.fillStyle = `rgba(242,85,90,${0.28 * (1 - a.weight[i] / 0.5)})`; ctx.fillRect(x0, PAD.t, x1 - x0, h - PAD.t - PAD.b); }
      }
    }
    if (st.show.meas) for (const mm of st.meas) if (mm.visible && mm.id !== st.active) curve(ctx, X, Y, D.smooth(measDb(mm), sv, G), mm.color + '99', 1.2);
    if (m && st.show.meas) { series.m = D.smooth(measDb(m), sv, G); curve(ctx, X, Y, series.m, m.color, 2); }
    if (st.show.target) { series.t = target; curve(ctx, X, Y, target, C.target, 1.5, [6, 4]); }
    if (st.show.eq && st.filters.length) { const lvl = num('tLevel'); series.e = eq.map(v => v + lvl); curve(ctx, X, Y, series.e, C.eq, 1.5); }
    if (st.show.pred && m && st.filters.length) { series.p = series.m.map((v, i) => v + eq[i]); curve(ctx, X, Y, series.p, C.pred, 2); }
    if (st.live) {
      const L = st.live;
      if (L.tf) {
        series.l = L.tf; ctx.lineWidth = 2;
        for (let i = 1; i < G.length; i++) { if (G[i - 1] < 20 || G[i] > 19000) continue; const c = L.coh ? Math.max(0.12, Math.min(1, L.coh[i])) : 1;
          ctx.strokeStyle = `rgba(255,255,255,${c.toFixed(2)})`; ctx.beginPath(); ctx.moveTo(X(G[i - 1]), Y(L.tf[i - 1])); ctx.lineTo(X(G[i]), Y(L.tf[i])); ctx.stroke(); }
      }
      let cm = 0, n = 0; if (L.coh) G.forEach((f, i) => { if (f > 100 && f < 10000) { cm += L.coh[i]; n++; } });
      const blink = Math.floor(performance.now() / 600) % 2, txt = `● TEMPO REAL · ruído rosa${L.lag !== null && st.audio ? ` · atraso ${(L.lag / st.audio.fs * 1000).toFixed(2)} ms` : ' · procurando atraso…'}${n ? ` · coerência média ${(cm / n).toFixed(2)}` : ''}`;
      ctx.font = 'bold 12px ' + FONT; const tw = ctx.measureText(txt).width + 14;
      ctx.fillStyle = '#16181de6'; ctx.fillRect(PAD.l + 6, PAD.t + 4, tw, 20); ctx.fillStyle = blink ? '#f25f5c' : '#ff8a87'; ctx.textAlign = 'left'; ctx.fillText(txt, PAD.l + 13, PAD.t + 18);
    }
    $('emptyTop').hidden = !!(st.meas.length || st.live);
    const sw = $('legend').querySelector('[data-k="meas"] + i'); if (sw) sw.style.setProperty('--c', ink(m ? m.color : COLORS[0]));
    lastTop = { X, Y, series, w, h };
  }

  // fase complexa disponível para a medição (sweep do app ou arquivo com fase: m.cx; captura do tempo real: m.phase)
  const phaseOf = m => m && (m.cx || m.phase) ? (m.cx || m.phase) : null;
  function drawPhase(ctx, w, h, m) {
    const { X, Y } = freqAxes(ctx, w, h, -180, 180, 45, v => menos(v) + '°', '');
    ctx.font = '11px ' + FONT; ctx.textAlign = 'left'; ctx.fillStyle = C.axis;
    const sv = smoothArg(val('smView')), eqOn = st.filters.some(f => f.enabled !== false);
    const plot = (cx, mag, color, width, dash, alphaOf) => { // fase embrulhada; some onde a magnitude está 40 dB abaixo do máximo (sem sinal útil)
      let mx = -1e9; for (let i = 0; i < G.length; i++) if (G[i] >= 20 && G[i] <= 20000) mx = Math.max(mx, mag[i]);
      ctx.lineWidth = width; ctx.setLineDash(dash || []); let prev = null;
      for (let i = 1; i < G.length; i++) {
        if (G[i - 1] < 20 || G[i] > 20000 || mag[i] < mx - 40) { prev = null; continue; }
        const ph = Math.atan2(cx.im[i], cx.re[i]) * 180 / Math.PI;
        if (prev !== null && Math.abs(ph - prev) < 180) { ctx.strokeStyle = alphaOf ? color.replace('A', alphaOf(i).toFixed(2)) : color; ctx.beginPath(); ctx.moveTo(X(G[i - 1]), Y(prev)); ctx.lineTo(X(G[i]), Y(ph)); ctx.stroke(); }
        prev = ph;
      }
      ctx.setLineDash([]);
    };
    const sm = cx => sv ? D.smoothCx(cx.re, cx.im, sv, G) : cx;
    let drawn = 0;
    for (const mm of st.meas) { if (!mm.visible || mm === m) continue; const p = phaseOf(mm); if (!p) continue; plot(sm(p), D.cxDb(p.re, p.im), mm.color + '88', 1); drawn++; }
    const p = phaseOf(m);
    if (p) {
      const s = sm(p); plot(s, D.cxDb(p.re, p.im), m.color, 1.8); drawn++;
      if (eqOn && st.show.pred) { // fase prevista com o EQ: soma a fase dos filtros (biquads) à fase medida
        const F = D.sectionsCx(st.filters.filter(f => f.enabled !== false).map(f => D.biquad(f.type, f.fc, f.gain, f.q, +val('eqFs'))), +val('eqFs'), G);
        const pr = { re: s.re.map((r, i) => r * F.re[i] - s.im[i] * F.im[i]), im: s.re.map((r, i) => r * F.im[i] + s.im[i] * F.re[i]) };
        plot(pr, D.cxDb(p.re, p.im), C.pred, 1.4, [6, 4]);
      }
    }
    if (st.live && st.live.ph) { const L = st.live; plot(L.ph, L.tf, 'rgba(255,255,255,A)', 1.8, null, i => L.coh ? Math.max(0.12, Math.min(1, L.coh[i])) : 1); drawn++; }
    const title = st.live ? 'Fase em tempo real (referência: atraso do Delay finder) — mais apagada onde a coerência é baixa'
      : `Fase${m ? ' — ' + m.name : ''} · referência de tempo: chegada do impulso${eqOn && p && st.show.pred ? ' · tracejada: prevista com o EQ (a fase dos filtros)' : ''}`;
    chartTitle(ctx, title, PAD.l + 4, 16);
    if (!drawn) { ctx.textAlign = 'center'; ctx.fillStyle = C.axis;
      ctx.fillText(m && !p ? `"${m.name}" não tem fase: só medições por sweep, capturas do ruído rosa ou arquivos com coluna de fase têm.` : 'A fase aparece aqui após medir com sweep ou ligar o ruído rosa.', w / 2, h / 2); }
  }

  function drawBottom() {
    if (st.mode === 'xover' && window.XO) return window.XO.drawBottom();
    const { ctx, w, h } = setupCanvas($('bottom'));
    const m = activeMeas();
    if (st.lower === 'ph') return drawPhase(ctx, w, h, m);
    if (st.lower === 'ir') {
      ctx.fillStyle = '#16181d'; ctx.fillRect(0, 0, w, h);
      ctx.font = '11px ' + FONT; ctx.fillStyle = C.axis;
      // todas as medições visíveis com impulso, no mesmo eixo de tempo absoluto (0 = início da gravação)
      const list = st.meas.filter(x => x.ir && (x.visible || x === m));
      if (!list.length) { ctx.textAlign = 'center'; ctx.fillText('Resposta ao impulso aparece aqui após medir com sweep (fica só na sessão atual).', w / 2, h / 2); return; }
      const ref = m && m.ir ? m : list[0], dl = list.map(x => x.delayMs);
      const zoom = st.irZoom !== false;
      let t0, t1;
      if (zoom) { t0 = Math.min(...dl) - 3; t1 = Math.max(...dl) + 12; }
      else { t0 = Math.min(...list.map(x => x.delayMs - x.irLeft / x.fs * 1000)); t1 = Math.max(...list.map(x => x.delayMs + (x.ir.length - x.irLeft) / x.fs * 1000)); }
      const X = t => PAD.l + (t - t0) / (t1 - t0) * (w - PAD.l - PAD.r), Y = v => h / 2 - v * (h / 2 - 34);
      const span = t1 - t0, stepT = [0.5, 1, 2, 5, 10, 20, 50, 100, 200].find(v => span / v <= 12) || 500;
      ctx.strokeStyle = C.grid; ctx.lineWidth = 1; ctx.textAlign = 'center'; ctx.fillStyle = C.axis;
      for (let t = Math.ceil(t0 / stepT) * stepT; t <= t1; t += stepT) { ctx.beginPath(); ctx.moveTo(X(t), 34); ctx.lineTo(X(t), h - 20); ctx.stroke(); ctx.fillText(+t.toFixed(1) + ' ms', X(t), h - 6); }
      ctx.beginPath(); ctx.moveTo(PAD.l, h / 2); ctx.lineTo(w - PAD.r, h / 2); ctx.stroke();
      ctx.save(); ctx.beginPath(); ctx.rect(PAD.l, 0, w - PAD.l - PAD.r, h); ctx.clip();
      // curvas (cada uma normalizada pelo próprio pico, com sinal: mostra polaridade)
      for (const x of [...list.filter(v => v !== ref), ref]) {
        const ir = x.ir, fs = x.fs, L = x.irLeft, off = x.delayMs; let pk = 0; for (const v of ir) pk = Math.max(pk, Math.abs(v));
        const i0 = Math.max(0, Math.floor(L + (t0 - off) * fs / 1000)), i1 = Math.min(ir.length, Math.ceil(L + (t1 - off) * fs / 1000));
        const step = Math.max(1, Math.floor((i1 - i0) / (w * 2)));
        ctx.strokeStyle = x.color + (x === ref ? '' : 'aa'); ctx.lineWidth = x === ref ? 1.5 : 1; ctx.beginPath(); let first = true;
        for (let i = i0; i < i1; i += step) { let a = 0; for (let k = i; k < Math.min(i1, i + step); k++) if (Math.abs(ir[k]) > Math.abs(a)) a = ir[k];
          const px = X(off + (i - L) / fs * 1000), py = Y(a / pk); first ? ctx.moveTo(px, py) : ctx.lineTo(px, py); first = false; }
        ctx.stroke();
      }
      // reflexões da medição ativa
      if (zoom || list.length === 1) for (const r of (ref.q && ref.q.reflections) || []) {
        const t = ref.delayMs + r.ms; if (t < t0 || t > t1) continue;
        ctx.strokeStyle = r.db > num('cRefl') ? '#f5a52499' : '#5b647599'; ctx.setLineDash([2, 4]);
        ctx.beginPath(); ctx.moveTo(X(t), h / 2 - 20); ctx.lineTo(X(t), h - 22); ctx.stroke(); ctx.setLineDash([]);
        ctx.fillStyle = ctx.strokeStyle; ctx.textAlign = 'left'; ctx.fillText(`reflexão +${r.ms.toFixed(1)} ms ${r.db.toFixed(0)} dB`, X(t) + 3, h - 26);
      }
      // marcação do delay de cada medição: linha no pico + rótulo com o valor e a diferença para a medição ativa
      const sorted = [...list].sort((p, q) => p.delayMs - q.delayMs); let lastX = -1e9, row = 0;
      for (const x of sorted) {
        const px = X(x.delayMs); row = px - lastX < 150 ? row + 1 : 0; lastX = px;
        ctx.strokeStyle = x.color; ctx.lineWidth = x === ref ? 2 : 1.2; ctx.setLineDash(x === ref ? [] : [5, 3]);
        ctx.beginPath(); ctx.moveTo(px, 34 + row * 14); ctx.lineTo(px, h - 20); ctx.stroke(); ctx.setLineDash([]);
        const d = x.delayMs - ref.delayMs, lab = x === ref ? `${x.delayMs.toFixed(2)} ms (ativa)` : `${x.delayMs.toFixed(2)} ms · ${d >= 0 ? '+' : ''}${d.toFixed(2)} ms (${(d * 34.3).toFixed(1)} cm)`;
        ctx.font = (x === ref ? 'bold ' : '') + '11px ' + FONT; const tw = ctx.measureText(lab).width + 8;
        const lx = Math.min(w - PAD.r - tw, px + 3); ctx.fillStyle = '#16181de6'; ctx.fillRect(lx, 34 + row * 14 - 10, tw, 13);
        ctx.fillStyle = x.color; ctx.textAlign = 'left'; ctx.fillText(lab, lx + 4, 34 + row * 14);
      }
      ctx.restore();
      ctx.font = '11px ' + FONT; ctx.textAlign = 'left'; ctx.fillStyle = C.axis;
      chartTitle(ctx, `Impulso — ${list.length} medição(ões) · delay = pico do impulso · ${zoom ? 'zoom no pico' : 'janela inteira'} (clique no gráfico para alternar)`, PAD.l + 4, 16);
      return;
    }
    if (st.lower === 'q') {
      const { X, Y } = freqAxes(ctx, w, h, 0, 100, 20, undefined, '');
      if (!m) return;
      const q = m.q || {}, c = criteria(m), a = quality(m), cl = v => Math.min(99, Math.max(0, v));
      const items = [];
      const line = (v, col) => { ctx.save(); ctx.strokeStyle = col; ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.moveTo(PAD.l, Y(v)); ctx.lineTo(w - PAD.r, Y(v)); ctx.stroke(); ctx.restore(); };
      if (q.snr) { line(c.minSnr, '#4cc38a88'); curve(ctx, X, Y, Array.from(q.snr, cl), '#4cc38a', 1.5); items.push(['SNR (dB)', '#4cc38a']); }
      if (q.thdR) { line(-20 * Math.log10(c.maxThd / 100), '#f5a52488'); curve(ctx, X, Y, Array.from(q.thdR, cl), '#f5a524', 1.5); items.push(['Distorção: dB abaixo da fundamental (20 dB = 10%)', '#f5a524']); }
      if (q.repStd) { curve(ctx, X, Y, Array.from(q.repStd, v => cl(v * 10)), '#a78bfa', 1.3); items.push(['Dif. entre repetições ×10 dB', '#a78bfa']); }
      if (m.spatialStd) { curve(ctx, X, Y, Array.from(m.spatialStd, v => cl(v * 10)), '#f472b6', 1.3); items.push(['Desvio entre posições ×10 dB', '#f472b6']); }
      if (m.coh) { curve(ctx, X, Y, Array.from(m.coh, v => cl(v * 100)), '#2dd4bf', 1.3); items.push(['Coerência ×100', '#2dd4bf']); }
      for (let i = 0; i < G.length - 1; i++) { if (G[i] < 20 || G[i] > 20000) continue; const v = a.weight[i];
        ctx.fillStyle = `hsl(${Math.round(120 * v)},70%,45%)`; ctx.fillRect(X(G[i]), h - PAD.b - 7, X(G[i + 1]) - X(G[i]) + 0.5, 7); }
      items.push(['Faixa inferior: confiança usada no EQ (vermelho → verde)', '#8d96a7']);
      ctx.textAlign = 'left'; ctx.font = '11px ' + FONT;
      const lw = Math.max(...items.map(([t]) => ctx.measureText('■ ' + t).width)) + 12;
      ctx.fillStyle = '#16181de6'; ctx.fillRect(PAD.l + 2, PAD.t + 2, lw, items.length * 14 + 6);
      items.forEach(([t, col], k) => { ctx.fillStyle = col; ctx.fillText('■ ' + t, PAD.l + 6, PAD.t + 14 + k * 14); });
      if (!items.length || items.length === 1) { ctx.fillStyle = C.axis; ctx.textAlign = 'center'; ctx.fillText('Sem dados de qualidade (medição importada ou sintética).', w / 2, h / 2); }
      return;
    }
    if (st.lower === 'rta') {
      const { X, Y } = freqAxes(ctx, w, h, -120, 0, 20, undefined, 'dBFS');
      if (st.live && st.live.rta) curve(ctx, X, Y, st.live.rta, COLORS[1], 1.3);
      else { ctx.fillStyle = C.axis; ctx.textAlign = 'center'; ctx.fillText('RTA do microfone (dBFS) — inicie o modo ruído rosa em tempo real.', w / 2, h / 2); }
      return;
    }
    if (st.lower === 'coh') {
      const { X, Y } = freqAxes(ctx, w, h, 0, 1, 0.25, v => v.toFixed(2).replace('.', ','), '');
      if (st.live && st.live.coh) curve(ctx, X, Y, st.live.coh, '#2dd4bf', 1.3);
      else { ctx.fillStyle = C.axis; ctx.textAlign = 'center'; ctx.fillText('Coerência (0–1) — disponível no modo ruído rosa em tempo real.', w / 2, h / 2); }
      return;
    }
    // Filtros individuais
    const fs = +val('eqFs'); let mn = -6, mx = 6;
    const curves = st.filters.map(f => D.filterDb(f, fs, G)), tot = D.eqDb(st.filters, fs, G);
    for (const v of tot) { mn = Math.min(mn, v); mx = Math.max(mx, v); }
    const { X, Y } = freqAxes(ctx, w, h, Math.floor(mn / 3) * 3 - 3, Math.ceil(mx / 3) * 3 + 3, 3);
    curves.forEach((c, i) => curve(ctx, X, Y, c, COLORS[i % COLORS.length] + 'aa', 1));
    curve(ctx, X, Y, tot, C.eq, 2);
  }
  const redraw = () => { drawTop(); drawBottom(); updateKPIs(); renderQuality(); if (window.XO && st.mode === 'xover') window.XO.render(); };

  // ---------------- Legenda, leitura do cursor, zoom ----------------
  function buildLegend() {
    const m = activeMeas(), items = [['meas', 'Medição', m ? m.color : COLORS[0]], ['target', 'Alvo', C.target, 'dash'], ['eq', 'EQ', C.eq], ['pred', 'Prevista', C.pred]];
    $('legend').innerHTML = items.map(([k, n, c, dash]) => `<label><input type="checkbox" data-k="${k}" ${st.show[k] ? 'checked' : ''}><i class="${dash || ''}" style="--c:${ink(c)}"></i>${n}</label>`).join('');
    $('legend').querySelectorAll('input').forEach(i => i.onchange = () => { st.show[i.dataset.k] = i.checked; drawTop(); });
  }
  $('top').addEventListener('mousemove', e => {
    if (!lastTop) return;
    const r = e.target.getBoundingClientRect(), x = e.clientX - r.left;
    const f = 20 * Math.pow(1000, (x - PAD.l) / (lastTop.w - PAD.l - PAD.r));
    if (f < 20 || f > 20000) { $('readout').textContent = ''; return; }
    const i = Math.min(G.length - 1, Math.max(0, Math.round(Math.log2(f / G[0]) * D.PPO)));
    const s = lastTop.series, parts = [`${fmtHz(f)} Hz`];
    if (s.m) parts.push(`medição ${s.m[i].toFixed(1)}`); if (s.t) parts.push(`alvo ${s.t[i].toFixed(1)}`);
    if (s.p) parts.push(`prevista ${s.p[i].toFixed(1)}`); if (s.l) parts.push(`tempo real ${s.l[i].toFixed(1)}`);
    $('readout').textContent = parts.join('  ·  ') + ' dB';
  });
  $('top').addEventListener('wheel', e => {
    e.preventDefault(); if (!st.y) return;
    const [a, b] = st.y, span = b - a;
    if (e.shiftKey || e.ctrlKey) { const c = (a + b) / 2, ns = Math.max(10, Math.min(150, span * (e.deltaY > 0 ? 1.15 : 0.87))); st.y = [c - ns / 2, c + ns / 2]; }
    else { const d = Math.sign(e.deltaY) * span * 0.05; st.y = [a - d, b - d]; }
    drawTop();
  }, { passive: false });
  $('top').addEventListener('dblclick', () => { st.y = null; drawTop(); });

  // ---------------- Lista de medições ----------------
  function fillFcSelects() {
    for (const id of ['fcOff', 'fcOn']) { const el = $(id); if (!el) continue; const cur = el.value;
      el.innerHTML = '<option value="">—</option>' + st.meas.map(m => `<option value="${m.id}">${m.name}</option>`).join(''); el.value = st.meas.some(m => String(m.id) === cur) ? cur : ''; }
  }
  function runFilterCheck() {
    const off = st.meas.find(m => String(m.id) === $('fcOff').value), on = st.meas.find(m => String(m.id) === $('fcOn').value), out = $('fcOut');
    if (!off || !on || off === on) { out.innerHTML = '<div class="fd warn"><small>Escolha duas medições diferentes (EQ desligado e EQ ligado).</small></div>'; return; }
    const fl = st.filters.filter(f => f.enabled !== false); if (!fl.length) { out.innerHTML = '<div class="fd warn"><small>Não há filtros ativos na tabela para comparar.</small></div>'; return; }
    const eq = D.eqDb(fl, +val('eqFs'), G), sm = x => D.smooth(x.db, 24, G);
    const r = D.compareFilterResponse(sm(off), sm(on), eq, G, 30, 16000), good = r.ok;
    out.innerHTML = `<div class="fd ${good ? 'info' : 'warn'}"><b>${good ? '✓ O processador aplica os filtros como o app prevê' : '⚠ O processador não bate com a previsão'}</b><small>
      Diferença (ligado − desligado − previsto), ${fmtHz(r.range[0])}–${fmtHz(r.range[1])} Hz, suavização 1/24 oit: RMS ${r.rms.toFixed(2)} dB (tolerância 0,25), maior ${r.max >= 0 ? '+' : ''}${r.max.toFixed(2)} dB em ${fmtHz(r.fMax)} Hz (tolerância 0,5). Deslocamento de nível descontado: ${r.offset >= 0 ? '+' : ''}${r.offset.toFixed(2)} dB.
      ${good ? '' : 'Confira se os valores digitados são os da tabela, se o EQ certo foi ligado e se nada mais mudou entre as duas medições (ganho, crossover, limitador). Se bater fora disso, o processador implementa o filtro de outro jeito: anote a diferença e use a medição, não a previsão.'}
      ${off.source !== 'mic' || on.source !== 'mic' ? '<br>Atenção: uma das medições não é um sweep feito no app.' : ''}</small></div>`;
  }
  function renderList() {
    fillFcSelects();
    const L = $('mList');
    if (!st.meas.length) { L.innerHTML = '<div class="hint">Nenhuma medição ainda. Meça, importe um .txt (REW/OSM) ou use a sala de demonstração.</div>'; return; }
    L.innerHTML = '';
    for (const m of st.meas) {
      const d = document.createElement('div'); d.className = 'item' + (m.id === st.active ? ' active' : '');
      d.innerHTML = `<input type="checkbox" ${m.visible ? 'checked' : ''} title="mostrar / incluir na média"><i class="sw" style="background:${ink(m.color)}"></i><span title="clique para tornar ativa">${m.name}</span><button title="renomear">✎</button><button title="excluir">✕</button>`;
      const [cb, , name, ren, del] = d.children;
      cb.onchange = () => { m.visible = cb.checked; save(); drawTop(); };
      name.onclick = () => { st.active = m.id; st.y = null; renderList(); redraw(); save(); };
      ren.onclick = () => { const n = prompt('Nome da medição', m.name); if (n) { m.name = n; renderList(); save(); } };
      del.onclick = () => { st.meas = st.meas.filter(x => x !== m); if (st.active === m.id) st.active = st.meas[0]?.id ?? null; renderList(); redraw(); save(); };
      L.appendChild(d);
    }
  }
  function addMeasurement(m) {
    m.id = Date.now() + Math.random(); m.color = m.color || COLORS[nextColor++ % COLORS.length]; m.visible = true;
    st.meas.push(m); st.active = m.id; st.y = null;
    renderList(); redraw(); save();
  }

  // ---------------- Áudio ----------------
  // Escolhas da placa ficam à parte: as listas só existem depois que o navegador libera os dispositivos
  const AUDIO_IDS = ['inDev', 'inCh', 'refCh', 'outDev', 'outCh', 'srSel'];
  const AP = Object.assign({ inDev: '', inCh: '0', refCh: 'int', outDev: '', outCh: 'lr', srSel: '' }, (() => { try { return JSON.parse(localStorage.getItem('aeqm.audio') || '{}'); } catch (e) { return {}; } })());
  const saveAP = () => { try { localStorage.setItem('aeqm.audio', JSON.stringify(AP)); } catch (e) { /* ignora */ } };
  const canSink = 'setSinkId' in (window.AudioContext || window.webkitAudioContext || function () {}).prototype;
  // o macOS pode mostrar uma placa USB como dois dispositivos (entrada e saída) de mesmo nome
  const devName = d => d.label.replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)\s*$/i, '').trim().toLowerCase();
  const AUDIO_HINT = 'Clique em Detectar placas para liberar o acesso e ver os nomes dos dispositivos.';
  function fillSel(id, opts) { // opts: [valor, texto]; mantém visível uma escolha salva que não está disponível agora
    const e = $(id); if (!opts.some(o => o[0] === AP[id])) opts = [...opts, [AP[id], '(indisponível) escolha salva']];
    e.replaceChildren(...opts.map(([v, t]) => new Option(t, v))); e.value = AP[id];
  }
  function fillChannels(nIn, nOut) {
    const tag = i => i < 2 ? (i ? ' (dir.)' : ' (esq.)') : '', rng = n => Array.from({ length: n }, (_, i) => i);
    const ext = v => /^\d+$/.test(v) ? +v + 1 : 0;
    if (!st.audio) { nIn = Math.max(nIn, ext(AP.inCh), ext(AP.refCh)); nOut = Math.max(nOut, ext(AP.outCh)); }
    fillSel('inCh', rng(nIn).map(i => [String(i), `Entrada ${i + 1}${tag(i)}`]));
    fillSel('refCh', [['int', 'Interna (digital)'], ...rng(nIn).map(i => [String(i), `Cabo na entrada ${i + 1}`])]);
    fillSel('outCh', [['lr', 'L + R (saídas 1 e 2)'], ...rng(nOut).map(i => [String(i), `Saída ${i + 1}${tag(i)}`])]);
  }
  async function listDevices() {
    const devs = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.deviceId && d.deviceId !== 'default');
    const of = (k, t) => [['', 'Padrão do sistema'], ...devs.filter(d => d.kind === k).map((d, i) => [d.deviceId, d.label || `${t} ${i + 1}`])];
    st.devs = devs;
    if (devs.some(d => d.kind === 'audioinput')) fillSel('inDev', of('audioinput', 'Entrada')); else $('inDev').replaceChildren(new Option('Padrão do sistema', ''));
    if (canSink && devs.some(d => d.kind === 'audiooutput')) fillSel('outDev', of('audiooutput', 'Saída')); else $('outDev').replaceChildren(new Option('Padrão do sistema', ''));
    $('outDev').disabled = !canSink;
    if (!st.audio) $('audioInfo').textContent = canSink ? AUDIO_HINT : 'Este navegador não permite escolher a placa de saída: defina a saída nos Ajustes do Sistema › Som, ou use o Chrome.';
  }
  async function detectDevices() {
    if (!st.audio) { const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }); await listDevices(); s.getTracks().forEach(t => t.stop()); }
    else await listDevices();
    const n = k => st.devs.filter(d => d.kind === k).length;
    setStatus(`${n('audioinput')} entrada(s) e ${n('audiooutput')} saída(s) de áudio encontradas`);
  }
  async function startAudio() {
    stopAudio();
    const ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive', ...(AP.srSel ? { sampleRate: +AP.srSel } : {}) });
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: {
        deviceId: AP.inDev ? { exact: AP.inDev } : undefined, echoCancellation: false, noiseSuppression: false, autoGainControl: false,
        channelCount: { ideal: 32 }, ...(AP.srSel ? { sampleRate: { ideal: +AP.srSel } } : {}) } });
      if (canSink && AP.outDev) await ctx.setSinkId(AP.outDev);
      await ctx.resume();
      const track = stream.getAudioTracks()[0], ts = track.getSettings(), src = ctx.createMediaStreamSource(stream), chCount = ts.channelCount || 1;
      const ch = +AP.inCh, ref = AP.refCh === 'int' ? -1 : +AP.refCh;
      if (ch >= chCount) { AP.inCh = '0'; fillChannels(chCount, 2); throw new Error(`a entrada ${ch + 1} não existe nesta placa (o navegador vê ${chCount}). Voltei para a entrada 1; ative de novo.`); }
      if (ref >= chCount || ref === ch) { AP.refCh = 'int'; fillChannels(chCount, 2); throw new Error('o loopback precisa de uma entrada existente e diferente da do microfone. Voltei para a referência interna; ative de novo.'); }
      const split = ctx.createChannelSplitter(Math.max(2, chCount)), merger = ctx.createChannelMerger(2);
      const out = ctx.createGain(); out.gain.value = Math.pow(10, num('outLvl') / 20);
      src.connect(split); split.connect(merger, ch, 0);
      if (ref < 0) out.connect(merger, 0, 1); else split.connect(merger, ref, 1);
      const nOut = Math.max(2, ctx.destination.maxChannelCount || 2);
      try { ctx.destination.channelCount = nOut; ctx.destination.channelInterpretation = 'discrete'; } catch (e) { /* mantém estéreo */ }
      const outMerger = ctx.createChannelMerger(ctx.destination.channelCount); outMerger.connect(ctx.destination);
      const proc = ctx.createScriptProcessor(4096, 2, 1), mute = ctx.createGain(); mute.gain.value = 0;
      merger.connect(proc); proc.connect(mute); mute.connect(ctx.destination);
      const tap = ctx.createAnalyser(); tap.fftSize = 4096; out.connect(tap); // só para o VU saber se o app está tocando algo
      const RING = 1 << 19;
      const a = st.audio = { ctx, stream, out, outMerger, nOut: ctx.destination.channelCount, nIn: chCount, extRef: ref >= 0, proc, fs: ctx.sampleRate, mic: new Float32Array(RING), ref: new Float32Array(RING), w: 0, RING, rec: null, peak: -120, peakHold: -120, tap, tapBuf: new Float32Array(4096), vu: vuNew() };
      proc.onaudioprocess = e => {
        const m = e.inputBuffer.getChannelData(0), r = e.inputBuffer.getChannelData(1);
        let pk = 0, pr = 0;
        for (let i = 0; i < m.length; i++) { a.mic[a.w] = m[i]; a.ref[a.w] = r[i]; a.w = (a.w + 1) & (RING - 1); const v = Math.abs(m[i]); if (v > pk) pk = v; const u = Math.abs(r[i]); if (u > pr) pr = u; }
        if (a.rec) { a.rec.mic.push(Float32Array.from(m)); a.rec.ref.push(Float32Array.from(r)); }
        a.peak = 20 * Math.log10(pk + 1e-9); a.peakHold = Math.max(a.peakHold - 0.5, a.peak);
        vuFeed(a, pk, pr, m.length / a.fs);
      };
      track.onended = () => { if (st.audio === a) { stopAudio(); toast('A placa de entrada foi desconectada.'); } };
      await listDevices();
      if (a.nOut <= +AP.outCh) { AP.outCh = 'lr'; toast('A saída salva não existe nesta placa. Voltei para L + R.'); }
      fillChannels(chCount, a.nOut); routeOut(AP.outCh); saveAP();
      document.dispatchEvent(new Event('aeq-audio'));
      $('btnAudio').textContent = 'Desativar áudio'; $('btnAudio').className = 'full';
      $('btnMeasure').disabled = false; $('btnPink').disabled = false; $('btnTest').disabled = false; $('btnFind').disabled = false; $('btnLevels').disabled = false; $('btnVuCheck').disabled = false;
      // resumo e alertas da placa
      const warn = [], dIn = st.devs.find(d => d.kind === 'audioinput' && d.deviceId === ts.deviceId), dOut = st.devs.find(d => d.kind === 'audiooutput' && d.deviceId === AP.outDev);
      if (ts.sampleRate && ts.sampleRate !== ctx.sampleRate) warn.push(`a entrada está em ${ts.sampleRate} Hz e o app em ${ctx.sampleRate} Hz (há conversão). Iguale na Configuração de Áudio e MIDI do Mac.`);
      if (ts.echoCancellation || ts.noiseSuppression || ts.autoGainControl) warn.push('o navegador manteve processamento de voz ligado; a medição pode ficar errada.');
      if (dIn && dOut && dIn.groupId && dOut.groupId && dIn.groupId !== dOut.groupId && devName(dIn) !== devName(dOut) && ref < 0) warn.push('entrada e saída parecem ser placas diferentes: os relógios podem derivar e afetar delay e fase. Prefira a mesma placa, principalmente no modo Vias.');
      $('audioInfo').textContent = `${ctx.sampleRate} Hz · ${chCount} entrada(s) · ${a.nOut} saída(s) · referência ${ref < 0 ? 'interna' : 'na entrada ' + (ref + 1)}` + warn.map(w => `\n⚠ ${w}`).join('');
      setStatus(`Áudio ativo · ${ctx.sampleRate} Hz · ${chCount} canal(is) de entrada`);
      meterLoop();
    } catch (e) {
      if (stream) stream.getTracks().forEach(t => t.stop());
      if (st.audio && st.audio.ctx === ctx) stopAudio(); else ctx.close();
      saveAP(); throw e;
    }
  }
  const audioError = err => {
    const t = { NotAllowedError: 'acesso ao microfone negado. Libere no navegador e em Ajustes do Sistema › Privacidade › Microfone.', NotFoundError: 'placa não encontrada. Conecte-a e clique em Detectar placas.',
      OverconstrainedError: 'a placa de entrada salva não está conectada. Escolha outra.' }[err.name] || err.message;
    toast('Não foi possível abrir o áudio: ' + t); setStatus('Erro de áudio'); $('audioInfo').textContent = '⚠ ' + t;
  };
  // bipe de 1 kHz, 20 dB abaixo do nível de saída, só no canal escolhido
  async function testOutput() {
    const a = st.audio; if (!a || a.rec || st.live) { toast('Pare a medição antes de testar a saída.'); return; }
    const o = a.ctx.createOscillator(), g = a.ctx.createGain(), t = a.ctx.currentTime + 0.05;
    lockAudio(true); a.vu.mute = true; // bipes são 20 dB mais baixos: não servem para julgar o nível
    try {
      o.frequency.value = 1000; g.gain.setValueAtTime(0, t);
      for (let k = 0; k < 3; k++) { const b = t + k * 0.4; g.gain.setValueAtTime(0, b); g.gain.linearRampToValueAtTime(0.1, b + 0.02); g.gain.setValueAtTime(0.1, b + 0.2); g.gain.linearRampToValueAtTime(0, b + 0.22); }
      o.connect(g); g.connect(a.out); o.start(t); o.stop(t + 1.2);
      setStatus(`Testando ${$('outCh').selectedOptions[0].textContent}: 3 bipes`); await sleep(1500);
      setStatus('Teste concluído. Se não ouviu, confira a placa, o canal e o volume.');
    } finally { g.disconnect(); a.vu.mute = false; lockAudio(false); }
  }
  // ---------------- Checar níveis (como o "Check levels" do REW) ----------------
  // 1 s de silêncio (ruído de fundo) + sweep curto com o mesmo nível e faixa da medição; o pico do sweep é o pico que a medição terá
  const dbfs = v => 20 * Math.log10(v + 1e-12);
  const stats = arr => { let p = 0, s = 0, n = 0; for (const x of arr) for (let i = 0; i < x.length; i++) { const v = x[i]; p = Math.max(p, Math.abs(v)); s += v * v; n++; } return { peak: dbfs(p), rms: dbfs(Math.sqrt(s / Math.max(1, n))) }; };
  async function checkLevels({ f1 = 15, f2 = 22000, out = AP.outCh, label = '' } = {}) {
    const a = st.audio; if (!a) throw new Error('ative o áudio primeiro.');
    if (a.rec) throw new Error('aguarde a medição terminar.');
    stopLive(); vuReset(a); lockAudio(true); const prev = a.route; routeOut(out);
    try {
      setStatus(`Checando níveis${label ? ' — ' + label : ''}: ouvindo o ruído de fundo (silêncio, por favor)…`);
      a.rec = { mic: [], ref: [] }; await sleep(1000); const quiet = a.rec; a.rec = null;
      const T = 1.5, sw = D.logSweep(a.fs, T, f1, f2), buf = a.ctx.createBuffer(1, sw.length, a.fs); buf.copyToChannel(sw, 0);
      setStatus(`Checando níveis${label ? ' — ' + label : ''}: tocando sweep curto…`);
      a.rec = { mic: [], ref: [] }; const s = a.ctx.createBufferSource(); s.buffer = buf; s.connect(a.out); s.start(a.ctx.currentTime + 0.1);
      await sleep((T + 0.6) * 1000); const loud = a.rec; a.rec = null;
      if (st.audio !== a) throw new Error('o áudio foi interrompido.');
      const n = stats(quiet.mic), sig = stats(loud.mic), ref = stats(loud.ref), outDb = num('outLvl');
      const r = { noise: n.rms, noisePeak: n.peak, peak: sig.peak, rms: sig.rms, snr: sig.rms - n.rms, ref: a.extRef ? ref.peak : null, out: outDb, items: [], suggest: 0 };
      const add = (sev, title, detail) => r.items.push({ sev, title, detail }), TARGET = -12;
      if (n.peak < -110 && sig.peak < -110) add('err', 'Microfone sem sinal', 'Nada chega à entrada. Confira o cabo, o canal do microfone, o +48V ligado na UMC22 e o ganho da entrada.');
      else if (r.snr < 10) add('err', 'O som não chega ao microfone', `O sweep ficou só ${r.snr.toFixed(0)} dB acima do silêncio. Confira a placa e o canal de saída, mutes no DSP, amplificador ligado e volume.`);
      else {
        if (sig.peak > -1) add('err', 'Saturação (clipping)', `Pico de ${sig.peak.toFixed(1)} dBFS. Baixe o ganho do microfone na placa ou o nível de saída.`);
        else if (sig.peak > -6) add('warn', 'Nível alto', `Pico de ${sig.peak.toFixed(1)} dBFS, pouca folga. Ideal entre -20 e -6 dBFS.`);
        else if (sig.peak < -40) add('err', 'Nível muito baixo', `Pico de ${sig.peak.toFixed(1)} dBFS. Suba o nível de saída, o amplificador ou o ganho do microfone.`);
        else if (sig.peak < -20) add('warn', 'Nível baixo', `Pico de ${sig.peak.toFixed(1)} dBFS. Ideal entre -20 e -6 dBFS.`);
        else add('ok', 'Nível de entrada bom', `Pico de ${sig.peak.toFixed(1)} dBFS (ideal entre -20 e -6).`);
        if (r.snr < 30) add('err', 'Ruído de fundo alto', `Sinal só ${r.snr.toFixed(0)} dB acima do ruído. Faça silêncio, desligue ventiladores e ar-condicionado ou suba o nível.`);
        else if (r.snr < 45) add('warn', 'Relação sinal/ruído razoável', `${r.snr.toFixed(0)} dB. Use um sweep mais longo ou mais repetições para compensar.`);
        else add('ok', 'Relação sinal/ruído boa', `${r.snr.toFixed(0)} dB acima do ruído de fundo.`);
        if (sig.peak > -6 || sig.peak < -20) r.suggest = Math.round(Math.max(-30, Math.min(10, TARGET - sig.peak)));
      }
      if (n.rms > -50) add('warn', 'Ruído de fundo forte na entrada', `${n.rms.toFixed(0)} dBFS RMS em silêncio: ambiente barulhento, zumbido no cabo ou ganho do microfone alto demais.`);
      if (a.extRef) { if (ref.peak < -50) add('err', 'Loopback sem sinal', 'Confira o cabo da saída para a entrada de referência.'); else if (ref.peak > -0.5) add('err', 'Loopback saturando', 'Reduza o ganho da entrada de referência.'); }
      const ts = a.stream.getAudioTracks()[0].getSettings(); if (ts.echoCancellation || ts.autoGainControl || ts.noiseSuppression) add('warn', 'Processamento de voz ligado', 'O navegador está alterando o sinal do microfone.');
      if (r.suggest > 0 && outDb + r.suggest > 0) add('info', 'Nível do app no máximo', `Faltam ${(outDb + r.suggest).toFixed(0)} dB que o app não consegue dar: suba o amplificador ou o ganho do microfone na placa.`);
      r.ok = !r.items.some(i => i.sev === 'err');
      setStatus(`Checagem de níveis: ${r.ok ? (r.items.some(i => i.sev === 'warn') ? 'aceitável, com ressalvas' : 'OK para medir') : 'corrija antes de medir'}`);
      return r;
    } finally { a.rec = null; lockAudio(false); if (st.audio === a) routeOut(prev); }
  }
  function renderLevels(el, r, onApply) {
    if (!r) { el.innerHTML = ''; return; }
    const ic = { ok: '✓', warn: '⚠', err: '✖', info: 'ℹ' }, cls = { ok: 'info', warn: 'warn', err: 'err', info: 'info' };
    const bar = (v, lo, hi) => Math.max(0, Math.min(100, (v - lo) / (hi - lo) * 100));
    let h = `<div class="lvl full"><div class="lvlrow"><span>Pico</span><i><b style="width:${bar(r.peak, -60, 0)}%;background:${r.peak > -1 ? 'var(--bad)' : r.peak > -6 || r.peak < -20 ? 'var(--warn)' : 'var(--ok)'}"></b><u style="left:${bar(-20, -60, 0)}%;width:${bar(-6, -60, 0) - bar(-20, -60, 0)}%"></u></i><em>${r.peak.toFixed(1)} dBFS</em></div>
      <div class="lvlrow"><span>Ruído</span><i><b style="width:${bar(r.noise, -120, 0)}%;background:#8d96a7"></b></i><em>${r.noise.toFixed(0)} dBFS</em></div>
      <div class="lvlrow"><span>S/R</span><i><b style="width:${bar(r.snr, 0, 90)}%;background:${r.snr < 30 ? 'var(--bad)' : r.snr < 45 ? 'var(--warn)' : 'var(--ok)'}"></b></i><em>${r.snr.toFixed(0)} dB</em></div>
      ${r.ref !== null ? `<div class="lvlrow"><span>Loop</span><i><b style="width:${bar(r.ref, -60, 0)}%;background:#3da9fc"></b></i><em>${r.ref.toFixed(1)} dBFS</em></div>` : ''}</div>`;
    h += r.items.map(i => `<div class="fd ${cls[i.sev]}"><b>${ic[i.sev]} ${i.title}</b><small>${i.detail}</small></div>`).join('');
    if (r.suggest) h += `<button class="full" data-apply>${r.suggest > 0 ? 'Subir' : 'Baixar'} o nível do app em ${Math.abs(r.suggest)} dB (de ${r.out} para ${Math.max(-40, Math.min(0, r.out + r.suggest))} dB)</button>`;
    el.innerHTML = h;
    const b = el.querySelector('[data-apply]'); if (b) b.onclick = () => { setOutLevel(r.out + r.suggest); b.disabled = true; b.textContent = 'Nível ajustado. Cheque de novo para confirmar.'; onApply && onApply(); };
  }
  function setOutLevel(db) { $('outLvl').value = Math.max(-40, Math.min(0, Math.round(db))); $('outLvl').dispatchEvent(new Event('input')); }

  function lockAudio(on) { for (const id of [...AUDIO_IDS, 'btnAudio', 'btnDetect', 'btnTest', 'btnFind', 'btnLevels', 'btnVuCheck', 'btnPink']) $(id).disabled = on || (id === 'outDev' && !canSink) || (['btnTest', 'btnFind', 'btnLevels', 'btnVuCheck', 'btnPink'].includes(id) && !st.audio); }
  // spec: 'lr' (canais 1+2) ou índice do canal físico de saída
  function routeOut(spec) {
    const a = st.audio; if (!a) return;
    try { a.out.disconnect(a.outMerger); } catch (e) { /* não conectado */ }
    const chans = spec === 'lr' || spec === undefined || spec === '' ? [0, 1] : [Math.min(+spec, a.nOut - 1)];
    for (const c of chans) a.out.connect(a.outMerger, 0, c);
    a.route = spec;
  }
  function stopAudio() {
    stopLive();
    const a = st.audio; if (!a) return;
    a.stream.getTracks().forEach(t => t.stop()); a.ctx.close(); st.audio = null;
    $('btnAudio').textContent = 'Ativar áudio'; $('btnAudio').className = 'pri full'; $('btnMeasure').disabled = true; $('btnPink').disabled = true; $('btnTest').disabled = true; $('btnFind').disabled = true; $('btnLevels').disabled = true; $('btnVuCheck').disabled = true; $('audioInfo').textContent = ''; setStatus('Parado');
  }
  // ---------------- VU de microfone e referência ----------------
  // Limites iguais aos de checkLevels: microfone ideal entre -20 e -6 dBFS e saturado acima de -1; loopback sem sinal abaixo de -50 e saturado acima de -0,5.
  // A referência interna é o próprio sinal digital: pode chegar a 0 dBFS sem saturar.
  const VU_STEPS = [-60, -50, -40, -35, -30, -25, -20, -16, -12, -9, -6, -3]; // o último LED (vermelho) é o de saturação e fica aceso até zerar
  function vuNew() { const c = () => ({ lvl: -120, hold: -120, holdT: 0, run: -Infinity, clip: false }); return { mic: c(), ref: c(), t: 0, playT: 0, lastPlay: -9, mute: false }; }
  function vuReset(a) { const mute = a.vu.mute; a.vu = vuNew(); a.vu.mute = mute; }
  function vuFeed(a, pkMic, pkRef, dt) { // um bloco de áudio
    const V = a.vu; V.t += dt;
    a.tap.getFloatTimeDomainData(a.tapBuf);
    let on = false; for (const v of a.tapBuf) if (Math.abs(v) > 1e-4) { on = true; break; }
    if (on && !V.mute) { V.playT += dt; V.lastPlay = V.t; }
    const tocando = V.t - V.lastPlay < 0.5; // folga para a latência da placa e a chegada do som
    for (const [k, pk] of [['mic', pkMic], ['ref', pkRef]]) {
      const c = V[k], db = 20 * Math.log10(pk + 1e-9);
      c.lvl = Math.max(c.lvl - 20 * dt, db); // queda de 20 dB/s
      if (db >= c.hold || V.t - c.holdT > 1.5) { c.hold = db; c.holdT = V.t; }
      if (db > (k === 'mic' ? -1 : a.extRef ? -0.5 : 0.01)) c.clip = true;
      // nível usado no check: no ruído rosa, o pico recente (acompanha o ajuste do ganho); no sweep, o maior pico desde o início
      if (tocando && !V.mute) c.run = st.live ? c.hold : Math.max(c.run, db);
    }
  }
  function vuVerdict(a, k) { // [ícone, texto]
    const V = a.vu, c = V[k], n = db1(c.run), tocando = V.t - V.lastPlay < 0.5;
    const cedo = c.run === -Infinity || V.playT < 1 || (tocando && !st.live) || a.rec; // sweep começa nos graves: só julga "baixo" no fim
    if (k === 'mic') {
      if (c.clip) return ['err', 'Saturou. Baixe o ganho do microfone ou o nível de saída e zere os picos.'];
      if (V.t > 1 && c.hold < -110) return ['err', 'Sem sinal. Confira o cabo, o canal e o +48 V.'];
      if (c.run > -6) return ['warn', `Alto: ${n} dBFS, pouca folga. Ideal entre −20 e −6.`];
      if (c.run >= -20) return ['ok', `Bom: ${n} dBFS (ideal entre −20 e −6).`];
      if (cedo) return ['info', tocando ? 'Ouvindo o sinal…' : 'Toque o ruído rosa ou um sweep para conferir.'];
      return c.run < -40 ? ['err', `Muito baixo: ${n} dBFS. Suba o ganho do microfone ou o volume.`] : ['warn', `Baixo: ${n} dBFS. Ideal entre −20 e −6.`];
    }
    if (c.clip) return ['err', a.extRef ? 'Saturou. Reduza o ganho da entrada de referência e zere os picos.' : 'Sinal digital acima de 0 dBFS. Baixe o nível de saída.'];
    if (!a.extRef) return c.run > -80 ? ['ok', `Boa: ${n} dBFS, sinal digital do app.`] : ['info', 'Referência interna: aparece quando o app toca um sinal.'];
    if (c.run >= -40) return ['ok', `Boa: ${n} dBFS, sinal chegando pelo cabo.`];
    if (c.run === -Infinity || V.playT < 1 || a.rec) return ['info', tocando ? 'Ouvindo o sinal…' : 'Toque o ruído rosa ou um sweep para conferir.'];
    return c.run < -50 ? ['err', 'Sem sinal no loopback. Confira o cabo e o canal.'] : ['warn', `Baixa: ${n} dBFS. Suba o ganho da entrada de referência.`];
  }
  const VU_ICO = { ok: ['check', 'ok'], warn: ['alert', 'warn'], err: ['error', 'err'], info: ['info', 'info'] };
  const db1 = v => v.toFixed(1).replace('-', '−');
  // escreve só quando muda e sem trocar nós: o MutationObserver da acessibilidade não precisa rodar a cada quadro
  const putText = (el, t) => { if (!el.firstChild) el.append(t); else if (el.firstChild.nodeValue !== t) el.firstChild.nodeValue = t; };
  const putAttr = (el, n, v) => { if (el.getAttribute(n) !== v) el.setAttribute(n, v); };
  document.querySelectorAll('.leds').forEach(e => { e.innerHTML = VU_STEPS.map(d => `<i data-z="${d >= -6 ? 'w' : 'g'}"></i>`).join('') + '<i data-z="c"></i>'; });
  document.querySelectorAll('.vuscale').forEach(e => { e.innerHTML = VU_STEPS.map(d => `<span>${[-60, -40, -20, -12, -6].includes(d) ? menos(d) : ''}</span>`).join('') + '<span>clip</span>'; });
  const vuAlvos = { mic: [...document.querySelectorAll('.leds[data-vu="mic"]')], ref: [...document.querySelectorAll('.leds[data-vu="ref"]')] };
  function drawVu() {
    const a = st.audio, ruins = [];
    for (const k of ['mic', 'ref']) {
      const c = a ? a.vu[k] : null;
      for (const e of vuAlvos[k]) [...e.children].forEach((led, i) => {
        const ult = i === VU_STEPS.length, prox = i + 1 < VU_STEPS.length ? VU_STEPS[i + 1] : Infinity;
        led.toggleAttribute('data-on', !!c && (ult ? c.clip : c.lvl >= VU_STEPS[i] || (c.hold >= VU_STEPS[i] && c.hold < prox)));
      });
      const [sev, t] = a ? vuVerdict(a, k) : ['info', 'Áudio desligado. Ative no passo 1 (Equipamento).'], [ico, cls] = VU_ICO[sev];
      if (sev === 'err') ruins.push((k === 'mic' ? 'microfone: ' : 'referência: ') + t);
      if ($('vuPop').hidden) continue;
      putText($('vuName-' + k), k === 'mic' ? 'Microfone' : !a ? 'Referência' : a.extRef ? `Referência (cabo na entrada ${+AP.refCh + 1})` : 'Referência (interna)');
      putText($('vuVal-' + k), c && c.hold > -110 ? `${db1(c.hold)} dBFS` : '—');
      putText($('vuTxt-' + k), t);
      const g = $('vuIco-' + k); putAttr(g, 'class', 'gl gl-' + cls); putAttr(g.firstElementChild, 'href', '#i-' + ico);
    }
    putAttr($('btnVu'), 'aria-label', 'Níveis do microfone e da referência' + (ruins.length ? '. Problema: ' + ruins.join(' ') : ''));
  }
  function showVu(on) { $('vuPop').hidden = !on; $('btnVu').setAttribute('aria-expanded', on); drawVu(); }
  $('btnVu').onclick = () => showVu($('vuPop').hidden);
  $('vuClose').onclick = () => { showVu(false); $('btnVu').focus(); };
  $('btnVuZero').onclick = () => { if (st.audio) vuReset(st.audio); drawVu(); };
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('vuPop').hidden) { const dentro = $('vuPop').contains(document.activeElement); showVu(false); if (dentro) $('btnVu').focus(); } });
  function meterLoop() {
    drawVu();
    const a = st.audio; if (!a) { $('inMeter').style.width = '0'; return; }
    const p = Math.max(0, Math.min(1, (a.peakHold + 60) / 60));
    const b = $('inMeter'); b.style.width = (p * 100) + '%'; b.style.background = a.peakHold > -1 ? 'var(--bad)' : a.peakHold > -6 ? 'var(--warn)' : 'var(--ok)';
    putText($('inPeak'), `Pico de entrada: ${a.peakHold.toFixed(1)} dBFS` + (a.peakHold > -1 ? ' — CLIPANDO, reduza o nível' : ''));
    requestAnimationFrame(meterLoop);
  }
  const concat = arr => { const n = arr.reduce((s, x) => s + x.length, 0), o = new Float64Array(n); let k = 0; for (const x of arr) { o.set(x, k); k += x.length; } return o; };

  // --- Sweep ---
  const POST = 2.0; // s gravados após o sweep (cauda + região de ruído usada no cálculo de SNR)
  function processSweep({ recs, fs, T, peakIn, name, device, processing, f1 = 15, f2: f2in = 22000 }) {
    const n = Math.min(...recs.map(r => Math.min(r.y.length, r.x.length)));
    const f2 = Math.min(f2in, fs * 0.48), irs = [], pks = [];
    for (const r of recs) { const ir = D.deconvolve(r.y.subarray(0, n), r.x.subarray(0, n), fs, f1, f2); irs.push(ir); pks.push(D.arrivalIndex(ir, fs)); }
    const ir = new Float64Array(irs[0].length); for (const x of irs) for (let i = 0; i < ir.length; i++) ir[i] += x[i] / irs.length;
    const L = num('winL') || 125, R = num('winR') || 500;
    const w = D.windowIR(ir, fs, L, R), db = D.irToResponse(w.ir, fs, G);
    const q = D.analyzeSweep({ ir, irs: irs.length > 1 ? irs : null, pks, pk: w.peakIndex, fs, T, f1, f2, winL: L, winR: R, peakIn });
    q.processing = processing;
    const cx = D.fdwResponse(ir, w.peakIndex, fs, 8, G); // magnitude + fase (janela dependente da frequência), p/ crossover
    return { name, db, source: 'mic', fs, ir: w.ir, irLeft: Math.round(L * fs / 1000), delayMs: w.delayMs, q, device, cx: { re: cx.re, im: cx.im, pk: w.peakIndex }, band: [f1, f2] };
  }
  async function recordSweeps({ f1 = 15, f2 = 22000, out = 'lr', label = '' } = {}) {
    stopLive();
    const a = st.audio, fs = a.fs, T = +val('sweepLen'), reps = +val('reps');
    const sw = D.logSweep(fs, T, f1, f2);
    const buf = a.ctx.createBuffer(1, sw.length, fs); buf.copyToChannel(sw, 0);
    const prevRoute = a.route; routeOut(out); lockAudio(true);
    const recs = []; let clip = -120; vuReset(a);
    try {
    for (let r = 0; r < reps; r++) {
      setStatus(`Medindo ${label}… sweep ${r + 1}/${reps} — silêncio, por favor`);
      a.rec = { mic: [], ref: [] }; a.peakHold = -120;
      const s = a.ctx.createBufferSource(); s.buffer = buf; s.connect(a.out);
      s.start(a.ctx.currentTime + 0.35);
      await sleep((T + 0.35 + POST) * 1000);
      const rec = a.rec; a.rec = null; clip = Math.max(clip, a.peakHold);
      recs.push({ y: concat(rec.mic), x: concat(rec.ref) });
    }
    } finally { a.rec = null; lockAudio(false); if (st.audio === a) routeOut(prevRoute); }
    if (st.audio !== a) throw new Error('o áudio foi interrompido durante a medição.');
    if (a.extRef) { // loopback por cabo: sem sinal ou saturado não há referência válida
      let p = 0; for (const r of recs) for (const v of r.x) p = Math.max(p, Math.abs(v));
      const d = 20 * Math.log10(p + 1e-9);
      if (d < -50) throw new Error(`sem sinal no loopback (${d.toFixed(0)} dBFS). Confira o cabo da saída para a entrada de referência ou use a referência interna.`);
      if (d > -0.5) throw new Error('o loopback está saturando. Reduza o ganho da entrada de referência.');
    }
    setStatus('Analisando…'); await sleep(20);
    const ts = a.stream.getAudioTracks()[0].getSettings();
    return { recs, fs, T, peakIn: clip, f1, f2, device: $('inDev').selectedOptions[0]?.textContent || '', processing: !!(ts.echoCancellation || ts.autoGainControl || ts.noiseSuppression) };
  }
  async function measureSweep() {
    const m = processSweep({ ...await recordSweeps({ out: AP.outCh }), name: val('mName') });
    m.dspState = val('dspState'); m.mic = MICS[val('micSel')] || ''; addMeasurement(m); bumpName(); showDelay(m.delayMs, undefined, 'Atraso do último sweep');
    const qa = quality(m);
    setStatus(`Medição concluída · índice de qualidade ${qa.score}/100 (${qa.rating}) · atraso ${m.delayMs.toFixed(1)} ms · pico ${m.q.peakIn.toFixed(1)} dBFS`);
    if (qa.score < 50) st.lower = 'q'; syncTabs(); drawBottom();
  }
  function bumpName() { const n = $('mName'); const m = n.value.match(/^(.*?)(\d+)$/); if (m) n.value = m[1] + (+m[2] + 1); }

  // --- Tempo real (ruído rosa, função de transferência dual-canal) ---
  function startLive() {
    const a = st.audio, fs = a.fs; vuReset(a);
    const noise = D.pinkNoise(fs);
    const buf = a.ctx.createBuffer(1, noise.length, fs); buf.copyToChannel(noise, 0);
    const src = a.ctx.createBufferSource(); src.buffer = buf; src.loop = true; src.connect(a.out); src.start();
    const N = 1 << +val('fftPow');
    const win = new Float64Array(N); let wsum = 0; for (let i = 0; i < N; i++) { win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N); wsum += win[i]; }
    const L = st.live = { src, N, win, wsum, lag: manualLag(), Sxx: new Float64Array(N / 2 + 1), Syy: new Float64Array(N / 2 + 1), Sxr: new Float64Array(N / 2 + 1), Sxi: new Float64Array(N / 2 + 1), n: 0, t0: performance.now() };
    $('btnPink').innerHTML = ic('stop') + 'Desligar ruído rosa'; $('btnPink').className = 'stop full pn-only'; $('btnCapture').style.display = '';
    if (st.lower === 'ir' || st.lower === 'q' || st.lower === 'eq') { st.lower = 'coh'; syncTabs(); }
    setStatus(L.lag === null ? 'Tempo real: procurando atraso…' : `Tempo real · atraso ${(L.lag / a.fs * 1000).toFixed(2)} ms (fixo)`);
    L.timer = setInterval(liveTick, 120);
  }
  function stopLive() {
    const L = st.live; if (!L) return;
    clearInterval(L.timer); try { L.src.stop(); } catch (e) { /* já parado */ }
    st.live = null;
    $('btnPink').innerHTML = ic('speaker') + 'Ligar ruído rosa'; $('btnPink').className = 'go full pn-only'; $('btnCapture').style.display = 'none'; setStatus('Ruído rosa desligado');
    redraw();
  }
  function readRing(arr, end, n, a) { const o = new Float64Array(n); for (let i = 0; i < n; i++) o[i] = arr[(end - n + i + a.RING * 4) & (a.RING - 1)]; return o; }
  function findDelay(a) { // resposta ao impulso estimada do ruído (H = Y·X* / |X|²) + primeira chegada, como no sweep
    const n = 1 << 16, M = n * 2, end = a.w;
    const y = readRing(a.mic, end, n, a), x = readRing(a.ref, end, n, a);
    const yr = new Float64Array(M), yi = new Float64Array(M), xr = new Float64Array(M), xi = new Float64Array(M);
    yr.set(y); xr.set(x); D.fft(yr, yi); D.fft(xr, xi);
    let px = 0; for (let k = 0; k < M; k++) px += xr[k] * xr[k] + xi[k] * xi[k]; const eps = 1e-3 * px / M;
    for (let k = 0; k < M; k++) { const r = yr[k] * xr[k] + yi[k] * xi[k], i = yi[k] * xr[k] - yr[k] * xi[k], d = xr[k] * xr[k] + xi[k] * xi[k] + eps; yr[k] = r / d; yi[k] = i / d; }
    D.fft(yr, yi, true);
    const h = yr.subarray(0, n / 2), best = D.arrivalIndex(h, a.fs);
    let mx = 0, s = 0, s2 = 0; for (let k = 0; k < h.length; k++) { const v = Math.abs(h[k]); mx = Math.max(mx, v); s += v; s2 += v * v; }
    const m = s / h.length, sd = Math.sqrt(Math.max(1e-30, s2 / h.length - m * m));
    return { lag: best, conf: (mx - m) / sd }; // conf: altura do pico em desvios-padrão do resto
  }
  function showDelay(ms, conf, how) {
    $('dlyMs').value = ms.toFixed(2);
    const ext = st.audio && st.audio.extRef;
    $('dlyInfo').textContent = `${how}: ${ms.toFixed(2)} ms` + (ext ? ` ≈ ${(ms * 0.343).toFixed(2)} m até o microfone` : ' (inclui a latência da placa: compare entre caixas, a diferença é o que vale)')
      + (conf === undefined ? '' : conf < 8 ? ' · ⚠ pico fraco: aumente o nível ou reduza o ruído e tente de novo' : ' · pico claro');
  }
  const manualLag = () => { const v = $('dlyMs').value; return v === '' || !st.audio ? null : Math.max(0, Math.round(+v * st.audio.fs / 1000)); };
  async function delayFinder() {
    const a = st.audio; if (!a) return;
    if (a.rec) { toast('Aguarde a medição terminar.'); return; }
    $('btnFind').disabled = true;
    try {
      let src = null;
      if (!st.live) { // toca ruído rosa só para achar o atraso
        const noise = D.pinkNoise(a.fs), buf = a.ctx.createBuffer(1, noise.length, a.fs); buf.copyToChannel(noise, 0);
        routeOut(AP.outCh); src = a.ctx.createBufferSource(); src.buffer = buf; src.loop = true; src.connect(a.out); src.start();
        setStatus('Delay finder: tocando ruído rosa…'); await sleep(2000);
      }
      if (st.audio !== a) throw new Error('o áudio foi interrompido.');
      const r = findDelay(a); if (src) src.stop();
      if (a.extRef) { let p = 0; for (let i = 0; i < 4096; i++) p = Math.max(p, Math.abs(a.ref[(a.w - 1 - i) & (a.RING - 1)])); if (p < 0.003) throw new Error('sem sinal no loopback. Confira o cabo ou use a referência interna.'); }
      const ms = r.lag / a.fs * 1000;
      if (r.conf < 8) { $('dlyInfo').textContent = `⚠ Pico fraco (resultado ${ms.toFixed(2)} ms não aplicado): aumente o nível, faça silêncio ou confira se o som chega ao microfone, e tente de novo.`; setStatus('Delay finder: resultado pouco confiável, não aplicado'); return; }
      showDelay(ms, r.conf, 'Delay finder');
      if (st.live) { st.live.lag = r.lag; resetLive(); }
      setStatus(`Atraso encontrado: ${ms.toFixed(2)} ms` + (r.conf < 8 ? ' (pouco confiável)' : ''));
    } catch (e) { toast('Delay finder: ' + e.message); }
    $('btnFind').disabled = !st.audio;
  }
  function resetLive() { const L = st.live; if (!L) return; L.n = 0; L.Sxx.fill(0); L.Syy.fill(0); L.Sxr.fill(0); L.Sxi.fill(0); }
  function liveTick() {
    const a = st.audio, L = st.live; if (!a || !L) return;
    if (L.lag === null) {
      if (performance.now() - L.t0 < 1600) return;
      const r = findDelay(a); L.lag = r.lag; showDelay(r.lag / a.fs * 1000, r.conf, 'Atraso automático'); setStatus(`Tempo real · atraso ${(L.lag / a.fs * 1000).toFixed(2)} ms · FFT ${L.N}`);
    }
    const N = L.N, end = a.w;
    const y = readRing(a.mic, end, N, a), x = readRing(a.ref, end - L.lag, N, a);
    const yr = new Float64Array(N), yi = new Float64Array(N), xr = new Float64Array(N), xi = new Float64Array(N);
    for (let i = 0; i < N; i++) { yr[i] = y[i] * L.win[i]; xr[i] = x[i] * L.win[i]; }
    D.fft(yr, yi); D.fft(xr, xi);
    const al = L.n === 0 ? 0 : +val('avgT'); L.n++;
    for (let k = 0; k <= N / 2; k++) {
      const sxx = xr[k] * xr[k] + xi[k] * xi[k], syy = yr[k] * yr[k] + yi[k] * yi[k];
      const cr = yr[k] * xr[k] + yi[k] * xi[k], ci = yi[k] * xr[k] - yr[k] * xi[k];
      L.Sxx[k] = al * L.Sxx[k] + (1 - al) * sxx; L.Syy[k] = al * L.Syy[k] + (1 - al) * syy;
      L.Sxr[k] = al * L.Sxr[k] + (1 - al) * cr; L.Sxi[k] = al * L.Sxi[k] + (1 - al) * ci;
    }
    const H2 = new Float64Array(N / 2 + 1), Co = new Float64Array(N / 2 + 1), R = new Float64Array(N / 2 + 1), sc = 4 / (L.wsum * L.wsum);
    for (let k = 0; k <= N / 2; k++) {
      const c2 = L.Sxr[k] * L.Sxr[k] + L.Sxi[k] * L.Sxi[k];
      H2[k] = c2 / (L.Sxx[k] * L.Sxx[k] + 1e-30); Co[k] = c2 / (L.Sxx[k] * L.Syy[k] + 1e-30); R[k] = L.Syy[k] * sc;
    }
    const tf = D.powerToGrid(H2, a.fs, N, G), coh = D.powerToGrid(Co, a.fs, N, G).map(v => Math.pow(10, v / 10));
    { const hr = new Float64Array(N / 2 + 1), hi = new Float64Array(N / 2 + 1); for (let k = 0; k <= N / 2; k++) { const d = L.Sxx[k] + 1e-30; hr[k] = L.Sxr[k] / d; hi[k] = L.Sxi[k] / d; } // H = Sxy/Sxx (fase = ∠Y − ∠X)
      L.phRaw = D.binsToGridCx(hr, hi, a.fs, N, G); L.ph = D.smoothCx(L.phRaw.re, L.phRaw.im, 12, G); }
    L.raw = tf; L.tf = D.smooth(tf, 12, G); L.coh = D.smooth(coh.map(v => 10 * Math.log10(v + 1e-12)), 12, G).map(v => Math.pow(10, v / 10));
    L.rta = D.smooth(D.powerToGrid(R, a.fs, N, G), 12, G);
    if (!st.y && L.n === 3) { const med = L.tf[G.findIndex(f => f >= 1000)]; st.y = [med - 35, med + 20]; }
    drawTop(); if (st.lower === 'rta' || st.lower === 'coh' || st.lower === 'ph') drawBottom();
  }

  // ---------------- Auto-EQ ----------------
  function eqSettings() {
    return {
      fs: +val('eqFs'), fLo: num('fLo'), fHi: num('fHi'), maxFilters: Math.max(1, num('maxF')),
      maxBoost: num('maxBoost'), overallBoost: num('overallBoost'), maxCut: Math.min(0, num('maxCut')), flatness: Math.max(0.1, num('flat')),
      allowNarrow: val('narrow'), varyQ: val('varyQ'), allowLS: val('allowLS'), allowHS: val('allowHS'), shelfMax: 12,
      restrictToCrossings: val('cross'),
    };
  }
  function runEQ(optimizeOnly) {
    const m = activeMeas(); if (!m) { toast('Selecione ou faça uma medição primeiro.'); return; }
    const target = computeTarget(m);
    const sm = D.smooth(measDb(m), smoothArg(val('smEq')), G);
    const s = eqSettings();
    const manual = st.filters.filter(f => !f.auto);
    s.fixed = manual;
    if (optimizeOnly) { s.initial = st.filters.filter(f => f.auto && f.enabled !== false); if (!s.initial.length) { toast('Não há filtros automáticos para otimizar.'); return; } }
    const basis = m.dspState || 'other';
    if (basis !== 'flat' && basis !== 'app' && !confirm(`O estado do EQ do processador durante "${m.name}" ${basis === 'mixed' ? 'não é o mesmo em todas as posições' : 'é desconhecido'}.\n\nSe já havia um EQ de sala programado, o novo cálculo pode corrigir de novo o que já foi corrigido. O recomendado é zerar o EQ de sala, marcar "Plano" e medir de novo.\n\nCalcular mesmo assim?`)) return;
    const qa = quality(m);
    if (val('useW')) s.weight = qa.weight;
    if (val('noNull')) s.noBoost = qa.noBoost;
    if (qa.score < 50 && !confirm(`A medição "${m.name}" tem índice de qualidade ${qa.score}/100 (${qa.rating}).\n\n` +
      qa.findings.filter(f => f.sev !== 'info').map(f => '• ' + f.title).join('\n') + '\n\nOs filtros podem ficar errados. Calcular mesmo assim?')) return;
    const t0 = performance.now();
    const r = D.autoEQ(sm, target, s, G);
    st.filters = pa2Round([...manual, ...r.filters].sort((a, b) => a.fc - b.fc)); st.range = r.range; st.eqBasis = basis; st.eqFor = m.id;
    renderTable(); redraw(); save();
    setStatus(`Auto-EQ: ${r.filters.length} filtro(s) em ${(performance.now() - t0).toFixed(0)} ms · faixa ${fmtHz(r.range[0])}–${fmtHz(r.range[1])} Hz · índice de qualidade ${qa.score}/100`);
    drawBottom();
  }
  function rms(m) {
    if (!m || !st.range) return null;
    const target = D.targetShape(targetOpts(), G).map(v => v + num('tLevel'));
    const sm = D.smooth(measDb(m), smoothArg(val('smEq')), G), eq = D.eqDb(st.filters, +val('eqFs'), G);
    const [a, b] = idxRange(st.range[0], st.range[1]);
    let s0 = 0, s1 = 0; for (let i = a; i <= b; i++) { const d = sm[i] - target[i]; s0 += d * d; s1 += (d + eq[i]) ** 2; }
    return [Math.sqrt(s0 / (b - a + 1)), Math.sqrt(s1 / (b - a + 1))];
  }
  function preamp() { const eq = D.eqDb(st.filters, +val('eqFs'), G); let mx = 0; G.forEach((f, i) => { if (f >= 20 && f <= 20000) mx = Math.max(mx, eq[i]); }); return -Math.ceil(mx * 10) / 10; }
  function updateKPIs() {
    const r = rms(activeMeas());
    const vg = (v, d) => menos(+v.toFixed(d)).replace('.', ','), temEq = st.filters.some(f => f.enabled !== false);
    $('kBefore').textContent = r ? vg(r[0], 2) : '—';
    $('kArrow').hidden = !(r && temEq); $('kAfter').textContent = r && temEq ? vg(r[1], 2) : '';
    const dl = r && temEq ? r[1] - r[0] : null;
    $('kDelta').textContent = dl === null ? '' : (dl <= 0 ? '▼ ' : '▲ ') + vg(Math.abs(dl), 2); $('kDelta').className = 'delta' + (dl === null ? '' : dl <= 0 ? ' good' : ' bad');
    $('kDelta').setAttribute('aria-label', dl === null ? '' : `${dl <= 0 ? 'melhora de' : 'piora de'} ${vg(Math.abs(dl), 2)} dB`);
    $('kPre').textContent = st.filters.length ? vg(preamp(), 1) : '—';
    $('kRange').textContent = st.range ? `${fmtHz(st.range[0])}–${fmtHz(st.range[1])} Hz`.replace(/\./g, ',') : 'definida pelo Auto-EQ';
    const am = activeMeas(), qa = quality(am); $('kQ').textContent = qa ? qa.score : '—'; $('kQ').style.color = qa ? scoreColor(qa.score) : ''; $('kQname').textContent = am ? am.name : 'nenhuma medição ativa';
    const n = st.filters.length, nOn = st.filters.filter(f => f.enabled !== false).length; $('kCount').textContent = n ? `${nOn} de ${n} ligados` : 'nenhum';
    ['kBefore', 'kPre', 'kQ'].forEach(id => $(id).closest('.val').classList.toggle('semvalor', $(id).textContent === '—'));
    $('kMode').textContent = st.filters.length ? ({ flat: 'substituição completa', app: 'incremental (soma ao EQ já programado)' }[st.eqBasis] || 'estado do processador desconhecido') : '—';
    $('kMode').style.color = st.filters.length && !['flat', 'app'].includes(st.eqBasis) ? 'var(--warn)' : ''; $('kMode').title = $('kMode').textContent;
    renderPosReport();
  }
  // Efeito previsto do EQ em cada posição: as que entraram na média (ajuste) e as outras visíveis (validação)
  function renderPosReport() {
    const P = $('posReport'); if (!P) return;
    const m = st.meas.find(x => x.id === st.eqFor) || activeMeas(); // a medição para a qual o EQ foi calculado
    if (!m || !st.filters.length || !st.range) { P.innerHTML = ''; return; }
    const ids = m.posIds || [], list = [];
    for (const id of ids) { const x = st.meas.find(v => v.id === id); if (x) list.push({ x, role: 'ajuste' }); }
    for (const x of st.meas) if (x.visible && x !== m && !ids.includes(x.id) && !x.posIds) list.push({ x, role: 'validação' });
    if (!list.length) { P.innerHTML = '<div class="hint">Efeito por posição: meça mais de uma posição (e faça a média) para ver quem melhora e quem piora com este EQ.</div>'; return; }
    const shape = D.targetShape(targetOpts(), G), eq = D.eqDb(st.filters, +val('eqFs'), G), [a, b] = idxRange(st.range[0], st.range[1]), sv = smoothArg(val('smEq'));
    const rep = D.positionReport(list.map(({ x, role }) => ({ name: x.name, role, db: D.smooth(measDb(x), sv, G) })), eq, shape, a, b, G);
    const bad = rep.filter(r => r.delta > 0.5), local = rep.filter(r => r.delta <= 0.5 && r.worseAt && r.worseAt.db > 3);
    P.innerHTML = `<div class="hint"><b>Efeito previsto por posição</b> do EQ calculado para "${m.name}" (erro RMS em relação ao alvo, ${fmtHz(st.range[0])}–${fmtHz(st.range[1])} Hz, descontado o nível de cada posição; é previsão, não medição)</div>
      <table style="width:auto"><thead><tr><th style="text-align:left;min-width:220px">Posição</th><th>Uso</th><th>Antes</th><th>Depois</th><th>Δ</th><th style="text-align:left">Observação</th></tr></thead><tbody>${rep.map(r => `<tr>
      <td style="text-align:left">${r.name}</td><td>${r.role}</td><td>${r.before.toFixed(2)} dB</td><td>${r.after.toFixed(2)} dB</td>
      <td style="color:${r.delta > 0.5 ? 'var(--bad)' : r.delta < -0.5 ? 'var(--ok)' : 'inherit'}"><b>${r.delta > 0 ? '+' : ''}${r.delta.toFixed(2)}</b></td>
      <td style="text-align:left">${r.delta > 0.5 ? '<b style="color:var(--bad)">piora no geral</b>' : r.delta < -0.5 ? 'melhora no geral' : 'pouca mudança'}${r.worseAt ? ` · piora até ${r.worseAt.db.toFixed(1)} dB perto de ${fmtHz(r.worseAt.f)} Hz` : ''}</td></tr>`).join('')}</tbody></table>
      ${local.length && !bad.length ? `<div class="hint">As posições melhoram no geral, mas pioram mais de 3 dB em frequências isoladas (veja a coluna Observação): são ressonâncias que mudam de lugar entre as posições. Se incomodar, reduza o ganho ou alargue o filtro perto dessas frequências.</div>` : ''}
      ${bad.length ? `<div class="hint" style="color:var(--warn)">⚠ O EQ piora no geral: ${bad.map(r => r.name).join(', ')}. Opções: menos filtros ou filtros mais largos nessa região, reduzir o ganho do filtro perto da frequência indicada, ou mudar a caixa/o ouvinte de lugar. Um EQ não corrige cancelamentos que mudam de posição para posição.</div>` : ''}`;
  }

  // A11: com o perfil PA2, os filtros ficam nos valores que o processador aceita (o que está na tela = o que vai na folha)
  const curProc = () => D.PROCESSORS[val('procSel')] || null; // perfil do processador escolhido (null = genérico)
  const pa2Round = fl => curProc() ? D.quantizePeq(fl, curProc()) : fl;
  // ---------------- Tabela de filtros ----------------
  function renderTable() {
    const tb = $('fTable'); tb.innerHTML = '';
    st.filters.forEach((f, i) => {
      const bw = 2 / Math.LN2 * Math.asinh(1 / (2 * f.q));
      const tr = document.createElement('tr');
      tr.innerHTML = `<td>${i + 1}</td><td><input type="checkbox" ${f.enabled !== false ? 'checked' : ''}></td>
        <td><select><option ${f.type === 'PK' ? 'selected' : ''}>PK</option><option ${f.type === 'LS' ? 'selected' : ''}>LS</option><option ${f.type === 'HS' ? 'selected' : ''}>HS</option></select></td>
        <td><input type="number" step="0.1" value="${f.fc.toFixed(1)}"></td><td><input type="number" step="0.1" value="${f.gain.toFixed(1)}"></td>
        <td><input type="number" step="0.01" value="${f.q.toFixed(2)}"></td><td>${bw.toFixed(3)}</td>
        <td><input type="checkbox" ${f.auto ? 'checked' : ''} title="desmarcado = filtro manual fixo (o Auto-EQ não mexe)"></td><td><button>✕</button></td>`;
      const ins = tr.querySelectorAll('input'), sel = tr.querySelector('select');
      const upd = () => { f.enabled = ins[0].checked; f.type = sel.value; f.fc = Math.max(5, +ins[1].value || f.fc); f.gain = +ins[2].value || 0; f.q = Math.max(0.05, +ins[3].value || f.q); f.auto = ins[4].checked; redraw(); save(); };
      ins.forEach(x => x.onchange = () => { upd(); if (curProc()) Object.assign(f, D.quantizePeq([f], curProc())[0]); renderTable(); redraw(); save(); }); sel.onchange = upd;
      tr.querySelector('button').onclick = () => { st.filters.splice(i, 1); renderTable(); redraw(); save(); };
      tb.appendChild(tr);
    });
  }

  // ---------------- Importação ----------------
  $('fileIn').onchange = async e => {
    const file = e.target.files[0]; e.target.value = ''; if (!file) return;
    const txt = await file.text(), t = D.parseFreqTable(txt);
    if (t.f.length < 5) { toast('Não encontrei colunas de frequência/dB nesse arquivo.'); return; }
    if (t.dropped || t.duplicates) toast(`${file.name}: ${t.dropped ? `${t.dropped} linha(s) com valor inválido (ex.: -inf, nan) ignorada(s)` : ''}${t.dropped && t.duplicates ? ' · ' : ''}${t.duplicates ? `${t.duplicates} frequência(s) repetida(s) ignorada(s)` : ''}. Confira se o arquivo exportado está completo.`);
    if (st.fileMode === 'meas') addMeasurement({ name: file.name.replace(/\.[^.]+$/, ''), db: D.resampleToGrid(t.f, t.v, G), source: 'file', dspState: val('dspState') });
    if (st.fileMode === 'cal') { st.cal = { f: t.f, v: t.v, name: file.name }; calGrid = null; calInfoTxt(); redraw(); save(); }
    if (st.fileMode === 'house') { st.house = { f: t.f, v: t.v, name: file.name }; houseInfoTxt(); redraw(); save(); }
  };
  const pick = mode => { st.fileMode = mode; $('fileIn').click(); };
  // microfone: só orientação de ligação e calibração (o app não inventa curva de calibração para nenhum modelo)
  const MICS = { ecm999: 'Superlux ECM999', rtam: 'dbx RTA-M', ecm8000: 'Behringer ECM8000', emm6: 'Dayton Audio EMM-6', umik1: 'miniDSP UMIK-1', other: '' };
  function micInfoTxt() {
    const v = val('micSel'), usb = v === 'umik1';
    $('micInfo').innerHTML = v === 'other' ? 'Use um microfone de medição omnidirecional. Microfone de voz não serve para EQ.'
      : usb ? 'Microfone USB: escolha o próprio UMIK-1 em "Placa de entrada". Carregue o arquivo de calibração do SEU exemplar (pelo número de série) em "Calibração mic…".'
      : `${MICS[v]}: microfone condensador com cabo XLR. Ligue na entrada 1 da UMC22 com o <b>+48V (phantom) ligado</b> e o Direct Monitor desligado. Se você tiver o arquivo de calibração do seu exemplar, carregue em "Calibração mic…". Sem ele, a resposta do próprio microfone entra junto na medição.`;
  }
  $('micSel').addEventListener('change', () => { micInfoTxt(); save(); });
  const calInfoTxt = () => $('calInfo').innerHTML = st.cal ? `Calibração: ${st.cal.name} <a href="#" id="calX">remover</a>` : 'Sem arquivo de calibração.';
  const houseInfoTxt = () => $('houseInfo').innerHTML = st.house ? `House curve: ${st.house.name} <a href="#" id="houseX">remover</a>` : '';
  document.addEventListener('click', e => {
    if (e.target.id === 'calX') { e.preventDefault(); st.cal = null; calGrid = null; calInfoTxt(); redraw(); save(); }
    if (e.target.id === 'houseX') { e.preventDefault(); st.house = null; houseInfoTxt(); redraw(); save(); }
  });

  // Sala de demonstração: simulação física (sweep → sala com modos, reflexões e reverberação → microfone com ruído)
  function applyBq(x, c) { const y = new Float64Array(x.length); let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < x.length; i++) { const v = c.b0 * x[i] + c.b1 * x1 + c.b2 * x2 - c.a1 * y1 - c.a2 * y2; x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v; } return y; }
  function fftConv(a, b, len) {
    const N = D.nextPow2(a.length + b.length), ar = new Float64Array(N), ai = new Float64Array(N), br = new Float64Array(N), bi = new Float64Array(N);
    ar.set(a); br.set(b); D.fft(ar, ai); D.fft(br, bi);
    for (let k = 0; k < N; k++) { const r = ar[k] * br[k] - ai[k] * bi[k]; ai[k] = ar[k] * bi[k] + ai[k] * br[k]; ar[k] = r; }
    D.fft(ar, ai, true); return ar.subarray(0, len);
  }
  function simulatePosition(pos, seed) {
    const fs = 48000, T = 1.5, sw = D.logSweep(fs, T, 15, 22000);
    let s = seed; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647 - 0.5; };
    const gauss = () => { let v = 0; for (let i = 0; i < 6; i++) v += rnd(); return v; };
    let ir = new Float64Array(Math.round(fs * 0.9)); ir[100] = 1;
    for (const r of pos.refl) ir[100 + Math.round(r.ms * fs / 1000)] += r.g;
    const tau = 0.42 / 6.91; for (let i = 100 + Math.round(fs * 0.006); i < ir.length; i++) ir[i] += 0.035 * gauss() * Math.exp(-(i - 100) / fs / tau);
    for (const f of pos.modes) ir = applyBq(ir, D.biquad(f.type, f.fc, f.gain, f.q, fs));
    const recs = [], pre = Math.round(0.35 * fs), len = pre + sw.length + Math.round(POST * fs);
    for (let r = 0; r < 2; r++) {
      const x = new Float64Array(len); x.set(sw, pre);
      const y = fftConv(x, ir, len); for (let i = 0; i < len; i++) y[i] = y[i] * 0.12 + pos.noise * gauss();
      recs.push({ x, y });
    }
    let pk = 0; for (const v of recs[0].y) pk = Math.max(pk, Math.abs(v));
    return processSweep({ recs, fs, T, peakIn: 20 * Math.log10(pk), name: pos.name, device: 'Microfone de medição (simulado)', processing: false });
  }
  async function demoRoom() {
    const base = [{ type: 'LS', fc: 32, gain: -10, q: 0.7 }, { type: 'HS', fc: 9000, gain: -4, q: 0.7 }];
    const modes = (d, k) => [{ fc: 38, g: 8, q: 6 }, { fc: 57, g: -10, q: 9 }, { fc: 86, g: 9, q: 7 }, { fc: 131, g: 6, q: 4 }, { fc: 210, g: -6, q: 5 }, { fc: 420, g: 3, q: 2.5 }]
      .map((m, i) => ({ type: 'PK', fc: m.fc * (1 + d * ((i % 3) - 1)), gain: m.g * (1 + k * (i % 2 ? 1 : -1)), q: m.q }));
    const P = [
      { name: 'Demo · posição 1 (centro)', modes: [...base, ...modes(0, 0)], refl: [{ ms: 5.2, g: 0.3 }, { ms: 9, g: 0.25 }], noise: 3e-4 },
      { name: 'Demo · posição 2 (40 cm à esq.)', modes: [...base, ...modes(0.03, 0.25)], refl: [{ ms: 4.1, g: 0.3 }, { ms: 8, g: 0.2 }], noise: 3e-4 },
      { name: 'Demo · posição 3 (mic sobre a mesa)', modes: [...base, ...modes(-0.03, -0.2)], refl: [{ ms: 1.4, g: 0.75 }, { ms: 6, g: 0.25 }], noise: 3e-4 },
    ];
    $('btnDemo').disabled = true;
    const made = [];
    for (let i = 0; i < P.length; i++) {
      setStatus(`Simulando medição ${i + 1}/3 (sweep na sala virtual)…`); await sleep(30);
      const m = simulatePosition(P[i], 1234 + i * 77); m.source = 'mic'; m.dspState = 'flat'; addMeasurement(m); made.push(m);
    }
    st.meas.forEach(m => m.visible = made.includes(m));
    $('btnAvg').click();
    $('btnDemo').disabled = false;
    setStatus('Demonstração pronta: 3 posições simuladas + média. Clique em cada uma para ver a avaliação de qualidade.');
  }

  // ---------------- Exportação ----------------
  const needF = () => { if (!st.filters.length) { toast('Calcule ou adicione filtros primeiro.'); return false; } return true; };
  const modeNote = () => ({ flat: 'SUBSTITUIÇÃO COMPLETA: a medição foi feita com o EQ de sala do processador PLANO. Programe estes filtros no lugar de qualquer EQ de sala anterior.',
    app: 'INCREMENTAL: a medição foi feita com o EQ anterior deste app JÁ PROGRAMADO. Estes filtros SE SOMAM aos que já estão no processador: não apague os anteriores. Se faltarem bandas, zere o EQ, meça de novo marcando "Plano" e calcule o conjunto completo.' }[st.eqBasis]
    || 'ATENÇÃO: o estado do EQ do processador durante a medição é DESCONHECIDO. Antes de programar, zere o EQ de sala, meça de novo marcando "Plano" e recalcule; senão a correção pode ficar dobrada.');
  const info = () => { const m = activeMeas(); return `Medição: ${m ? m.name : '—'} · alvo ${num('tLevel').toFixed(1)} dB · faixa ${st.range ? st.range.map(fmtHz).join('–') + ' Hz' : '—'} · fs ${val('eqFs')} Hz · preamp ${preamp().toFixed(1)} dB · índice de qualidade ${m ? quality(m).score + '/100' : '—'}`; };
  $('exAPO').onclick = () => needF() && download('autoeq_apo.txt', '# ' + modeNote() + '\n' + D.exportAPO(st.filters, preamp()));
  $('exTxt').onclick = () => needF() && download('autoeq_filtros.txt', modeNote() + '\n' + D.exportText(st.filters, info()));
  $('exCam').onclick = () => needF() && download('autoeq_camilladsp.yml', '# ' + modeNote() + '\n' + D.exportCamilla(st.filters));
  $('exBq').onclick = () => needF() && download('autoeq_biquads.txt', D.exportBiquads(st.filters, +val('eqFs')));
  $('exResp').onclick = () => { const m = activeMeas(); if (m) download(m.name + '.txt', D.exportResponse(measDb(m), G)); };
  $('exPred').onclick = () => { const m = activeMeas(); if (m && needF()) { const eq = D.eqDb(st.filters, +val('eqFs'), G); download(m.name + '_prevista.txt', D.exportResponse(measDb(m).map((v, i) => v + eq[i]), G)); } };
  $('exPA2').onclick = () => { const P = curProc(); if (!needF() || !P) return; try { download(`${P.name.replace(/[^\w]+/g, '_')}_eq_sala.txt`, D.exportProcRoom(st.filters, P, modeNote())); } catch (e) { toast('Não exportado: ' + e.message); } };
  $('exCopy').onclick = async () => { if (!needF()) return; await navigator.clipboard.writeText(D.exportAPO(st.filters, preamp())); toast('Filtros copiados no formato Equalizer APO.'); };

  // ---------------- Ligações de UI ----------------
  function syncTabs() { $('lowerTabs').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === st.lower)); }
  $('lowerTabs').onclick = e => { if (e.target.dataset.v) { st.lower = e.target.dataset.v; syncTabs(); drawBottom(); } };
  $('btnAudio').onclick = () => st.audio ? stopAudio() : startAudio().catch(audioError);
  $('btnDetect').onclick = () => detectDevices().catch(audioError);
  $('bottom').addEventListener('click', () => { if (st.lower === 'ir' && st.mode !== 'xover') { st.irZoom = st.irZoom === false; drawBottom(); } });
  $('btnFind').onclick = delayFinder;
  $('btnLevels').onclick = async () => { try { renderLevels($('lvlBox'), await checkLevels()); } catch (e) { toast('Checar níveis: ' + e.message); } };
  $('btnVuCheck').onclick = async () => { $('vuLvlBox').innerHTML = ''; try { renderLevels($('vuLvlBox'), await checkLevels()); } catch (e) { toast('Checar níveis: ' + e.message); } };
  $('dlyMs').addEventListener('change', () => { const L = st.live; if (!L) return; const g = manualLag(); if (g === null) { L.lag = null; L.t0 = performance.now(); } else { L.lag = g; $('dlyInfo').textContent = `Atraso fixado à mão: ${(+$('dlyMs').value).toFixed(2)} ms`; } resetLive(); });
  $('btnTest').onclick = () => testOutput().catch(e => toast(e.message));
  AUDIO_IDS.forEach(id => $(id).onchange = () => {
    AP[id] = $(id).value; saveAP();
    if (!st.audio) return;
    if (id === 'outCh') routeOut(AP.outCh); else startAudio().catch(audioError);
  });
  $('outLvl').oninput = () => { $('outLvlV').textContent = $('outLvl').value; if (st.audio) st.audio.out.gain.value = Math.pow(10, num('outLvl') / 20); save(); };
  const cap = document.createElement('button'); cap.id = 'btnCapture'; cap.className = 'full'; cap.innerHTML = ic('camera') + 'Capturar curva atual'; cap.style.display = 'none';
  $('btnPink').after(cap); cap.classList.add('pn-only');
  cap.onclick = () => {
    const L = st.live, a = st.audio; if (!L || !L.raw) return;
    const ts = a.stream.getAudioTracks()[0].getSettings();
    const m = { name: val('mName') + ' (RT)', db: Float64Array.from(L.raw), coh: Float64Array.from(L.coh), phase: L.phRaw ? { re: Float64Array.from(L.phRaw.re), im: Float64Array.from(L.phRaw.im) } : undefined, dspState: val('dspState'), source: 'mic', device: $('inDev').selectedOptions[0]?.textContent || '',
      q: { peakIn: a.peakHold, processing: !!(ts.echoCancellation || ts.autoGainControl || ts.noiseSuppression) } };
    addMeasurement(m); bumpName(); toast(`Curva capturada · índice de qualidade ${quality(m).score}/100`);
  };
  $('btnPink').onclick = () => {
    if (!st.audio) { toast('Ative o áudio no passo 1 (Equipamento) primeiro.'); return; }
    if (st.live) { stopLive(); return; }
    if (st.busy || st.audio.rec) { toast('Aguarde a medição terminar.'); return; }
    routeOut(AP.outCh); startLive();
  };
  function setSig(v) {
    $('sig').value = v; if (v === 'sweep') stopLive();
    const sec = $('sig').closest('div'); sec.classList.toggle('sig-live', v === 'live'); sec.classList.toggle('sig-sweep', v !== 'live');
    $('sigTabs').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.s === v)); save();
  }
  $('sigTabs').onclick = e => { if (e.target.dataset.s) setSig(e.target.dataset.s); };
  $('btnMeasure').onclick = async () => {
    if (!st.audio) return;
    if (st.live) stopLive();
    if (st.busy) return; st.busy = true; $('btnMeasure').disabled = true;
    try { await measureSweep(); } catch (err) { toast('Erro na medição: ' + err.message); console.error(err); }
    st.busy = false; $('btnMeasure').disabled = false;
  };
  $('btnAvg').onclick = () => {
    const sel = st.meas.filter(m => m.visible); if (sel.length < 2) { toast('Marque pelo menos 2 medições para tirar a média.'); return; }
    const dbs = sel.map(m => measDb(m)), db = new Float64Array(G.length);
    for (let i = 0; i < G.length; i++) { let p = 0; for (const d of dbs) p += Math.pow(10, d[i] / 10); db[i] = 10 * Math.log10(p / sel.length); }
    const sm = dbs.map(d => D.smooth(d, 6, G)), spatialStd = new Float64Array(G.length);
    for (let i = 0; i < G.length; i++) { const mu = sm.reduce((s, d) => s + d[i], 0) / sm.length; spatialStd[i] = Math.sqrt(sm.reduce((s, d) => s + (d[i] - mu) ** 2, 0) / (sm.length - 1)); }
    const comb = (key, fn) => { const arr = sel.map(m => m.q && m.q[key]).filter(Boolean); if (!arr.length) return undefined; return Float64Array.from(G, (_, i) => fn(arr.map(x => x[i]))); };
    const q = { snr: comb('snr', v => Math.min(...v)), thdR: comb('thdR', v => Math.min(...v)), repStd: comb('repStd', v => Math.max(...v)),
      rt: (sel.find(m => m.q && m.q.rt) || {}).q?.rt, processing: sel.some(m => m.q && m.q.processing) };
    const pk = sel.map(m => m.q && m.q.peakIn).filter(v => v !== undefined); if (pk.length) q.peakIn = Math.max(...pk);
    const cohs = sel.filter(m => m.coh); const coh = cohs.length ? Float64Array.from(G, (_, i) => Math.min(...cohs.map(m => m.coh[i]))) : undefined;
    const sourceFindings = [];
    for (const m of sel) for (const f of quality(m).findings) if (['refl', 'jit', 'lat'].includes(f.code)) sourceFindings.push({ ...f, pos: m.name });
    const ds = new Set(sel.map(m => m.dspState || 'other'));
    addMeasurement({ name: `Média (${sel.length} posições)`, db, source: sel.every(m => m.source === 'demo') ? 'demo' : 'avg', spatialStd, positions: sel.length, posIds: sel.map(m => m.id), dspState: ds.size === 1 ? [...ds][0] : 'mixed', q, coh, sourceFindings,
      device: sel[0].device || '', fs: sel[0].fs });
  };
  $('btnImport').onclick = () => pick('meas');
  $('btnCal').onclick = () => pick('cal');
  $('btnHouse').onclick = () => pick('house');
  $('btnDemo').onclick = demoRoom;
  $('btnEQ').onclick = () => runEQ(false);
  $('btnOpt').onclick = () => runEQ(true);
  $('btnClear').onclick = () => { st.filters = st.filters.filter(f => !f.auto); st.range = null; renderTable(); redraw(); save(); };
  $('btnAdd').onclick = () => { st.filters.push({ type: 'PK', fc: 100, gain: -3, q: 4, enabled: true, auto: false }); st.filters.sort((a, b) => a.fc - b.fc); renderTable(); redraw(); save(); };
  document.querySelectorAll('aside input, aside select').forEach(e => { if (![...AUDIO_IDS, 'outLvl'].includes(e.id)) e.addEventListener('change', () => { save(); redraw(); }); });
  $('tLevel').addEventListener('change', () => { $('tAuto').checked = false; st.y = null; save(); redraw(); });
  window.addEventListener('resize', redraw);
  // botão de tema (claro/escuro), guardado neste navegador
  function applyTheme(t, salvar) {
    if (t === 'light') document.documentElement.dataset.theme = 'light'; else delete document.documentElement.dataset.theme;
    const b = $('btnTheme'), claro = t === 'light';
    b.innerHTML = ic(claro ? 'moon' : 'sun'); b.title = claro ? 'Tema escuro' : 'Tema claro';
    b.setAttribute('aria-label', claro ? 'Mudar para o tema escuro' : 'Mudar para o tema claro');
    document.querySelector('meta[name="theme-color"]').content = claro ? '#ffffff' : '#16181d';
    if (salvar) { try { localStorage.setItem('aeqm.theme', t); } catch (e) {} buildLegend(); renderList(); redraw(); }
  }
  applyTheme(isLight() ? 'light' : 'dark', false);
  $('btnTheme').onclick = () => applyTheme(isLight() ? 'dark' : 'light', true);
  navigator.mediaDevices?.addEventListener?.('devicechange', () => listDevices().catch(() => {}));

  // Perfil do processador: no PA2 o Auto-EQ só pode usar o que cabe nele
  function applyProc() {
    const L = curProc(), p = !!L, roomMax = L ? (L.roomPeqMax || L.peqMax) : 30;
    if (p) {
      $('maxF').value = Math.min(num('maxF'), roomMax); $('maxCut').value = Math.max(num('maxCut'), -L.peqGain); $('maxBoost').value = Math.min(num('maxBoost'), L.peqGain);
      if (![...$('eqFs').options].some(o => o.value === String(L.fs))) $('eqFs').add(new Option(String(L.fs))); $('eqFs').value = String(L.fs); if (!L.shelf) $('allowLS').checked = $('allowHS').checked = false;
    }
    $('maxF').max = roomMax; $('eqFs').disabled = p; $('allowLS').disabled = $('allowHS').disabled = p && !L.shelf; $('exPA2').style.display = p ? '' : 'none';
    if (p) $('exPA2').textContent = `Folha para ${L.name}`;
    const c = v => String(v).replace('.', ',');
    if (!p) { $('procInfo').innerHTML = 'Sem limites de aparelho: o app usa os valores das opções.'; return; }
    const linhas = [
      ['Vias por canal', L.roomOnly ? 'não tem crossover (só EQ de sala)' : `até ${L.maxWays}`],
      ...(L.roomOnly ? [] : [['PEQ por saída', `${L.peqMax} bandas`]]),
      ['PEQ na entrada (EQ de sala)', L.roomPeqMax ? `${L.roomPeqMax} bandas` : 'não tem'],
      ['Ganho do PEQ', `±${c(L.peqGain)} dB`],
      [L.bwOct ? 'Largura do PEQ' : 'Q do PEQ', L.bwOct ? `${c(L.bwMin)} a ${c(L.bwMax)} oitava` : `${c(L.qMin)} a ${c(L.qMax)}`],
      ['Delay por saída', `até ${c(L.delayMax)} ms (passo ${c(L.delayStep)} ms)`],
      ['Taxa interna', `${c(L.fs / 1000)} kHz`],
    ];
    const notas = (L.notes || '').replace(/ASSUMID[OA]S?/g, m => `<span class="tag" title="O manual não informa: o app usa um valor conservador">${m}</span>`);
    $('procInfo').innerHTML = `<table class="limits" aria-label="Limites do ${L.name}">${linhas.map(([k, v]) => `<tr><th scope="row">${k}</th><td>${v}</td></tr>`).join('')}</table>`
      + (notas ? `<details class="full"><summary class="hint">Observações do manual</summary><div class="hint">${notas}</div></details>` : '')
      + (L.sources && L.sources.length ? `<div class="hint">Fonte: ${L.sources.map((u, i) => `<a href="${u}" target="_blank" rel="noopener">manual${L.sources.length > 1 ? ' ' + (i + 1) : ''}</a>`).join(' · ')}</div>` : '');
  }
  $('fcRun').onclick = runFilterCheck;
  $('procSel').addEventListener('change', () => { applyProc(); st.filters = pa2Round(st.filters); renderTable(); redraw(); save(); document.dispatchEvent(new Event('aeq-proc')); });
  ['maxF', 'maxCut', 'maxBoost'].forEach(id => $(id).addEventListener('change', () => { applyProc(); save(); }));

  // ---------------- API para o módulo de crossover (xover.js) ----------------
  window.AEQ = { ink, isLight, ic, FONT, chartTitle, menos, curProc: () => curProc(), st, D, G, $, val, num, toast, setStatus, sleep, download, fmtHz, COLORS, C, PAD, setupCanvas, freqAxes, curve,
    targetOpts, computeTarget, quality, checkLevels, renderLevels, measDb, addMeasurement, recordSweeps, processSweep, redraw, renderList, save, simulate: { applyBq, fftConv },
    get audio() { return st.audio; }, activeMeas };
  function setMode(mode) {
    st.mode = mode;
    document.body.classList.toggle('xo', mode === 'xover');
    document.querySelectorAll('#modeTabs button').forEach(b => b.classList.toggle('on', b.dataset.m === mode));
    buildSteps(mode);
    redraw();
  }

  // ---------------- Passos do painel (DESIGN.md, etapa 3) ----------------
  // As seções continuam as mesmas (mesmos ids e código); aqui elas só são agrupadas em passos numerados, um conjunto por modo.
  const STEPS = {
    room: [
      { id: 'equip', t: 'Equipamento', secs: ['sec-audio', 'sec-mic', 'sec-proc'] },
      { id: 'medir', t: 'Medir', secs: ['sec-sig'] },
      { id: 'analisar', t: 'Analisar', secs: ['sec-meas', 'sec-q', 'sec-crit'] },
      { id: 'corrigir', t: 'Corrigir', secs: ['sec-target', 'sec-autoeq'] },
      { id: 'exportar', t: 'Exportar e conferir', secs: ['sec-export', 'sec-check'] },
    ],
    xover: [
      { id: 'equip', t: 'Equipamento e sistema', secs: ['sec-audio', 'sec-mic', 'sec-proc', 'sec-xo1'] },
      { id: 'vias', t: 'Medir cada via', secs: ['sec-xo2'] },
      { id: 'calc', t: 'Calcular, verificar e exportar', secs: ['sec-xo3'] },
      { id: 'apoio', t: 'Apoio: medições, qualidade e alvo', secs: ['sec-meas', 'sec-q', 'sec-crit', 'sec-target'], extra: true },
    ],
  };
  const ui = (() => { try { return JSON.parse(localStorage.getItem('aeqm.ui')) || {}; } catch { return {}; } })();
  ui.open ||= {};
  const saveUi = () => { try { localStorage.setItem('aeqm.ui', JSON.stringify(ui)); } catch {} };
  let exportedAt = 0;
  function buildSteps(mode) {
    const host = $('steps'), hold = $('secHold');
    host.querySelectorAll('details[id^="sec-"]').forEach(d => hold.append(d));
    host.innerHTML = '';
    STEPS[mode].forEach((S, k) => {
      const key = mode + ':' + S.id, d = document.createElement('details');
      d.className = 'step'; d.dataset.step = S.id; d.open = ui.open[key] ?? true;
      d.innerHTML = `<summary class="stephead"><span class="stepnum${S.extra ? ' extra' : ''}" aria-hidden="true">${S.extra ? '' : k + 1}</span><span class="stepttl"><b>${S.extra ? '' : (k + 1) + ' · '}${S.t}</b><small class="stepsum"></small></span><svg class="ic chev" aria-hidden="true"><use href="#i-chev"/></svg></summary><div class="stepbody"></div>`;
      d.addEventListener('toggle', () => { ui.open[key] = d.open; saveUi(); });
      const body = d.querySelector('.stepbody'); S.secs.forEach(id => body.append($(id)));
      host.append(d);
    });
    updateSteps();
  }
  function stepInfo(mode, id) {
    const a = st.audio, P = curProc(), nF = st.filters.length, plural = (n, s, p) => `${n} ${n === 1 ? s : p}`;
    const equip = () => ({ state: a ? 'ok' : 'todo', sum: [P ? P.name : 'processador genérico', MICS[val('micSel')] || 'microfone', a ? `áudio ativo, ${String(a.fs / 1000).replace('.', ',')} kHz` : 'áudio desligado'].join(' · ') });
    if (mode === 'room') {
      if (id === 'equip') return equip();
      if (id === 'medir') return st.meas.length ? { state: 'ok', sum: plural(st.meas.length, 'medição na lista', 'medições na lista') } : { state: 'todo', sum: 'nenhuma medição ainda' };
      if (id === 'analisar') { const m = activeMeas(), q = quality(m); return !m ? { state: 'todo', sum: 'escolha uma medição' } : { state: q.score >= 75 ? 'ok' : 'warn', sum: `${m.name} · qualidade ${q.score}/100` }; }
      if (id === 'corrigir') return nF ? { state: 'ok', sum: plural(nF, 'filtro de EQ', 'filtros de EQ') } : { state: 'todo', sum: 'Auto-EQ ainda não calculado' };
      if (id === 'exportar') return exportedAt ? { state: 'ok', sum: 'exportado nesta sessão' } : { state: 'todo', sum: nF ? 'pronto para exportar' : 'calcule o EQ antes' };
    } else {
      const X = window.XO && XO.getState(), xo = X && X.xo, res = X && X.res;
      if (id === 'equip') { const e = equip(); if (xo) e.sum = `${xo.nWays} vias · ` + e.sum; return e; }
      if (id === 'vias' && xo) { const n = xo.ways.filter(w => w.measId && st.meas.some(m => m.id === w.measId)).length; return { state: n === xo.ways.length ? 'ok' : 'todo', sum: `${n} de ${xo.ways.length} vias medidas` }; }
      if (id === 'calc') { if (!res) return { state: 'todo', sum: 'ainda não calculado' }; const np = (res.problems || []).length;
        return { state: np ? 'warn' : 'ok', sum: `planura prevista ±${res.flatness.toFixed(1).replace('.', ',')} dB` + (np ? ` · ${plural(np, 'aviso', 'avisos')}` : '') }; }
      if (id === 'apoio') return { state: '', sum: plural(st.meas.length, 'medição', 'medições') };
    }
    return { state: 'todo', sum: '' };
  }
  const STATE_TXT = { ok: 'pronto', warn: 'atenção', todo: 'pendente' };
  function updateSteps() {
    $('steps').querySelectorAll('.step').forEach((d, k) => {
      const { state, sum } = stepInfo(st.mode === 'xover' ? 'xover' : 'room', d.dataset.step), num = d.querySelector('.stepnum');
      if (!num.classList.contains('extra')) { num.className = 'stepnum' + (state === 'ok' || state === 'warn' ? ' ' + state : ''); num.innerHTML = state === 'ok' ? ic('check') : state === 'warn' ? '!' : String(k + 1); }
      const s = d.querySelector('.stepsum'); s.textContent = sum; s.className = 'stepsum' + (state === 'warn' ? ' warn' : '');
      d.querySelector('summary').setAttribute('aria-label', `${d.querySelector('.stepttl b').textContent}: ${state ? STATE_TXT[state] + '. ' : ''}${sum}`);
    });
  }
  function stepsKick() { if (stepsKick.f) stepsKick.f(); } // chamado por save(), que pode rodar antes desta parte existir
  let stepsAgendado = false;
  const stepsAgenda = () => { if (!stepsAgendado) { stepsAgendado = true; requestAnimationFrame(() => { stepsAgendado = false; updateSteps(); }); } };
  $('sec-export').addEventListener('click', e => { if (e.target.closest('button')) { exportedAt = Date.now(); stepsAgenda(); } });
  new MutationObserver(stepsAgenda).observe($('status'), { childList: true, characterData: true, subtree: true });
  document.addEventListener('aeq-proc', stepsAgenda);
  // gráfico vazio: leva ao passo certo (sem áudio ativo, primeiro o passo 1)
  function openStep(id, secId, focusId) {
    const d = $('steps').querySelector(`.step[data-step="${id}"]`); if (d) d.open = true;
    if (secId) $(secId).open = true;
    const el = $(focusId); if (el) { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); setTimeout(() => el.focus(), 250); }
  }
  $('emMeasure').onclick = () => { if (!st.audio) { openStep('equip', 'sec-audio', 'btnAudio'); toast('Ative o áudio primeiro (passo 1).'); } else openStep('medir', 'sec-sig', 'btnMeasure'); };
  $('emDemo').onclick = () => $('btnDemo').click();
  stepsKick.f = stepsAgenda;
  $('modeTabs').onclick = e => { if (e.target.dataset.m) setMode(e.target.dataset.m); };

  // ---------------- Projeto: salvar / abrir / novo ----------------
  // Arquivo .json com TUDO: ajustes, medições (com impulso e fase), calibração, alvo, filtros e o crossover calculado.
  // Vetores numéricos são gravados em binário base64 (exato para Float64; o impulso vai em Float32 para o arquivo não ficar enorme).
  const PROJ_FORMAT = 'AutoEQ Meter project';
  const b64 = buf => { let s = ''; const u = new Uint8Array(buf); for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
  const unb64 = str => { const s = atob(str), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u.buffer; };
  const TYPED = { f64: Float64Array, f32: Float32Array, u8: Uint8Array };
  const packer = (k, v) => v instanceof Float64Array ? { __t: 'f64', d: b64(v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength)) }
    : v instanceof Float32Array ? { __t: 'f32', d: b64(v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength)) }
    : v instanceof Uint8Array ? { __t: 'u8', d: b64(v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength)) } : v;
  const unpacker = (k, v) => v && typeof v === 'object' && v.__t && TYPED[v.__t] ? new TYPED[v.__t](unb64(v.d)) : v;
  const safeName = n => (n || '').trim().replace(/[\\/:*?"<>|]+/g, '-').replace(/\.aeqm(\.json)?$|\.json$/i, '') || 'projeto';
  function projectData() {
    const settings = {}; SETTINGS.forEach(id => settings[id] = val(id));
    const meas = st.meas.map(m => ({ ...m, ir: m.ir ? Float32Array.from(m.ir) : undefined }));
    return { format: PROJ_FORMAT, version: 1, name: st.projectName || '', savedAt: new Date().toISOString(), mode: st.mode, settings,
      data: { meas, active: st.active, cal: st.cal, house: st.house, filters: st.filters, range: st.range, eqBasis: st.eqBasis, eqFor: st.eqFor, nextColor },
      xover: window.XO ? window.XO.getState() : null };
  }
  function applyProject(p) {
    if (!p || p.format !== PROJ_FORMAT) throw new Error('não é um arquivo de projeto do AutoEQ Meter');
    if (st.live) stopLive?.();
    for (const [k, v] of Object.entries(p.settings || {})) { const e = $(k); if (!e) continue; if (e.type === 'checkbox') e.checked = v; else e.value = v; }
    const d = p.data || {};
    st.meas = (d.meas || []).map(m => ({ ...m, db: Float64Array.from(m.db), ir: m.ir ? Float64Array.from(m.ir) : undefined }));
    st.active = d.active; st.cal = d.cal || null; st.house = d.house || null; st.filters = d.filters || []; st.range = d.range || null;
    st.eqBasis = d.eqBasis; st.eqFor = d.eqFor; nextColor = d.nextColor || 0; calGrid = null; qCache.clear(); st.y = null;
    st.projectName = p.name || ''; showProjectName();
    setSig(val('sig') === 'live' ? 'live' : 'sweep'); applyProc(); $('outLvlV').textContent = $('outLvl').value;
    if (window.XO) window.XO.restore(p.xover);
    renderList(); renderTable(); calInfoTxt(); houseInfoTxt(); micInfoTxt(); save(); setMode(p.mode === 'xover' ? 'xover' : 'room');
  }
  function showProjectName() { $('projName').textContent = st.projectName ? '· ' + st.projectName : ''; document.title = (st.projectName ? st.projectName + ' — ' : '') + 'AutoEQ Meter'; }
  async function saveProject() {
    if (!st.meas.length && !st.filters.length) { toast('Não há medições nem cálculos para salvar.'); return; }
    const def = st.projectName || `AutoEQ ${new Date().toLocaleDateString('pt-BR').replace(/\//g, '-')}`;
    let name, handle = null;
    if (window.showSaveFilePicker) { // Chrome/Edge: janela "Salvar como" (escolhe nome e pasta)
      try { handle = await window.showSaveFilePicker({ suggestedName: safeName(def) + '.aeqm.json', types: [{ description: 'Projeto AutoEQ Meter', accept: { 'application/json': ['.json'] } }] }); }
      catch (e) { if (e.name === 'AbortError') return; handle = null; }
      if (handle) name = safeName(handle.name);
    }
    if (!handle) { const n = prompt('Nome do projeto (arquivo para abrir depois):', def); if (n === null) return; name = safeName(n); }
    st.projectName = name; showProjectName();
    setStatus('Salvando projeto…'); await sleep(20);
    const text = JSON.stringify(projectData(), packer);
    if (handle) { const w = await handle.createWritable(); await w.write(text); await w.close(); }
    else { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = name + '.aeqm.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }
    save(); setStatus(`Projeto "${name}" salvo · ${st.meas.length} medição(ões) · ${(text.length / 1048576).toFixed(1)} MB`); toast(`Projeto "${name}" salvo.`);
  }
  $('btnSave').onclick = () => saveProject().catch(e => { toast('Não salvou: ' + e.message); console.error(e); });
  $('btnOpen').onclick = () => $('projIn').click();
  $('projIn').onchange = async e => {
    const file = e.target.files[0]; e.target.value = ''; if (!file) return;
    if (st.meas.length && !confirm(`Abrir "${file.name}"?\n\nAs medições e cálculos atuais serão substituídos. Se quiser guardá-los, cancele e use "Salvar" antes.`)) return;
    try { setStatus('Abrindo projeto…'); await sleep(20); const p = JSON.parse(await file.text(), unpacker); applyProject(p);
      if (!p.name) { st.projectName = safeName(file.name); showProjectName(); }
      setStatus(`Projeto "${st.projectName}" aberto · ${st.meas.length} medição(ões)${p.savedAt ? ' · salvo em ' + new Date(p.savedAt).toLocaleString('pt-BR') : ''}`); }
    catch (err) { toast('Não abriu: ' + err.message); console.error(err); setStatus('Parado'); }
  };
  $('btnNew').onclick = async () => {
    if (st.meas.length || st.filters.length) {
      if (confirm('Salvar o projeto atual antes de começar um novo?\n\nOK = salvar primeiro · Cancelar = não salvar')) { await saveProject().catch(e => toast('Não salvou: ' + e.message)); }
      if (!confirm('Começar um projeto novo?\n\nSerão apagadas todas as medições, filtros de EQ, o crossover e os cálculos. Os ajustes da placa de áudio e de medição continuam.')) return;
    }
    if (st.live) stopLive?.();
    st.meas = []; st.active = null; st.filters = []; st.range = null; st.eqBasis = undefined; st.eqFor = undefined; st.y = null; nextColor = 0; qCache.clear();
    st.projectName = ''; showProjectName(); $('mName').value = 'Posição 1';
    if (window.XO) window.XO.reset();
    renderList(); renderTable(); save(); redraw(); setStatus('Projeto novo: nenhuma medição.');
  };

  // lista de processadores, agrupada por marca, a partir dos perfis do dsp.js
  (() => { const sel = $('procSel'), cur = sel.value, groups = {};
    Object.values(D.PROCESSORS).forEach(P => (groups[P.brand || P.name.split(' ')[0]] ||= []).push(P));
    sel.innerHTML = Object.entries(groups).map(([b, list]) => `<optgroup label="${b}">${list.map(P => `<option value="${P.id}">${P.name}</option>`).join('')}</optgroup>`).join('') + '<option value="gen">Outro / genérico</option>';
    sel.value = D.PROCESSORS[cur] || cur === 'gen' ? cur : 'pa2'; })();
  // ---------------- Acessibilidade (DESIGN.md, etapa 1) ----------------
  // Liga cada campo ao rótulo visível ao lado; campos em grupo (ex.: "de / até") recebem um nome a partir do rótulo do grupo.
  // Roda no início e sempre que os painéis são redesenhados. Só mexe em atributos de acessibilidade.
  const PARTES = { winL: 'esquerda', winR: 'direita', rL: 'comprimento', rW: 'largura', rH: 'altura', tLevel: 'nível', lfCut: 'frequência', lfSlope: 'inclinação',
    hfCut: 'frequência', hfSlope: 'inclinação', lfRiseS: 'de (Hz)', lfRiseE: 'até (Hz)', hfFall: 'queda (dB/oit)', hfFallS: 'a partir de (Hz)', fLo: 'de (Hz)', fHi: 'até (Hz)', safeLo: 'mínima', safeHi: 'máxima' };
  let a11yN = 0;
  const txt = el => (el ? el.textContent.replace(/\s+/g, ' ').trim() : '');
  const emLinha = el => el.parentElement && el.parentElement.matches('.row') ? el.parentElement : null;
  function groupLabel(el) {
    let p = (emLinha(el) || el).previousElementSibling;
    while (p && p.matches('.hint, br, small')) p = p.previousElementSibling;
    return p && p.tagName === 'LABEL' && !p.querySelector('input, select, textarea') ? p : null;
  }
  // símbolos de estado em texto (✓ ⚠ ✖ ⏱ ℹ) viram ícones desenhados: no Windows alguns saem como emoji colorido
  const GLIFOS = { '✓': ['check', 'ok', 'OK'], '✔': ['check', 'ok', 'OK'], '⚠': ['alert', 'warn', 'Atenção'], '✖': ['error', 'err', 'Erro'], '⏱': ['clock', 'warn', 'Tempo'], 'ℹ': ['info', 'info', 'Informação'] };
  const GLIFO_RE = /[✓✔⚠✖⏱ℹ]️?/;
  function glyphPass() {
    for (const root of [$('passos'), document.querySelector('footer'), $('toast'), $('vuLvlBox')]) {
      const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: n => GLIFO_RE.test(n.nodeValue) && !n.parentElement.closest('option, select, textarea, button, script, style') ? 1 : 2 });
      const nodes = []; while (w.nextNode()) nodes.push(w.currentNode);
      for (const n of nodes) {
        const frag = document.createDocumentFragment();
        n.nodeValue.split(/([✓✔⚠✖⏱ℹ]️?)/).forEach(part => {
          const g = GLIFOS[part.replace('️', '')];
          if (!g) { if (part) frag.append(part); return; }
          const sv = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
          sv.setAttribute('class', `gl gl-${g[1]}`); sv.setAttribute('role', 'img'); sv.setAttribute('aria-label', g[2]);
          sv.innerHTML = `<use href="#i-${g[0]}"/>`; frag.append(sv);
        });
        n.replaceWith(frag);
      }
    }
  }
  function a11yPass() {
    glyphPass();
    document.querySelectorAll('input, select, textarea').forEach(el => {
      if (el.type === 'hidden' || el.type === 'file' || el.hidden || el.getAttribute('aria-label') || (el.labels && el.labels.length)) return;
      const td = el.closest('td');
      if (td) { // tabela de filtros: nome da coluna + número da linha
        const th = td.closest('table').querySelector(`thead th:nth-child(${td.cellIndex + 1}), tr:first-child th:nth-child(${td.cellIndex + 1})`);
        el.setAttribute('aria-label', `${txt(th) || 'Valor'}, filtro ${td.parentElement.rowIndex}`); return;
      }
      const lab = groupLabel(el), linha = emLinha(el), irmaos = linha ? [...linha.querySelectorAll(':scope > input, :scope > select')] : [el];
      if (lab && !linha && !lab.htmlFor) { if (!el.id) el.id = 'campo-' + (++a11yN); lab.htmlFor = el.id; return; }
      if (lab) { const parte = PARTES[el.id] || PARTES[el.dataset.f] || (irmaos.length > 1 ? `${irmaos.indexOf(el) + 1} de ${irmaos.length}` : ''); el.setAttribute('aria-label', txt(lab) + (parte ? ' — ' + parte : '')); return; }
      const titulo = linha && [...linha.children].find(c => c.matches('b, strong, span') && txt(c));
      if (el.dataset.f === 'name') { el.setAttribute('aria-label', `Nome da ${txt(titulo) || 'via'}`); return; }
      if (titulo) { el.setAttribute('aria-label', txt(titulo)); return; }
      if (el.title) el.setAttribute('aria-label', el.title);
      else if (el.placeholder) el.setAttribute('aria-label', el.placeholder);
    });
    // botões de escolha: anunciam qual está ligado
    document.querySelectorAll('#modeTabs button, #lowerTabs button, #sigTabs button, .seg button').forEach(b => b.setAttribute('aria-pressed', b.classList.contains('on')));
    // botões só com símbolo (✕, ↑…) ganham nome; na tabela, com o número do filtro
    const SIMB = { '✕': 'Remover', '×': 'Remover', '↑': 'Subir', '↓': 'Descer', '+': 'Adicionar' };
    document.querySelectorAll('button').forEach(b => {
      const t = txt(b); if (b.getAttribute('aria-label') || /[\p{L}\d]/u.test(t)) return;
      const tr = b.closest('tr'); b.setAttribute('aria-label', (b.title || SIMB[t] || 'Botão') + (tr && tr.rowIndex ? ` filtro ${tr.rowIndex}` : ''));
    });
    // emojis dos botões não são lidos; o nome vem do texto
    document.querySelectorAll('#projBtns button').forEach(b => { if (!b.getAttribute('aria-label')) b.setAttribute('aria-label', txt(b).replace(/^\W+\s*/u, '')); });
    // descrição dos gráficos
    const curvas = [...document.querySelectorAll('#legend label')].filter(l => { const c = l.querySelector('input'); return !c || c.checked; }).map(txt).filter(Boolean);
    const xo = document.body.classList.contains('xo');
    $('top').setAttribute('aria-label', xo ? 'Gráfico de magnitude das vias e da soma' : `Gráfico de magnitude, 20 Hz a 20 kHz${curvas.length ? ': ' + curvas.join(', ') : ''}`);
    const vis = document.querySelector('#lowerTabs button.on');
    $('bottom').setAttribute('aria-label', xo ? 'Gráfico de fase das vias' : `Gráfico de baixo: ${txt(vis) || 'fase'}`);
  }
  let a11yAgendado = false;
  const a11yAgenda = () => { if (!a11yAgendado) { a11yAgendado = true; requestAnimationFrame(() => { a11yAgendado = false; a11yPass(); }); } };
  new MutationObserver(a11yAgenda).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'checked'] });
  document.addEventListener('change', a11yAgenda);
  a11yAgenda();
  // ---------------- Inicialização ----------------
  load(); setSig(val('sig') === 'live' ? 'live' : 'sweep'); applyProc(); $('outLvlV').textContent = $('outLvl').value;
  buildLegend(); renderList(); renderTable(); calInfoTxt(); houseInfoTxt(); micInfoTxt(); syncTabs(); showProjectName();
  buildSteps(st.mode === 'xover' ? 'xover' : 'room');
  fillChannels(2, 2); $('srSel').value = AP.srSel;
  if (navigator.mediaDevices) listDevices().catch(() => {});
  else { $('btnAudio').disabled = $('btnDetect').disabled = true; setStatus('Este navegador não dá acesso ao microfone aqui — abra via http://localhost'); }
  requestAnimationFrame(redraw);
})();
