// Testes de AUDITORIA-LITERATURA.md. Tudo simulado; usa só dsp.js. Uso: node testes/auditoria-literatura.js
const LIB = require('path').join(__dirname, '..', 'dsp.js');
// carrega uma cópia de dsp.js em memória com as correções propostas (não altera o arquivo)
function copia(trocas) { const M = require('module'), m = new M(LIB + '#copia'); let s = require('fs').readFileSync(LIB, 'utf8'); for (const [a, b] of trocas) { if (!s.includes(a)) console.log('aviso: trecho já mudou no app:', a.slice(0, 50)); s = s.replace(a, b); } m._compile(s, LIB + '#copia'); return m.exports; }
const FIX_BW = ["1 / (2 * Math.cos((2 * k - 1) * Math.PI / (2 * n)))", "1 / (2 * Math.cos(n % 2 ? k * Math.PI / n : (2 * k - 1) * Math.PI / (2 * n)))"];
const FIX_Q = ["if (gain > 0) q = Math.min(q, f / 4.4);", "if (gain > 0) q = Math.min(q, f / 4.4, 2);"];
const FIX_LO = ["const lo = Math.max(w.safeLo, cfg[k].hp ? cfg[k].hp.fc * 0.9 : 20)", "const lo = Math.max(w.safeLo, cfg[k].hp ? cfg[k].hp.fc * 0.9 : uLo[k])"];
{
const D=require(LIB),G=D.GRID,N=G.length,FS=48000,at=f=>G.findIndex(g=>g>=f);
let sd=1;const u=()=>{sd=(sd*16807)%2147483647;return sd/2147483647};const gauss=()=>Math.sqrt(-2*Math.log(u()))*Math.cos(2*Math.PI*u());
// T1: RT conhecido -> RT do app (IR completa, 2 s após sweep; ruído -70 dB)
console.log('T1 reverberação: RT real -> T20 do app (500,1k,2k), drr, SNR@1k, thd% @1k, sti');
const nl=-75;
for(const RT of [0.4,0.8,1.2,1.6,2,2.5,3,4,6]){const n=1<<18,ir=new Float64Array(n),pk=4800;
 const pre=20000; for(let i=0;i<2*FS;i++)ir[pk+i]+=gauss()*0.05*Math.pow(10,-3*(i/FS)/RT); ir[pk]+=1;
 for(let i=0;i<n;i++)ir[i]+=gauss()*Math.pow(10,nl/20)*0.05;
 const q=D.analyzeSweep({ir,irs:null,pks:[pk],pk,fs:FS,T:3,f1:15,f2:22000,winL:125,winR:500,peakIn:-10});
 const b=f=>q.rt.find(x=>x.f===f);const s=v=>v===null||v===undefined?'null':v.toFixed(2);
 console.log(`  RT ${RT}: T20 ${[250,500,1000,2000].map(f=>s(b(f).t20)).join(' / ')} | EDT1k ${s(b(1000).edt)} dr1k ${s(b(1000).dr)} | snr1k ${q.snr[at(1000)].toFixed(0)} | thd1k ${(100*Math.pow(10,-q.thdR[at(1000)]/20)).toFixed(1)}% | STI ${s(q.sti)} (teórico só reverb ~)`);}
// T2: coerência de ruídos independentes
console.log('T2 coerência com sinais independentes (deveria ser 0)');
for(const al of [0.5,0.85,0.95,1]){const b=D.tfPlan('12')[0];const L=1<<12;const out=[];for(let k=1;k<=80;k++){const x=new Float64Array(L),y=new Float64Array(L);for(let i=0;i<L;i++){x[i]=gauss();y[i]=gauss();}D.tfAdd(b,y,x,al);if([2,4,10,80].includes(k)){const r=D.tfRead([b],FS,'cx',G);let s=0,c=0;for(let i=at(1000);i<at(10000);i++){s+=r.coh[i];c++;}out.push(k+' quadros '+(s/c).toFixed(2));}}console.log('  al',al,out.join(' · '));}
// T3: cancelamento largo por parede (SBIR)
console.log('T3 cancelamento por limite: detectado? reforço aplicado no vale');
for(const [f0,r] of [[60,0.5],[60,0.7],[60,0.85],[90,0.7],[90,0.85],[90,0.95],[150,0.85]]){const db=Float64Array.from(G,f=>{const p=Math.PI*f/f0;return 75+10*Math.log10((1+r*Math.cos(p))**2+(r*Math.sin(p))**2)});
 const nu=D.findNulls(db);const t=new Float64Array(N).fill(75+2);const a=D.assess({db,source:'mic',q:{}},{fLo:20,fHi:300,minSnr:30,maxThd:10,maxRep:1,cohThr:.7,maxSpatial:5,reflDb:-10,maxRt:.6,calLoaded:true});
 const e=D.autoEQ(D.smooth(db,'var'),t,{fs:FS,fLo:20,fHi:300,maxFilters:10,maxBoost:3,overallBoost:3,maxCut:-20,flatness:1,allowNarrow:true,varyQ:true,restrictToCrossings:true,weight:a.weight,noBoost:a.noBoost,shelfMax:12});
 const q=D.eqDb(e.filters,FS);const i=at(f0);console.log(`  f0 ${f0} r ${r}: vale ${(db[i]-75).toFixed(1)} dB · marcado ${nu.mark[i]?'SIM':'não'} (${nu.list.map(x=>x.f.toFixed(0)).join(',')}) · peso ${a.weight[i].toFixed(2)} · EQ no vale ${q[i].toFixed(1)} dB · ${e.filters.length} filtros`);}
// T4: PEQ 48 x 96 k e analógico
console.log('T4 bell RBJ digital x analógico');
const ana=(f,fc,g,q)=>{const A=Math.pow(10,g/40),s=f/fc,a=1-s*s;return 10*Math.log10((a*a+(s*A/q)**2)/(a*a+(s/A/q)**2))};
for(const [fc,g,q] of [[1000,-6,1],[4000,-6,1],[8000,-6,1],[12000,-6,1],[16000,-6,1]]){const o=[];for(const fs of [48000,96000]){const d=D.filterDb({type:'PK',fc,gain:g,q},fs);let m=0,fm=0;for(let i=at(20);i<=at(20000);i++){const e=d[i]-ana(G[i],fc,g,q);if(Math.abs(e)>Math.abs(m)){m=e;fm=G[i]}}o.push(`${fs/1000}k: ${m.toFixed(2)} dB em ${fm.toFixed(0)} Hz`)}console.log('  ',fc,g,'Q'+q,o.join(' | '));}
// T5: sub com atraso maior que a busca
console.log('T5 sub mais longe / com latência, busca ±5 ms');
const mk=(secs,g)=>{const h=D.sectionsCx(secs,FS,G),k=Math.pow(10,g/20);return{re:h.re.map(v=>v*k),im:h.im.map(v=>v*k)}};
for(const ms of [0,2,4,6,8,12])for(const rg of [5,20]){const S=mk([...D.xoSections('HP','BW12',30,FS),...D.xoSections('LP','BW12',250,FS)],0),T=mk(D.xoSections('HP','BW12',60,FS),0);
 const w=[{name:'Sub',kind:'sub',...S,pk:ms*48,fs:FS,safeLo:30,safeHi:200},{name:'PA',kind:'woofer',...T,pk:0,fs:FS,safeLo:60,safeHi:18000}];
 const r=D.designCrossover(w,{target:new Float64Array(N),slopes:['LR24','LR48','BW24','LR12'],delayRange:rg,allowInvert:true,peqMax:4,maxBoost:3,eqFs:FS,fixed:[],limits:null});
 console.log(`  sub +${ms} ms, busca ±${rg}: PA delay ${(r.ways[1].delayMs-r.ways[0].delayMs).toFixed(2)} pol ${r.ways[1].pol} · perda no corte ${r.pairs[0].sumLoss.toFixed(2)} dB · Δfase ${r.pairs[0].phaseDiff.toFixed(0)}° · planura ${r.flatness.toFixed(2)}`);}
}
{
const D=require(LIB),G=D.GRID,N=G.length,FS=48000,PPO=D.PPO,at=f=>G.findIndex(g=>g>=f);
let sd=1;const u=()=>{sd=(sd*16807)%2147483647;return sd/2147483647};const gauss=()=>Math.sqrt(-2*Math.log(u()))*Math.cos(2*Math.PI*u());
const crit={fLo:20,fHi:300,minSnr:30,maxThd:10,maxRep:1,cohThr:.7,maxSpatial:5,reflDb:-10,maxRt:.6,calLoaded:true};
function measure(RT,noiseDb,T=3,POST=2){const sw=D.logSweep(FS,T,15,22000),len=Math.round(FS*(T+.35+POST)),n=D.nextPow2(len+FS*8);
 const a=new Float64Array(n),ai=new Float64Array(n),h=new Float64Array(n),hi=new Float64Array(n);const x=new Float64Array(len);x.set(sw,Math.round(.35*FS));a.set(x);
 h[480]=1;for(let i=0;i<Math.min(FS*8,n-481);i++)h[480+i]+=gauss()*.03*Math.pow(10,-3*(i/FS)/RT);
 D.fft(a,ai);D.fft(h,hi);for(let k=0;k<n;k++){const r=a[k]*h[k]-ai[k]*hi[k];ai[k]=a[k]*hi[k]+ai[k]*h[k];a[k]=r;}D.fft(a,ai,true);
 const y=new Float64Array(len);let pk=0;for(let i=0;i<len;i++)pk=Math.max(pk,Math.abs(a[i]));const g=.3/pk;for(let i=0;i<len;i++)y[i]=a[i]*g+gauss()*Math.pow(10,noiseDb/20);
 const ir=D.deconvolve(y,x,FS,15,22000),w=D.windowIR(ir,FS),db=D.irToResponse(w.ir,FS);
 const q=D.analyzeSweep({ir,irs:null,pks:[w.peakIndex],pk:w.peakIndex,fs:FS,T,f1:15,f2:22000,winL:125,winR:500,peakIn:-10.5});return{ir,db,q,pk:w.peakIndex,as:D.assess({db,source:'mic',q},crit)};}
console.log('A) cadeia completa (sweep 3 s, ruído -80 dBFS)');
for(const RT of [.5,1,1.5,2,2.5,3,4,5]){const m=measure(RT,-80),b=m.q.rt.map(x=>x.t20?x.t20.toFixed(2):'–').join(' ');
 // protótipo: ruído lido ANTES do som (após os harmônicos), janela igual
 const Lw=6000,n=30000,noi=D.smooth(D.irToResponse(seg(m.ir,m.pk-Math.round(1.65*FS),n),FS),6),sig=D.smooth(D.irToResponse(seg(m.ir,m.pk-Lw,n),FS),6);const med=a=>Array.from(a).slice(at(20),at(300)).sort((p,q)=>p-q)[(at(300)-at(20))>>1];
 console.log(` RT ${RT}: T20 63..4k [${b}] · SNR mediana app ${med(m.q.snr).toFixed(0)} dB, protótipo ${med(sig.map((v,i)=>v-noi[i])).toFixed(0)} dB · índice ${m.as.score} · ${m.as.findings.filter(f=>['snr','rt'].includes(f.code)).map(f=>f.sev+':'+f.title).join(' | ')}`);}
console.log(' mesmo RT 3 s sem ruído nenhum:',measure(3,-200).as.findings.filter(f=>['snr','rt'].includes(f.code)).map(f=>f.sev+':'+f.title).join(' | '));
function seg(ir,s,n){const o=new Float64Array(n),t=n>>2;for(let i=0;i<n;i++){let w=1;if(i<t)w=.5-.5*Math.cos(Math.PI*i/t);if(i>n-t)w=.5-.5*Math.cos(Math.PI*(n-i)/t);o[i]=ir[((s+i)%ir.length+ir.length)%ir.length]*w;}return o;}
// protótipo RT com gravação mais longa
console.log('B) protótipo: gravar 5 s e usar cauda longa; T20 pela mesma regressão');
for(const RT of [2,3,4]){const m=measure(RT,-80,3,5);const out=[];for(const fc of [500,1000,2000]){const L=Math.round(4.5*FS),x=D.octaveIR(Float64Array.from({length:L},(_,i)=>m.ir[m.pk+i]),FS,fc);let nz=0;const Q=Math.round(.3*FS);const p=D.octaveIR(Float64Array.from({length:Q*2},(_,i)=>m.ir[(m.pk-Math.round(1.8*FS)+i+m.ir.length)%m.ir.length]),FS,fc);for(let i=Q>>1;i<Q*1.5;i++)nz+=p[i]*p[i]/Q;
 const bl=480,lv=[];for(let b=0;b*bl+bl<=L;b++){let s=0;for(let i=b*bl;i<(b+1)*bl;i++)s+=x[i]*x[i];lv.push(s/bl);}let tc=lv.findIndex((v,i)=>i>3&&v<nz*3.16);if(tc<0)tc=lv.length;let e=0;const E=[];for(let b=tc-1;b>=0;b--){e+=Math.max(0,lv[b]-nz);E[b]=e;}const d=E.map(v=>10*Math.log10(v/E[0]));const P=d.map((v,b)=>[b*.01,v]).filter(p=>p[1]<=-5&&p[1]>=-25);const n=P.length,sx=P.reduce((s,p)=>s+p[0],0),sy=P.reduce((s,p)=>s+p[1],0),sxx=P.reduce((s,p)=>s+p[0]**2,0),sxy=P.reduce((s,p)=>s+p[0]*p[1],0);out.push((-60/((n*sxy-sx*sy)/(n*sxx-sx*sx))).toFixed(2));}console.log(`  RT ${RT}: ${out.join(' / ')}`);}
// C) vales largos: protótipo de detecção (referência 1 oitava, até 1,2 oitava) 
console.log('C) vale largo: app x protótipo, com variação entre posições');
const comb=(f0,r)=>Float64Array.from(G,f=>{const p=Math.PI*f/f0;return 75+10*Math.log10((1+r*Math.cos(p))**2+(r*Math.sin(p))**2)});
const proto=db=>{const a=D.findNulls(db).mark.slice(),fine=D.smooth(db,12),h=PPO;for(let i=0;i<N;i++){if(G[i]>400||G[i]<20)continue;let l=-1e9,r=-1e9;for(let k=Math.max(at(20),i-h);k<i;k++)l=Math.max(l,fine[k]);for(let k=i+1;k<=i+h;k++)r=Math.max(r,fine[k]);if(Math.min(l,r)-fine[i]>5)a[i]=1;}return a;};
for(const [f0,r] of [[60,.5],[60,.7],[90,.5],[90,.7],[90,.85],[150,.7]]){const db=comb(f0,r),i=at(f0),q=D.assess({db,source:'mic',q:{}},crit),t=new Float64Array(N).fill(77),run=mark=>{const w=q.weight.slice();for(let k=0;k<N;k++)if(mark[k])w[k]=Math.min(w[k],.15);const e=D.autoEQ(D.smooth(db,'var'),t,{fs:FS,fLo:20,fHi:300,maxFilters:10,maxBoost:3,overallBoost:3,maxCut:-20,flatness:1,allowNarrow:true,varyQ:true,restrictToCrossings:true,weight:w,noBoost:mark,shelfMax:12});return D.eqDb(e.filters,FS)[i]};console.log(`  ${f0} Hz, reflexão ${(20*Math.log10(r)).toFixed(0)} dB, vale ${(db[i]-75).toFixed(0)} dB: marcado app ${q.noBoost[i]} proto ${proto(db)[i]} · EQ no vale app ${run(q.noBoost).toFixed(1)} proto ${run(proto(db)).toFixed(1)} dB`);}
const hp=Float64Array.from(G,f=>75-10*Math.log10(1+(50/f)**4)+6*Math.exp(-(Math.log2(f/80)**2)/.05));console.log('  falso positivo em caixa normal com queda natural + modo de +6 dB:',proto(hp).slice(0,at(400)).reduce((a,b)=>a+b,0),'pontos');
// D) STI teórico
const th=RT=>{const F=[.63,.8,1,1.25,1.6,2,2.5,3.15,4,5,6.3,8,10,12.5];let m=0;for(const f of F){const v=1/Math.sqrt(1+(2*Math.PI*f*RT/13.8)**2),s=Math.max(-15,Math.min(15,10*Math.log10(v*v/(1-v*v))));const s2=Math.max(-15,Math.min(15,10*Math.log10(v/(1-v))));m+=(s2+15)/30/F.length;}return m};console.log('D) STI teórico',[.4,.8,1.2,2,3].map(r=>r+': '+th(r).toFixed(2)).join(' · '));
}
{
const D=require(LIB),G=D.GRID,N=G.length,FS=48000,PPO=D.PPO,at=f=>G.findIndex(g=>g>=f);
let sd=1;const u=()=>{sd=(sd*16807)%2147483647;return sd/2147483647};const gauss=()=>Math.sqrt(-2*Math.log(u()))*Math.cos(2*Math.PI*u());
const crit={fLo:20,fHi:300,minSnr:30,maxThd:10,maxRep:1,cohThr:.7,maxSpatial:5,reflDb:-10,maxRt:.6,calLoaded:true};
const S={fs:FS,fLo:20,fHi:300,maxFilters:10,maxBoost:3,overallBoost:3,maxCut:-20,flatness:1,allowNarrow:true,varyQ:true,restrictToCrossings:true,shelfMax:12};
const comb=(f0,r)=>Float64Array.from(G,f=>{const p=Math.PI*f/f0;return 75+10*Math.log10((1+r*Math.cos(p))**2+(r*Math.sin(p))**2)});
const proto=db=>{const a=D.findNulls(db).mark.slice(),fine=D.smooth(db,12),h=PPO;for(let i=0;i<N;i++){if(G[i]>400||G[i]<20)continue;let l=-1e9,r=-1e9;for(let k=Math.max(at(20),i-h);k<i;k++)l=Math.max(l,fine[k]);for(let k=i+1;k<=i+h;k++)r=Math.max(r,fine[k]);if(Math.min(l,r)-fine[i]>5)a[i]=1;}return a;};
console.log('C2) vale largo, alvo plano com nível automático');
for(const [f0,r] of [[60,.5],[60,.7],[90,.5],[90,.7],[90,.85],[150,.5],[150,.7],[150,.85]]){const db=comb(f0,r),i=at(f0),q=D.assess({db,source:'mic',q:{}},crit),z=new Float64Array(N),L=D.autoLevel(db,z,at(20),at(300)),t=new Float64Array(N).fill(L);const run=(mark,cap)=>{const w=q.weight.slice();for(let k=0;k<N;k++)if(mark[k])w[k]=Math.min(w[k],.15);const e=D.autoEQ(D.smooth(db,'var'),t,{...S,weight:w,noBoost:mark});const x=D.eqDb(e.filters,FS);return `${x[i].toFixed(1)} dB (${e.filters.length} filtros, máx ${Math.max(...x).toFixed(1)})`};console.log(`  ${f0} Hz, vale ${(db[i]-L).toFixed(0)} dB do alvo: app marca ${q.noBoost[i]} → EQ no vale ${run(q.noBoost)} | protótipo ${run(proto(db))}`);}
console.log('E) Auto-EQ em sala com modos +8 dB/55 Hz e +6 dB/120 Hz: peso normal x peso derrubado pelo falso ruído');
const m=Float64Array.from(G,f=>75+8*Math.exp(-(Math.log2(f/55)**2)/.02)+6*Math.exp(-(Math.log2(f/120)**2)/.03)),t=new Float64Array(N).fill(75);
for(const [n,s] of [['RT curto, SNR 60',60],['RT 2 s, SNR 29',29],['RT 2,5 s, SNR 23',23],['RT 3 s, SNR 21',21],['RT 4 s, SNR 16',16]]){const as=D.assess({db:m,source:'mic',q:{snr:new Float64Array(N).fill(s)}},crit),e=D.autoEQ(D.smooth(m,'var'),t,{...S,weight:as.weight,noBoost:as.noBoost}),x=D.eqDb(e.filters,FS);let a=0,b=0,c=0;for(let i=at(30);i<at(300);i++){a+=(m[i]-75)**2;b+=(m[i]+x[i]-75)**2;c++;}console.log(`  ${n}: peso ${as.weight[at(60)].toFixed(2)} · ${e.filters.length} filtros · desvio ${Math.sqrt(a/c).toFixed(2)} → ${Math.sqrt(b/c).toFixed(2)} dB · índice ${as.score}`);}
console.log('F) coerência de sinais independentes no ritmo real (atualização a cada NOVO amostras, janela múltipla)');
const Len=FS*30,x=new Float64Array(Len),y=new Float64Array(Len);for(let i=0;i<Len;i++){x[i]=gauss();y[i]=gauss();}
for(const novo of [4096,8192])for(const al of [.5,.85,.95,1]){const bs=D.tfPlan('mtw');let acc=[0,0,0],cn=0;for(let end=48000*2;end<Len;end+=novo){for(const b of bs){const hop=b.N/2,nf=Math.max(1,Math.min(12,Math.round(novo/hop))),ak=Math.pow(al,1/nf);for(let j=nf-1;j>=0;j--){const e=end-j*hop;D.tfAdd(b,y.subarray(e-b.N,e),x.subarray(e-b.N,e),ak);}}
 if(end>FS*8&&((end/novo)|0)%24===0){const r=D.tfRead(bs,FS,'cx',G);[[30,120],[300,900],[3000,12000]].forEach(([a,b],k)=>{let s=0,c=0;for(let i=at(a);i<at(b);i++){s+=r.coh[i];c++;}acc[k]+=s/c;});cn++;}}
 console.log(`  a cada ${novo}: média ${al}: 30–120 Hz ${(acc[0]/cn).toFixed(2)} · 300–900 ${(acc[1]/cn).toFixed(2)} · 3–12 kHz ${(acc[2]/cn).toFixed(2)}`);}
// G) EQ acima da transição: janela longa x FDW (som direto) com caixa plana em sala viva
console.log('G) caixa PLANA em sala com reflexões: ondulação acima de 500 Hz (1/6 oit)');
for(const RT of [.5,1,2]){const n=1<<17,ir=new Float64Array(n),pk=4800;ir[pk]=1;[[9.3,.4],[13.1,.35],[17.7,.3],[23,.25]].forEach(([ms,g])=>ir[pk+Math.round(ms*48)]=g);for(let i=Math.round(.03*FS);i<RT*FS;i++)ir[pk+i]+=gauss()*.012*Math.pow(10,-3*(i/FS)/RT);
 const sm=d=>{const s=D.smooth(d,6);let a=0,b=0,c=0;for(let i=at(500);i<at(10000);i++){a+=s[i];c++;}a/=c;for(let i=at(500);i<at(10000);i++)b+=(s[i]-a)**2;return Math.sqrt(b/c).toFixed(2)};const f=D.fdwResponse(ir,pk,FS,8);console.log(`  RT ${RT}: janela 500 ms ±${sm(D.irToResponse(D.windowIR(ir,FS).ir,FS))} dB · FDW 8 ciclos ±${sm(D.cxDb(f.re,f.im))} dB`);}
}
{
const D=require(LIB),G=D.GRID,N=G.length,FS=48000,PPO=D.PPO,at=f=>G.findIndex(g=>g>=f);
const dB=(r,i)=>20*Math.log10(Math.hypot(r,i)+1e-12);
console.log('H) conferência do guia');
for(const t of ['LR12','LR24','LR48','BW18','BW24']){const a=D.sectionsCx(D.xoSections('LP',t,1000,FS),FS,G),b=D.sectionsCx(D.xoSections('HP',t,1000,FS),FS,G),i=at(1000);const ph=((Math.atan2(b.im[i],b.re[i])-Math.atan2(a.im[i],a.re[i]))*180/Math.PI+720)%360;const mx=s=>{let m=0;for(let k=at(50);k<at(15000);k++){const v=dB(a.re[k]+s*b.re[k],a.im[k]+s*b.im[k]);if(Math.abs(v)>Math.abs(m))m=v}return m.toFixed(2)};console.log(`  ${t}: cada via ${dB(a.re[i],a.im[i]).toFixed(1)} dB, fase relativa ${ph.toFixed(0)}° · desvio máx da soma normal ${mx(1)} / invertida ${mx(-1)} dB`);}
const r10=10**-.5;console.log('  10 dB de diferença: +'+(20*Math.log10(1+r10)).toFixed(2)+' / '+(20*Math.log10(1-r10)).toFixed(2));
const mk=(secs,g=0)=>{const h=D.sectionsCx(secs,FS,G),k=10**(g/20);return{re:h.re.map(v=>v*k),im:h.im.map(v=>v*k)}};
const X=D.xoSections;
const worst=(r,p)=>{const a=r.procs[p.a],b=r.procs[p.b];let m=0,fm=0,f1=0,f2=0;for(let i=at(p.fc/2);i<=at(p.fc*2);i++){const la=dB(a.re[i],a.im[i]),lb=dB(b.re[i],b.im[i]);if(Math.abs(la-lb)>10)continue;f1=f1||G[i];f2=G[i];let d=(Math.atan2(b.im[i],b.re[i])-Math.atan2(a.im[i],a.re[i]))*180/Math.PI;d=((d+900)%360)-180;if(Math.abs(d)>Math.abs(m)){m=d;fm=G[i]}}return `pior fase ${m.toFixed(0)}° em ${fm.toFixed(0)} Hz (faixa ${f1.toFixed(0)}–${f2.toFixed(0)})`};
console.log('I) fase ao longo da sobreposição (níveis a até 10 dB) x só no corte; sub +6 e +8 ms');
for(const ms of [4,6,8])for(const rg of [5,20]){const w=[{name:'Sub',kind:'sub',...mk([...X('HP','BW12',30,FS),...X('LP','BW12',250,FS)]),pk:ms*48,fs:FS,safeLo:30,safeHi:200},{name:'PA',kind:'woofer',...mk(X('HP','BW12',60,FS)),pk:0,fs:FS,safeLo:60,safeHi:18000}];
 const r=D.designCrossover(w,{target:new Float64Array(N),slopes:['LR24','LR48','BW24','LR12'],delayRange:rg,allowInvert:true,peqMax:4,maxBoost:3,eqFs:FS,fixed:[],limits:null});const p=r.pairs[0];console.log(`  +${ms} ±${rg}: corte ${p.fc.toFixed(0)} ${p.lpType}/${p.hpType} · Δfase no corte ${p.phaseDiff.toFixed(0)}° · ${worst(r,p)} · pol ${r.ways[1].pol}`);
 if(ms===6){const k=10**(6/20),s=G.map((_,i)=>dB(r.procs[0].re[i]*k+r.procs[1].re[i],r.procs[0].im[i]*k+r.procs[1].im[i])-r.Lsys);console.log('     com sub +6 dB, soma em 50/80/100/125/160/200 Hz: '+[50,80,100,125,160,200].map(f=>s[at(f)].toFixed(1)).join(' '));}}
console.log('J) proteção do sub: HP na via mais grave e reforço em graves');
for(const [n,fb] of [['sub com queda em 35 Hz',35],['sub com queda em 45 Hz',45]]){const w=[{name:'Sub',kind:'sub',...mk([...X('HP','BW24',fb,FS),...X('LP','BW12',250,FS)]),pk:0,fs:FS,safeLo:20,safeHi:200},{name:'PA',kind:'woofer',...mk(X('HP','BW12',60,FS)),pk:0,fs:FS,safeLo:60,safeHi:18000}];
 const r=D.designCrossover(w,{target:new Float64Array(N),slopes:['LR24','LR48','BW24','LR12'],delayRange:5,allowInvert:true,peqMax:8,maxBoost:3,eqFs:FS,fixed:[],limits:D.PA2});const e=D.eqDb(r.ways[0].peq,FS);console.log(`  ${n}: HP do sub ${JSON.stringify(r.ways[0].hp)} · PEQ ${r.ways[0].peq.map(f=>`${f.fc}Hz ${f.gain} Q${f.q}`).join(', ')} · reforço em 20/25/30 Hz ${[20,25,30].map(f=>e[at(f)].toFixed(1)).join('/')}`);}
console.log('K) reforço estreito em vale raso (que não é marcado como cancelamento)');
const S={fs:FS,fLo:20,fHi:300,maxFilters:10,maxBoost:3,overallBoost:3,maxCut:-20,flatness:1,allowNarrow:true,varyQ:true,restrictToCrossings:false,shelfMax:12};const crit={fLo:20,fHi:300,minSnr:30,maxThd:10,maxRep:1,cohThr:.7,maxSpatial:5,reflDb:-10,maxRt:.6,calLoaded:true};
for(const [f0,g,q] of [[80,-4,8],[120,-5,8],[120,-5,12],[160,-6,10],[250,-5,10]]){const d=D.filterDb({type:'PK',fc:f0,gain:g,q},FS),m=Float64Array.from(d,v=>75+v),as=D.assess({db:m,source:'mic',q:{}},crit),r=D.autoEQ(D.smooth(m,'var'),new Float64Array(N).fill(75),{...S,weight:as.weight,noBoost:as.noBoost});console.log(`  vale ${g} dB Q${q} em ${f0} Hz: marcado ${as.noBoost[at(f0)]} → ${r.filters.map(f=>`${f.fc.toFixed(0)}Hz ${f.gain.toFixed(1)}dB Q${f.q.toFixed(1)}`).join(', ')||'nenhum filtro'}`);}
console.log('  Q máx. de reforço permitido: '+[40,66,100,150,199,250].map(f=>f+'Hz:'+D.maxQ(f,3,S).toFixed(1)).join(' '), '| corte 250Hz:',D.maxQ(250,-3,S).toFixed(1));
console.log('L) curva-alvo padrão, queda de 200 Hz a 16 kHz:');
const base={lfCut:0,hfCut:0,lfRise:{gain:4,start:25,end:150}};for(const [s,o] of [[.5,1000],[.5,200],[.8,200]]){const t=D.targetShape({...base,hfFall:{start:o,slope:s}});console.log(`  ${s} dB/oit a partir de ${o}: ${(t[at(16000)]-t[at(200)]).toFixed(1)} dB`);}
console.log('M) BW18 na busca: sub com queda natural 2ª ordem no topo');
for(const [n,sl] of [['lista automática',['LR24','LR48','BW24','LR12']],['+BW18 e BW12',['LR24','LR48','BW24','LR12','BW18','BW12']]])for(const fb of [55,75]){const w=[{name:'Sub',kind:'sub',...mk([...X('HP','BW12',30,FS),...X('LP','BW12',180,FS)]),pk:0,fs:FS,safeLo:30,safeHi:150},{name:'PA',kind:'woofer',...mk(X('HP','BW12',fb,FS)),pk:0,fs:FS,safeLo:fb,safeHi:18000}];
 const r=D.designCrossover(w,{target:new Float64Array(N),slopes:sl,delayRange:20,allowInvert:true,peqMax:0,maxBoost:3,eqFs:FS,fixed:[],limits:null}),p=r.pairs[0];console.log(`  ${n}, top com queda em ${fb} Hz: LP ${p.lpFc.toFixed(0)} ${p.lpType} / HP ${p.hpFc.toFixed(0)} ${p.hpType} · planura ${r.flatness.toFixed(2)} · ${worst(r,p)}`);}
console.log('N) Dc = 0,057·√(QV/RT):',[[5,60,.5],[5,3000,2.5],[15,3000,2.5]].map(([q,v,r])=>`Q${q} V${v} RT${r}: ${(.057*Math.sqrt(q*v/r)).toFixed(1)} m`).join(' · '));
console.log('O) cadeia de polaridade: medição invertida é avisada?');{const n=1<<17,ir=new Float64Array(n);ir[4800]=-1;const q=D.analyzeSweep({ir,irs:null,pks:[4800],pk:4800,fs:FS,T:3,f1:15,f2:22000,winL:125,winR:500,peakIn:-10});console.log('  campos:',Object.keys(q).join(','),'· alertas:',D.assess({db:new Float64Array(N).fill(75),source:'mic',q},crit).findings.map(f=>f.code).join(','));}
}
{
const A=require(LIB),B=copia([FIX_BW]),P=copia([FIX_BW, FIX_Q, FIX_LO]);
const G=A.GRID,N=G.length,FS=48000,at=f=>G.findIndex(g=>g>=f),dB=(r,i)=>20*Math.log10(Math.hypot(r,i)+1e-12);let sd=1;const u=()=>{sd=(sd*16807)%2147483647;return sd/2147483647};const gauss=()=>Math.sqrt(-2*Math.log(u()))*Math.cos(2*Math.PI*u());
console.log('P) BW18: app x fórmula de Butterworth |H|² = 1/(1+(f/fc)^6), fc 100 Hz (passa-altas)');
for(const [n,D] of [['app',A],['corrigido',B]]){const h=D.sectionsCx(D.xoSections('HP','BW18',100,FS),FS,G),l=D.sectionsCx(D.xoSections('LP','BW18',100,FS),FS,G);console.log(`  ${n}: `+[50,80,100,125,200].map(f=>{const i=at(f);return f+'Hz '+dB(h.re[i],h.im[i]).toFixed(1)+' (teoria '+(-10*Math.log10(1+(100/G[i])**6)).toFixed(1)+')'}).join(' · '));for(const s of [1,-1]){let m=0;for(let i=at(20);i<at(2000);i++){const v=dB(l.re[i]+s*h.re[i],l.im[i]+s*h.im[i]);if(Math.abs(v)>Math.abs(m))m=v}console.log(`     soma ${s>0?'normal':'invertida'}: desvio máx ${m.toFixed(2)} dB`);}}
const mk=(D,secs)=>D.sectionsCx(secs,FS,G);
// efeito: usuário escolhe BW18; o processador aplica o BW18 verdadeiro
const base=D=>({target:new Float64Array(N),delayRange:10,allowInvert:true,peqMax:0,maxBoost:3,eqFs:FS,fixed:[],limits:null});
for(const [n,D] of [['app',A],['corrigido',B]]){const S=mk(B,[...B.xoSections('HP','BW12',30,FS),...B.xoSections('LP','BW12',400,FS)]),T=mk(B,B.xoSections('HP','BW12',40,FS));const w=[{name:'Sub',kind:'sub',...S,pk:0,fs:FS,safeLo:30,safeHi:200},{name:'PA',kind:'woofer',...T,pk:0,fs:FS,safeLo:60,safeHi:18000}];const r=D.designCrossover(w,{...base(D),slopes:['BW18']});
 const out=r.ways.map((c,k)=>{const F=B.sectionsCx([...B.xoSections('HP',c.hp&&c.hp.type,c.hp&&c.hp.fc,FS),...B.xoSections('LP',c.lp&&c.lp.type,c.lp&&c.lp.fc,FS)],FS,G),g=10**(c.gain/20)*c.pol;return{re:G.map((f,i)=>{const p=-2*Math.PI*f*c.delayMs/1000,a=w[k].re[i]*F.re[i]-w[k].im[i]*F.im[i],b=w[k].re[i]*F.im[i]+w[k].im[i]*F.re[i];return g*(a*Math.cos(p)-b*Math.sin(p))}),im:G.map((f,i)=>{const p=-2*Math.PI*f*c.delayMs/1000,a=w[k].re[i]*F.re[i]-w[k].im[i]*F.im[i],b=w[k].re[i]*F.im[i]+w[k].im[i]*F.re[i];return g*(a*Math.sin(p)+b*Math.cos(p))})}});
 let m=0,q=0,c=0,pe=0;for(let i=at(50);i<at(500);i++){const v=dB(out[0].re[i]+out[1].re[i],out[0].im[i]+out[1].im[i])-r.Lsys,pr=dB(r.sum.re[i],r.sum.im[i])-r.Lsys;q+=v*v;c++;if(Math.abs(v)>Math.abs(m))m=v;pe=Math.max(pe,Math.abs(v-pr));}console.log(`  usuário escolhe BW18, ${n}: corte ${r.pairs[0].fc.toFixed(0)} Hz · previsão erra até ${pe.toFixed(1)} dB · soma REAL 50–500 Hz ±${Math.sqrt(q/c).toFixed(2)} RMS, máx ${m.toFixed(1)} dB`);}
{const t=mk(B,B.xoSections('HP','BW12',900,FS)),pr=mk(B,B.xoSections('HP','BW18',1500,FS)),m={re:t.re.map((r,i)=>r*pr.re[i]-t.im[i]*pr.im[i]),im:t.re.map((r,i)=>r*pr.im[i]+t.im[i]*pr.re[i])};for(const [n,D] of [['app',A],['corrigido',B]]){const d=D.deembed(m,'BW18',1500,FS);console.log(`  desconto da proteção BW18 1,5 kHz, ${n}: erro em 1,5/2/3 kHz `+[1500,2000,3000].map(f=>(dB(d.re[at(f)],d.im[at(f)])-dB(t.re[at(f)],t.im[at(f)])).toFixed(1)).join(' / ')+' dB');}}
console.log('Q) reforço abaixo da queda natural do sub');
for(const fb of [35,45])for(const [n,D] of [['app',A],['protótipo',P]]){const w=[{name:'Sub',kind:'sub',...mk(B,[...B.xoSections('HP','BW24',fb,FS),...B.xoSections('LP','BW12',250,FS)]),pk:0,fs:FS,safeLo:20,safeHi:200},{name:'PA',kind:'woofer',...mk(B,B.xoSections('HP','BW12',60,FS)),pk:0,fs:FS,safeLo:60,safeHi:18000}];const r=D.designCrossover(w,{...base(D),slopes:['LR24','LR48','BW24','LR12'],peqMax:8,limits:D.PA2}),e=D.eqDb(r.ways[0].peq,FS);console.log(`  queda em ${fb} Hz, ${n}: reforço em 20/25/30/${fb} Hz ${[20,25,30,fb].map(f=>'+'+e[at(f)].toFixed(1)).join(' ')} · planura ${r.flatness.toFixed(2)}`);}
console.log('R) vales rasos: Q de reforço livre x limitado a 2');
const S={fs:FS,fLo:20,fHi:300,maxFilters:10,maxBoost:3,overallBoost:3,maxCut:-20,flatness:1,allowNarrow:true,varyQ:true,restrictToCrossings:false,shelfMax:12};
for(const [f0,g,q] of [[80,-4,8],[120,-5,8],[160,-6,10],[90,-4,1]])for(const [n,D] of [['app',A],['Q≤2',P]]){const m=Float64Array.from(D.filterDb({type:'PK',fc:f0,gain:g,q},FS),v=>75+v),r=D.autoEQ(D.smooth(m,'var'),new Float64Array(N).fill(75),S),e=D.eqDb(r.filters,FS);console.log(`  ${g} dB Q${q} ${f0} Hz ${n}: ${r.filters.map(f=>`${f.gain.toFixed(1)} Q${f.q.toFixed(1)}`).join(', ')||'nenhum'} · no vale +${e[at(f0)].toFixed(1)}`);}
console.log('S) checagens independentes');
{// THD: y = x + a x²  (2ª harm = a/2) e 3ª
 const T=3,x=A.logSweep(FS,T,15,22000),len=Math.round(FS*(T+2.35)),X=new Float64Array(len),Y=new Float64Array(len);x.forEach((v,i)=>{X[i+16800]=v;Y[i+17280]=.3*(v+.06*v*v)});for(let i=0;i<len;i++)Y[i]+=gauss()*1e-5;const ir=A.deconvolve(Y,X,FS,15,22000),w=A.windowIR(ir,FS),q=A.analyzeSweep({ir,irs:null,pks:[w.peakIndex],pk:w.peakIndex,fs:FS,T,f1:15,f2:22000,winL:125,winR:500,peakIn:-10});console.log('  THD real 3,0% → app '+[100,1000,5000].map(f=>(100*10**(-q.thdR[at(f)]/20)).toFixed(2)+'%').join(' / ')+' · atraso 10,000 ms → '+w.delayMs.toFixed(3));}
console.log('  ponderação A em 31,5/100/1k/10k: '+[31.5,100,1000,10000].map(f=>A.weightDb('A',f).toFixed(1)).join(' / ')+' (IEC −39,4 / −19,1 / 0 / −2,5)');
{const Len=FS*12,x=new Float64Array(Len);for(let i=0;i<Len;i++)x[i]=gauss()*.1;const c=A.biquad('PK',200,6,2,FS),y=new Float64Array(Len);let x1=0,x2=0,y1=0,y2=0;for(let i=0;i<Len;i++){const o=c.b0*x[i]+c.b1*x1+c.b2*x2-c.a1*y1-c.a2*y2;x2=x1;x1=x[i];y2=y1;y1=o;y[i]=o;}const bs=A.tfPlan('mtw');for(let e=FS;e<Len;e+=4096)for(const b of bs)A.tfAdd(b,y.subarray(e-b.N,e),x.subarray(e-b.N,e),1);const r=A.tfRead(bs,FS),f=A.filterDb({type:'PK',fc:200,gain:6,q:2},FS);let m=0;for(let i=at(40);i<at(16000);i++)m=Math.max(m,Math.abs(r.db[i]-f[i]));console.log('  tempo real x filtro conhecido (+6 dB, 200 Hz): erro máx '+m.toFixed(2)+' dB 40 Hz–16 kHz');}
{const p=A.pinkNoise(FS),b=A.tfPlan('15')[0];for(let e=0;e+32768<=p.length;e+=16384)A.tfAdd(b,p.subarray(e,e+32768),p.subarray(e,e+32768),1);const v=Array.from(A.bandPower(b,b.Syy,FS,3,A.bandCenters(3,31,16000)));console.log('  RTA 1/3 oit com ruído rosa: variação '+(Math.max(...v)-Math.min(...v)).toFixed(2)+' dB de 31 Hz a 16 kHz');let s=0,k=0;for(const z of p){s+=z*z;k=Math.max(k,Math.abs(z))}console.log('  fator de crista do ruído rosa '+(20*Math.log10(k/Math.sqrt(s/p.length))).toFixed(1)+' dB');}
}
