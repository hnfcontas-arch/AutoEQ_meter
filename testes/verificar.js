// Verificação INDEPENDENTE: vias "verdadeiras" conhecidas → designCrossover → aplica os valores recomendados
// às vias verdadeiras com código próprio (não usa sectionsCx/proc do app) → compara com o alvo e com a previsão do app.
// Uso: node testes/verificar.js   (na pasta do app)
const D = require(process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : require('path').join(__dirname, '..', 'dsp.js'));
const G = D.GRID, FS = 48000, N = G.length;
// ---- biquads próprios (bilinear com pré-distorção), avaliados em z = e^{jw}
function bq(kind, f0, q, gainDb = 0) {
  const w0 = 2 * Math.PI * f0 / FS, cw = Math.cos(w0), sw = Math.sin(w0), al = sw / (2 * q), A = Math.pow(10, gainDb / 40);
  let b, a;
  if (kind === 'LP') { b = [(1 - cw) / 2, 1 - cw, (1 - cw) / 2]; a = [1 + al, -2 * cw, 1 - al]; }
  else if (kind === 'HP') { b = [(1 + cw) / 2, -(1 + cw), (1 + cw) / 2]; a = [1 + al, -2 * cw, 1 - al]; }
  else if (kind === 'PK') { b = [1 + al * A, -2 * cw, 1 - al * A]; a = [1 + al / A, -2 * cw, 1 - al / A]; }
  else if (kind === 'LP1' || kind === 'HP1') { const K = Math.tan(w0 / 2); b = kind === 'LP1' ? [K, K, 0] : [1, -1, 0]; a = [1 + K, K - 1, 0]; }
  return { b, a };
}
function evalChain(chain) { // retorna {re, im}
  const re = new Float64Array(N).fill(1), im = new Float64Array(N);
  for (const { b, a } of chain) for (let i = 0; i < N; i++) {
    const w = 2 * Math.PI * Math.min(G[i], FS * 0.4999) / FS;
    const nr = b[0] + b[1] * Math.cos(w) + b[2] * Math.cos(2 * w), ni = -(b[1] * Math.sin(w) + b[2] * Math.sin(2 * w));
    const dr = a[0] + a[1] * Math.cos(w) + a[2] * Math.cos(2 * w), di = -(a[1] * Math.sin(w) + a[2] * Math.sin(2 * w));
    const d = dr * dr + di * di, hr = (nr * dr + ni * di) / d, hi = (ni * dr - nr * di) / d;
    const r = re[i] * hr - im[i] * hi; im[i] = re[i] * hi + im[i] * hr; re[i] = r;
  }
  return { re, im };
}
// Butterworth de ordem n como cascata (Q dos polos), LR = Butterworth(n/2) ao quadrado — implementação própria
function butter(kind, n, fc) { const out = []; for (let k = 0; k < Math.floor(n / 2); k++) out.push(bq(kind, fc, 1 / (2 * Math.sin((2 * k + 1) * Math.PI / (2 * n))))); if (n % 2) out.push(bq(kind + '1', fc, 1)); return out; }
function xo(kind, f) { if (!f) return []; const fam = f.type.slice(0, 2), ord = +f.type.slice(2) / 6; return fam === 'LR' ? [...butter(kind, ord / 2, f.fc), ...butter(kind, ord / 2, f.fc)] : butter(kind, ord, f.fc); }
const mul = (x, y) => { const re = new Float64Array(N), im = new Float64Array(N); for (let i = 0; i < N; i++) { re[i] = x.re[i] * y.re[i] - x.im[i] * y.im[i]; im[i] = x.re[i] * y.im[i] + x.im[i] * y.re[i]; } return { re, im }; };
const delay = (x, ms, g = 1) => { const re = new Float64Array(N), im = new Float64Array(N); for (let i = 0; i < N; i++) { const p = -2 * Math.PI * G[i] * ms / 1000, c = Math.cos(p) * g, s = Math.sin(p) * g; re[i] = x.re[i] * c - x.im[i] * s; im[i] = x.re[i] * s + x.im[i] * c; } return { re, im }; };
const db = x => Array.from(x.re, (r, i) => 20 * Math.log10(Math.hypot(r, x.im[i]) + 1e-12));
const at = f => G.findIndex(g => g >= f);
// ---- alto-falantes "verdadeiros"
function driver(spec) { let h = evalChain(spec.chain); return delay(h, spec.ms, Math.pow(10, spec.gain / 20)); }
function scenario(title, specs, opts = {}) {
  const truth = specs.map(driver);
  const ways = specs.map((s, k) => ({ name: s.name, kind: s.kind, re: truth[k].re, im: truth[k].im, pk: 0, fs: FS, safeLo: s.safe[0], safeHi: s.safe[1] }));
  const res = D.designCrossover(ways, { target: new Float64Array(N), slopes: ['LR24', 'LR48', 'BW24', 'LR12'], delayRange: 5, allowInvert: true, peqMax: opts.peqMax ?? 8, asym: opts.asym, maxBoost: 3, eqFs: FS, fixed: [], limits: opts.pa2 ? D.PA2 : null }, G);
  // aplica as recomendações às vias verdadeiras (código próprio)
  const apply = (useDelay) => { const sum = { re: new Float64Array(N), im: new Float64Array(N) }, outs = [];
    res.ways.forEach((w, k) => { let h = mul(truth[k], evalChain([...xo('HP', w.hp), ...xo('LP', w.lp), ...w.peq.map(f => bq('PK', f.fc, f.q, f.gain))]));
      h = delay(h, useDelay ? w.delayMs : 0, Math.pow(10, w.gain / 20) * (useDelay ? w.pol : 1)); outs.push(h); for (let i = 0; i < N; i++) { sum.re[i] += h.re[i]; sum.im[i] += h.im[i]; } });
    return { sum, outs }; };
  const ok = apply(true), raw = apply(false);
  const T = res.target, lo = at(Math.max(60, res.usable[0].lo * 1.2)), hi = at(Math.min(16000, res.usable[res.usable.length - 1].hi / 1.2));
  const sm = x => D.smooth(x, 6, G), dev = s => { const d = sm(db(s)); let q = 0, mx = 0; for (let i = lo; i <= hi; i++) { const e = d[i] - T[i]; q += e * e; mx = Math.max(mx, Math.abs(e)); } return [Math.sqrt(q / (hi - lo + 1)), mx]; };
  const pred = db(res.sum), mine = db(ok.sum); let pd = 0; for (let i = at(30); i <= at(18000); i++) pd = Math.max(pd, Math.abs(pred[i] - mine[i]));
  const [r1, m1] = dev(ok.sum), [r0, m0] = dev(raw.sum);
  console.log(`\n=== ${title} ===`);
  res.ways.forEach(w => console.log(`  ${w.name.padEnd(12)} HP ${w.hp ? Math.round(w.hp.fc) + ' ' + w.hp.type : '—'}  LP ${w.lp ? Math.round(w.lp.fc) + ' ' + w.lp.type : '—'}  ganho ${w.gain.toFixed(1)}  delay ${w.delayMs.toFixed(3)} ms  pol ${w.pol}  PEQ ${w.peq.length}`));
  res.pairs.forEach(p => { const i = at(p.fc), a = ok.outs[p.a], b = ok.outs[p.b]; let d = (Math.atan2(b.im[i], b.re[i]) - Math.atan2(a.im[i], a.re[i])) * 180 / Math.PI; d = ((d + 540) % 360) - 180;
    console.log(`  corte ${Math.round(p.fc)} Hz: fase entre vias (cálculo independente) ${d.toFixed(1)}° | app disse ${p.phaseDiff.toFixed(1)}°`); });
  console.log(`  previsão do app × cálculo independente: diferença máx ${pd.toFixed(3)} dB (30 Hz–18 kHz)`);
  console.log(`  desvio da soma em relação ao alvo (${Math.round(G[lo])}–${Math.round(G[hi])} Hz, 1/6 oit): COM ajuste RMS ${r1.toFixed(2)} dB, máx ${m1.toFixed(2)} dB | sem delay/polaridade RMS ${r0.toFixed(2)}, máx ${m0.toFixed(2)} | app disse ±${res.flatness.toFixed(2)}`);
  return res;
}
const GMA = (tw = 2.70) => [
  { name: 'Grave', kind: 'woofer', ms: 3.00, gain: 0, safe: [30, 1200], chain: [bq('HP', 45, 0.7), bq('LP', 2500, 0.7), bq('PK', 1800, 2, 3), bq('PK', 4200, 3, 7)] },
  { name: 'Médio', kind: 'mid', ms: 2.85, gain: 3, safe: [250, 6000], chain: [bq('HP', 180, 0.8), bq('LP', 7000, 0.7), bq('PK', 900, 2, -2)] },
  { name: 'Agudo', kind: 'tweeter', ms: tw, gain: 6, safe: [2000, 20000], chain: [bq('HP', 1100, 1.0), bq('PK', 12000, 2, 2)] }];
const a = scenario('3 vias: grave + médio + agudo', GMA());
const b = scenario('mesmo sistema, agudo 0,50 ms MAIS LONGE', GMA(3.20));
{ const rel = r => r.ways[2].delayMs - r.ways[0].delayMs; console.log(`\n  >> delay do agudo em relação ao grave: ${rel(a).toFixed(3)} → ${rel(b).toFixed(3)} ms · mudou ${(rel(a) - rel(b)).toFixed(3)} ms (o agudo foi afastado 0,500 ms)`); }
scenario('perfil PA2 (valores arredondados)', GMA(), { pa2: true });
scenario('sub + médio-grave + agudo, sub 1,6 ms mais longe', [
  { name: 'Sub', kind: 'sub', ms: 4.6, gain: 2, safe: [35, 200], chain: [bq('HP', 30, 0.7), bq('LP', 250, 0.7), bq('PK', 45, 2, 3)] },
  { name: 'Médio-grave', kind: 'woofer', ms: 3.0, gain: 0, safe: [60, 3000], chain: [bq('HP', 70, 0.7), bq('LP', 3000, 0.7), bq('PK', 1800, 2, 3)] },
  { name: 'Agudo', kind: 'tweeter', ms: 2.7, gain: 6, safe: [2000, 20000], chain: [bq('HP', 1100, 1.0), bq('PK', 12000, 2, 2)] }]);
// ---- cortes assimétricos (A7): quedas naturais diferentes e SEM EQ por via; o app compara a solução simétrica com a assimétrica
{ const sp = [
    { name: 'Grave', kind: 'woofer', ms: 3.0, gain: 0, safe: [40, 2500], chain: [bq('HP', 45, 0.7), bq('LP', 1600, 0.54), bq('LP', 1600, 1.31)] },
    { name: 'Agudo', kind: 'tweeter', ms: 2.8, gain: 4, safe: [1200, 20000], chain: [bq('HP1', 1500), bq('HP', 900, 1.2)] }];
  scenario('mesmas vias, só cortes simétricos (para comparar)', sp, { peqMax: 0, asym: false });
  const r = scenario('2 vias, queda natural íngreme no grave e suave no agudo, sem EQ por via', sp, { peqMax: 0 });
  const as = r.cost.assimetria; console.log(`  custo global: simétrico ${as.simetrico.toFixed(3)} · assimétrico ${as.assimetrico.toFixed(3)} → usou ${as.usouAssimetrico ? 'ASSIMÉTRICO' : 'simétrico'}`); }
// ---- EQ de sala: aplica os filtros sugeridos com biquad próprio e mede o desvio
const meas = new Float64Array(N); for (let i = 0; i < N; i++) { const f = G[i]; meas[i] = 75 + 8 * Math.exp(-((Math.log2(f / 55)) ** 2) / 0.02) - 10 * Math.exp(-((Math.log2(f / 110)) ** 2) / 0.01) + 5 * Math.exp(-((Math.log2(f / 180)) ** 2) / 0.03); }
const tgt = new Float64Array(N).fill(75), r = D.autoEQ(meas, tgt, { fs: FS, fLo: 30, fHi: 300, maxFilters: 8, maxBoost: 3, overallBoost: 3, maxCut: -12, flatness: 1, allowNarrow: true, varyQ: true, restrictToCrossings: false }, G);
const eq = db(evalChain(r.filters.map(f => bq('PK', f.fc, f.q, f.gain)))); let b0 = 0, b1 = 0, n = 0, mx = 0;
for (let i = at(30); i <= at(300); i++) { b0 += (meas[i] - 75) ** 2; const e = meas[i] + eq[i] - 75; b1 += e * e; mx = Math.max(mx, Math.abs(e)); n++; }
console.log(`\n=== EQ de sala (curva conhecida: pico +8 dB em 55 Hz, vale -10 dB em 110 Hz, pico +5 em 180 Hz) ===\n  ${r.filters.length} filtros: ${r.filters.map(f => `${f.fc.toFixed(0)}Hz ${f.gain.toFixed(1)}dB Q${f.q.toFixed(1)}`).join(' · ')}\n  desvio 30–300 Hz: antes ${Math.sqrt(b0 / n).toFixed(2)} dB RMS → depois ${Math.sqrt(b1 / n).toFixed(2)} dB RMS (máx ${mx.toFixed(2)} dB), aplicando os filtros com biquad próprio`);

// ---- IMPORTAÇÃO: exporta as vias verdadeiras como arquivo texto estilo REW (1/48 oit, fase em graus, com atraso), importa e recalcula
console.log('\n=== Importação de arquivos (formato REW: freq / SPL / fase em graus, 1/48 oitava) ===');
const specs = GMA();
function exportTxt(spec) { const lines = ['* Measurement data measured by REW', '* Freq(Hz) SPL(dB) Phase(degrees)'];
  for (let f = 10; f <= 24000; f *= Math.pow(2, 1 / 48)) { const w = 2 * Math.PI * f / FS; let h = { re: 1, im: 0 };
    for (const { b, a } of spec.chain) { const nr = b[0] + b[1] * Math.cos(w) + b[2] * Math.cos(2 * w), ni = -(b[1] * Math.sin(w) + b[2] * Math.sin(2 * w)), dr = a[0] + a[1] * Math.cos(w) + a[2] * Math.cos(2 * w), di = -(a[1] * Math.sin(w) + a[2] * Math.sin(2 * w)), d = dr * dr + di * di, hr = (nr * dr + ni * di) / d, hi = (ni * dr - nr * di) / d; h = { re: h.re * hr - h.im * hi, im: h.re * hi + h.im * hr }; }
    const p = -2 * Math.PI * f * spec.ms / 1000, g = Math.pow(10, spec.gain / 20), re = (h.re * Math.cos(p) - h.im * Math.sin(p)) * g, im = (h.re * Math.sin(p) + h.im * Math.cos(p)) * g;
    let ph = Math.atan2(im, re) * 180 / Math.PI; lines.push(`${f.toFixed(3)} ${(20 * Math.log10(Math.hypot(re, im)) + 85).toFixed(3)} ${ph.toFixed(4)}`); }
  return lines.join('\n'); }
const imp = specs.map(s => D.importCx(D.parseCxTable(exportTxt(s)), G));
imp.forEach((m, k) => console.log(`  ${specs[k].name}: atraso estimado do arquivo ${m.delayMs.toFixed(3)} ms (verdadeiro ${specs[k].ms.toFixed(3)}) · avisos: ${m.warn.length ? m.warn.join(' | ') : 'nenhum'}`));
const waysI = imp.map((m, k) => ({ name: specs[k].name, kind: specs[k].kind, re: m.re, im: m.im, pk: m.delayMs / 1000 * FS, fs: FS, safeLo: specs[k].safe[0], safeHi: specs[k].safe[1] }));
const truthI = specs.map(driver);
const rI = D.designCrossover(waysI, { target: new Float64Array(N), slopes: ['LR24', 'LR48', 'BW24', 'LR12'], delayRange: 5, allowInvert: true, peqMax: 8, maxBoost: 3, eqFs: FS, fixed: [], limits: null }, G);
rI.ways.forEach(w => console.log(`  ${w.name.padEnd(8)} HP ${w.hp ? Math.round(w.hp.fc) + ' ' + w.hp.type : '—'}  LP ${w.lp ? Math.round(w.lp.fc) + ' ' + w.lp.type : '—'}  ganho ${w.gain.toFixed(1)}  delay ${w.delayMs.toFixed(3)} ms  pol ${w.pol}`));
{ const sum = { re: new Float64Array(N), im: new Float64Array(N) };
  rI.ways.forEach((w, k) => { let h = mul(truthI[k], evalChain([...xo('HP', w.hp), ...xo('LP', w.lp), ...w.peq.map(f => bq('PK', f.fc, f.q, f.gain))])); h = delay(h, w.delayMs, Math.pow(10, w.gain / 20) * w.pol); for (let i = 0; i < N; i++) { sum.re[i] += h.re[i]; sum.im[i] += h.im[i]; } });
  const d = D.smooth(db(sum), 6, G), T = rI.target; let off = 0, c0 = 0; for (let i = at(60); i <= at(16000); i++) { off += d[i] - T[i]; c0++; } off /= c0; let q = 0, mx = 0, c = 0; for (let i = at(60); i <= at(16000); i++) { const e = d[i] - T[i] - off; q += e * e; mx = Math.max(mx, Math.abs(e)); c++; }
  console.log(`  valores calculados a partir dos ARQUIVOS, aplicados às vias verdadeiras (descontado o nível absoluto do arquivo, +85 dB): desvio RMS ${Math.sqrt(q / c).toFixed(2)} dB, máx ${mx.toFixed(2)} dB`); }
// arquivo ruim: atraso grande e poucos pontos
const bad = D.importCx(D.parseCxTable(exportTxt({ ...specs[2], ms: 40 }).split('\n').filter((_, i) => i < 2 || i % 12 === 0).join('\n')), G);
console.log(`  arquivo com 40 ms de atraso e só 1/4 oit: atraso estimado ${bad.delayMs.toFixed(3)} ms (verdadeiro 40,000) · avisos: ${bad.warn.join(' | ') || 'nenhum'}`);
let sd = 7; const rn = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647 - 0.5; };
const noisy = D.importCx(D.parseCxTable(exportTxt(specs[1]).split('\n').map((l, i) => { if (i < 2) return l; const c = l.split(' '); return `${c[0]} ${c[1]} ${(+c[2] + rn() * 300).toFixed(2)}`; }).join('\n')), G);
console.log(`  arquivo com fase ruidosa (±150°): avisos → ${noisy.warn.join(' | ') || 'NENHUM (problema!)'}`);
let threw = ''; try { D.importCx(D.parseCxTable('* REW\n20 80\n30 81\n40 82'), G); } catch (e) { threw = e.message; }
console.log(`  arquivo só com magnitude: ${threw ? 'recusado → ' + threw : 'ACEITO (problema!)'}`);
const osm = 'Frequency;Magnitude;Phase;Coherence\n' + exportTxt(specs[2]).split('\n').slice(2).map(l => l.split(' ').map(x => x.replace('.', ',')).join(';') + ';0,98').join('\n');
const o = D.importCx(D.parseCxTable(osm), G); console.log(`  formato OSM (CSV com ; e vírgula decimal + coerência): atraso ${o.delayMs.toFixed(3)} ms · avisos: ${o.warn.join(' | ') || 'nenhum'}`);

// ---- agudo medido ATRAVÉS do filtro de proteção (BW12 1500 Hz no processador), importado e "descontado"
{ const sp = GMA(); const tw = { ...sp[2], chain: [...sp[2].chain, ...butter('HP', 2, 1500)] }; // o que o microfone ouviu
  const files = [sp[0], sp[1], tw].map(exportTxt), im2 = files.map(t => D.importCx(D.parseCxTable(t), G));
  const run = deemb => { const ws = im2.map((m, k) => { let cx = { re: m.re, im: m.im }; if (k === 2 && deemb) cx = D.deembed(cx, 'BW12', 1500, FS, G);
      return { name: sp[k].name, kind: sp[k].kind, re: cx.re, im: cx.im, pk: m.delayMs / 1000 * FS, fs: FS, safeLo: sp[k].safe[0], safeHi: sp[k].safe[1] }; });
    const r = D.designCrossover(ws, { target: new Float64Array(N), slopes: ['LR24', 'LR48', 'BW24', 'LR12'], delayRange: 5, allowInvert: true, peqMax: 8, maxBoost: 3, eqFs: FS, fixed: [], limits: D.PA2 }, G);
    // no processador, o crossover SUBSTITUI a proteção: aplica-se ao agudo cru
    const tr = sp.map(driver), sum = { re: new Float64Array(N), im: new Float64Array(N) };
    r.ways.forEach((w, k) => { let h = mul(tr[k], evalChain([...xo('HP', w.hp), ...xo('LP', w.lp), ...w.peq.map(f => bq('PK', f.fc, f.q, f.gain))])); h = delay(h, w.delayMs, Math.pow(10, w.gain / 20) * w.pol); for (let i = 0; i < N; i++) { sum.re[i] += h.re[i]; sum.im[i] += h.im[i]; } });
    const d = D.smooth(db(sum), 6, G); let off = 0, c = 0; for (let i = at(60); i <= at(16000); i++) { off += d[i]; c++; } off /= c; let q = 0, mx = 0; for (let i = at(60); i <= at(16000); i++) { const e = d[i] - off; q += e * e; mx = Math.max(mx, Math.abs(e)); }
    return `agudo ${r.ways[2].delayMs.toFixed(2)} ms pol ${r.ways[2].pol} → desvio RMS ${Math.sqrt(q / c).toFixed(2)} dB, máx ${mx.toFixed(2)} dB`; };
  console.log('\n=== Agudo medido com proteção BW12 1500 Hz ligada ===');
  console.log('  informando a proteção (o app desconta o filtro):     ' + run(true));
  console.log('  SEM informar a proteção (erro do usuário):           ' + run(false)); }

if (process.argv.includes('--exportar')) { const fs = require('fs'), path = require('path');
  specs.forEach(sp => fs.writeFileSync(path.join(__dirname, `exemplo-rew-${sp.name.normalize('NFD').replace(/[^a-zA-Z]/g, '').toLowerCase()}.txt`), exportTxt(sp)));
  console.log('\n  arquivos de exemplo gravados em testes/'); }
