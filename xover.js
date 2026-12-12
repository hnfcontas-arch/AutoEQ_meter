/* AutoEQ Meter — assistente de crossover multi-vias (questionário → medição por via → cortes, ganhos, delays, polaridade e EQ) */
(() => {
  'use strict';
  const A = window.AEQ, D = A.D, G = A.G, $ = A.$;
  const FONT = A.FONT;
  const WAY_COLORS = ['#ff6b8b', '#7aa7ff', '#5fd3c6', '#c792ea']; // cores de dados (DESIGN.md), sem o azul de ação nem o âmbar do EQ
  const KINDS = {
    sub: { label: 'Subwoofer', safeLo: 20, safeHi: 200, f1: 15, f2: 2000 },
    woofer: { label: 'Grave (woofer / médio-grave)', safeLo: 30, safeHi: 2500, f1: 15, f2: 22000 },
    mid: { label: 'Médio', safeLo: 250, safeHi: 6000, f1: 100, f2: 22000 },
    tweeter: { label: 'Agudo (tweeter)', safeLo: 2000, safeHi: 20000, f1: 1000, f2: 22000 },
  };
  const NAMES = { sub: 'Subwoofer', woofer: 'Grave', mid: 'Médio', tweeter: 'Agudo' };
  const LAYOUT = { 2: ['woofer', 'tweeter'], 3: ['woofer', 'mid', 'tweeter'], 4: ['sub', 'woofer', 'mid', 'tweeter'] };
  const LAYOUT3 = { gma: { label: 'Grave + médio + agudo', kinds: ['woofer', 'mid', 'tweeter'] }, sub: { label: 'Sub + médio-grave + agudo', kinds: ['sub', 'woofer', 'tweeter'] } };
  function makeWays(n, layout) {
    const kinds = n === 3 ? LAYOUT3[layout || 'gma'].kinds : LAYOUT[n];
    return kinds.map((k, i) => { const w = makeWay(k, n);
      if (k === 'woofer') { if (kinds[i + 1] === 'tweeter') w.safeHi = 3000; if (kinds[i - 1] === 'sub') { w.safeLo = 60; w.name = 'Médio-grave'; } }
      return w; });
  }
  const ENV = { casa: { label: 'Casa / home theater', delay: 5 }, carro: { label: 'Carro (som automotivo)', delay: 12 }, pa: { label: 'Palco / PA', delay: 20 }, estudio: { label: 'Estúdio / monitores', delay: 4 } };
  const SLOPES = { auto: 'Automático (testa LR24, LR48, BW24, LR12)', LR24: 'Linkwitz-Riley 24 dB/oit', LR48: 'Linkwitz-Riley 48 dB/oit', LR12: 'Linkwitz-Riley 12 dB/oit', BW24: 'Butterworth 24 dB/oit', BW18: 'Butterworth 18 dB/oit', BW12: 'Butterworth 12 dB/oit' };
  const PROT = { none: 'Nenhum', BW12: 'Butterworth 12', LR24: 'Linkwitz-Riley 24', BW18: 'Butterworth 18', BW24: 'Butterworth 24' };

  // ---------------- Estado ----------------
  function makeWay(kind, nWays) {
    const k = KINDS[kind];
    return { name: NAMES[kind], kind, safeLo: k.safeLo, safeHi: kind === 'woofer' && nWays === 2 ? 3000 : kind === 'woofer' ? 1200 : k.safeHi,
      fsRes: '', diam: '', f1: k.f1, prot: kind === 'tweeter' ? { type: 'BW12', fc: 1500 } : { type: 'none', fc: '' }, out: 'lr', measId: null };
  }
  const XO_DEFAULT = () => ({ env: 'casa', nWays: 3, side: 'Esquerdo', slopes: 'auto', delayRange: 5, allowInvert: true, peqMax: 4, maxBoost: 3, ways: LAYOUT[3].map(k => makeWay(k, 3)), fixed: [], verifyId: null });
  let xo = load() || XO_DEFAULT();
  let res = null, sessionId = null, busy = false;
  function load() { try { return JSON.parse(localStorage.getItem('aeqm.xo') || 'null'); } catch (e) { return null; } }
  function save() { try { localStorage.setItem('aeqm.xo', JSON.stringify(xo)); } catch (e) { /* ignora */ } }
  document.addEventListener('aeq-audio', () => { sessionId = 'S' + Date.now(); renderSetup(); });

  const proc = () => A.curProc(); // perfil do processador (null = genérico)
  const isPA2 = () => !!proc() && proc().id === 'pa2';
  function fitProc() { // ajusta o questionário ao que o processador aceita
    const P = proc(); if (!P || P.roomOnly) return;
    if (xo.nWays > P.maxWays) { xo.nWays = P.maxWays; xo.ways = makeWays(xo.nWays, xo.layout); xo.fixed = []; xo.verifyId = null; }
    xo.peqMax = Math.min(xo.peqMax, P.peqMax); xo.delayRange = Math.min(xo.delayRange, P.delayMax); xo.maxBoost = Math.min(xo.maxBoost, P.peqGain);
  }
  document.addEventListener('aeq-proc', () => { res = null; fitProc(); save(); renderSetup(); render(); A.redraw(); });

  const meas = id => A.st.meas.find(m => m.id === id) || null;
  // limites efetivos: segurança informada + Fs (agudo/médio: corte ≥ 2×Fs) + diâmetro (λ ≈ diâmetro efetivo)
  function effLimits(w) {
    let lo = +w.safeLo || 20, hi = +w.safeHi || 20000;
    if (+w.fsRes > 0 && (w.kind === 'tweeter' || w.kind === 'mid')) lo = Math.max(lo, 2 * +w.fsRes);
    if (+w.diam > 0 && w.kind !== 'tweeter') hi = Math.min(hi, 343 / (0.8 * +w.diam * 0.0254));
    return [lo, hi];
  }

  // faixa em que a qualidade da via é avaliada: faixa útil ampliada (região de cruzamento) dentro do sweep
  function wayRange(w, m) { const [lo, hi] = effLimits(w), b = m.band || [20, 20000]; return [Math.max(lo / 1.5, b[0] * 1.2, 20), Math.min(hi * 1.5, b[1] / 1.1, 20000)]; }
  // ---------------- Questionário ----------------
  const opt = (obj, cur) => Object.entries(obj).map(([k, v]) => `<option value="${k}" ${k == cur ? 'selected' : ''}>${typeof v === 'string' ? v : v.label}</option>`).join('');
  function outOptions(cur) {
    const a = A.audio, n = a ? a.nOut : 2;
    return `<option value="lr" ${cur === 'lr' ? 'selected' : ''}>L+R (o DSP separa as vias)</option>` + Array.from({ length: n }, (_, i) => `<option value="${i}" ${String(cur) === String(i) ? 'selected' : ''}>Saída ${i + 1}</option>`).join('');
  }
  function renderSetup() {
    const P = $('xoSetup');
    let h = `
      <label class="f">Ambiente</label><select data-k="env">${opt(ENV, xo.env)}</select>
      <label class="f">Número de vias</label><select data-k="nWays">${[2, 3, 4].filter(n => !proc() || proc().roomOnly || n <= proc().maxWays).map(n => `<option ${n === xo.nWays ? 'selected' : ''}>${n}</option>`).join('')}</select>
      ${xo.nWays === 3 ? `<label class="f">Composição</label><select data-k="layout">${opt(LAYOUT3, xo.layout || 'gma')}</select>` : ''}
      <label class="f">Lado / canal</label><input data-k="side" value="${xo.side}">
      <label class="f">Alvo da soma das vias</label><select data-k="xoTarget" title="O objetivo deste modo é integrar as vias. A curva de tonalidade da sala fica para o EQ de sala."><option value="flat" ${xo.xoTarget !== 'room' ? 'selected' : ''}>Plano (recomendado para alinhar vias)</option><option value="room" ${xo.xoTarget === 'room' ? 'selected' : ''}>Usar a curva-alvo da aba Sala</option></select>
      <label class="f">Inclinação dos filtros</label><select data-k="slopes">${opt(SLOPES, xo.slopes)}</select>
      <label class="f">Busca de delay (± ms)</label><input data-k="delayRange" type="number" step="1" value="${xo.delayRange}">
      <label class="f">Filtros de EQ por via</label><input data-k="peqMax" type="number" min="0" max="10" value="${xo.peqMax}">
      <label class="f">Reforço máx. no EQ (dB)</label><input data-k="maxBoost" type="number" step="0.5" value="${xo.maxBoost}">
      <label class="chk" title="Passa-baixas e passa-altas com frequência (até ±1/3 oit) e inclinação próprias. Só é usado se a soma prevista final ficar melhor que com cortes iguais."><input type="checkbox" data-k="asym" ${xo.asym !== false ? 'checked' : ''}>Permitir cortes diferentes em cada via</label>
      <label class="chk"><input type="checkbox" data-k="allowInvert" ${xo.allowInvert ? 'checked' : ''}>Permitir inverter polaridade</label>`;
    xo.ways.forEach((w, i) => {
      const [lo, hi] = effLimits(w);
      h += `<div class="waycard full" data-w="${i}" style="border-left:3px solid ${A.ink(WAY_COLORS[i])}">
        <div class="row"><b>Via ${i + 1}</b><input data-f="name" value="${w.name}" style="flex:1"></div>
        <div class="g2">
          <label class="f">Tipo</label><select data-f="kind">${opt(KINDS, w.kind)}</select>
          <label class="f">Faixa segura (Hz)</label><div class="row"><input data-f="safeLo" type="number" value="${w.safeLo}"><input data-f="safeHi" type="number" value="${w.safeHi}"></div>
          <label class="f">Fs do falante (Hz, opc.)</label><input data-f="fsRes" type="number" value="${w.fsRes}" placeholder="ex.: 850">
          <label class="f">Diâmetro (pol, opc.)</label><input data-f="diam" type="number" step="0.5" value="${w.diam}" placeholder="ex.: 6.5">
          <label class="f">Sweep começa em (Hz)</label><input data-f="f1" type="number" value="${w.f1}">
          <label class="f">Proteção no DSP ao medir</label><div class="row"><select data-f="prot.type">${opt(PROT, w.prot.type)}</select><input data-f="prot.fc" type="number" value="${w.prot.fc}" placeholder="Hz"></div>
          <label class="f">Saída de áudio</label><select data-f="out">${outOptions(w.out)}</select>
        </div>
        <div class="hint">Faixa usada no cálculo: ${A.fmtHz(lo)}–${A.fmtHz(hi)} Hz${+w.fsRes > 0 && (w.kind === 'tweeter' || w.kind === 'mid') ? ' (≥ 2×Fs)' : ''}${+w.diam > 0 && w.kind !== 'tweeter' ? ' (limite por diretividade do cone)' : ''}</div>
      </div>`;
    });
    P.innerHTML = h;
    P.querySelectorAll('[data-k]').forEach(e => e.onchange = () => {
      const k = e.dataset.k, v = e.type === 'checkbox' ? e.checked : e.type === 'number' ? +e.value : e.value;
      if (k === 'nWays') { xo.nWays = +v; xo.ways = makeWays(xo.nWays, xo.layout); xo.fixed = []; xo.verifyId = null; res = null; }
      else if (k === 'layout') { xo.layout = v; xo.ways = makeWays(3, v); xo.fixed = []; xo.verifyId = null; res = null; }
      else if (k === 'env') { xo.env = v; xo.delayRange = ENV[v].delay; }
      else xo[k] = v;
      if (k === 'xoTarget' || k === 'asym') res = null;
      fitProc(); save(); renderSetup(); render(); A.redraw();
    });
    P.querySelectorAll('.waycard').forEach(card => {
      const w = xo.ways[+card.dataset.w];
      card.querySelectorAll('[data-f]').forEach(e => e.onchange = () => {
        const f = e.dataset.f, v = e.type === 'number' ? (e.value === '' ? '' : +e.value) : e.value;
        if (f === 'kind') { const nw = makeWay(v, xo.nWays); Object.assign(w, { kind: v, safeLo: nw.safeLo, safeHi: nw.safeHi, f1: nw.f1, prot: nw.prot, name: w.name || nw.name }); }
        else if (f.startsWith('prot.')) w.prot[f.slice(5)] = v; else w[f] = v;
        save(); renderSetup(); render(); A.redraw();
      });
    });
  }

  // ---------------- Medição por via ----------------
  // ---------------- Chegada de cada via (pela primeira chegada do impulso) ----------------
  const fmtMs = v => v.toFixed(2).replace('.', ',');
  const bandName = k => { const P = proc(); return P && P.bandNames && P.bandNames[xo.ways.length] ? P.bandNames[xo.ways.length][k] : null; };
  function arrivals() {
    const L = xo.ways.map((w, i) => { const m = meas(w.measId); return m && m.delayMs !== undefined && m.cx ? { i, name: w.name, t: m.delayMs + (m.source === 'file-cx' ? +m.dComp || 0 : 0), session: m.session, ir: m.ir, m } : null; }).filter(Boolean);
    if (L.length < 2) return null;
    const last = Math.max(...L.map(x => x.t)), first = Math.min(...L.map(x => x.t));
    L.forEach(x => { x.rel = x.t - first; x.align = last - x.t; });
    return { list: L, spread: last - first, sameSession: new Set(L.map(x => x.session)).size === 1, lastName: L.find(x => x.t === last).name };
  }
  function arrivalHtml() { // informativo: diferença entre os PICOS do impulso. Não é recomendação de delay.
    const ar = arrivals(); if (!ar) return '';
    let h = `<div class="fd ${ar.sameSession ? 'info' : 'err'} full"><b>ℹ Picos do impulso das vias (informativo, não é o delay a aplicar)</b><small>`;
    if (!ar.sameSession) h += '<b>As vias vêm de sessões de áudio diferentes (ou misturam arquivo importado com medição feita aqui): nem os tempos nem o cálculo de delay valem.</b> Meça todas de novo, em sequência, sem desativar o áudio, ou importe todas do mesmo programa com a mesma referência de tempo.<br>';
    const sorted = [...ar.list].sort((a, b) => a.t - b.t);
    h += sorted.map(x => `<span style="color:${A.ink(WAY_COLORS[x.i])}">■</span> <b>${x.name}</b>: pico em ${fmtMs(x.t)} ms${x.rel < 0.005 ? ' (o primeiro)' : ` (+${fmtMs(x.rel)} ms)`}`).join('<br>');
    h += `<br><b>Não use essa diferença como delay.</b> Vias de faixas diferentes têm o pico em tempos diferentes mesmo quando estão alinhadas: os filtros (do processador e do próprio falante) atrasam mais as frequências graves. O delay de cada via sai em <b>Calcular</b>, comparando a fase das vias em toda a faixa em que elas se sobrepõem.</small></div>`;
    return h;
  }


  function renderMeasure() {
    const P = $('xoMeasure');
    const withCx = A.st.meas.filter(m => m.cx);
    let h = `<div class="hint full"><b>Antes de medir:</b> microfone fixo na posição de escuta (não mova entre as vias) · mesmo volume e ganhos do amplificador para todas as vias ·
      DSP sem crossover/EQ/delay (só a proteção informada) · <b>proteja o agudo</b> com o passa-altas indicado antes de tocar o sweep · toque <b>só a via medida</b> (mute nas outras).</div>`;
    xo.ways.forEach((w, i) => {
      const m = meas(w.measId), q = m ? A.quality(m) : null;
      h += `<div class="item full" style="border-left:3px solid ${A.ink(WAY_COLORS[i])}">
        <span><b>${w.name}</b> ${m ? (m.source === 'file-cx' ? `· ${m.name} · <i title="Sem os dados brutos do sweep não dá para medir ruído, distorção nem coerência">importada (qualidade não verificável)</i>` : `· ${m.name} · <b style="color:${q.score >= 75 ? 'var(--ok)' : q.score >= 50 ? 'var(--warn)' : 'var(--bad)'}">${q.score}/100</b>`) : '· <i>não medida</i>'}</span>
        <button data-lv="${i}" aria-label="Checar níveis: ${w.name}" title="Checar níveis desta via (silêncio + sweep curto)">${A.ic('levels')}</button><button data-imp="${i}" aria-label="Importar resposta: ${w.name}" title="Importar a resposta desta via de outro programa (REW, Open Sound Meter, .frd): arquivo texto com frequência, magnitude e FASE">${A.ic('open')}</button><button data-m="${i}">Medir</button>
        <select data-u="${i}" title="usar uma medição existente (feita com sweep neste app)"><option value="">usar…</option>${withCx.map(mm => `<option value="${mm.id}" ${mm.id === w.measId ? 'selected' : ''}>${mm.name}</option>`).join('')}</select>
      </div>`;
    });
    xo.ways.forEach(w => { const m = meas(w.measId); if (m && m.importWarn && m.importWarn.length) h += `<div class="fd warn full"><b>⚠ ${w.name}: arquivo importado</b><small>${m.importWarn.join('<br>')}</small></div>`; });
    const impW = xo.ways.map((w, i) => ({ w, i, m: meas(w.measId) })).filter(x => x.m && x.m.source === 'file-cx');
    if (impW.length) {
      h += `<div class="fd ${xo.importOk ? 'info' : 'warn'} full"><b>${xo.importOk ? '✓' : '⚠'} Vias importadas: referência de tempo e escala</b><small>
        Informe, para cada arquivo, a <b>compensação de delay</b> que o analisador tinha aplicado na medição (REW: 0 se usou referência por loopback ou acústica sem ajuste; OSM/Smaart: o valor do campo de delay da medição) e um <b>ajuste de nível</b> se algum arquivo foi exportado com outro offset.<br>
        ${impW.map(x => `<span style="color:${A.ink(WAY_COLORS[x.i])}">■</span> <b>${x.w.name}</b>: compensação <input data-dc="${x.m.id}" type="number" step="0.01" value="${+x.m.dComp || 0}" style="width:70px"> ms · nível <input data-lo="${x.m.id}" type="number" step="0.1" value="${+x.m.lvlOff || 0}" style="width:60px"> dB · chegada resultante ${fmtMs(x.m.delayMs + (+x.m.dComp || 0))} ms`).join('<br>')}<br>
        <label class="row"><input type="checkbox" id="xoImpOk" ${xo.importOk ? 'checked' : ''}> Confirmo: todos os arquivos foram medidos com o microfone no mesmo lugar, a <b>mesma referência de tempo</b> e a <b>mesma escala de nível</b> (sem normalizar cada um).</label>
        Sem essa confirmação o app não calcula delay nem polaridade.</small></div>`;
    }
    if (impW.length) h += `<div class="hint full"><b>Como exportar:</b> os delays só valem se <b>todas as vias</b> foram medidas com o microfone no mesmo lugar e com a <b>mesma referência de tempo</b>. REW: use referência de tempo por loopback ou acústica e exporte cada medição em <i>File → Export → Measurement as text</i>, sem suavização. Open Sound Meter: mantenha o mesmo valor de delay para todas as vias e exporte cada medição em CSV. Não misture vias importadas com vias medidas aqui.</div>`;
    h += controlHtml();
    h += arrivalHtml();
    h += `<button id="xoDemo" class="full">Simular sistema de ${xo.nWays} vias (demonstração)</button>`;
    P.innerHTML = h;
    P.querySelectorAll('[data-m]').forEach(b => b.onclick = () => measureWay(+b.dataset.m));
    P.querySelectorAll('[data-lv]').forEach(b => b.onclick = () => levelWay(+b.dataset.lv));
    P.querySelectorAll('[data-imp]').forEach(b => b.onclick = () => importWay(+b.dataset.imp));
    P.querySelectorAll('[data-dc],[data-lo]').forEach(inp => inp.onchange = () => { const m = meas(+(inp.dataset.dc || inp.dataset.lo)); if (!m) return;
      if (inp.dataset.dc) m.dComp = +inp.value || 0; else m.lvlOff = +inp.value || 0; res = null; A.save(); save(); render(); A.redraw(); });
    const ok = $('xoImpOk'); if (ok) ok.onchange = () => { xo.importOk = ok.checked; res = null; save(); render(); };
    if (lvl) { const d = document.createElement('div'); d.className = 'full'; P.appendChild(d); A.renderLevels(d, lvl.r); d.insertAdjacentHTML('afterbegin', `<div class="hint">Checagem de níveis — via ${xo.ways[lvl.i] ? xo.ways[lvl.i].name : ''}</div>`); }
    P.querySelectorAll('[data-u]').forEach(s => s.onchange = () => { if (s.value) { const w = xo.ways[+s.dataset.u], m = meas(+s.value); w.measId = +s.value; if (m) m.xoRange = wayRange(w, m); res = null; save(); render(); A.redraw(); } });
    $('xoDemo').onclick = demo;
    const cb = $('xoCtl'); if (cb) cb.onclick = controlSweep;
  }
  let lvl = null;
  // ---------------- Importar a resposta de uma via (REW / OSM / .frd, com fase) ----------------
  function importWay(i) {
    const w = xo.ways[i], inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.txt,.csv,.frd,.dat,text/plain';
    inp.onchange = async () => {
      const file = inp.files[0]; if (!file) return;
      try {
        const r = D.importCx(D.parseCxTable(await file.text()), G);
        const hasProt = w.prot.type !== 'none' && +w.prot.fc > 0;
        const prot = hasProt && confirm(`Via "${w.name}": o arquivo foi medido COM o filtro de proteção ${PROT[w.prot.type]} em ${w.prot.fc} Hz ligado no processador?\n\nOK = sim, foi medido com esse filtro (o app desconta o filtro da resposta)\nCancelar = não, foi medido sem filtro nenhum`) ? { ...w.prot } : { type: 'none', fc: 0 };
        const m = { name: `${w.name} · ${file.name.replace(/\.[^.]+$/, '')}`, db: r.db, source: 'file-cx', fs: 48000, delayMs: r.delayMs, session: 'arquivo',
          cx: { re: r.re, im: r.im, pk: r.delayMs / 1000 * 48000 }, band: r.band, importWarn: r.warn, xoWay: i, prot, dComp: 0, lvlOff: 0 };
        xo.importOk = false; // cada arquivo novo exige confirmar de novo referência de tempo e escala
        m.xoRange = wayRange(w, m); A.addMeasurement(m); w.measId = m.id; res = null; save(); render(); A.redraw();
        A.toast(r.warn.length ? '⚠ Importada com avisos: veja abaixo da via.' : `Importada: ${A.fmtHz(r.band[0])}–${A.fmtHz(r.band[1])} Hz, com fase.`);
      } catch (e) { A.toast('Não deu para importar: ' + e.message); }
    };
    inp.click();
  }
  async function levelWay(i) {
    const w = xo.ways[i];
    if (!A.audio) { A.toast('Ative o áudio no passo 1 (Equipamento) primeiro.'); return; }
    if (busy) return;
    const prot = w.prot.type !== 'none' && +w.prot.fc > 0 ? `${PROT[w.prot.type]} em ${w.prot.fc} Hz` : 'nenhum';
    if (!confirm(`Checar níveis da via "${w.name}"\n\nToca 1,5 s de sweep de ${w.f1} Hz a ${A.fmtHz(KINDS[w.kind].f2)} Hz.\n• Só esta via sem mute.\n• Proteção no DSP: ${prot}.\n\nContinuar?`)) return;
    if (w.kind === 'tweeter' && prot === 'nenhum' && w.f1 < 1500 && !confirm('ATENÇÃO: agudo sem filtro de proteção. Continuar mesmo assim?')) return;
    busy = true;
    try { lvl = { i, r: await A.checkLevels({ f1: +w.f1 || 15, f2: KINDS[w.kind].f2, out: w.out, label: w.name }) }; }
    catch (e) { A.toast('Checar níveis: ' + e.message); }
    busy = false; renderMeasure();
  }
  // A14: sweep de controle — mede de novo a primeira via medida no app, depois de todas as outras, e compara o tempo de chegada.
  // Se a latência da placa mudou no meio da série (falha de buffer, troca de dispositivo), os delays calculados não valem.
  const CTL_TOL_MS = 0.05;
  // vias medidas por sweep NESTE app (a demonstração simulada não tem placa de áudio para conferir)
  const appWays = () => xo.ways.map((w, i) => ({ w, i, m: meas(w.measId) })).filter(x => x.m && x.m.source !== 'file-cx' && x.m.cx && !/^demo/i.test(String(x.m.session || '')));
  const controlState = () => {
    const list = appWays(); if (list.length < 2) return { needed: false };
    const c = xo.control, ids = list.map(x => x.m.id).join(',');
    if (!c || c.ids !== ids) return { needed: true, done: false };
    return { needed: true, done: true, ok: Math.abs(c.dtMs) <= CTL_TOL_MS, c };
  };
  function controlHtml() {
    const s = controlState(); if (!s.needed) return '';
    if (!s.done) return `<div class="fd warn full"><b>⏱ Sweep de controle (recomendado antes de calcular)</b><small>Mede de novo a primeira via, sem mexer em nada, e confere se a latência da placa ficou igual durante toda a série. Uma falha de buffer pode deslocar o tempo sem aviso, e aí os delays entre as vias ficam errados.</small><button id="xoCtl" class="full">⏱ Medir sweep de controle</button></div>`;
    return `<div class="fd ${s.ok ? 'info' : 'warn'} full"><b>${s.ok ? '✓ Controle de tempo: latência estável' : '✖ Controle de tempo: a latência MUDOU'}</b><small>${s.c.name}: chegada ${s.c.dtMs >= 0 ? '+' : ''}${s.c.dtMs.toFixed(3).replace('.', ',')} ms em relação à primeira medição (tolerância ±0,05 ms ≈ 1,7 cm).
      ${s.ok ? '' : ' Os delays entre as vias não são confiáveis: meça todas as vias de novo, em sequência, sem desativar o áudio. Se repetir, aumente o buffer da placa ou use referência por cabo (loopback).'}</small><button id="xoCtl" class="full">⏱ Repetir sweep de controle</button></div>`;
  }
  async function controlSweep() {
    const list = appWays(); if (list.length < 2) return;
    const first = list.slice().sort((p, q) => p.m.id - q.m.id)[0], w = first.w, m0 = first.m;
    if (!A.audio) { A.toast('Ative o áudio no passo 1 (Equipamento) primeiro.'); return; }
    if (m0.session !== sessionId) { A.toast('As vias são de outra sessão de áudio: meça todas de novo antes do controle.'); return; }
    const p0 = m0.prot || w.prot, prot = p0.type !== 'none' && +p0.fc > 0 ? `${PROT[p0.type]} em ${p0.fc} Hz` : 'nenhum';
    if (!confirm(`Sweep de controle — via "${w.name}"\n\n• Deixe tudo como na medição dessa via: microfone, volume, ganhos e proteção (${prot}).\n• Toque SOMENTE esta via.\n\nMedir agora?`)) return;
    if (busy) return; busy = true;
    try {
      const rec = await A.recordSweeps({ f1: +w.f1 || 15, f2: KINDS[w.kind].f2, out: w.out, label: 'controle ' + w.name });
      const m1 = A.processSweep({ ...rec, name: 'controle' });
      const band = m0.band || [+w.f1 || 20, KINDS[w.kind].f2], lo = Math.max(band[0] * 2, effLimits(w)[0]), hi = Math.min(band[1] / 2, effLimits(w)[1]);
      const dt = D.timeShift({ ...m0.cx, fs: m0.fs }, { ...m1.cx, fs: m1.fs }, lo, hi, G);
      xo.control = { ids: list.map(x => x.m.id).join(','), dtMs: dt, name: w.name, t: Date.now() }; res = null; save();
      A.setStatus(`Sweep de controle: ${dt >= 0 ? '+' : ''}${dt.toFixed(3)} ms ${Math.abs(dt) <= CTL_TOL_MS ? '(estável)' : '(MUDOU)'}`);
    } catch (e) { A.toast('Erro: ' + e.message); console.error(e); } finally { busy = false; }
    render(); A.redraw();
  }
  async function measureWay(i) {
    const w = xo.ways[i], a = A.audio;
    if (!a) { A.toast('Ative o áudio no passo 1 (Equipamento) primeiro.'); return; }
    if (busy) return;
    const prot = w.prot.type !== 'none' && +w.prot.fc > 0 ? `${PROT[w.prot.type]} em ${w.prot.fc} Hz` : 'nenhum';
    const others = xo.ways.filter((_, k) => k !== i).map(x => x.name).join(', ');
    if (!confirm(`Medir a via "${w.name}"\n\n• Toque SOMENTE esta via (mute/desligue: ${others}).\n• Filtro de proteção ativo no DSP: ${prot}.\n• Sweep de ${w.f1} Hz a ${A.fmtHz(KINDS[w.kind].f2)} Hz.\n• Microfone na mesma posição das outras vias.\n\nContinuar?`)) return;
    if (w.kind === 'tweeter' && prot === 'nenhum' && w.f1 < 1500 && !confirm('ATENÇÃO: agudo sem filtro de proteção e sweep começando abaixo de 1,5 kHz pode danificar o tweeter. Medir mesmo assim?')) return;
    busy = true;
    try {
      const rec = await A.recordSweeps({ f1: +w.f1 || 15, f2: KINDS[w.kind].f2, out: w.out, label: w.name });
      const m = A.processSweep({ ...rec, name: `Via ${w.name}` });
      m.session = sessionId; m.xoWay = i; m.xoRange = wayRange(w, m); m.prot = { ...w.prot }; // filtro ativo durante ESTA medição
      A.addMeasurement(m); w.measId = m.id; res = null; save();
      const q = A.quality(m);
      A.setStatus(`Via ${w.name} medida · índice de qualidade ${q.score}/100` + (q.score < 50 ? ' — refaça a medição antes de calcular' : ''));
    } catch (e) { A.toast('Erro: ' + e.message); console.error(e); }
    busy = false; render(); A.redraw();
  }

  // ---------------- Cálculo ----------------
  function buildWays() {
    const out = [], problems = [];
    xo.ways.forEach((w, i) => {
      const m = meas(w.measId);
      if (!m || !m.cx) { problems.push(`Via ${w.name}: sem medição com fase (meça pelo app com sweep ou importe um arquivo com fase).`); return; }
      let cx = { re: Float64Array.from(m.cx.re), im: Float64Array.from(m.cx.im) };
      const corr = A.measDb(m); // aplica a calibração do microfone na magnitude
      for (let k = 0; k < G.length; k++) { const g = Math.pow(10, (corr[k] - m.db[k]) / 20); cx.re[k] *= g; cx.im[k] *= g; }
      let pk = m.cx.pk;
      if (m.source === 'file-cx') { // arquivo: soma a compensação de delay que o analisador aplicou e o ajuste de nível informado
        pk += (+m.dComp || 0) / 1000 * m.fs; const g = Math.pow(10, (+m.lvlOff || 0) / 20); for (let k = 0; k < G.length; k++) { cx.re[k] *= g; cx.im[k] *= g; } }
      const pr = m.prot || w.prot; // o filtro que estava ligado quando a medição foi feita
      if (pr.type !== 'none' && +pr.fc > 0) cx = D.deembed(cx, pr.type, +pr.fc, m.fs, G);
      const [lo, hi] = effLimits(w), qa = A.quality(m);
      if (m.source !== 'file-cx' && qa.score < 50) problems.push(`Via ${w.name}: medição com índice de qualidade ${qa.score}/100.`);
      out.push({ name: w.name, kind: w.kind, re: cx.re, im: cx.im, pk, fs: m.fs, imported: m.source === 'file-cx', safeLo: lo, safeHi: hi, q: m.q ? { thdR: m.q.thdR, snr: m.q.snr } : null, refl: m.q && m.q.reflections ? m.q.reflections : null, weight: qa.weight, session: m.session, band: m.band });
    });
    const sessions = new Set(out.map(w => w.session));
    if (out.length === xo.ways.length && sessions.size > 1) problems.push('As vias foram medidas em sessões de áudio diferentes (o áudio foi desativado/reativado ou o dispositivo mudou). A latência pode ter mudado: os delays calculados podem estar errados. Refaça as medições de todas as vias em sequência.');
    const fss = new Set(out.map(w => w.fs)); if (fss.size > 1) problems.push('As vias foram medidas com taxas de amostragem diferentes.');
    // sem referência de tempo comum comprovada, o delay e a polaridade não podem ser calculados: recusa
    const refuse = [];
    if (out.length === xo.ways.length && sessions.size > 1) refuse.push(out.some(w => w.imported) && out.some(w => !w.imported)
      ? 'Há vias importadas e vias medidas aqui: elas não têm a mesma referência de tempo. Use só uma das origens.'
      : 'As vias foram medidas em sessões de áudio diferentes: a latência da placa pode ter mudado entre elas. Meça todas de novo, em sequência, sem desativar o áudio.');
    const ctl = controlState();
    if (ctl.needed && ctl.done && !ctl.ok) refuse.push(`O sweep de controle mostrou que a latência da placa mudou ${ctl.c.dtMs.toFixed(3).replace('.', ',')} ms durante a série. Meça todas as vias de novo, em sequência.`);
    else if (ctl.needed && !ctl.done) problems.push('Sem sweep de controle: não foi conferido se a latência da placa ficou estável durante as medições das vias (botão do sweep de controle, no passo 2).');
    if (out.some(w => w.imported) && !xo.importOk) refuse.push('Vias importadas: confirme (caixa abaixo das vias) que todos os arquivos usam a mesma referência de tempo e a mesma escala de nível, e informe a compensação de delay usada no analisador.');
    return { ways: out, problems: problems.filter(p => !/sessões de áudio diferentes/.test(p)), refuse };
  }
  async function calculate() {
    if (proc() && proc().roomOnly) { A.toast(`O ${proc().name} não tem crossover. Escolha outro processador em "Processador" ou use o modo Sala / EQ.`); return; }
    const { ways, problems, refuse } = buildWays();
    if (ways.length < xo.ways.length) { A.toast(problems[0]); return; }
    if (refuse.length) { alert('Não dá para calcular delay e polaridade sem uma referência de tempo comum:\n\n' + refuse.map(p => '• ' + p).join('\n')); return; }
    const blocking = problems.filter(p => /taxas/.test(p));
    if (problems.length && !confirm('Atenção:\n\n' + problems.map(p => '• ' + p).join('\n') + '\n\nCalcular mesmo assim?')) return;
    A.setStatus('Calculando cortes, ganhos, delays e polaridade…'); $('xoCalcBtn').disabled = true; await A.sleep(30);
    const t0 = performance.now();
    try {
      res = D.designCrossover(ways, {
        target: xo.xoTarget === 'room' ? D.targetShape(A.targetOpts(), G) : new Float64Array(G.length), slopes: (xo.slopes === 'auto' ? ['LR24', 'LR48', 'BW24', 'LR12'] : [xo.slopes]).filter(t => !proc() || proc().slopes.includes(t)),
        delayRange: xo.delayRange, asym: xo.asym !== false, allowInvert: xo.allowInvert, peqMax: xo.peqMax, maxBoost: xo.maxBoost, eqFs: proc() ? proc().fs : ways[0].fs, fixed: xo.fixed, limits: proc(),
      }, G);
      const P = proc(); if (P) res.ways.forEach(w => { if (w.delayMs > P.delayMax + 1e-6) problems.push(`Via ${w.name}: delay de ${w.delayMs.toFixed(2)} ms passa do limite de ${P.delayMax} ms do ${P.name}. Aproxime fisicamente as caixas e meça de novo.`); });
      res.ways.forEach((w, k) => { const kind = xo.ways[k].kind; if ((kind === 'tweeter' || kind === 'mid') && w.hp && genericSafe(k)) { w.provisional = true; problems.push(provisionalText(k)); } });
      res.reflWarn = reflectionWarnings(ways); problems.push(...res.reflWarn.map(r => r.text));
      res.problems = problems; res.blocking = blocking.length > 0; res.colors = WAY_COLORS;
      A.setStatus(`Crossover calculado em ${((performance.now() - t0) / 1000).toFixed(1)} s · planura prevista ±${res.flatness.toFixed(1)} dB`);
    } catch (e) { A.toast('Erro no cálculo: ' + e.message); console.error(e); }
    $('xoCalcBtn').disabled = false; render(); A.redraw();
  }

  // ---------------- Verificação ----------------
  async function verify() {
    if (!res) { A.toast('Calcule o crossover primeiro.'); return; }
    if (!A.audio) { A.toast('Ative o áudio no passo 1 (Equipamento).'); return; }
    if (!confirm('Verificação final\n\nDigite no DSP os cortes, ganhos, delays, polaridades e EQs calculados, ligue TODAS as vias e mantenha o microfone na mesma posição.\n\nMedir o sistema completo agora?')) return;
    if (busy) return; busy = true;
    try {
    const rec = await A.recordSweeps({ f1: 15, f2: 22000, out: 'lr', label: 'sistema completo' });
    const m = A.processSweep({ ...rec, name: 'Sistema completo (verificação)' }); m.session = sessionId;
    A.addMeasurement(m); xo.verifyId = m.id; save(); render(); A.redraw();
    } catch (e) { A.toast('Erro: ' + e.message); console.error(e); } finally { busy = false; }
  }
  function verifyReport() {
    const m = meas(xo.verifyId); if (!m || !res) return null;
    const v = D.smooth(A.measDb(m), 6, G), p = D.smooth(D.cxDb(res.sum.re, res.sum.im), 6, G);
    const idx = f => G.findIndex(g => g >= f), lo = idx(Math.max(60, res.usable[0].lo)), hi = idx(Math.min(16000, res.usable[res.usable.length - 1].hi));
    const diffs = []; for (let i = lo; i <= hi; i++) diffs.push(v[i] - p[i]);
    const off = D.median(diffs); let s = 0, worst = 0, wf = 0;
    for (let i = lo; i <= hi; i++) { const d = v[i] - p[i] - off; s += d * d; if (Math.abs(d) > Math.abs(worst)) { worst = d; wf = G[i]; } }
    const rmsd = Math.sqrt(s / (hi - lo + 1));
    const near = res.pairs.find(pp => Math.abs(Math.log2(wf / pp.fc)) < 0.6);
    return { rms: rmsd, worst, wf, offset: off, near, m, v: v.map(x => x - off) };
  }

  // ---------------- Render (resultados / rodapé) ----------------
  const nm = t => t ? t.replace('LR', 'LR ').replace('BW', 'BW ') + ' dB/oit' : '';
  function renderCalc() {
    const P = $('xoCalc');
    let h = `<button id="xoCalcBtn" class="pri full">${A.ic('tune')}Calcular cortes, ganhos, delays e fase</button>`;
    if (res) {
      h += `<div class="hint full">Planura prevista da soma: <b>±${res.flatness.toFixed(1)} dB</b> (RMS) em relação ao alvo.</div>`;
      res.pairs.forEach((p, k) => {
        const f = xo.fixed[k] || {};
        const cut = p.asym ? `passa-baixas ${Math.round(p.lpFc)} Hz ${nm(p.lpType)} / passa-altas ${Math.round(p.hpFc)} Hz ${nm(p.hpType)} <span style="color:var(--mut)">(cortes diferentes)</span>` : `${Math.round(p.fc)} Hz · ${nm(p.type)}`;
        h += `<div class="fd ${p.gap ? 'warn' : Math.abs(p.phaseDiff) > 30 ? 'warn' : 'info'}"><b>${res.ways[p.a].name} ↔ ${res.ways[p.b].name}: ${cut}</b>
          <small>Fase no corte: ${p.phaseDiff.toFixed(0)}° · soma ${p.sumLoss.toFixed(1)} dB da ideal · picos do impulso: ${res.ways[p.b].name} ${p.arrivalMs >= 0 ? 'depois' : 'antes'} ${Math.abs(p.arrivalMs).toFixed(2)} ms (informativo)
          · região possível ${A.fmtHz(p.range[0])}–${A.fmtHz(p.range[1])} Hz${p.gap ? ' — <b>os falantes não se sobrepõem: buraco na resposta; revise as faixas seguras ou troque um falante</b>' : ''}</small>
          <div class="row" style="margin-top:4px"><label class="row"><input type="checkbox" data-fix="${k}" ${f.fc ? 'checked' : ''}>fixar</label>
          <input data-fc="${k}" type="number" value="${Math.round(f.fc || p.fc)}" style="width:70px"> Hz <select data-ft="${k}">${opt(SLOPES, f.type || p.type).replace(/<option value="auto"[^<]*<\/option>/, '')}</select></div></div>`;
      });
      h += delaysHtml() + originHtml() + costHtml();
      (res.problems || []).forEach(t => h += `<div class="fd warn"><b>⚠ Atenção</b><small>${t}</small></div>`);
    }
    h += `<button id="xoVerify" class="full" ${res ? '' : 'disabled'}>Verificar: medir sistema completo</button>`;
    const vr = verifyReport();
    if (vr) {
      const ok = vr.rms < 1.5 && Math.abs(vr.worst) < 4;
      h += `<div class="fd ${ok ? 'info' : 'warn'}"><b>${ok ? '✓ Ajuste confirmado pela medição' : '⚠ Medição difere da previsão'}</b><small>Desvio RMS ${vr.rms.toFixed(1)} dB · maior diferença ${vr.worst.toFixed(1)} dB em ${A.fmtHz(vr.wf)} Hz.
        ${ok ? '' : vr.near ? `Perto do corte de ${Math.round(vr.near.fc)} Hz: confira delay e polaridade digitados no DSP, a inclinação do filtro e se o microfone não mudou de lugar. Teste: inverta a polaridade do ${res.ways[vr.near.b].name} — deve surgir um vale profundo em ~${Math.round(vr.near.fc)} Hz; se não surgir, o alinhamento não está aplicado.` : 'Confira ganhos e EQ digitados no DSP; mudanças no ambiente ou na posição do microfone também alteram o resultado.'}</small></div>`;
    }
    h += `<div class="row full"><button id="xoExTxt" ${res ? '' : 'disabled'}>${proc() ? 'Folha ' + proc().name : 'Relatório .txt'}</button><button id="xoExCam" ${res ? '' : 'disabled'} ${proc() ? 'hidden' : ''}>CamillaDSP</button><button id="xoCopy" ${res ? '' : 'disabled'}>Copiar</button></div>`;
    P.innerHTML = h;
    $('xoCalcBtn').onclick = calculate; $('xoVerify').onclick = verify;
    const meta = () => `${ENV[xo.env].label} · lado ${xo.side} · ${xo.nWays} vias · ${new Date().toLocaleString('pt-BR')}`;
    const sheet = () => { const warn = res.ways.map((w, k) => w.provisional ? '⚠ ' + provisionalText(k) : null).filter(Boolean); return (warn.length ? ['ATENÇÃO — LEIA ANTES DE PROGRAMAR', ...warn, '', ''].join('\n') : '') + (isPA2() ? D.exportPA2Xover(res, meta()) : proc() ? D.exportProcXover(res, proc(), meta()) : D.exportXoverText(res, meta())); };
    if (res) {
      $('xoExTxt').onclick = () => A.download(`crossover_${xo.side}.txt`, sheet());
      $('xoExCam').onclick = () => A.download(`crossover_${xo.side}.yml`, D.exportXoverCamilla(res));
      $('xoCopy').onclick = async () => { await navigator.clipboard.writeText(sheet()); A.toast('Relatório copiado.'); };
    }
    P.querySelectorAll('[data-fix]').forEach(cb => cb.onchange = () => {
      const k = +cb.dataset.fix;
      xo.fixed[k] = cb.checked ? { fc: +P.querySelector(`[data-fc="${k}"]`).value, type: P.querySelector(`[data-ft="${k}"]`).value } : null;
      save(); calculate();
    });
    P.querySelectorAll('[data-fc],[data-ft]').forEach(e => e.onchange = () => {
      const k = +(e.dataset.fc ?? e.dataset.ft); xo.fixed[k] = { fc: +P.querySelector(`[data-fc="${k}"]`).value, type: P.querySelector(`[data-ft="${k}"]`).value }; save(); calculate();
    });
  }
  // faixa segura ainda é o valor genérico do tipo de falante (o usuário não informou o modelo / limites)?
  function genericSafe(k) { const w = xo.ways[k], defs = makeWays(xo.nWays, xo.layout), d = defs[k] && defs[k].kind === w.kind ? defs[k] : makeWay(w.kind, xo.nWays);
    return +w.safeLo === d.safeLo && +w.safeHi === d.safeHi && !(+w.fsRes > 0) && !(+w.diam > 0); }
  function provisionalText(k) {
    const w = xo.ways[k], r = res.ways[k], cut = r.hp ? Math.round(r.hp.fc) : null, p = w.prot && w.prot.type !== 'none' && +w.prot.fc > 0 ? w.prot : null;
    return `${w.name}: modelo/limites do falante não informados, faixa segura genérica. O passa-altas de ${cut} Hz é PROVISÓRIO. `
      + (p ? (cut < +p.fc ? `Ele fica ABAIXO da proteção atual (${p.fc} Hz): mantenha a proteção atual até confirmar o limite do fabricante.` : `Ele está acima da proteção atual (${p.fc} Hz).`) : 'Não programe um passa-altas mais baixo do que o que já protege esse falante hoje (preset da caixa).')
      + ' Informe o modelo ou a faixa recomendada pelo fabricante no questionário para tirar este aviso.';
  }
  // A12: reflexão forte que cai DENTRO da janela usada na frequência de corte (a resposta nessa região mistura som direto e sala)
  function reflectionWarnings(ways) {
    const out = [];
    res.pairs.forEach(p => {
      const winMs = D.fdwLength(p.fc) * 1000;
      for (const k of [p.a, p.b]) {
        const w = ways[k];
        if (w.imported) { out.push({ k, fc: p.fc, text: `Corte de ${Math.round(p.fc)} Hz · ${w.name}: arquivo importado, não dá para checar reflexões dentro da janela de ${winMs.toFixed(1)} ms. Confira no analisador de origem.`, unknown: true }); continue; }
        const r = (w.refl || []).filter(x => x.db > -10 && x.ms < winMs).sort((x, y) => y.db - x.db)[0];
        if (r) out.push({ k, fc: p.fc, text: `Corte de ${Math.round(p.fc)} Hz · ${w.name}: reflexão de ${r.db.toFixed(0)} dB a ${r.ms.toFixed(1).replace('.', ',')} ms (≈ ${(r.ms * 34.3).toFixed(0)} cm a mais de caminho) cai dentro da janela de ${winMs.toFixed(1).replace('.', ',')} ms usada nessa frequência. Perto do corte, magnitude e fase misturam som direto e sala, e o delay e a polaridade podem sair errados. Afaste o microfone de chão, mesa e parede, ou meça todas as vias mais perto da caixa (mesma posição para todas), e meça de novo.` });
      }
    });
    return out;
  }
  // A13: função de custo usada, com os pesos e o valor de cada termo na solução escolhida
  function costHtml() {
    const c = res.cost; if (!c) return '';
    const f = v => v.toFixed(2), W = c.pesos;
    const rows = res.pairs.map(p => { const t = p.cost.termos, q = p.cost.penalidades;
      return `<tr><td style="text-align:left">${res.ways[p.a].name} ↔ ${res.ways[p.b].name}</td><td>${f(t.alvo)}</td><td>${f(t.coer)}</td><td>${f(t.desempate)}</td><td>${f(q.centro + q.buraco + q.inclinacao + q.assimetria)}</td><td><b>${f(p.cost.total)}</b></td></tr>`; }).join('');
    const g = c.global, a = c.assimetria || {};
    return `<details class="full"><summary class="hint">Função de custo: pesos e valor de cada termo</summary><div class="fd info"><small>
      <b>Por par</b> (faixa de fc/3 a 3·fc): custo = ${W.alvo}·E<sub>alvo</sub> + ${W.coer}·E<sub>coerência</sub> + ${W.desempate}·|Δ atraso de grupo| + penalidades.
      E<sub>alvo</sub> = desvio RMS da soma em relação ao alvo (dB). E<sub>coerência</sub> = perda RMS da soma em relação à soma das magnitudes, ponderada em torno do corte (dB). O desempate está em ms (peso em dB/ms).
      Penalidades: corte longe do centro da região possível (${W.centro}), buraco entre as vias (${W.buraco}), inclinação diferente de LR24, cortes assimétricos (${W.assim} por terço de oitava de afastamento).
      <table style="width:auto;margin:4px 0"><thead><tr><th style="text-align:left">Par</th><th>E alvo</th><th>E coer.</th><th>Δ GD (ms)</th><th>Penal.</th><th>Total</th></tr></thead><tbody>${rows}</tbody></table>
      <b>Global</b> (soma de todas as vias, faixa útil inteira): ${W.alvo}·E<sub>alvo</sub> + ${W.coer}·E<sub>coerência</sub> = ${f(g.antes)} antes do refino conjunto dos delays → ${f(g.depois)} depois${g.mudou ? ` (delays ajustados em ${g.deltaMs.map(v => v.toFixed(3)).join(' / ')} ms)` : ' (o refino não mudou os delays)'}. Termos finais, após o arredondamento: E<sub>alvo</sub> ${f(g.termos.alvo)} dB · E<sub>coerência</sub> ${f(g.termos.coer)} dB.<br>
      ${a.testada ? `Cortes iguais × cortes independentes: custo global ${f(a.simetrico)} × ${f(a.assimetrico)} → ${a.usouAssimetrico ? '<b>usou cortes diferentes</b>' : 'ficou com cortes iguais'} (a troca exige ganho ≥ 0,02).<br>` : ''}
      Reforço máximo do EQ por via (headroom a reservar): ${c.headroomDb.map((v, k) => `${res.ways[k].name} ${v.toFixed(1)} dB`).join(' · ')} · filtros de EQ no total: ${c.nFiltros}.<br>
      <b>Não entra no custo</b>: variação entre posições (o cálculo usa um ponto só; confira com Verificar em mais posições). Os pesos foram calibrados nos casos sintéticos de testes/verificar.js, não em medições reais.
    </small></div></details>`;
  }
  function originHtml() {
    const src = xo.ways.map(w => { const m = meas(w.measId); return m && m.source === 'file-cx' ? 'arquivo importado' : 'medida aqui'; });
    const defs = makeWays(xo.nWays, xo.layout), safe = xo.ways.map((w, k) => { const d = defs[k] && defs[k].kind === w.kind ? defs[k] : makeWay(w.kind, xo.nWays), [lo, hi] = effLimits(w);
      return `${w.name} ${A.fmtHz(lo)}–${A.fmtHz(hi)} Hz (${genericSafe(k) ? '<b>valor genérico do tipo de falante</b>' : 'informada por você'})`; });
    return `<details class="full"><summary class="hint">De onde vêm esses números · o que este cálculo otimiza e o que não avalia</summary><div class="fd info"><small>
      <b>Objetivo deste modo</b>: integrar as vias de UMA caixa (ou sub + caixa alimentados pelo mesmo sinal) NO PONTO do microfone: soma das vias perto do alvo ${xo.xoTarget === 'room' ? '(curva-alvo da aba Sala)' : '(plano)'} e fases iguais na faixa de sobreposição. O EQ por via só faz correções largas nos graves (Q ≤ 2 abaixo de 300 Hz); modos da sala ficam para o EQ de sala.<br>
      <b>Não avalia</b>: outras posições da plateia (a soma muda fora do ponto medido), cobertura e diretividade, potência e distorção em volume alto, sub em outro lugar da sala, caixas de reforço (fills e delays). Para esses casos, meça em mais pontos e confira com o botão Verificar.<br>
      <b>Calculado a partir das respostas medidas</b> (${xo.ways.map((w, k) => `${w.name}: ${src[k]}`).join(' · ')}): cortes, inclinação, ganhos, delays, polaridade, PEQ e a soma prevista.
      O app aplica matematicamente cada filtro à resposta (magnitude e fase) de cada via, soma as vias e procura os valores que deixam a soma mais perto do alvo. Nenhum valor é tirado de tabela.<br>
      <b>Filtro de proteção descontado de cada medição</b> (tem que ser o que estava ligado de verdade, senão o cálculo erra): ${xo.ways.map(w => { const m = meas(w.measId), p = m && (m.prot || w.prot); return `${w.name}: ${p && p.type !== 'none' && +p.fc > 0 ? `${PROT[p.type]} ${p.fc} Hz` : 'nenhum'}`; }).join(' · ')}.<br>
      <b>Premissas que não vêm da medição</b>: faixa segura de cada falante (${safe.join(' · ')}), que limita onde o corte pode ficar; a curva-alvo; ${isPA2() ? 'os limites do PA2 (manual: delay até 10 ms em passos de 0,02 ms, 8 PEQ por saída, ±12 dB)' : 'os limites do processador escolhido'}.<br>
      <b>Validade</b>: a previsão vale para a posição do microfone usada nas medições. Ela não sabe da potência que cada falante aguenta. Depois de programar o processador, meça de novo com todas as vias ligadas (botão <b>Verificar</b>) para confirmar.</small></div></details>`;
  }
  function delaysHtml() {
    const need = res.ways.some(w => w.delayMs > 0.005);
    let h = `<div class="fd ${need ? 'warn' : 'info'} full"><b>${need ? '⏱ Atrasos a aplicar em cada via' : '✓ Nenhum atraso necessário'}</b><small>`;
    h += res.ways.map((w, k) => {
      const b = bandName(k), d = w.delayMs;
      let line = `<span style="color:${A.ink(WAY_COLORS[k])}">■</span> <b>${w.name}</b>: ` + (d > 0.005 ? `atrasar <b>${fmtMs(d)} ms</b> (${(d * 34.3).toFixed(1).replace('.', ',')} cm)` : '<b>0 ms</b> (referência)');
      if (b) line += isPA2() ? ` → no PA2: <b>${b} DELAY ${d > 0.005 ? `ON · LENGTH ${fmtMs(d)} ms` : 'OFF (0 ms)'}</b>` : ` → no ${proc().name}: <b>${b}</b>, delay <b>${fmtMs(d)} ms</b>`;
      if (w.pol < 0) line += ` · <b style="color:var(--warn)">polaridade INVERTIDA</b>`;
      return line;
    }).join('<br>');
    h += '<br>Como foi calculado: o app procura o delay e a polaridade que deixam as fases das duas vias iguais em toda a faixa em que elas se sobrepõem (de 1/3 a 3× o corte), usando a resposta medida de cada via com os filtros aplicados. Não usa o pico do impulso. Clique no gráfico de baixo para ver os impulsos.</small></div>';
    return h;
  }
  function renderFooter() {
    const P = $('xoFooter');
    const c = (v, d) => v.toFixed(d).replace('.', ',');
    if (!res) { P.innerHTML = `<div class="eqbar"><b>Ajuste das vias</b><span class="count">Responda o questionário, meça cada via e clique em <b>Calcular</b>.</span></div>`; return; }
    const dmax = Math.max(...res.ways.map(w => w.delayMs)), inv = res.ways.filter(w => w.pol < 0).length, vr = verifyReport();
    let h = `<div class="ftop"><div class="kpis" role="group" aria-label="Resultado do crossover">
      <div class="kpi-t main"><span class="lab">Planura prevista da soma (RMS)</span><span class="val">±${c(res.flatness, 1)} <small>dB</small>${vr ? ` <span class="delta ${vr.rms < 1.5 && Math.abs(vr.worst) < 4 ? 'good' : 'bad'}" title="Desvio RMS entre a soma medida e a prevista">medição difere ${c(vr.rms, 1)} dB</span>` : ''}</span><span class="sub">${xo.nWays} vias · lado ${xo.side}</span></div>
      <div class="kpi-t"><span class="lab">Maior delay</span><span class="val">${c(dmax, 2)} <small>ms</small></span><span class="sub">${c(dmax * 34.3, 1)} cm (ms × 34,3)</span></div>
      <div class="kpi-t"><span class="lab">Polaridade</span><span class="val txt" style="${inv ? 'color:var(--warn)' : ''}">${inv ? `${inv} via${inv > 1 ? 's' : ''} invertida${inv > 1 ? 's' : ''}` : 'todas normais'}</span><span class="sub">confira no processador</span></div>
      <div class="kpi-t"><span class="lab">Avisos</span><span class="val">${(res.problems || []).length}</span><span class="sub">${(res.problems || []).length ? 'veja no passo 3' : 'nenhum'}</span></div>
    </div><div class="eqbar"><b>Ajuste das vias</b></div></div>
      <table><thead><tr><th></th><th style="text-align:left">Via</th><th>Passa-altas</th><th>Passa-baixas</th><th>Ganho</th><th>Delay</th><th>Distância</th><th>Polaridade</th><th style="text-align:left">EQ paramétrico</th></tr></thead><tbody>`;
    res.ways.forEach((w, k) => {
      h += `<tr><td><i class="sw" style="display:inline-block;width:10px;height:10px;border-radius:2px;background:${A.ink(WAY_COLORS[k])}"></i></td><td style="text-align:left"><b>${w.name}</b></td>
        <td>${w.hp ? `${Math.round(w.hp.fc)} Hz ${w.hp.type}${w.provisional ? ' <b style="color:var(--warn)" title="Faixa segura genérica: confirme o limite do fabricante">⚠ provisório</b>' : ''}` : '—'}</td><td>${w.lp ? `${Math.round(w.lp.fc)} Hz ${w.lp.type}` : '—'}</td>
        <td>${w.gain.toFixed(1)} dB</td><td><b>${w.delayMs.toFixed(2)} ms</b></td><td>${(w.delayMs * 34.3).toFixed(1)} cm</td>
        <td>${w.pol < 0 ? '<b style="color:var(--warn)">invertida</b>' : 'normal'}</td>
        <td style="text-align:left;font-size:12px">${w.peq.length ? w.peq.map(f => `${f.type} ${A.fmtHz(f.fc)} ${f.gain > 0 ? '+' : ''}${f.gain.toFixed(1)} Q${f.q.toFixed(1)}`).join(' · ') : '—'}</td></tr>`;
    });
    P.innerHTML = h + '</tbody></table>';
  }
  function render() { renderMeasure(); renderCalc(); renderFooter(); }

  // ---------------- Gráficos ----------------
  function wayDb(k) { // resposta medida (calibrada e sem a proteção), para exibição
    const w = xo.ways[k], m = meas(w.measId); if (!m || !m.cx) return null;
    let cx = { re: m.cx.re, im: m.cx.im };
    if (w.prot.type !== 'none' && +w.prot.fc > 0) cx = D.deembed(cx, w.prot.type, +w.prot.fc, m.fs, G);
    const corr = A.measDb(m);
    return D.smooth(D.cxDb(cx.re, cx.im).map((v, i) => v + corr[i] - m.db[i]), 12, G);
  }
  function drawTop() {
    const { ctx, w, h } = A.setupCanvas($('top'));
    const raws = xo.ways.map((_, k) => wayDb(k));
    let ref = res ? res.Lsys : null;
    if (ref === null) { const v = raws.filter(Boolean).map(r => D.median(r.slice(G.findIndex(f => f >= 200), G.findIndex(f => f >= 5000)))); ref = v.length ? Math.max(...v) : 0; }
    if (!A.st.yXo || A.st.yXoRef !== ref) { A.st.yXo = [ref - 40, ref + 15]; A.st.yXoRef = ref; }
    const [y0, y1] = A.st.yXo, { X, Y } = A.freqAxes(ctx, w, h, y0, y1, 5);
    const shape = D.targetShape(A.targetOpts(), G);
    A.curve(ctx, X, Y, shape.map(v => v + ref), A.C.target, 1.3, [6, 4]);
    raws.forEach((r, k) => r && A.curve(ctx, X, Y, r, WAY_COLORS[k] + (res ? '55' : 'ff'), res ? 1 : 1.6, res ? [3, 3] : null));
    if (res) {
      res.procs.forEach((p, k) => A.curve(ctx, X, Y, D.smooth(D.cxDb(p.re, p.im), 12, G), WAY_COLORS[k], 1.8));
      A.curve(ctx, X, Y, D.smooth(D.cxDb(res.sum.re, res.sum.im), 12, G), '#ffffff', 2.4);
      const vr = verifyReport(); if (vr) A.curve(ctx, X, Y, vr.v, '#4cc38a', 2);
      ctx.font = '11px ' + FONT;
      res.pairs.forEach(p => { ctx.strokeStyle = '#ffffff55'; ctx.setLineDash([2, 4]); ctx.beginPath(); ctx.moveTo(X(p.fc), 10); ctx.lineTo(X(p.fc), h - 22); ctx.stroke(); ctx.setLineDash([]); ctx.fillStyle = '#e6e9ef'; ctx.textAlign = 'center'; ctx.fillText(`${A.fmtHz(p.fc)} Hz`, X(p.fc), h - 40); });
    }
    // legenda
    const items = xo.ways.map((wy, k) => [wy.name, WAY_COLORS[k]]).concat([['Alvo', A.C.target]], res ? [['Soma prevista', '#fff']] : [], verifyReport() ? [['Soma medida', '#4cc38a']] : []);
    ctx.font = '12px ' + FONT; ctx.textAlign = 'left'; let x = w - 14 - items.reduce((s, [t]) => s + ctx.measureText(t).width + 26, 0);
    items.forEach(([t, c]) => { ctx.fillStyle = c; ctx.fillRect(x, 14, 14, 3); ctx.fillStyle = '#e6e9ef'; ctx.fillText(t, x + 18, 19); x += ctx.measureText(t).width + 26; });
    if (!raws.some(Boolean)) { ctx.fillStyle = A.C.axis; ctx.textAlign = 'center'; ctx.fillText('Meça cada via (passo 2) ou use a simulação de demonstração.', w / 2, h / 2); }
  }
  let lowerView = 'phase';
  $('bottom').addEventListener('click', () => { if (A.st.mode === 'xover') { lowerView = lowerView === 'phase' ? 'ir' : 'phase'; drawBottom(); } });
  function drawImpulses() {
    const { ctx, w, h } = A.setupCanvas($('bottom')), PAD = A.PAD, ar = arrivals();
    ctx.fillStyle = '#16181d'; ctx.fillRect(0, 0, w, h); ctx.font = '11px ' + FONT; ctx.fillStyle = A.C.axis; ctx.textAlign = 'left';
    const list = ar ? ar.list.filter(x => x.ir) : [];
    if (list.length < 2) { ctx.textAlign = 'center'; ctx.fillText(ar ? 'O impulso só fica guardado enquanto a página está aberta: meça as vias de novo para vê-lo. Os atrasos indicados continuam valendo. (clique para voltar à fase)' : 'Impulso das vias: meça pelo menos 2 vias (clique para voltar à fase).', w / 2, h / 2); return; }
    const del = k => res && res.ways[k] ? res.ways[k].delayMs : null;
    const ends = list.flatMap(x => [x.t, x.t + (del(x.i) || 0)]);
    const t0 = Math.min(...ends) - 0.8, t1 = Math.max(...ends) + 1.6;
    const X = t => PAD.l + (t - t0) / (t1 - t0) * (w - PAD.l - PAD.r), Y = v => h / 2 + 30 - v * (h / 2 - 60);
    const span = t1 - t0, st = [0.1, 0.2, 0.5, 1, 2, 5].find(v => span / v <= 12) || 10;
    ctx.strokeStyle = A.C.grid; ctx.textAlign = 'center';
    for (let t = Math.ceil(t0 / st) * st; t <= t1; t += st) { ctx.beginPath(); ctx.moveTo(X(t), 40); ctx.lineTo(X(t), h - 20); ctx.stroke(); ctx.fillText(+t.toFixed(2) + ' ms', X(t), h - 6); }
    ctx.save(); ctx.beginPath(); ctx.rect(PAD.l, 0, w - PAD.l - PAD.r, h); ctx.clip();
    list.forEach(x => {
      const ir = x.ir, fs = x.m.fs, L = x.m.irLeft; let pk = 0; for (const v of ir) pk = Math.max(pk, Math.abs(v));
      const i0 = Math.max(0, Math.floor(L + (t0 - x.t) * fs / 1000)), i1 = Math.min(ir.length, Math.ceil(L + (t1 - x.t) * fs / 1000));
      ctx.strokeStyle = WAY_COLORS[x.i]; ctx.lineWidth = 1.5; ctx.beginPath();
      for (let i = i0; i < i1; i++) { const px = X(x.t + (i - L) / fs * 1000), py = Y(ir[i] / pk); i === i0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py); }
      ctx.stroke();
    });
    // marcações: chegada medida (linha cheia) e posição depois do delay calculado (tracejada)
    const marks = []; list.forEach(x => { marks.push({ x, t: x.t, lab: `${x.name}: chega em ${fmtMs(x.t)} ms`, dash: false });
      const d = del(x.i); if (d > 0.005) marks.push({ x, t: x.t + d, lab: `${x.name} + ${fmtMs(d)} ms de delay`, dash: true }); });
    marks.sort((a, b) => a.t - b.t).forEach((mk, n) => {
      const px = X(mk.t), y = 46 + n * 13; ctx.strokeStyle = WAY_COLORS[mk.x.i]; ctx.lineWidth = mk.dash ? 1.2 : 2; ctx.setLineDash(mk.dash ? [5, 3] : []);
      ctx.beginPath(); ctx.moveTo(px, y + 2); ctx.lineTo(px, h - 20); ctx.stroke(); ctx.setLineDash([]);
      const tw = ctx.measureText(mk.lab).width + 8, lx = Math.min(w - PAD.r - tw, px + 3);
      ctx.fillStyle = '#16181de6'; ctx.fillRect(lx, y - 10, tw, 13); ctx.fillStyle = WAY_COLORS[mk.x.i]; ctx.textAlign = 'left'; ctx.fillText(mk.lab, lx + 4, y);
    });
    ctx.restore(); ctx.fillStyle = A.C.axis; ctx.textAlign = 'left';
    A.chartTitle(ctx, `Impulso das vias — linha cheia: chegada medida${res ? ' · tracejada: depois do delay calculado' : ''} · picos separados por ${fmtMs(ar.spread)} ms (informativo) · clique para ver a fase`, PAD.l + 4, 18);
    if (!ar.sameSession) { ctx.fillStyle = '#f25f5c'; ctx.fillText('Atenção: vias medidas em sessões diferentes, a comparação de tempo não vale', PAD.l + 4, 32); }
  }
  function drawBottom() {
    if (lowerView === 'ir') return drawImpulses();
    const { ctx, w, h } = A.setupCanvas($('bottom'));
    const { X, Y } = A.freqAxes(ctx, w, h, -180, 180, 90, v => A.menos(v) + '°', '');
    ctx.font = '11px ' + FONT; ctx.fillStyle = A.C.axis; ctx.textAlign = 'left';
    A.chartTitle(ctx, (res ? 'Fase de cada via após o ajuste. Fases sobrepostas no corte = soma coerente.' : 'Fase de cada via (após calcular).') + ' Clique para ver o impulso e os atrasos das vias.', 56, 22);
    if (!res) return;
    const sm = res.procs.map(p => ({ re: D.smooth(Array.from(p.re), 0), im: p.im }));
    res.procs.forEach((p, k) => {
      const mag = D.cxDb(p.re, p.im), mx = Math.max(...mag.filter((_, i) => G[i] > 20 && G[i] < 20000));
      ctx.strokeStyle = WAY_COLORS[k]; ctx.lineWidth = 1.6; ctx.beginPath(); let prev = null;
      for (let i = 0; i < G.length; i++) {
        if (G[i] < 20 || G[i] > 20000 || mag[i] < mx - 24) { prev = null; continue; }
        const ph = Math.atan2(p.im[i], p.re[i]) * 180 / Math.PI, x = X(G[i]), y = Y(ph);
        if (prev === null || Math.abs(ph - prev) > 180) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        prev = ph;
      }
      ctx.stroke();
    });
    void sm;
    res.pairs.forEach(p => { ctx.strokeStyle = '#ffffff55'; ctx.setLineDash([2, 4]); ctx.beginPath(); ctx.moveTo(X(p.fc), 10); ctx.lineTo(X(p.fc), h - 22); ctx.stroke(); ctx.setLineDash([]); });
  }

  // ---------------- Demonstração (simulação física) ----------------
  async function demo() {
    const fs = 48000, { applyBq, fftConv } = A.simulate;
    let seed = 11; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; };
    const gauss = () => { let v = 0; for (let i = 0; i < 6; i++) v += rnd(); return v; };
    const hp = (fc, q) => D.xoSections('HP', 'BW12', fc, fs).map(() => rbj2('HP', fc, q)), lp = (fc, q) => [rbj2('LP', fc, q)];
    function rbj2(kind, fc, q) { const w0 = 2 * Math.PI * fc / fs, c = Math.cos(w0), al = Math.sin(w0) / (2 * q), a0 = 1 + al;
      const b = kind === 'HP' ? [(1 + c) / 2, -(1 + c), (1 + c) / 2] : [(1 - c) / 2, 1 - c, (1 - c) / 2]; return { b0: b[0] / a0, b1: b[1] / a0, b2: b[2] / a0, a1: -2 * c / a0, a2: (1 - al) / a0 }; }
    const pk = (fc, g, q) => D.biquad('PK', fc, g, q, fs);
    const DR = {
      sub: { secs: [...hp(25, 0.7), ...lp(250, 0.7), pk(45, 3, 2)], gain: 2, arr: 4.6 },
      woofer: { secs: [...hp(45, 0.7), ...lp(3000, 0.7), pk(1800, 3, 2), pk(4200, 7, 3)], gain: 0, arr: 3.0 },
      mid: { secs: [...hp(150, 0.8), ...lp(7000, 0.7), pk(900, -2, 2)], gain: 3, arr: 2.85 },
      tweeter: { secs: [...hp(900, 1.2), pk(12000, 2, 2)], gain: 6, arr: 2.70 },
    };
    const demoSession = 'demo-' + Date.now();
    for (let i = 0; i < xo.ways.length; i++) {
      const w = xo.ways[i], d = DR[w.kind]; A.setStatus(`Simulando medição da via ${w.name}…`); await A.sleep(20);
      const T = 1.5, f1 = +w.f1 || 15, f2 = KINDS[w.kind].f2, sw = D.logSweep(fs, T, f1, f2), pre = Math.round(0.35 * fs), len = pre + sw.length + 2 * fs;
      const room = new Float64Array(Math.round(fs * 0.6)), a0 = Math.round(d.arr * fs / 1000);
      room[a0] = 1; room[a0 + Math.round(0.006 * fs)] += 0.4;
      for (let k = a0 + Math.round(0.01 * fs); k < room.length; k++) room[k] += 0.02 * gauss() * Math.exp(-(k - a0) / fs / 0.05);
      const recs = [];
      for (let r = 0; r < 2; r++) {
        const x = new Float64Array(len); x.set(sw, pre);
        let drive = x; if (w.prot.type !== 'none' && +w.prot.fc > 0) for (const c of D.xoSections('HP', w.prot.type, +w.prot.fc, fs)) drive = applyBq(drive, c);
        let sp = drive; for (const c of d.secs) sp = applyBq(sp, c);
        const g = Math.pow(10, d.gain / 20) * 0.07, y = fftConv(sp, room, len); for (let k = 0; k < len; k++) y[k] = y[k] * g + 7e-6 * gauss();
        recs.push({ x, y });
      }
      let pkIn = 0; for (const v of recs[0].y) pkIn = Math.max(pkIn, Math.abs(v));
      const m = A.processSweep({ recs, fs, T, f1, f2, peakIn: 20 * Math.log10(pkIn), name: `Demo · via ${w.name}`, device: 'Microfone de medição (simulado)', processing: false });
      m.session = demoSession; m.xoWay = i; m.xoRange = wayRange(w, m); A.addMeasurement(m); w.measId = m.id;
    }
    save(); render(); await calculate();
  }

  // ---------------- Inicialização ----------------
  window.XO = { drawTop, drawBottom, get result() { return res; }, render: () => { renderSetup(); render(); },
    // projeto: estado do questionário + resultado do cálculo (salvar / abrir / novo)
    getState: () => ({ xo, res }),
    restore: s => { xo = (s && s.xo) || XO_DEFAULT(); res = (s && s.res) || null; lvl = null; save(); renderSetup(); render(); },
    reset: () => { xo = XO_DEFAULT(); res = null; lvl = null; save(); renderSetup(); render(); } };
  fitProc(); renderSetup(); render();
})();
