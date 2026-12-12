const D = require(process.argv[2] || require('path').join(__dirname, '..', 'dsp.js')); const G = D.GRID, FS = 48000, at = f => G.findIndex(g => g >= f), db20 = (r, i) => 20 * Math.log10(Math.hypot(r, i) + 1e-30);
const filt = (x, secs) => { let y = Float64Array.from(x); for (const c of secs) { let x1 = 0, x2 = 0, y1 = 0, y2 = 0; for (let i = 0; i < y.length; i++) { const v = y[i], o = c.b0 * v + c.b1 * x1 + c.b2 * x2 - c.a1 * y1 - c.a2 * y2; x2 = x1; x1 = v; y2 = y1; y1 = o; y[i] = o; } } return y; };
for (const [name, chain, refl] of [
  ['sub BW12 30–150 Hz', [...D.xoSections('HP', 'BW12', 30, FS), ...D.xoSections('LP', 'BW12', 150, FS)], 0],
  ['sub HP30 + LR24 80 Hz', [...D.xoSections('HP', 'BW12', 30, FS), ...D.xoSections('LP', 'LR24', 80, FS)], 0],
  ['sub HP30 + LR24 80 Hz + reflexão −3 dB a 6 ms', [...D.xoSections('HP', 'BW12', 30, FS), ...D.xoSections('LP', 'LR24', 80, FS)], 1],
  ['agudo HP 1,5 kHz + reflexão −3 dB a 2 ms', [...D.xoSections('HP', 'BW12', 1500, FS)], 2]]) {
  const n = 1 << 16, imp = new Float64Array(n); imp[240] = 1; if (refl === 1) imp[240 + 288] = 0.708; if (refl === 2) imp[240 + 96] = 0.708;
  const ir = filt(imp, chain), pk = D.arrivalIndex(ir, FS), r = D.fdwResponse(ir, pk, FS, 8, G), ex = D.sectionsCx(chain, FS, G), t = (pk - 240) / FS;
  const lo = refl === 2 ? 1500 : 25, hi = refl === 2 ? 16000 : 300; let em = 0, ep = 0, fm = 0, fp = 0;
  let exm = -1e9; for (let i = at(lo); i <= at(hi); i++) exm = Math.max(exm, db20(ex.re[i], ex.im[i]));
  for (let i = at(lo); i <= at(hi); i++) { if (db20(ex.re[i], ex.im[i]) < exm - 20) continue; const ph = -2 * Math.PI * G[i] * t, rr = r.re[i] * Math.cos(ph) - r.im[i] * Math.sin(ph), ri = r.re[i] * Math.sin(ph) + r.im[i] * Math.cos(ph);
    const m = Math.abs(db20(rr, ri) - db20(ex.re[i], ex.im[i])); if (m > em) { em = m; fm = G[i]; } let d = (Math.atan2(ri, rr) - Math.atan2(ex.im[i], ex.re[i])) * 180 / Math.PI; d = Math.abs(((d + 540) % 360) - 180); if (d > ep) { ep = d; fp = G[i]; } }
  console.log(`${name.padEnd(44)} pico em ${((pk - 240) / 48).toFixed(2)} ms após a chegada · erro (faixa a até −20 dB do máximo) vs resposta SEM reflexão: ${em.toFixed(2)} dB (${Math.round(fm)} Hz), ${ep.toFixed(1)}° (${Math.round(fp)} Hz)`); }
