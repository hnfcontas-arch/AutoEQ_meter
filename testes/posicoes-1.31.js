// Crossover com várias posições e EQ sem filtros opostos (versão 1.31.0). Uso: node testes/posicoes-1.31.js
// Sub + caixa em salas sorteadas (4 reflexões por fonte, diferentes em cada posição). O ajuste é calculado em algumas posições e avaliado em OUTRAS, com a soma refeita aqui.
const D = require('../dsp.js'), G = D.GRID, N = G.length, FS = 48000, X = D.xoSections, at = f => G.findIndex(g => g >= f);
let ok = true; const check = (t, c) => { console.log((c ? '  ok    ' : '  FALHA ') + t); if (!c) ok = false; };
let sd = 1; const u = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
const o = { target: new Float64Array(N), slopes: ['LR24', 'LR48', 'BW24', 'LR12'], allowInvert: true, peqMax: 4, maxBoost: 3, eqFs: FS, fixed: [], limits: D.PA2, delayRange: 10 };
const sys = { S: D.sectionsCx([...X('HP', 'BW24', 35, FS), ...X('LP', 'BW12', 250, FS)], FS, G), T: D.sectionsCx(X('HP', 'BW12', 60, FS), FS, G) };
const room = (s, R) => { const re = new Float64Array(N), im = new Float64Array(N); for (let i = 0; i < N; i++) { let a = 1, b = 0; for (const [ms, g] of R) { const p = -2 * Math.PI * G[i] * ms / 1000; a += g * Math.cos(p); b += g * Math.sin(p); } re[i] = s.re[i] * a - s.im[i] * b; im[i] = s.re[i] * b + s.im[i] * a; } return { re, im }; };
const spot = k => { const r = () => Array.from({ length: 4 }, () => [3 + u() * 22, (u() < 0.5 ? -1 : 1) * (0.15 + 0.35 * u()) * k]); return { S: room(sys.S, r()), T: room(sys.T, r()), dt: (u() - 0.5) * 1.2 }; };
const ways = p => [{ name: 'Sub', kind: 'sub', ...p.S, pk: 0, fs: FS, safeLo: 20, safeHi: 200 }, { name: 'PA', kind: 'woofer', ...p.T, pk: p.dt * 48, fs: FS, safeLo: 60, safeHi: 18000 }];
const run = (w, s, dt) => { const F = D.sectionsCx([...X('HP', w.hp && w.hp.type, w.hp && w.hp.fc, FS), ...X('LP', w.lp && w.lp.type, w.lp && w.lp.fc, FS), ...w.peq.map(f => D.biquad(f.type, f.fc, f.gain, f.q, FS))], FS, G), g = 10 ** (w.gain / 20) * w.pol;
  return Array.from(G, (f, i) => { const p = -2 * Math.PI * f * (w.delayMs + dt) / 1000, a = s.re[i] * F.re[i] - s.im[i] * F.im[i], b = s.re[i] * F.im[i] + s.im[i] * F.re[i]; return [g * (a * Math.cos(p) - b * Math.sin(p)), g * (a * Math.sin(p) + b * Math.cos(p))]; }); };
const loss = (r, p) => { const a = run(r.ways[0], p.S, 0), b = run(r.ways[1], p.T, p.dt), f = r.pairs[0].fc; let s = 0, n = 0; for (let i = at(f / 1.5); i <= at(f * 1.5); i++) { s += 20 * Math.log10(Math.hypot(a[i][0] + b[i][0], a[i][1] + b[i][1]) / (Math.hypot(...a[i]) + Math.hypot(...b[i])) + 1e-9); n++; } return s / n; };
const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
(async () => {
  console.log('1) perda média da soma em lugares NÃO medidos');
  for (const [nome, k] of [['sala média', 0.65], ['sala forte', 1]]) {
    const one = [], three = []; for (let t = 0; t < 5; t++) { const tr = [spot(k), spot(k), spot(k)], te = Array.from({ length: 10 }, () => spot(k)), L = r => mean(te.map(p => loss(r, p)));
      one.push(mean(tr.map(p => L(D.designCrossover(ways(p), o))))); three.push(L(await D.designMulti(tr.map(ways), o))); }
    check(`${nome}: 1 posição ${mean(one).toFixed(2)} dB · 3 posições ${mean(three).toFixed(2)} dB`, mean(three) > mean(one));
  }
  console.log('2) coerência interna');
  const p = spot(0.65), s = D.designCrossover(ways(p), o), one = await D.designMulti([ways(p)], o), eq = await D.designMulti([ways(p), ways(p), ways(p)], o);
  check('uma posição só: igual ao cálculo de sempre', JSON.stringify(one.ways) === JSON.stringify(s.ways));
  check(`três posições iguais: soma tão boa quanto (${loss(s, p).toFixed(2)} e ${loss(eq, p).toFixed(2)} dB)`, loss(eq, p) > loss(s, p) - 0.15);
  const q = [spot(0.65), spot(0.65)], r = await D.designMulti(q.map(ways), o), a = run(r.ways[0], q[0].S, 0), b = run(r.ways[1], q[0].T, q[0].dt); let d = 0;
  for (let i = at(30); i < at(15000); i++) d = Math.max(d, Math.abs(20 * Math.log10(Math.hypot(a[i][0] + b[i][0], a[i][1] + b[i][1]) + 1e-9) - 20 * Math.log10(Math.hypot(r.sum.re[i], r.sum.im[i]) + 1e-9)));
  check(`soma mostrada = soma refeita na posição 1 (diferença máx. ${d.toFixed(4)} dB)`, d < 0.01);
  check('delays não negativos, múltiplos de 0,02 ms, sub com polaridade normal', r.ways.every(w => w.delayMs >= 0 && Math.abs(w.delayMs / 0.02 - Math.round(w.delayMs / 0.02)) < 1e-6) && r.ways[0].pol === 1);
  check('explicações sem texto vazio', !/undefined|NaN/.test(JSON.stringify(D.explainXover(r, { allowInvert: true }, G))));
  console.log('3) EQ sem filtros opostos a menos de 1/4 de oitava');
  let opp = 0, tot = 0; for (let t = 0; t < 15; t++) { const z = room({ re: new Float64Array(N).fill(1), im: new Float64Array(N) }, Array.from({ length: 4 }, () => [3 + u() * 22, (u() - 0.5)])), db = Float64Array.from(D.cxDb(z.re, z.im)), T = new Float64Array(N);
    const f = D.autoEQ(D.smooth(db, 'var'), T, { fs: FS, fLo: 20, fHi: 300, maxFilters: 10, maxBoost: 3, overallBoost: 3, maxCut: -12, flatness: 1, allowNarrow: true, varyQ: true, restrictToCrossings: false, shelfMax: 12 }).filters; tot += f.length;
    f.forEach((x, i) => f.slice(i + 1).forEach(y => { if (x.gain * y.gain < 0 && Math.abs(Math.log2(x.fc / y.fc)) < 0.25) opp++; })); }
  check(`${tot} filtros em 15 salas, ${opp} pares opostos`, opp === 0 && tot > 20);
  console.log(ok ? '\ntudo certo' : '\nhá falhas'); process.exit(ok ? 0 : 1);
})();
