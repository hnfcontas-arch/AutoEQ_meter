// Testes diagnósticos isolados da auditoria (usam somente as funções exportadas por dsp.js)
const D = require(process.argv[2] || require('path').join(__dirname, '..', 'dsp.js')); const G = D.GRID, N = G.length, FS = 48000;
const at = f => G.findIndex(g => g >= f), db20 = (r, i) => 20 * Math.log10(Math.hypot(r, i) + 1e-30);
let pass = 0, fail = 0, lim = 0; const ok = (name, cond, info) => { cond ? pass++ : fail++; console.log(`${cond ? 'APROVADO ' : 'REPROVADO'} ${name} — ${info}`); };
const limit = (name, info) => { lim++; console.log(`LIMITAÇÃO ${name} — ${info}`); };
const one = () => ({ re: new Float64Array(N).fill(1), im: new Float64Array(N) });
const add = (...xs) => { const s = { re: new Float64Array(N), im: new Float64Array(N) }; for (const x of xs) for (let i = 0; i < N; i++) { s.re[i] += x.re[i]; s.im[i] += x.im[i]; } return s; };
const rot = (x, deg, g = 1) => { const c = Math.cos(deg * Math.PI / 180) * g, s = Math.sin(deg * Math.PI / 180) * g; return { re: x.re.map((r, i) => r * c - x.im[i] * s), im: x.im.map((m, i) => x.re[i] * s + m * c) }; };
const mul = (a, b) => ({ re: a.re.map((r, i) => r * b.re[i] - a.im[i] * b.im[i]), im: a.re.map((r, i) => r * b.im[i] + a.im[i] * b.re[i]) });
const k1 = at(1000);
// L1–L3: soma complexa + cxDb (mesmo caminho do app: soma re/im e depois cxDb)
const L1 = D.cxDb(...Object.values(add(one(), one())))[k1]; ok('L1 duas iguais em fase', Math.abs(L1 - 6.0206) < 1e-3, `${L1.toFixed(4)} dB (esperado +6,0206)`);
const L2 = D.cxDb(...Object.values(add(one(), rot(one(), 180))))[k1]; ok('L2 polaridade oposta', L2 < -200, `${L2.toFixed(1)} dB (cancelamento numérico)`);
for (const [deg, exp] of [[60, 4.7712], [90, 3.0103], [120, 0]]) { const v = D.cxDb(...Object.values(add(one(), rot(one(), deg))))[k1]; ok(`L3 ${deg}°`, Math.abs(v - exp) < 1e-3, `${v.toFixed(4)} dB (esperado ${exp})`); }
// L4: convenção de fase — impulso atrasado 1 ms → resposta do app (fdwResponse com pk=0 não remove atraso)
{ const ir = new Float64Array(1 << 16); ir[48] = 1; // 1 ms a 48 kHz
  const r = D.fdwResponse(ir, 0, FS, 8, G);
  const ph = f => { const i = at(f); return Math.atan2(r.im[i], r.re[i]) * 180 / Math.PI; };
  const d = f => (((ph(f) + 360 * (G[at(f)] / 1000)) + 540) % 360) - 180; // desvio para -360·f·1ms, na freq. exata da grade
  ok('L4 atraso 1 ms → fase −360·f·τ', [100, 500, 1000].every(f => Math.abs(d(f)) < 1), `100 Hz ${ph(100).toFixed(1)}°, 500 Hz ${ph(500).toFixed(1)}°, 1 kHz ${ph(1000).toFixed(1)}° (embrulhada; erro máx ${Math.max(...[100, 500, 1000].map(f => Math.abs(d(f)))).toFixed(2)}°)`);
  const w = D.windowIR(ir, FS); ok('L4b atraso absoluto guardado', Math.abs(w.delayMs - 1) < 1e-9, `delayMs = ${w.delayMs} ms`); }
// L5: LR4 elétrico ideal
{ const lp = D.sectionsCx(D.xoSections('LP', 'LR24', 1000, FS), FS, G), hp = D.sectionsCx(D.xoSections('HP', 'LR24', 1000, FS), FS, G), s = add(lp, hp);
  let mx = 0; for (let i = at(20); i <= at(20000); i++) mx = Math.max(mx, Math.abs(db20(s.re[i], s.im[i])));
  const i = at(1000), pl = Math.atan2(lp.im[i], lp.re[i]) * 180 / Math.PI, ph = Math.atan2(hp.im[i], hp.re[i]) * 180 / Math.PI;
  ok('L5 LR24 soma plana 20 Hz–20 kHz', mx < 0.01, `desvio máx ${mx.toExponential(2)} dB; cada saída no corte: LP ${db20(lp.re[i], lp.im[i]).toFixed(2)} dB, HP ${db20(hp.re[i], hp.im[i]).toFixed(2)} dB; Δfase ${(((ph - pl) + 540) % 360 - 180).toFixed(2)}°`); }
// L6: elétrico LR24 + roll-off natural do agudo (HP 2ª ordem em 1,8 kHz, Q 0,9) → acústico não é LR4
{ const nat = D.sectionsCx([...D.xoSections('HP', 'BW12', 1800, FS)], FS, G);
  const lp = D.sectionsCx(D.xoSections('LP', 'LR24', 2000, FS), FS, G), hp = mul(D.sectionsCx(D.xoSections('HP', 'LR24', 2000, FS), FS, G), nat), s = add(lp, hp);
  let mx = 0, fmx = 0; for (let i = at(200); i <= at(20000); i++) { const v = db20(s.re[i], s.im[i]); if (Math.abs(v) > Math.abs(mx)) { mx = v; fmx = G[i]; } }
  ok('L6 LR24 elétrico + roll-off natural ≠ LR4 acústico (demonstração)', Math.abs(mx) > 1, `soma desvia ${mx.toFixed(1)} dB em ${Math.round(fmx)} Hz se o app assumisse LR4 acústico. O app NÃO assume: multiplica o filtro pela resposta MEDIDA da via (dsp.js:820-829)`); }
// L7: referências temporais diferentes em arquivos importados → sem metadados, o app não detecta
{ const mk = (ms, chain) => { const lines = []; for (let f = 10; f <= 24000; f *= Math.pow(2, 1 / 48)) { const h = D.sectionsCx(chain, FS, [f]); const p = -2 * Math.PI * f * ms / 1000; const re = h.re[0] * Math.cos(p) - h.im[0] * Math.sin(p), im = h.re[0] * Math.sin(p) + h.im[0] * Math.cos(p); lines.push(`${f} ${db20(re, im) + 80} ${Math.atan2(im, re) * 180 / Math.PI}`); } return lines.join('\n'); };
  const wch = D.xoSections('LP', 'BW12', 2500, FS).concat(D.xoSections('HP', 'BW12', 50, FS)), tch = D.xoSections('HP', 'BW12', 1200, FS);
  const a = D.importCx(D.parseCxTable(mk(3.0, wch)), G), b1 = D.importCx(D.parseCxTable(mk(2.7, tch)), G), b2 = D.importCx(D.parseCxTable(mk(2.7 + 2.0, tch)), G);
  limit('L7 referência de tempo deslocada em um arquivo', `chegada estimada: grave ${a.delayMs.toFixed(2)} ms, agudo ${b1.delayMs.toFixed(2)} ms (certo) vs ${b2.delayMs.toFixed(2)} ms (referência deslocada 2 ms). Um arquivo sozinho não revela o deslocamento: a interface exige a compensação de delay e a confirmação de referência comum, e recusa o cálculo sem ela`); }
// L8: só magnitude → importação com fase recusa
{ let e = ''; try { D.importCx(D.parseCxTable('20 80\n30 81\n' + Array.from({ length: 40 }, (_, i) => `${40 + i * 10} 80`).join('\n')), G); } catch (x) { e = x.message; }
  ok('L8 magnitude sem fase não alimenta alinhamento', !!e, e || 'aceito'); }
// L9: vale de interferência (pente) profundo → reforço limitado
{ const meas = new Float64Array(N), tgt = new Float64Array(N).fill(80); for (let i = 0; i < N; i++) { const f = G[i]; const s = add(one(), rot(one(), -360 * f * 0.004, 0.9)); meas[i] = 80 + db20(s.re[i], s.im[i]) - 6; } // reflexão −0,9 dB a 4 ms
  const nb = new Uint8Array(N); D.findNulls(meas, G).forEach ? 0 : 0;
  const a = D.assess({ db: meas, source: 'mic' }, { fLo: 20, fHi: 300, minSnr: 30, maxThd: 10, maxRep: 1, cohThr: 0.7, maxSpatial: 5, reflDb: -10, maxRt: 0.6, calLoaded: true, room: { V: 60 } }, G);
  const r = D.autoEQ(D.smooth(meas, 0, G), tgt, { fs: FS, fLo: 20, fHi: 300, maxFilters: 10, maxBoost: 3, overallBoost: 3, maxCut: -20, flatness: 1, allowNarrow: true, varyQ: true, noBoost: a.noBoost, weight: a.weight }, G);
  const e = D.eqDb(r.filters, FS, G); let mb = 0; for (let i = 0; i < N; i++) mb = Math.max(mb, e[i]);
  ok('L9 não reforça vale de interferência além do limite', mb <= 3.05, `${r.filters.length} filtros; maior reforço resultante ${mb.toFixed(2)} dB (limite 3); nulos marcados: ${a.nulls.length}`); }
// L10: duas posições com problemas opostos → EQ na média de energia piora uma delas?
{ const g = c => Float64Array.from(G, f => 80 + c * Math.exp(-((Math.log2(f / 80)) ** 2) / 0.02));
  const p1 = g(+9), p2 = g(-9), avg = Float64Array.from(G, (_, i) => 10 * Math.log10((Math.pow(10, p1[i] / 10) + Math.pow(10, p2[i] / 10)) / 2));
  const r = D.autoEQ(avg, new Float64Array(N).fill(80), { fs: FS, fLo: 20, fHi: 300, maxFilters: 6, maxBoost: 3, overallBoost: 3, maxCut: -20, flatness: 1, allowNarrow: true, varyQ: true }, G), e = D.eqDb(r.filters, FS, G);
  const err = (p, eq) => { let q = 0, c = 0; for (let i = at(40); i <= at(160); i++) { q += (p[i] + (eq ? e[i] : 0) - 80) ** 2; c++; } return Math.sqrt(q / c); };
  const rep = D.positionReport([{ name: 'pos. 1', db: p1 }, { name: 'pos. 2', db: p2 }], e, new Float64Array(N), at(40), at(160), G);
  ok('L10 multiponto: relatório aponta quem piora', rep[1].delta > 1 && !!rep[1].worseAt && rep[0].delta < 0, `EQ na média: pos. 1 ${rep[0].before.toFixed(2)}→${rep[0].after.toFixed(2)} dB RMS, pos. 2 ${rep[1].before.toFixed(2)}→${rep[1].after.toFixed(2)} dB RMS; aviso: piora até ${rep[1].worseAt ? rep[1].worseAt.db.toFixed(1) + ' dB perto de ' + Math.round(rep[1].worseAt.f) + ' Hz' : 'nenhum'} (positionReport)`); }
// L12: exportação PA2 de EQ de sala: previsão na tela usa valores não arredondados
{ const f = [{ type: 'PK', fc: 63.27, gain: -7.33, q: 7.861, enabled: true }, { type: 'PK', fc: 118.6, gain: 2.96, q: 3.347, enabled: true }];
  const txt = D.exportPA2Room(f), q = f.map(x => ({ ...x, fc: +x.fc.toPrecision(3), gain: Math.round(x.gain * 10) / 10, q: Math.round(x.q * 100) / 100 }));
  const a = D.eqDb(f, 48000, G), b = D.eqDb(q, 48000, G); let mx = 0; for (let i = 0; i < N; i++) mx = Math.max(mx, Math.abs(a[i] - b[i]));
  // com o perfil PA2 o app guarda os filtros já arredondados (pa2Round = quantizePeq): a tela passa a ser exatamente o que vai na folha
  const scr = D.quantizePeq(f, D.PA2), sheetVals = [...txt.matchAll(/FREQUENCY ([\d.]+) Hz · GAIN ([+\-\d.]+) dB · Q ([\d.]+)/g)].map(m => m.slice(1).map(Number));
  const same = scr.every((x, k) => sheetVals[k] && x.fc === sheetVals[k][0] && Math.abs(x.gain - sheetVals[k][1]) < 1e-9 && Math.abs(x.q - sheetVals[k][2]) < 1e-9);
  const c = D.eqDb(scr, 48000, G); let mx2 = 0; for (let i = 0; i < N; i++) mx2 = Math.max(mx2, Math.abs(c[i] - b[i]));
  ok('L12 tela = folha do PA2 (sala)', same && mx2 < 1e-9, `antes: até ${mx.toFixed(3)} dB entre tela e folha; agora a tela usa os valores arredondados: ${scr.map(x => `${x.fc} Hz ${x.gain} dB Q${x.q}`).join(' · ')} = folha, diferença ${mx2.toExponential(1)} dB`); }
// L14: sub e agudo — alinhar pelo pico do impulso de banda larga
{ const fsI = FS, n = 1 << 15, imp = new Float64Array(n); imp[0] = 1;
  const filt = (x, secs) => { let y = Float64Array.from(x); for (const c of secs) { let x1 = 0, x2 = 0, y1 = 0, y2 = 0; for (let i = 0; i < y.length; i++) { const v = y[i], o = c.b0 * v + c.b1 * x1 + c.b2 * x2 - c.a1 * y1 - c.a2 * y2; x2 = x1; x1 = v; y2 = y1; y1 = o; y[i] = o; } } return y; };
  const shift = (x, s) => { const y = new Float64Array(x.length); for (let i = 0; i + s < x.length; i++) y[i + s] = x[i]; return y; };
  const sub = shift(filt(imp, [...D.xoSections('HP', 'BW12', 30, fsI), ...D.xoSections('LP', 'BW12', 150, fsI)]), 240); // 5 ms de propagação
  const top = shift(filt(imp, [...D.xoSections('HP', 'BW12', 70, fsI), ...D.xoSections('LP', 'BW12', 5000, fsI)]), 240); // mesmo tempo físico
  const ps = D.arrivalIndex(sub, fsI), pt = D.arrivalIndex(top, fsI);
  ok('L14 pico do impulso ≠ alinhamento entre bandas diferentes (demonstração)', Math.abs(ps - pt) / fsI * 1000 > 0.5, `mesma distância física, mas o pico do sub chega ${((ps - pt) / fsI * 1000).toFixed(2)} ms depois do pico da caixa. Pelo pico, seria preciso atrasar a caixa ${((ps - pt) / fsI * 1000).toFixed(2)} ms`);
  // FDW do app no sub: erro de magnitude/fase contra a resposta exata
  const exact = D.sectionsCx([...D.xoSections('HP', 'BW12', 30, fsI), ...D.xoSections('LP', 'BW12', 150, fsI)], fsI, G);
  const r = D.fdwResponse(sub, ps, fsI, 8, G); let em = 0, ep = 0; const tps = (ps - 240) / fsI;
  for (let i = at(25); i <= at(300); i++) { const ph = -2 * Math.PI * G[i] * tps; const rr = r.re[i] * Math.cos(ph) - r.im[i] * Math.sin(ph), ri = r.re[i] * Math.sin(ph) + r.im[i] * Math.cos(ph); // recoloca o tempo do pico
    em = Math.max(em, Math.abs(db20(rr, ri) - db20(exact.re[i], exact.im[i]))); let d = (Math.atan2(ri, rr) - Math.atan2(exact.im[i], exact.re[i])) * 180 / Math.PI; d = ((d + 540) % 360) - 180; ep = Math.max(ep, Math.abs(d)); }
  ok('L14b janela do app (FDW ancorada no início do som) preserva o sub sem sala', em < 0.5 && ep < 5, `erro máx 25–300 Hz: ${em.toFixed(2)} dB, ${ep.toFixed(1)}°`); }
// L15–L17: prioridade 3 (cortes assimétricos, custo explícito com refino global, janela efetiva)
{ const nat = (kind, type, fc) => D.sectionsCx(D.xoSections(kind, type, fc, FS), FS, G);
  const woof = mul(nat('HP', 'BW12', 45), nat('LP', 'BW24', 1600)), tw = mul(nat('HP', 'BW12', 900), nat('HP', 'BW6', 1500));
  const mk = (safeTw) => [{ name: 'Grave', re: woof.re, im: woof.im, pk: 0, fs: FS, safeLo: 40, safeHi: 2500 }, { name: 'Agudo', re: tw.re, im: tw.im, pk: 0, fs: FS, safeLo: safeTw, safeHi: 20000 }];
  const opt = { target: new Float64Array(N), slopes: ['LR24', 'LR48', 'BW24', 'LR12'], delayRange: 5, allowInvert: true, peqMax: 0, maxBoost: 3, eqFs: FS, fixed: [] };
  const r = D.designCrossover(mk(1200), opt, G), a = r.cost.assimetria, p = r.pairs[0];
  ok('L15 cortes assimétricos só quando a soma final melhora', a.testada && (!a.usouAssimetrico || a.assimetrico < a.simetrico - 0.02), `custo global simétrico ${a.simetrico.toFixed(3)} × assimétrico ${a.assimetrico.toFixed(3)} → ${a.usouAssimetrico ? `LP ${Math.round(p.lpFc)} ${p.lpType} / HP ${Math.round(p.hpFc)} ${p.hpType}` : 'simétrico'}`);
  // segurança: com o limite do agudo alto, nenhum passa-altas pode descer abaixo do limite (× fator da inclinação usado na busca)
  const fac = t => { const o = parseInt(t.slice(2), 10) / 6; return o <= 2 ? 1.4 : o >= 8 ? 0.85 : 1; };
  const r2 = D.designCrossover(mk(1800), opt, G), hp = r2.ways[1].hp;
  ok('L15b passa-altas nunca abaixo do limite seguro', hp.fc >= 1800 * fac(hp.type) - 1, `limite 1800 Hz → HP ${Math.round(hp.fc)} Hz ${hp.type} (mínimo ${Math.round(1800 * fac(hp.type))} Hz para essa inclinação)`);
  const g = r.cost.global;
  ok('L16 refino global nunca piora e o custo é reportado', g.depois <= g.antes + 1e-9 && r.cost.pesos && p.cost && p.cost.termos, `global ${g.antes.toFixed(3)} → ${g.depois.toFixed(3)}; pesos ${JSON.stringify(r.cost.pesos)}; termos do par: alvo ${p.cost.termos.alvo.toFixed(2)}, coerência ${p.cost.termos.coer.toFixed(2)}, desempate ${p.cost.termos.desempate.toFixed(3)} ms`);
  const w17 = D.fdwLength(1700) * 1000;
  ok('L17 janela efetiva no corte (base do aviso de reflexão)', Math.abs(w17 - 8000 / 1700) < 1e-9 && D.fdwLength(20) === 0.384 && D.fdwLength(20000) === 0.003, `1,7 kHz: ${w17.toFixed(2)} ms (reflexão a 2 ms fica dentro → aviso); 20 Hz: 384 ms; 20 kHz: 3 ms`); }
// L18–L21: prioridade 4
{ // L18 controle de tempo: mesma via medida duas vezes, com e sem deslocamento de latência
  const mk = ms => { const ir = new Float64Array(1 << 16), t = 4800 + ms * 48, i = Math.floor(t), fr = t - i;
    for (let k = -64; k <= 64; k++) { const x = k - fr, sc = x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x); ir[i + k] += sc * (0.5 + 0.5 * Math.cos(Math.PI * k / 65)); }
    const pk = D.arrivalIndex(ir, FS); return { ...D.fdwResponse(ir, pk, FS, 8, G), pk, fs: FS }; };
  const a = mk(0), d0 = D.timeShift(a, mk(0), 100, 1500), d1 = D.timeShift(a, mk(0.03), 100, 1500), d2 = D.timeShift(a, mk(2.667), 100, 1500);
  ok('L18 sweep de controle detecta latência que mudou', Math.abs(d0) < 0.002 && Math.abs(d1 - 0.03) < 0.002 && Math.abs(d2 - 2.667) < 0.002, `sem mudança ${d0.toFixed(4)} ms · 0,03 ms → ${d1.toFixed(4)} · 128 amostras (2,667 ms) → ${d2.toFixed(4)} ms (tolerância do app ±0,05 ms)`); }
{ // L19 conferência elétrica do EQ: processador igual à previsão × com um filtro diferente
  const fl = [{ type: 'PK', fc: 63, gain: -7.3, q: 7.86 }, { type: 'PK', fc: 119, gain: 3, q: 3.35 }], off = new Float64Array(N).fill(-12), eq = D.eqDb(fl, 48000, G);
  const same = D.compareFilterResponse(off, off.map((v, i) => v + eq[i] + 0.4), eq, G), other = D.eqDb([fl[0], { ...fl[1], q: 1.5 }], 48000, G);
  const diff = D.compareFilterResponse(off, off.map((v, i) => v + other[i]), eq, G);
  ok('L19 conferência do EQ no processador', same.ok && Math.abs(same.offset - 0.4) < 1e-9 && !diff.ok, `igual: RMS ${same.rms.toExponential(1)} dB (nível +${same.offset.toFixed(2)} descontado) · Q digitado errado (1,5 em vez de 3,35): RMS ${diff.rms.toFixed(2)} dB, maior ${diff.max.toFixed(2)} dB em ${Math.round(diff.fMax)} Hz → ${diff.ok ? 'NÃO detectado' : 'detectado'}`); }
{ // L20 linhas descartadas
  const t = D.parseFreqTable('* exportado\n20 70\n30 -inf\n40 nan\n40 71\n50 72\n50 73\n60 74');
  ok('L20 linhas inválidas e frequências repetidas são contadas', t.dropped === 2 && t.duplicates === 1 && t.f.join() === '20,40,50,60', `${t.dropped} linha(s) inválida(s), ${t.duplicates} frequência(s) repetida(s); ficaram ${t.f.join(', ')} Hz`); }
{ // L21 índice de qualidade: componentes somam o número mostrado e critérios trazem valor e limite
  const db = new Float64Array(N).fill(80), snr = new Float64Array(N).fill(45), rep = new Float64Array(N).fill(0.3);
  const c = { fLo: 30, fHi: 300, minSnr: 30, maxThd: 10, maxRep: 1, cohThr: 0.7, maxSpatial: 5, reflDb: -10, maxRt: 0.6, calLoaded: true, deviceLabel: '', room: { V: 0 } };
  const a = D.assess({ db, source: 'mic', q: { snr, repStd: rep, jitterMs: 0.01, peakIn: -12, reflections: [{ ms: 2, db: -6, m: 0.7, notch: 250 }] } }, c, G), k = a.components;
  const calc = Math.max(0, Math.min(100, Math.round(k.base - k.errPen - k.warnPen))), refl = a.criteria.find(x => /Reflex/.test(x.name));
  ok('L21 índice heurístico decomposto', calc === a.score && refl && refl.ok === false && a.criteria.every(x => 'value' in x && 'limit' in x), `${k.base.toFixed(0)} − ${k.errPen} − ${k.warnPen} = ${calc} (app ${a.score}); critérios: ${a.criteria.map(x => `${x.name} ${x.value === null ? '—' : typeof x.value === 'number' ? x.value.toFixed(2) : x.value} ${x.ok === null ? '(não medido)' : x.ok ? '✓' : '✖'}`).join('; ')}`); }
{ // L22 perfis de processadores: cada um tem fonte, o arredondamento respeita os limites e as folhas saem
  const fl = [{ type: 'PK', fc: 63.27, gain: -19.3, q: 25 }, { type: 'PK', fc: 1234.5, gain: 2.96, q: 0.05 }, { type: 'PK', fc: 250, gain: -4, q: 1.41 }];
  const bad = [];
  for (const P of Object.values(D.PROCESSORS)) {
    if (!P.sources || !P.sources.length) bad.push(P.id + ': sem fonte');
    for (const f of D.quantizePeq(fl, P)) {
      if (Math.abs(f.gain) > P.peqGain + 1e-9) bad.push(`${P.id}: ganho ${f.gain}`);
      const bw = D.q2bw(f.q);
      if (P.bwOct ? (bw < P.bwMin - 1e-6 || bw > P.bwMax + 1e-6) : (f.q < P.qMin - 1e-9 || f.q > P.qMax + 1e-9)) bad.push(`${P.id}: Q ${f.q}`);
    }
    const room = (() => { try { return D.exportProcRoom(fl.slice(0, 2).map(f => ({ ...f, gain: Math.max(-P.peqGain, f.gain) })), P, ''); } catch (e) { return 'ERRO ' + e.message; } })();
    if (/ERRO/.test(room)) bad.push(P.id + ': ' + room);
    if (P.roomPeqMax === 0 && !/não tem PEQ na entrada/.test(room)) bad.push(P.id + ': folha de sala não avisa que vai na saída');
  }
  const pa2 = D.quantizePeq([{ type: 'PK', fc: 63.27, gain: -7.33, q: 7.861 }], D.PA2)[0];
  const rt = D.bw2q(D.q2bw(4.3)), many = (() => { try { D.exportProcRoom(Array.from({ length: 11 }, (_, i) => ({ type: 'PK', fc: 50 + i * 30, gain: -2, q: 2 })), D.PROCESSORS.deq2496, ''); return false; } catch (e) { return true; } })();
  ok('L22 perfis de processadores', !bad.length && pa2.fc === 63.3 && pa2.gain === -7.3 && pa2.q === 7.86 && Math.abs(rt - 4.3) < 1e-9 && many,
    `${Object.keys(D.PROCESSORS).length} perfis · PA2 inalterado (63,3 Hz −7,3 dB Q 7,86) · Q↔oitavas ida e volta ok · DEQ2496 recusa 11 bandas${bad.length ? ' · FALHAS: ' + bad.join('; ') : ''}`);
}
console.log(`\n${pass} aprovados, ${fail} reprovados, ${lim} limitação(ões) dos dados`);
