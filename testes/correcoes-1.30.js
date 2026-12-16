// Testes das quatro correções da versão 1.30.0 (ver AUDITORIA-LITERATURA.md, C1 a C4). Tudo simulado; usa só dsp.js.
// Uso: node testes/correcoes-1.30.js   (sai com erro se algum teste falhar)
const D = require('../dsp.js'), G = D.GRID, N = G.length, FS = 48000, at = f => G.findIndex(g => g >= f);
let bad = 0, sd = 1; const ok = (c, t) => { console.log(`  ${c ? 'ok   ' : 'FALHA'} ${t}`); if (!c) bad++; };
const u = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; }, gauss = () => Math.sqrt(-2 * Math.log(u())) * Math.cos(2 * Math.PI * u());
const dB = (r, i) => 20 * Math.log10(Math.hypot(r, i) + 1e-12), X = D.xoSections;
const crit = { fLo: 20, fHi: 300, minSnr: 30, maxThd: 10, maxRep: 1, cohThr: .7, maxSpatial: 5, reflDb: -10, maxRt: .6, calLoaded: true };
const S = { fs: FS, fLo: 20, fHi: 300, maxFilters: 10, maxBoost: 3, overallBoost: 3, maxCut: -20, flatness: 1, allowNarrow: true, varyQ: true, restrictToCrossings: false, shelfMax: 12 };

console.log('C1) Butterworth confere com a fórmula |H|² = 1/(1+(fc/f)^2n)');
for (const [t, n] of [['BW12', 2], ['BW18', 3], ['BW24', 4]]) { const h = D.sectionsCx(X('HP', t, 100, FS), FS, G); let m = 0; for (let i = at(30); i < at(1000); i++) m = Math.max(m, Math.abs(dB(h.re[i], h.im[i]) + 10 * Math.log10(1 + (100 / G[i]) ** (2 * n)))); ok(m < 0.05, `${t}: erro máximo ${m.toFixed(3)} dB`); }

console.log('C2) sub: reforço abaixo do que ele responde, com e sem passa-altas de proteção');
const mk = secs => D.sectionsCx(secs, FS, G);
for (const fb of [30, 35, 45]) for (const prot of [null, { type: 'BW24', fc: fb * 0.9 }]) {
  const w = [{ name: 'Sub', kind: 'sub', ...mk([...X('HP', 'BW24', fb, FS), ...X('LP', 'BW12', 250, FS)]), pk: 0, fs: FS, safeLo: 20, safeHi: 200, protect: prot }, { name: 'PA', kind: 'woofer', ...mk(X('HP', 'BW12', 60, FS)), pk: 0, fs: FS, safeLo: 60, safeHi: 18000 }];
  const r = D.designCrossover(w, { target: new Float64Array(N), slopes: ['LR24', 'LR48', 'BW24', 'LR12'], delayRange: 5, allowInvert: true, peqMax: 8, maxBoost: 3, eqFs: FS, fixed: [], limits: D.PA2 }), e = D.eqDb(r.ways[0].peq, FS);
  let mx = 0; for (let i = 0; G[i] < fb * 0.7; i++) mx = Math.max(mx, e[i]);
  ok(mx < 1 && (!prot || (r.ways[0].hp && Math.abs(r.ways[0].hp.fc - prot.fc) < 0.5)), `sub até ${fb} Hz, ${prot ? 'HP ' + r.ways[0].hp?.fc + ' Hz' : 'sem HP'}: reforço em ${(fb * .7).toFixed(0)} Hz e abaixo: até +${mx.toFixed(1)} dB; em ${fb} Hz: ${e[at(fb)].toFixed(1)} dB · planura ±${r.flatness.toFixed(2)} · fase no corte ${r.pairs[0].phaseDiff.toFixed(0)}°`);
}

console.log('C2b) EQ de sala: mesmo cuidado');
for (const fb of [35, 45, 60]) { const db = Float64Array.from(G, f => 75 - 10 * Math.log10(1 + (fb / f) ** 8)), t = new Float64Array(N).fill(75), e = D.eqDb(D.autoEQ(db, t, { ...S, boostFrom: D.naturalLow(db, t) }).filters, FS); let mx = 0; for (let i = 0; G[i] < fb * .6; i++) mx = Math.max(mx, e[i]); ok(mx < 1 && e[at(fb)] > .5, `sub até ${fb} Hz: reforço em ${(fb * .6).toFixed(0)} Hz e abaixo até +${mx.toFixed(1)} dB; em ${fb} Hz +${e[at(fb)].toFixed(1)} dB`); }
ok(D.naturalLow(new Float64Array(N).fill(75), new Float64Array(N).fill(75)) === 0, 'sistema que responde até 20 Hz: sem restrição');

console.log('C3) sala viva: gravação simulada pela cadeia completa (sweep de 3 s)');
function measure(RT, noiseDb, T = 3, maxPost = 7) {
  const sw = D.logSweep(FS, T, 15, 22000), full = Math.round(FS * (T + .35 + maxPost)), n = D.nextPow2(full + FS * 8);
  const a = new Float64Array(n), ai = new Float64Array(n), h = new Float64Array(n), hi = new Float64Array(n), pre = Math.round(.35 * FS); a.set(sw, pre); h[480] = 1;
  for (let i = 0; i < Math.min(FS * 8, n - 481); i++) h[480 + i] += gauss() * .03 * Math.pow(10, -3 * (i / FS) / RT);
  D.fft(a, ai); D.fft(h, hi); for (let k = 0; k < n; k++) { const r = a[k] * h[k] - ai[k] * hi[k]; ai[k] = a[k] * hi[k] + ai[k] * h[k]; a[k] = r; } D.fft(a, ai, true);
  let pk = 0; for (let i = 0; i < full; i++) pk = Math.max(pk, Math.abs(a[i])); const y = new Float64Array(full); for (let i = 0; i < full; i++) y[i] = a[i] * .3 / pk + gauss() * Math.pow(10, noiseDb / 20);
  let post = 2; const end = () => Math.round(FS * (T + .35 + post)); while (post < maxPost && D.tailFalling(y.subarray(end() - FS, end()), FS)) post += .5;
  const len = end(), x = new Float64Array(len); x.set(sw, pre);
  const ir = D.deconvolve(y.subarray(0, len), x, FS, 15, 22000), w = D.windowIR(ir, FS), db = D.irToResponse(w.ir, FS);
  const q = D.analyzeSweep({ ir, irs: null, pks: [w.peakIndex], pk: w.peakIndex, fs: FS, T, f1: 15, f2: 22000, winL: 125, winR: 500, peakIn: -10.5, post: post - w.peakIndex / FS });
  return { q, post, as: D.assess({ db, source: 'mic', q }, crit), snr: D.median(Array.from(q.snr).slice(at(20), at(300))) };
}
const show = m => `gravou ${m.post.toFixed(1)} s · SNR ${m.snr.toFixed(0)} dB · T20 ${m.q.rt.filter(b => b.f >= 500 && b.f <= 2000).map(b => b.t20 ? b.t20.toFixed(2) : '–').join('/')} · índice ${m.as.score} · ${m.as.findings.filter(f => ['snr', 'rt'].includes(f.code)).map(f => f.title).join(' | ') || 'sem alerta'}`;
for (const RT of [.5, 1, 1.5, 2, 2.5, 3, 4]) { const m = measure(RT, -80), t = m.q.rt.find(b => b.f === 1000).t20; ok(t && Math.abs(t / RT - 1) < .12 && !m.as.findings.some(f => f.code === 'snr' && f.sev === 'err') && (RT <= .6 || m.as.findings.some(f => f.code === 'rt' && f.sev === 'warn')), `RT ${RT} s: ${show(m)}`); }
{ const m = measure(.5, -25); ok(m.as.findings.some(f => f.code === 'snr'), `sala seca e barulhenta (o alerta tem de continuar): ${show(m)}`); }
{ const m = measure(3, -35); ok(m.as.findings.some(f => f.code === 'rt' && f.sev === 'warn'), `sala viva e barulhenta: ${show(m)}`); }

console.log('C4) reforço dentro de cancelamentos');
const run = db => { const L = D.autoLevel(db, new Float64Array(N), at(20), at(300)), t = new Float64Array(N).fill(L), as = D.assess({ db, source: 'mic', q: {} }, crit), r = D.autoEQ(D.smooth(db, 'var'), t, { ...S, weight: as.weight, noBoost: as.noBoost }), e = D.eqDb(r.filters, FS); let b = 0, a = 0, c = 0; for (let i = at(30); i < at(300); i++) { b += (db[i] - L) ** 2; a += (db[i] + e[i] - L) ** 2; c++; } return { as, e, r, L, before: Math.sqrt(b / c), after: Math.sqrt(a / c) }; };
for (const [f0, g] of [[60, .5], [60, .7], [90, .7], [90, .85], [150, .7], [150, .85]]) { const db = Float64Array.from(G, f => { const p = Math.PI * f / f0; return 75 + 10 * Math.log10((1 + g * Math.cos(p)) ** 2 + (g * Math.sin(p)) ** 2); }), x = run(db), i = at(f0), dep = x.L - db[i]; ok(x.as.noBoost[i] && x.e[i] < (dep >= 10 ? 1.7 : 2.3), `parede, vale de −${dep.toFixed(0)} dB em ${f0} Hz: marcado ${x.as.noBoost[i]} · EQ no vale ${x.e[i] >= 0 ? '+' : ''}${x.e[i].toFixed(1)} dB · índice ${x.as.score}`); }
for (const [f0, g, q] of [[80, -4, 8], [120, -5, 8], [160, -6, 10]]) { const x = run(Float64Array.from(D.filterDb({ type: 'PK', fc: f0, gain: g, q }, FS), v => 75 + v)); ok(x.r.filters.every(f => f.gain < 0 || f.q <= 2.001), `vale raso ${g} dB Q${q} em ${f0} Hz: ${x.r.filters.map(f => `${f.gain.toFixed(1)} dB Q${f.q.toFixed(1)}`).join(', ') || 'nenhum filtro'}`); }
const modes = L => Float64Array.from(G, f => 75 + L.reduce((s, [fc, g, w]) => s + g * Math.exp(-(Math.log2(f / fc) ** 2) / w), 0));
for (const [n, L] of [['dois modos +8/+6', [[55, 8, .02], [120, 6, .03]]], ['dois modos +10/+10 próximos', [[45, 10, .03], [80, 10, .03]]], ['três modos', [[38, 9, .015], [62, 8, .015], [105, 7, .02]]]]) { const x = run(modes(L)); let c = 0; for (let i = at(25); i < at(300); i++) c += x.as.noBoost[i]; ok(c === 0 && x.after < x.before * .5, `${n} (não é cancelamento): ${c} pontos marcados · desvio ${x.before.toFixed(2)} → ${x.after.toFixed(2)} dB`); }
{ const db = Float64Array.from(G, f => 75 - 10 * Math.log10(1 + (50 / f) ** 4) + 6 * Math.exp(-(Math.log2(f / 80) ** 2) / .05)); ok(!run(db).as.noBoost.slice(0, at(400)).some(Boolean), 'queda natural da caixa + modo: nada marcado'); }
{ const x = run(Float64Array.from(D.filterDb({ type: 'PK', fc: 90, gain: -4, q: 1 }, FS), v => 75 + v)); ok(x.e[at(90)] > 1.5, `falta larga e verdadeira (−4 dB, Q 1): continua corrigida, +${x.e[at(90)].toFixed(1)} dB`); }
console.log('C4b) EQ de cada via do crossover também não enche cancelamento; e as explicações saem completas');
{ // sub com reflexão forte (vale perto de 60 Hz)
  const sb = mk([...X('HP', 'BW24', 30, FS), ...X('LP', 'BW12', 250, FS)]), re = sb.re.slice(), im = sb.im.slice(); for (let i = 0; i < N; i++) { const p = -Math.PI * G[i] / 60, a = 1 + .7 * Math.cos(p), b = .7 * Math.sin(p); re[i] = sb.re[i] * a - sb.im[i] * b; im[i] = sb.re[i] * b + sb.im[i] * a; }
  const w = [{ name: 'Sub', kind: 'sub', re, im, pk: 0, fs: FS, safeLo: 20, safeHi: 200 }, { name: 'PA', kind: 'woofer', ...mk(X('HP', 'BW12', 60, FS)), pk: 0, fs: FS, safeLo: 60, safeHi: 18000 }];
  const r = D.designCrossover(w, { target: new Float64Array(N), slopes: ['LR24', 'LR48', 'BW24', 'LR12'], delayRange: 5, allowInvert: true, peqMax: 8, maxBoost: 3, eqFs: FS, fixed: [], limits: D.PA2 }), e = D.eqDb(r.ways[0].peq, FS)[at(60)];
  ok(e < 1.7, `EQ do sub no cancelamento de 60 Hz: ${e.toFixed(1)} dB`);
  const y = D.explainXover(r, { allowInvert: true, low: 'none' }), all = [...y.pairs.flatMap(p => Object.values(p)), ...y.ways.flatMap(v => Object.values(v).flat())];
  ok(y.ways.every((v, k) => v.peq.length === r.ways[k].peq.length && v.delay && v.pol && v.gain) && all.every(t => t && !/undefined|NaN|null/.test(t)), `${all.length} explicações, nenhuma vazia`);
}
console.log(bad ? `\n${bad} FALHA(S)` : '\ntudo certo'); process.exit(bad ? 1 : 0);
