# Auditoria técnica — AutoEQ Meter

Data: 11/12/2026. Escopo: código em `dsp.js`, `app.js`, `xover.js` e `index.html`.

**Como foi feita:** leitura do código e testes sintéticos isolados (`testes/auditoria-diag.js`, `testes/auditoria-fdw.js`, `testes/verificar.js`).

**O que não foi feito:**
- Nenhum processador foi acessado; o app não tem controle de hardware, só gera folhas de texto.
- **Nenhuma validação acústica real foi feita.** Todos os testes são sintéticos.

**Legenda:**
- **[C]** comportamento confirmado no código ou por teste.
- **[H]** hipótese.
- **[D]** limitação dos dados.
- **[R]** recomendação.

---

## 0. Situação das correções

**Prioridade 1 aplicada em 11/12/2026.** Testes: `testes/auditoria-diag.js` dá 14 aprovados, 1 reprovado (L10, prioridade 2) e 1 limitação dos dados (L7). `testes/verificar.js` e o navegador conferidos.

| Achado | O que mudou | Evidência |
|---|---|---|
| A1 janela | A janela começa 1 ms antes do **início do som** (−20 dB do pico, até 40 ms antes), não 2 ms antes do pico (`onsetIndex`, `fdwResponse` em dsp.js) | Sub LR24 80 Hz: erro de 4,1 dB / 35° → **0,04 dB / 0,3°**; L14b aprovado |
| A2 picos | O painel virou "Picos do impulso (informativo)", sem o verbo "atrasar". O desempate do cálculo usa a diferença de **atraso de grupo no corte**, não o pico (`groupDelay` em dsp.js) | Sub + médio-grave + agudo: antes médio-grave invertido, 0,38 dB RMS (máx. 0,88); agora tudo normal, 0,34 (máx. 0,68). Demo com sala: delay sub→PA 2,74 ms contra 2,84 ms da força bruta, mesmo erro (1,52 × 1,51 dB). Arquivo importado = medição direta |
| A3/A4 importação | Compensação de delay e ajuste de nível por arquivo; confirmação obrigatória de referência e escala comuns, zerada a cada arquivo novo; **recusa** o cálculo sem confirmação, com origens misturadas ou com sessões diferentes; avisos de magnitude linear, normalização e linhas ignoradas | Navegador: sem confirmação, recusa; agudo exportado com 2 ms de compensação dá 2,28 ms sem o campo e 0,28 ms (= original) com "2" |
| A10 agudo/médio | Com faixa segura genérica, o passa-altas fica **⚠ provisório** na tabela e nos avisos, e a folha exportada começa com "ATENÇÃO — LEIA ANTES DE PROGRAMAR" | Demo: médio e agudo marcados |

**Prioridade 2 aplicada em 11/12/2026.** `testes/auditoria-diag.js`: **15 aprovados, 0 reprovados, 1 limitação dos dados (L7)**. `testes/verificar.js` sem mudança nos resultados do crossover (0,17 dB RMS).

| Achado | O que mudou | Evidência |
|---|---|---|
| A6 várias posições | `positionReport` (dsp.js) e a tabela "Efeito previsto por posição" no app: erro RMS antes/depois por posição, descontado o nível de cada uma, com aviso de piora geral (> 0,5 dB) ou localizada (> 3 dB). As posições da média aparecem como *ajuste* e as outras visíveis como *validação* | L10 aprovado: pos. 1 2,43→1,11 dB, pos. 2 2,43→3,80 dB, aviso "piora até 6,0 dB perto de 80 Hz". Demo do navegador: as 3 posições melhoram no geral (−1,1 a −1,7 dB) e pioram 4–5 dB em frequências isoladas, o que é apontado |
| A5 correção duplicada | Campo "EQ de sala no processador durante a medição" (plano / com o EQ deste app / outro, não sei), gravado em cada medição. A média herda o estado ou fica "misto". Com estado desconhecido ou misto, o cálculo pede confirmação. Cada exportação diz se é **substituição completa**, **incremental** ou **estado desconhecido** | Navegador: média de posições planas → "substituição completa" |
| A5/A9 objetivos | O crossover tem um alvo próprio (**plano** por padrão; a curva da sala é opcional). O PEQ por via limita Q ≤ 2 abaixo de 300 Hz (`qCapLF`). O texto "o que este cálculo otimiza e o que não avalia" fica no app | Demo do crossover: PEQ do grave 173 Hz e 241 Hz com Q 2,0; resultado dos testes de crossover inalterado |
| Tela | Magnitude em cima e **fase** embaixo (aba padrão), com fase prevista do EQ e fase em tempo real com o ruído rosa | Placa simulada com passa-altas de 2ª ordem em 200 Hz (Q 1,085): fase medida 147,9° / 89,9° / 23,6° / 5,3° em 100 / 200 / 500 / 2000 Hz; teórica 148,4° / 90,0° / 23,7° / 5,3° |

**Prioridade 3 aplicada em 11/12/2026.** `testes/auditoria-diag.js`: **19 aprovados, 0 reprovados, 1 limitação (L7)**. `testes/verificar.js` com os mesmos resultados de antes nos casos antigos (0,17 / 0,17 / 0,17 / 0,31 dB RMS) e um caso novo de cortes assimétricos.

| Achado | O que mudou | Evidência |
|---|---|---|
| A7 cortes assimétricos | Passa-baixas e passa-altas com frequência (até ±1/3 oit) e inclinação independentes. O app calcula **duas soluções completas** (cortes iguais e independentes) e só usa a assimétrica se o custo global da soma final cair ≥ 0,02. O passa-altas nunca desce abaixo do limite seguro da busca simétrica. Opção "Permitir cortes diferentes em cada via" | Duas vias com queda natural íngreme no grave e suave no agudo, sem EQ por via: cálculo independente 0,49 → **0,24 dB RMS** (máx. 1,64 → 1,19), com LP LR24 / HP BW24. Previsão = cálculo independente (0,000 dB). Com EQ por via, os casos antigos continuam simétricos. L15/L15b aprovados |
| A13 + seção 5 | Pesos explícitos (`Wt` em dsp.js) e valor de cada termo por par e global no quadro "Função de custo". **Refino global** dos delays com todas as vias juntas (só aceita se o custo cair). Headroom por via e número de filtros informados. A variação espacial está declarada como fora do custo | L16 aprovado. A coerência ponderada pela sobreposição de energia, proposta na seção 5, foi testada e **rejeitada**: piorou o caso PA2 de 0,17 para 0,24 dB. Ficou a gaussiana, com o motivo comentado no código |
| A12 reflexões | Aviso quando uma reflexão a até −10 dB do som direto cai dentro da janela usada na frequência de corte (`fdwLength`). Arquivos importados: aviso de que não dá para checar | L17 aprovado. Demo do navegador: reflexão de −8 dB a 6 ms dentro da janela de 10,7 ms em 750 Hz, avisada para grave e médio |
| Desempenho | A busca de atraso usa rotação incremental em vez de seno e cosseno a cada passo | `verificar.js`: 40 s → 7,6 s, resultados idênticos. Demo no navegador: 1,8 s |

**Prioridade 4 aplicada em 11/12/2026.** `testes/auditoria-diag.js`: **23 aprovados, 0 reprovados, 1 limitação (L7)**. `testes/verificar.js` sem mudança nos resultados.

| Achado | O que mudou | Evidência |
|---|---|---|
| A8 índice | "Confiabilidade" virou **"índice de qualidade (heurístico)"** em toda a interface, com o aviso de que não é probabilidade. A aba Qualidade mostra a conta (base pela cobertura − 25 por erro − 7 por alerta) e uma tabela de critérios verificáveis com valor medido, limite e ✓/✖/"não medido" | L21: componentes recompõem o número exibido (100 − 0 − 7 = 93); reflexão de −6 dB marcada ✖ contra o limite de −10 dB |
| A11 arredondamento | Com o perfil PA2, os filtros de sala ficam guardados já arredondados (cálculo, edição manual e troca de perfil): a tela e a curva prevista são exatamente a folha | L12: diferença tela × folha 0,075 dB → **0** |
| A11 validação do PA2 | Seção "Conferir o EQ no processador (elétrico)": medição da saída do processador com EQ desligado e ligado, comparada com a previsão. Tolerância de 0,25 dB RMS e 0,5 dB máximo | L19 e navegador: processador ideal dá RMS 0,01 dB (✓); Q digitado errado (metade) dá +0,97 dB em 167 Hz (⚠). **A medição com o PA2 real ainda não foi feita** |
| A14 controle de tempo | Botão ⏱ "Sweep de controle": mede de novo a primeira via e compara a chegada (diferença de picos + inclinação da fase na banda da via). Diferença > 0,05 ms → **recusa** o cálculo; sem controle → aviso | L18: 0,03 ms e 2,667 ms (128 amostras) medidos com erro < 0,002 ms. Navegador com placa simulada: estável +0,000 ms; latência alterada em 128 amostras → +2,667 ms e cálculo recusado |
| A15 entradas | A importação de magnitude conta linhas inválidas (`-inf`, `nan`) e frequências repetidas e avisa | L20; navegador: "2 linha(s) com valor inválido… ignorada(s)" |

**Todos os achados A1–A15 foram tratados.** Continuam como limitações que só medições reais resolvem: validação acústica com UMC22 + PA2 + RTA-M (todos os testes são sintéticos), a implementação interna dos filtros do PA2 (agora há um procedimento para medi-la), se o PA2 aceita tipos diferentes de passa-altas e passa-baixas na mesma via, e o formato de exportação do Smaart (sem arquivo de exemplo).

Os números de linha citados abaixo se referem ao código **antes** das correções.

## 1. Resumo executivo

**O que está correto (confirmado por teste):**
- **Soma complexa:** H_total = Σ H_i·G_i·p_i·e^(−j2πfτ_i), com os filtros propostos incluídos (dsp.js:820-829).
  - Duas fontes iguais: +6,02 dB. Polaridade oposta: cancelamento.
  - 60°, 90° e 120°: +4,77, +3,01 e 0 dB.
  - Atraso de 1 ms: −36° em 100 Hz, −180° em 500 Hz e −360° em 1 kHz.
- **LR4 elétrico ideal:** soma plana (erro < 10⁻¹² dB); cada saída com cerca de −6 dB no corte e Δfase de 0°.
- **Resposta acústica:** o app calcula o crossover como filtro elétrico × resposta **medida** da via. Não supõe que "LR24 elétrico = LR4 acústico" [C, dsp.js:820-829]. O teste L6 mostra a diferença: assumir isso daria −3,5 dB de erro.
- **Alinhamento:** procura delay e polaridade avaliando a soma complexa numa **faixa** (fc/3 a 3·fc), não num ponto só. Isso evita a ambiguidade de 360° sem precisar desembrulhar a fase [C, dsp.js:834-856].
- **Quantização:** os parâmetros são arredondados para o PA2 **antes** da previsão final, então a previsão usa os valores digitáveis [C, dsp.js:896-907]. O cálculo independente bateu com a previsão: diferença de 0,000 dB.
- **Validação:** existe validação por medição (botão Verificar), que compara a soma medida com a prevista [C, xover.js:246-269].
- **Vales:** o EQ de sala não reforça nulos e limita o reforço (teste L9: máximo de 2,99 dB com limite de 3 dB).
- **Média de posições:** é energética, não média de dB [C, app.js:868].
- **Sem fase, sem alinhamento:** arquivo sem fase é recusado para crossover (L8).
- **Referência interna:** é capturada depois do controle de nível do app, então mudar esse nível não altera a função de transferência [C, app.js:397-399].

**Principais riscos:**
1. **Janela fixa de 2 ms antes do pico.** Em subwoofers com passa-baixas íngreme, ela corta o início do som e distorce a resposta em até **4,1 dB e 35°** na região de cruzamento sub–PA (achado A1).
2. **Painel de chegada.** Ele sugere delays a partir do pico do impulso, o que é errado entre bandas diferentes (achado A2).
3. **Arquivos importados.** O app supõe a mesma referência de tempo e o mesmo nível em todos os arquivos, sem metadados que comprovem isso (achados A3 e A4).
4. **Um único ponto.** Tudo é otimizado num ponto de medição. O app não mostra quem melhora e quem piora quando há várias posições (achado A6).

**Confiabilidade atual das recomendações:**
- **Boa** para alinhar as vias de **uma** caixa medida em campo próximo ou com pouca reflexão, com a referência de tempo do próprio app.
- **Insuficiente** sem correções para a integração sub–PA com sub de passa-baixas interno íngreme.
- **Condicionada** para arquivos importados.
- **Restrita ao ponto medido** em qualquer caso.

---

## 2. Mapa do fluxo de dados

**Aquisição** (app.js:380-420): Web Audio, `getUserMedia` com o microfone no canal 0 e a referência no canal 1. A referência é **interna** (o sinal enviado ao DAC, depois do ganho de saída) ou um **loopback** físico. Os dois canais vão para um buffer circular num ScriptProcessor.

**Sweep:**
- `recordSweeps` (app.js) gera o sweep logarítmico (`logSweep`).
- `deconvolve` (dsp.js:72): H = Y·X*/(|X|²+ε), com ε pequeno dentro da banda e grande fora dela. Resultado: impulso circular.
- `arrivalIndex` (dsp.js:91): primeiro pico até −3 dB do máximo, procurado até 50 ms antes dele. Esse é o "atraso".
- Daqui o caminho se divide:
  - **Sala:** `windowIR` (125 ms à esquerda, 500 ms à direita) → `irToResponse` → magnitude na grade log (96 pontos/oitava).
  - **Vias:** `fdwResponse` (dsp.js:740): janela de 8 ciclos limitada entre 3 e 384 ms, com **2 ms fixos à esquerda do pico**. A fase fica referida ao pico, e o tempo absoluto fica guardado em `pk`.
- `analyzeSweep` e `assess` (dsp.js:544, 605) produzem SNR, distorção (THD), repetibilidade, reflexões e RT. Disso saem os pesos por frequência e a nota heurística de 0 a 100.

**Ruído rosa:** espectros cruzados com média exponencial → função de transferência, coerência e RTA (app.js:580-660).

**Importação:**
- Magnitude: `parseFreqTable` (dsp.js:170), usada só no EQ de sala.
- Magnitude e fase: `parseCxTable` / `importCx` (dsp.js:184-228). O atraso é estimado pela fase mais "lisa", depois separado e guardado como `pk`.
- **Não há importação específica do Smaart** [C]. Também não foi possível confirmar o formato de exportação do Smaart [D]: a documentação pública consultada não o descreve.

**EQ de sala:**
- `targetShape` + `autoLevel`: alvo com nível ajustado à média da faixa (app.js:114).
- `autoEQ` (dsp.js:312): filtros PK por mínimos quadrados, com limites de reforço, corte e Q, pesos e nulos bloqueados.
- Exportação: `exportAPO`, `exportCamilla`, `exportPA2Room` etc.

**Crossover:**
- `buildWays` (xover.js:207): aplica a calibração e desconta o filtro de proteção (`deembed`).
- `designCrossover` (dsp.js:797):
  1. Nível e faixa útil de cada via.
  2. Para cada par, do grave para o agudo: corte, inclinação, delay e polaridade (`align`).
  3. PEQ de cada via.
  4. Quantização para o PA2.
  5. Refino dos delays.
  6. Soma prevista e "planura".
- Exportação: `exportPA2Xover`, `exportXoverText`, `exportXoverCamilla`.
- `verify` mede a soma real e `verifyReport` a compara com a prevista.

---

## 3. Achados priorizados

### A1 — Janela esquerda fixa de 2 ms corta o início do som de fontes de banda estreita · **ALTA**
- **Onde:** dsp.js:741 (`const L = Math.round(fs * 0.002)`), junto com o pico como referência (dsp.js:91).
- **Comportamento atual [C]:** a janela de cada frequência começa 2 ms antes do pico detectado, qualquer que seja a frequência.
- **Problema:** em fontes com passa-baixas íngreme, a energia começa bem antes do pico, porque o pico fica atrasado pelo atraso de grupo. Truncar esse começo muda magnitude e fase justamente na faixa de cruzamento.
- **Cenário de falha, simulado sem sala** (`testes/auditoria-fdw.js`):
  - Sub com passa-altas de 30 Hz e LR24 interno em 80 Hz: o pico chega **4,4 ms depois** do início do som.
  - Erro da resposta estimada na faixa útil: **4,1 dB e 35° em 146 Hz**.
  - Um sub mais suave (BW12 em 150 Hz): 0,22 dB e 5,4°.
- **Correção proposta [R]:**
  - Lado esquerdo proporcional ao período, por exemplo ≥ 1 ciclo da frequência e no mínimo 2 ms; ou
  - ancorar a janela no início da energia (primeiro ponto acima de, por exemplo, −20 dB do pico), e não no pico.
  - O REW, por exemplo, documenta uma janela gaussiana centrada no pico, com largura inversamente proporcional à frequência ([impulseresponse.html](https://www.roomeqwizard.com/help/help_en-GB/html/impulseresponse.html)).
- **Teste:** `auditoria-fdw.js` deve dar erro menor que 0,5 dB e 5° na faixa até −20 dB nos dois subs.

### A2 — O painel "Há atraso entre as vias" recomenda delays pelo pico do impulso · **ALTA**
- **Onde:** xover.js:114-135 (`arrivals`, `arrivalHtml`); também a nota "só pelo impulso" em `delaysHtml` (xover.js:324).
- **Comportamento atual [C]:** usa o `delayMs` de cada medição, que é o pico de banda larga, e escreve "atrasar X ms" para cada via.
- **Problema:** fontes de bandas diferentes têm atrasos de grupo diferentes. Pico igual não significa fase igual na faixa de sobreposição. O texto avisa que o valor final sai em Calcular, mas mesmo assim apresenta um número como recomendação.
- **Cenário de falha:** teste L14, sub e caixa à **mesma distância física**. O pico do sub chega 0,90 ms depois, e o painel mandaria atrasar a caixa 0,90 ms. Com o sub LR24 de A1, a diferença seria cerca de 4,4 ms.
- **Correção [R]:**
  - Renomear para "diferença entre os picos (informativo)" e retirar o verbo "atrasar".
  - Ou mostrar só o delay obtido pela fase na sobreposição, que é o mesmo `align` do Calcular, aplicado sem filtros.
- **Teste:** L14 deve passar a mostrar "informativo", sem recomendação.

### A3 — Arquivos importados: o app supõe a mesma referência de tempo sem nenhum metadado · **ALTA**
- **Onde:** xover.js:166 (`session: 'arquivo'` para todo arquivo importado); dsp.js:200-228.
- **Comportamento atual [C]:** todos os arquivos ficam marcados com a mesma sessão. A compensação de delay do analisador (OSM, Smaart) e a referência de tempo do REW não são lidas, porque o formato texto não as contém [D].
- **Cenário de falha:** teste L7. O mesmo agudo exportado com 2 ms a mais de referência é aceito sem aviso, e o app calcula outro delay.
- **Correção [R]:**
  1. Campo obrigatório "compensação de delay usada no analisador (ms)" por arquivo.
  2. Mostrar a chegada estimada de cada arquivo e pedir confirmação explícita.
  3. Recusar a recomendação de delay se o usuário não confirmar uma referência comum; nesse caso, permitir só corte e EQ por via.
- **Teste:** L7 deve terminar em recusa ou confirmação obrigatória.

### A4 — Níveis relativos de arquivos importados · **MÉDIA-ALTA**
- **Onde:** dsp.js:200-228; designCrossover em dsp.js:806 (os ganhos saem dos níveis absolutos de cada via).
- **Comportamento atual [C]:** o app supõe que todos os arquivos estão na mesma escala de dB, sem normalização individual. Ele não detecta magnitude linear nem um *offset* de exibição diferente (o teste com magnitude 0,1 linear foi lido como 0,1 dB, sem aviso).
- **Problema:** se cada arquivo foi normalizado ou exportado com *offset* diferente, os ganhos calculados ficam errados.
- **Correção [R]:**
  - Pedir confirmação de "mesma escala e sem normalização".
  - Detectar magnitude provavelmente linear (todos os valores entre 0 e 2).
  - Aceitar um *offset* em dB por arquivo.

### A5 — Correção duplicada e mistura de objetivos (sala × sistema) · **MÉDIA**
- **Onde:**
  - `exportPA2Room` (dsp.js:949) escreve na PEQ de entrada.
  - `designCrossover` (dsp.js:886-894) escreve PEQ por saída e permite Q estreito abaixo de 200 Hz (`allowNarrow: lo < 200`).
  - Não existe registro do estado atual do processador.
- **Problema:**
  - O PEQ por via, em baixa frequência, corrige modos da sala vistos num único ponto. Isso é um objetivo de sala dentro do ajuste de sistema.
  - Se o usuário medir com um EQ já aplicado e exportar de novo, não fica claro se a folha é incremental ou substitui tudo.
- **Correção [R]:**
  - No modo Vias, limitar o PEQ por via a correções largas, ou usar janela curta abaixo do primeiro modo.
  - Registrar na medição "EQ ativo no DSP: sim/não/qual".
  - Marcar a exportação como **substituição completa** ou **incremental**.
- **Teste (proposto):** medir já com o EQ calculado aplicado e recalcular. Não deve aparecer um conjunto equivalente "dobrado".

### A6 — Várias posições: só média, sem relatório por posição · **MÉDIA**
- **Onde:** app.js:865-880. A variação espacial reduz o peso (dsp.js:676-678) [C], mas o resultado é um único EQ.
- **Cenário:** teste L10, duas posições com +9 dB e −9 dB em 80 Hz.
  - O EQ calculado na média melhora a posição 1 (2,67 → 1,18 dB RMS).
  - Piora a posição 2 (2,67 → **4,23** dB RMS).
  - O app não mostra isso.
- **Correção [R]:**
  - Tabela "antes/depois previsto" por posição.
  - Destacar quem piora mais que, por exemplo, 1 dB.
  - Opção de separar posições de ajuste e de validação.
- No crossover só existe otimização num ponto, e isso precisa estar explícito.

### A7 — Mesmo corte e mesma inclinação dos dois lados · **MÉDIA**
- **Onde:** dsp.js:881.
- **Problema:** quando os roll-offs naturais diferem, o melhor crossover acústico pode exigir frequências ou ordens elétricas diferentes em cada via. O app só busca combinações simétricas.
- **Correção [R]:** permitir um afastamento entre o passa-baixas e o passa-altas (±1/3 oitava) e ordens independentes, com penalidade pela soma perdida.

### A8 — A "confiabilidade X/100" é heurística · **MÉDIA**
- **Onde:** dsp.js:699: `100·(0,4+0,6·cobertura) − 25·erros − 7·avisos`.
- **Problema:** o número parece uma porcentagem de confiança, mas não tem método estatístico.
- **Correção [R]:** chamar de "índice de qualidade (heurístico)" e mostrar seus componentes. Associar a confiança da recomendação a critérios verificáveis: repetibilidade, SNR, coerência, reflexão dentro da janela.

### A9 — A curva-alvo do crossover é a mesma da sala · **MÉDIA**
- **Onde:** xover.js:232 (`D.targetShape(A.targetOpts(), G)`).
- **Problema:** o alvo de soma entre vias passa a incluir a curva de casa (reforço de graves, queda nos agudos) definida para a sala. O app também não diferencia aplicações: não há fluxo para fills e delays, nem para sub separado do PA. Isso deveria ser dito.
- **Correção [R]:** alvo próprio do crossover, por padrão plano entre os limites úteis, e texto explicando o objetivo de cada modo e o que ele não avalia.

### A10 — Faixa segura genérica · **MÉDIA** (segurança do transdutor)
- **Onde:** xover.js:6-11 (KINDS) e o padrão de cada layout.
- **Comportamento [C]:** quando os falantes não são conhecidos, os cortes são limitados por valores genéricos. O app já declara isso em "De onde vêm esses números".
- **Correção [R]:** para o agudo, com faixa genérica, exibir o corte como **provisório** e exigir uma confirmação; ou só recomendar cortes iguais ou mais altos que a proteção atual.

### A11 — Filtros do processador · **BAIXA** [H]
- **Onde:** dsp.js:258 (RBJ), 755-781 (Butterworth/LR).
- **Problema:** a previsão supõe que o PEQ e os filtros LR/BW do PA2 seguem as fórmulas RBJ e Butterworth padrão. Isso **não foi verificado** com o equipamento.
- Arredondamento no EQ de sala: diferença máxima de 0,075 dB entre a tela e a folha (L12). É desprezível, mas a tela deveria mostrar os valores arredondados.
- **[R]** Validar com uma medição elétrica do PA2: loopback pela saída do processador com um filtro conhecido.

### A12 — Reflexões dentro da janela FDW · **BAIXA-MÉDIA** [D]
- **Problema:** uma janela de 8 ciclos em 1,7 kHz tem cerca de 4,7 ms e inclui uma reflexão a 2 ms. O teste deu erro de 8 dB e 38° em relação ao som direto. Isso é física: nenhuma janela separa uma reflexão mais próxima que cerca de um período.
- O app detecta reflexões (`findReflections`), mas o crossover não usa essa informação.
- **[R]** Avisar quando houver uma reflexão forte dentro da janela efetiva na frequência de corte e recomendar outra posição de microfone, mais próxima ou longe de superfícies.

### A13 — Pesos da função de custo não documentados · **BAIXA**
- **Onde:** dsp.js:846 (0,7 × perda de soma; 0,15 por ms de delay), 868 (penalidade por inclinação), 878 (2,5 × distância ao centro da faixa).
- **Problema:** misturam unidades (dB e dB/ms) e foram calibrados de forma empírica.
- **[R]** Ver a seção 5.

### A14 — Referência de tempo interna [H]
- **Hipótese:** com a referência interna, a latência ida e volta da placa é suposta constante dentro de uma sessão de áudio. Uma falha de buffer (*xrun*) pode deslocá-la sem aviso.
- **[R]** Recomendar loopback para medir vias. Detectar deslocamento repetindo um sweep curto de controle no fim da série.

### A15 — Entradas inválidas · **BAIXA**
- Linhas com `-inf` são descartadas sem aviso.
- Frequências duplicadas não geraram NaN (teste).
- **[R]** Contar e informar as linhas descartadas.

---

## 4. Matriz de capacidades

| Dados disponíveis | Pode inferir | Não pode inferir |
|---|---|---|
| Só magnitude (RTA, texto sem fase) | Tendência tonal larga, EQ de corte em ressonâncias, nível relativo **se** a escala for comum | Delay, polaridade, soma coerente, tipo de cancelamento (o app recusa para o crossover — C) |
| Magnitude + fase **sem** referência comum | Forma de fase de cada via (filtros, roll-off), EQ por via | Delay entre vias (o app hoje **aceita** — A3) |
| Resposta complexa **com** referência comum | Delay, polaridade, soma prevista no ponto, escolha de corte | Comportamento em outras posições, potência e distorção em nível alto |
| Impulso completo | Tudo acima + reflexões, janela, RT aproximado, SNR e THD (sweep do app) | Diretividade; separar uma reflexão mais próxima que cerca de um período |
| Várias posições | Variação espacial, robustez do EQ | Para o crossover: não implementado |
| Metadados do sistema e do DSP | Desconto da proteção (implementado), limites do processador (PA2) | Estado atual do DSP (não registrado — A5), modelo e limite dos falantes (ausente — A10) |

---

## 5. Função de otimização

**Atual** [C, dsp.js:834-881], para cada par de vias, minimiza:

- **Termo 1:** RMS(soma − alvo) em fc/3 a 3·fc.
- **Termo 2:** 0,7 × RMS ponderado (gaussiana em log f) da perda da soma em relação à soma aritmética das magnitudes. Mede a coerência de fase na sobreposição, sem precisar desembrulhar a fase. Esta parte é boa.
- **Termo 3:** 0,15 × |τ − τ_ref| em ms, com τ_ref = diferença de chegada dos picos. Funciona como desempate.
- **Penalidades:** inclinação, distância ao centro da faixa possível e buraco entre as vias.

**Depois do par:** PEQ por via em busca do alvo e refino dos delays.

**Limitações:**
- Otimiza par a par, do grave para o agudo; não faz uma otimização global com 3 vias.
- Num único ponto.
- τ_ref vem do pico (ver A2).
- Pesos empíricos.
- Sem termo de headroom (soma dos reforços do PEQ por via).
- Sem custo de variação espacial.

**Proposta defensável [R], com todos os termos em dB e normalizados pela largura da faixa:**

J = w₁·E_alvo + w₂·E_coerência + w₃·E_espacial + w₄·max(0, reforço − limite) + w₅·N_filtros + w₆·|τ|/τ_máx

- E_alvo e E_coerência usam a faixa de sobreposição definida pela energia das duas vias (até −20 dB do máximo combinado), não por fc/3 a 3·fc.
- E_espacial = desvio-padrão entre posições (quando houver).
- Os pesos aparecem na interface e o app mostra o valor de cada termo na solução escolhida.
- Fazer um refino global com todas as vias no fim.

---

## 6. Plano de melhoria por prioridade

1. **Erros físicos e recomendações potencialmente prejudiciais:**
   - A1: janela FDW ancorada no início do som e lado esquerdo proporcional à frequência.
   - A2: painel de chegada só informativo.
   - A3 e A4: importação exige referência de tempo e escala comuns, senão recusa o delay.
   - A10: corte do agudo provisório quando a faixa é genérica.
2. **Integridade do objetivo:**
   - A9: alvo próprio do crossover.
   - A5: registrar o estado do DSP e o tipo de exportação; limitar o PEQ por via em baixas frequências.
   - A6: relatório por posição.
3. **Qualidade da otimização:**
   - A7: cortes assimétricos.
   - A13 e seção 5: custo explícito e refino global.
   - A12: aviso de reflexão dentro da janela.
4. **Interface e confiança:**
   - A8: renomear o índice e mostrar seus componentes.
   - A11: mostrar os valores arredondados; validar os filtros do PA2 por loopback.
   - A14: sweep de controle de tempo.
   - A15: contar as linhas descartadas.

---

## 7. Resultado dos testes

Executados com Node, sobre as funções de `dsp.js`. Todos são **sintéticos**.

| Teste | Resultado |
|---|---|
| L1 duas fontes iguais | ✅ +6,0206 dB |
| L2 polaridade oposta | ✅ −300 dB (precisão numérica) |
| L3 60°/90°/120° | ✅ 4,7712 / 3,0103 / 0,0000 dB |
| L4 atraso de 1 ms | ✅ −36° / −180° / −360°; tempo absoluto guardado |
| L5 LR4 ideal | ✅ soma plana (< 10⁻¹² dB), saídas a −6,0 dB no corte, Δφ 0° |
| L6 filtro elétrico + roll-off natural | ✅ demonstração: −3,5 dB se o app supusesse LR4 acústico; o app não supõe |
| L7 referências de tempo diferentes | ❌ aceito sem aviso (A3) |
| L8 só magnitude | ✅ recusado para alinhamento |
| L9 vale de interferência | ✅ reforço máximo de 2,99 dB (limite 3) |
| L10 várias posições | ❌ uma posição piora de 2,67 para 4,23 dB RMS sem aviso (A6) |
| L11 dados ruidosos ou inválidos | ✅ parcial: fase ruidosa gera aviso; o ruído/SNR e a checagem de níveis foram testados antes no navegador com uma placa simulada; `-inf` descartado sem aviso (A15) |
| L12 exportação quantizada | ✅ crossover PA2: previsão = cálculo independente (0,000 dB); sala: 0,075 dB entre tela e folha |
| L13 reaplicação / correção duplicada | ⚠ não testável: o app não tem estado do DSP (A5) |
| L14 pico × bandas diferentes | ✅ demonstração da limitação: 0,90 ms de erro; ❌ L14b, janela do app no sub: 5,4° (BW12) e **4,1 dB / 35°** (LR24 80 Hz) — A1 |
| `testes/verificar.js` (crossover 3 vias, PA2, sub, importação, proteção) | ✅ desvio de 0,17–0,38 dB RMS do alvo aplicando os valores recomendados às vias "verdadeiras" |

**Não validado:** medição acústica real com a UMC22, o PA2 e o RTA-M; a implementação real dos filtros do PA2; o formato de exportação do Smaart; sistemas com sub separado do PA ou com fills.

Para repetir:
```
node testes/auditoria-diag.js
node testes/auditoria-fdw.js
node testes/verificar.js
```

---

## 8. Referências verificadas (páginas consultadas nesta auditoria)

- **RaneNote 160** (D. Bohn), <https://www.ranecommercial.com/legacy/note160.html>:
  - LR: cada saída a −6 dB no corte, saídas em fase em todas as frequências, soma de magnitude unitária.
  - LR-2 exige inversão de uma via; LR-4 não.
- **Linkwitz**, <https://www.linkwitzlab.com/filters.htm>: o filtro elétrico só produz a resposta acústica alvo exata se os falantes forem planos e tiverem ampla sobreposição.
  - <https://www.linkwitzlab.com/crossovers.htm>: as redes precisam ser projetadas para obter a função **acústica** desejada.
- **REW**:
  - <https://www.roomeqwizard.com/help/help_en-GB/html/impulseresponse.html>: FDW gaussiana centrada no pico, com largura inversamente proporcional à frequência (em ciclos); quanto mais longa a janela, maior a resolução.
  - <https://www.roomeqwizard.com/help/help_en-GB/html/eqwindow.html>: reforço máximo por filtro e total; por padrão, não aplica filtros abaixo de onde a medição cruza o alvo pela primeira vez.
- **M. van Veen**, <https://www.merlijnvanveen.nl/en/study-hall/217-temporalists-vs-frequentists-a-duality-of-domains>:
  - O alinhamento importa na faixa em que as duas bandas passantes se sobrepõem.
  - O atraso de grupo é a derivada da fase em relação à frequência.
  - O objetivo é alinhar o som direto.
- **Não verificado:** os livros de McCarthy, Davis/Patronis/Brown e Davis/Jones (sem acesso ao texto); o formato de exportação do Smaart (documentação pública sem essa informação); a página da ferramenta Alignment do REW (não encontrada no índice).

---

## 9. Informações indispensáveis ainda ausentes

1. Se o Smaart for de fato usado: **um arquivo exportado do Smaart** com uma via, e a informação de qual compensação de delay estava ativa.
2. **Modelo dos falantes** ou o preset de fábrica das caixas, para trocar as faixas genéricas por limites reais (A10).
3. **Medições reais** (uma por via, mesma posição e sessão, de preferência com loopback) para a primeira validação acústica.
