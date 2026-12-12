# AutoEQ Meter

Medidor acústico simples (no estilo do Open Sound Meter) que **já entrega os filtros de EQ paramétrico** para levar a resposta até a curva-alvo (como a função EQ do REW).

## Como abrir
- **Pela internet**: abra o endereço do GitHub Pages do repositório (veja o README.md). Funciona em qualquer computador com Chrome, Edge ou Safari. Como o endereço é https, o navegador libera o microfone e a placa de áudio.
- **No computador, sem internet**: dê dois cliques em **Iniciar AutoEQ Meter.command** (macOS). Ele sobe um servidor local em `http://localhost:8765`, porque o navegador só libera o microfone em localhost ou https. No Windows ou no Linux, rode `python3 -m http.server 8765` na pasta do app e abra `http://localhost:8765`.
- Na primeira vez, o navegador pede autorização para usar o microfone.
- As medições ficam guardadas **no navegador de cada computador**. Para levar uma análise de um computador para outro, use **💾 Salvar** e **📂 Abrir**.

### No Windows 10/11
Gere o pacote com `python3 windows/empacotar.py` (sai em `dist/AutoEQ-Meter-Windows-<versão>.zip`). No Windows: desbloqueie o .zip (Propriedades), extraia e rode **Instalar.bat**. Ele instala para o usuário, sem administrador, e cria atalhos que ligam um servidor local (PowerShell, porta 8765, só este computador) e abrem o app numa janela do Edge. Detalhes em *LEIA-ME WINDOWS.txt* dentro do pacote.

## Projetos: salvar, abrir e começar de novo
Os botões ficam no topo da tela, ao lado do nome do app:
- **💾 Salvar** grava tudo num arquivo `.aeqm.json` com o nome que você escolher. No Chrome e no Edge, abre a janela "Salvar como"; nos outros navegadores, pede o nome e baixa o arquivo. O arquivo guarda:
  - as medições, com impulso, fase, qualidade e calibração;
  - a curva-alvo, os ajustes de medição e os filtros de EQ;
  - o questionário do crossover e o **resultado calculado** (cortes, ganhos, delays, polaridades, EQ por via e soma prevista).

  Ao abrir, a análise volta exatamente como estava, sem recalcular.
- **📂 Abrir** carrega um projeto salvo e substitui o que está na tela (pergunta antes).
- **🆕 Novo** zera tudo para uma medição nova: medições, filtros, crossover e cálculos. Antes, pergunta se você quer salvar o atual. Os ajustes da placa de áudio e de medição continuam.

O nome do projeto aberto aparece no topo e na aba do navegador. O arquivo de projeto fica no seu computador, não no GitHub.

## Tela
- **Topo**: logo e nome do projeto à esquerda; no centro, o modo de trabalho (**Sala / EQ** ou **Vias / Crossover**); à direita, o estado, os botões Novo, Abrir e Salvar e o botão de tema (sol = mudar para o claro, lua = voltar ao escuro). A escolha do tema fica guardada neste navegador.
- **Painel da direita, em passos numerados.** Cada passo mostra no título se está pendente (número), pronto (✓ verde) ou pede atenção (! âmbar), com um resumo de uma linha. Clique no título para abrir ou fechar; o app lembra o que ficou aberto.
  - *Sala / EQ*: 1 Equipamento (placa, microfone, processador) · 2 Medir · 3 Analisar (medições, qualidade, critérios) · 4 Corrigir (curva-alvo, Auto-EQ) · 5 Exportar e conferir.
  - *Vias / Crossover*: 1 Equipamento e sistema (inclui o questionário) · 2 Medir cada via · 3 Calcular, verificar e exportar · Apoio (medições, qualidade e alvo).
- **Barra acima dos gráficos**: escolhe o que o gráfico de baixo mostra.
- **Teclado**: Tab percorre tudo com destaque visível; o primeiro Tab oferece *Pular para os ajustes*.

Dois gráficos, um embaixo do outro, no mesmo eixo de frequência:
- **Em cima: magnitude** (medição, alvo, EQ e curva prevista).
- **Embaixo: fase** (aba **Fase**, a padrão). Mostra a fase da medição ativa (mais forte) e das outras visíveis (mais fracas), suavizada pela mesma opção de suavização da tela. A referência de tempo é a chegada do impulso, para que a distância até o microfone não vire uma "espiral" de fase. Some onde a magnitude fica 40 dB abaixo do máximo, porque ali não há sinal para medir fase. Com filtros de EQ, a linha tracejada é a fase prevista, isto é, a medida mais a fase dos próprios filtros.
  - Com o ruído rosa ligado, a fase aparece em **tempo real** (H = Sxy/Sxx, a partir do atraso do Delay finder) e fica mais apagada onde a coerência é baixa.
  - Têm fase: medições por sweep, capturas do ruído rosa feitas a partir desta versão e arquivos importados com coluna de fase. Arquivos só de magnitude e médias de posições não têm fase, e o gráfico diz isso em vez de inventar uma.
- As outras abas do gráfico de baixo continuam: Impulso, RTA, Coerência, Filtros e Qualidade.

## Fluxo de uso
1. **Placa de áudio e gerador**: configure a placa (veja abaixo) e clique em *Ativar áudio*. Ajuste o *Nível de saída* para o pico de entrada ficar entre -20 e -6 dBFS.
   - **VU no topo da tela**: duas barrinhas de LED, **M** (microfone) e **R** (referência). Verde até −6 dBFS, amarelo acima disso e o último LED vermelho quando satura. O vermelho fica aceso até clicar em *Zerar picos* ou começar outra medição.
   - **Clique no VU** para abrir o painel de níveis: valor em dBFS e um check de cada entrada (bom, baixo, alto, saturado, sem sinal). Ligue o ruído rosa e ajuste o ganho olhando o painel. No modo Sala, o botão *Checar níveis* também está ali. `Esc` ou ✕ fecha.
   - Com referência **interna**, a barra R mostra o sinal digital do próprio app, que só aparece quando ele toca algo. Com **cabo (loopback)**, mostra o que chega na entrada de referência.
2. **Medição**:
   - *Sweep* (aba **Sweep**, botão **▶ Medir (sweep)**): varredura logarítmica de 15 Hz a 22 kHz, com média de N repetições. Gera a resposta ao impulso, aplica a janela (125/500 ms) e calcula a resposta em frequência. É o método do REW.
   - *Ruído rosa (tempo real)*: escolha a aba **Ruído rosa** e use o botão **Ligar / Desligar ruído rosa**. Com ele ligado, o gráfico de cima mostra a resposta em tempo real (selo vermelho *TEMPO REAL*, com atraso e coerência média; a curva fica mais apagada onde a coerência é baixa) e o de baixo mostra coerência ou RTA, como no OSM. O botão *Capturar* salva a curva atual como medição.
   - *Checar níveis* (como o *Check levels* do REW): grava 1 s de silêncio e toca um sweep curto no mesmo nível e canal da medição. Mostra o pico (ideal entre -20 e -6 dBFS), o ruído de fundo e a relação sinal/ruído, avisa sobre saturação, microfone sem sinal ou som que não chega, e sugere quantos dB subir ou baixar. No modo Vias, o botão 🎚 de cada via faz a checagem com a faixa de sweep daquela via.
   - *Gráfico Impulso*: sobrepõe as medições visíveis no mesmo eixo de tempo. Cada uma tem uma linha no seu atraso (primeira chegada do som), com o valor e a diferença em ms e cm para a medição ativa. Clique no gráfico para alternar entre o zoom no pico e a janela inteira.
   - *Delay finder*: toca ruído rosa por cerca de 2 s e acha o atraso entre a referência e o microfone. No tempo real, alinha a curva na hora. O campo *Atraso (ms)* aceita um valor digitado (vazio = automático). Com referência interna, o valor inclui a latência da placa: compare caixas pela diferença entre os atrasos.
3. **Medições**: antes de medir, indique em *EQ de sala no processador durante a medição* se o EQ estava **plano**, **com o EQ deste app já programado** ou **outro / não sei**. Isso evita corrigir duas vezes (veja *Exportar*). Meça várias posições, marque as que quiser e use *Média das marcadas*. Também dá para importar `.txt` exportado do REW ou do OSM e carregar o arquivo de calibração do microfone.
4. **Curva-alvo**: plana, limitada em graves (HPF) ou subwoofer. Tem house curve com reforço de graves e queda nos agudos, ou um arquivo próprio. O nível é automático (o alvo passa pelo meio da medição).
5. **Auto-EQ**: defina a faixa, o máximo de filtros, os limites de reforço e corte e a meta de planura. Depois clique em **Casar resposta com o alvo**.
   Os filtros aparecem na tabela e podem ser editados à mão. Desmarque *Auto* para fixar um filtro, e o Auto-EQ trabalha em volta dele.
   - **Efeito previsto por posição**: depois de calcular o EQ sobre uma média, a tabela abaixo dos filtros mostra, para cada posição, o erro em relação ao alvo antes e depois do EQ, descontado o nível de cada posição. Avisa se alguma posição piora no geral ou mais de 3 dB numa frequência isolada. Posições visíveis que não entraram na média aparecem como *validação*. É uma previsão: confirme medindo de novo.
6. **Exportar**: Equalizer APO/Peace, texto, CamillaDSP (YAML), biquads (miniDSP), folha do PA2 e as curvas medida/prevista. Cada arquivo diz como programar:
   - **Substituição completa**: a medição foi feita com o EQ plano. Programe no lugar do EQ anterior.
   - **Incremental**: a medição já incluía o EQ deste app. Os filtros novos se somam aos que estão no processador.
   - **Estado desconhecido**: o app pede confirmação antes de calcular e o arquivo recomenda zerar o EQ, medir de novo e recalcular.
   - Com o perfil **dbx PA2**, a tabela já mostra os filtros **arredondados** para o que o PA2 aceita: frequência com 3 dígitos, ganho em 0,1 dB, Q em 0,01, ganho até ±12 dB e Q de 0,1 a 15,9. A curva prevista usa esses valores, então a tela é exatamente o que vai na folha.
7. **Conferir o EQ no processador (elétrico)**: confere se o processador aplica os filtros como o app prevê.
   - Abaixe os amplificadores e ligue uma saída do processador na entrada da placa, em nível baixo.
   - Meça com o EQ de sala desligado e depois ligado. Escolha as duas medições e compare.
   - Tolerância: 0,25 dB RMS e nenhum ponto além de 0,5 dB, porque sem sala e sem microfone a diferença deve ser mínima.
   - É o único jeito de confirmar que o PA2 implementa os filtros pelas mesmas fórmulas do app.
   - Arquivos importados com linhas inválidas (`-inf`, `nan`) ou frequências repetidas geram um aviso com a contagem.

## Configuração da placa de áudio
1. Conecte a placa e clique em **Detectar placas** (o navegador pede acesso ao microfone).
2. Escolha a **placa de entrada** e a **placa de saída**. Prefira a mesma placa nas duas: com placas diferentes, os relógios derivam e afetam delay e fase.
3. **Taxa de amostragem**: use a mesma da *Configuração de Áudio e MIDI* do Mac.
4. **Canal do microfone** e **canal de saída**. A quantidade listada é a que o navegador enxerga, que pode ser menor que a da placa.
5. **Referência**: *Interna* serve para o uso normal. *Cabo na entrada N* (loopback) usa um cabo de uma saída da placa até essa entrada e desconta a latência da placa. O cabo precisa receber o mesmo sinal da medição: com um único canal de saída selecionado, ele tem de vir desse canal.
6. Clique em *Ativar áudio* e em **Testar saída**: são 3 bipes de 1 kHz, 20 dB abaixo do nível escolhido, só no canal selecionado. Faça isso antes de medir vias ligadas direto ao amplificador.

As escolhas ficam salvas. A escolha da placa de saída depende do navegador (funciona no Chrome); sem suporte, defina a saída em Ajustes do Sistema › Som. Ganho do microfone e phantom power (48 V) são ajustados na própria placa.

## Processadores e microfone
**Processador** (passo 1, Equipamento): escolha o modelo para o app limitar o cálculo ao que o aparelho aceita e gerar a folha de ajuste com os valores já arredondados. Perfis incluídos: dbx DriveRack PA2, VENU360 e 260; Behringer DCX2496 e DEQ2496 (este só faz EQ de sala); Xilica XP-3060; Yamaha SP2060; XTA DP448; miniDSP 2x4 HD; Ashly Protea ne24.24M; Taramps Pro 2.6S (nacional, linha 12 V).

- Os limites (vias, bandas de PEQ por saída e na entrada, ganho, Q ou largura em oitavas, delay, taxa de amostragem) vêm dos manuais. O link do manual aparece abaixo da escolha.
- Quando o manual não diz o passo de um ajuste (ex.: de quanto em quanto anda o Q), o perfil usa um valor conservador e escreve **ASSUMIDO** na observação.
- Aparelhos que medem largura em oitavas (DEQ2496, Xilica, Ashly) recebem a largura na folha, com o Q entre parênteses.
- Aparelho sem PEQ na entrada (Taramps): a folha do EQ de sala manda programar as mesmas bandas no PEQ das saídas que tocam aquela faixa.
- Ficou de fora o Lake LM 26: o manual encontrado não informa o número de bandas de PEQ nem a faixa de ganho. Use *Outro / genérico*.
- Nenhum perfil foi conferido em aparelho real. Depois de programar, meça de novo (passo 5, *Conferir o EQ no processador*, confere o EQ eletricamente).

**Microfone** (passo 1, Equipamento): escolha o modelo. Para o **Superlux ECM999** e outros de XLR: entrada 1 da UMC22, **+48V ligado**, Direct Monitor desligado. O app não traz curva de calibração de nenhum modelo; carregue em *Calibração mic…* o arquivo do seu exemplar, se tiver.

## Passo a passo: UMC22 + dbx DriveRack PA2 + microfone de medição (ECM999 ou RTA-M)
**Ligação:** microfone → entrada 1 da UMC22 (XLR, +48V ligado, Direct Monitor desligado) → USB → Mac. Saídas da UMC22 → entradas do PA2 → amplificadores. O microfone vai na UMC22, não na entrada RTA do PA2.

**No app:** Processador = *dbx DriveRack PA2*, 48 kHz, microfone na entrada 1, saída L + R, referência interna.

**Preparar o PA2 para medir as vias** (salve antes o preset atual e trabalhe em uma cópia):
1. Configure a saída em 2 ou 3 vias, conforme o sistema.
2. Desligue AutoEQ PEQ, PEQs de saída, AFS, compressor, subharmônico e delays; deixe o GEQ plano. Mantenha os limiters que protegem as caixas e meça em volume baixo, para que não atuem.
3. No XOVER: ganhos em 0 dB, polaridade NORMAL, LP de todas as vias em OUT. HP do LOW e do MID em OUT, exceto se o falante precisar de proteção.
4. **HIGH: nunca deixe o HP em OUT.** Use BW 12 em 1500 Hz, ou mais alto se o fabricante do driver pedir. Informe no app o mesmo tipo e frequência de todo HP que ficar ligado (campo *Proteção no DSP ao medir*).
5. Use os botões MUTE do painel para tocar só a via e o lado que está medindo.

**Depois de calcular:** com o amplificador baixo ou as saídas em MUTE, digite a *Folha dbx PA2*. Ela usa os nomes dos menus. Solte os mutes e clique em *Verificar*. Faça um lado por vez. Por fim, volte ao modo Sala / EQ, meça várias posições e digite o resultado no AUTOEQ PEQ (entrada).

**Limites do perfil PA2:** 3 vias, 8 bandas PEQ por via, ±12 dB, Q até 15,9, delay de até 10 ms por via em passos de 0,02 ms.

## Controle de qualidade da medição
Cada medição recebe um **índice de qualidade (0–100, heurístico)**, uma lista de alertas com a causa provável e o que fazer, e um **peso por frequência** que o Auto-EQ usa. Trechos pouco confiáveis contam menos ou nada. No gráfico, aparecem em vermelho; os cancelamentos aparecem em roxo.

O índice **não é probabilidade nem porcentagem de acerto**. É uma nota de triagem: 100 × (0,4 + 0,6 × cobertura) − 25 por erro − 7 por alerta, limitada a 0–100. A aba Qualidade mostra essa conta e uma tabela de **critérios verificáveis**, cada um com o valor medido e o limite: SNR, repetibilidade entre sweeps, variação do atraso, coerência, reflexão mais forte, pico de entrada e desvio entre posições. O que não foi medido aparece como "não medido".

| Verificação | Como é medida | O que indica |
|---|---|---|
| Clipping / sinal baixo | pico de entrada | volume errado |
| Ruído de fundo (SNR por frequência) | ruído depositado na IR após a cauda de reverberação | ar-condicionado, rua, ventoinha |
| Distorção harmônica (THD 2º–5º) | harmônicos separados no tempo pelo sweep exponencial, com o ruído descontado | caixa/sub no limite |
| Repetibilidade | diferença entre os sweeps repetidos | ruído intermitente, movimento |
| Atraso alto / variando | pico da IR em cada repetição | Bluetooth/AirPlay, relógios diferentes |
| Reflexões fortes (0,5–25 ms) | envelope da IR filtrada | microfone sobre mesa/encosto/parede (filtro pente) |
| Reverberação (RT60, EDT, C50 por oitava) | integral de Schroeder com compensação de ruído | sala viva demais: o EQ só ajuda nos graves |
| Som direto × refletido | energia ±2,5 ms vs. resto | microfone perto ou longe demais |
| Coerência (tempo real) | função de coerência dual-canal | trechos não confiáveis |
| Variação entre posições | desvio padrão entre as medições da média | não corrigir o que muda de lugar para lugar |
| Cancelamentos (nulos) | vales estreitos e profundos | nunca recebem reforço |
| Microfone / processamento | nome do dispositivo e ajustes da trilha de áudio | microfone embutido, AGC/eco/ruído ativos |
| Sala (opcional) | dimensões → modos axiais e frequência de Schroeder | até onde o EQ faz sentido |

Os limites ficam em **Critérios de qualidade e ambiente**. Se a nota ficar abaixo de 50, o app pede confirmação antes de calcular o EQ.
A **Sala de demonstração** simula 3 posições de microfone (sweep, modos, reverberação e ruído; uma delas sobre a mesa) e passa pelo mesmo caminho de análise.

## Modo Vias / Crossover (ajuste de 2, 3 ou 4 vias)

**Objetivo deste modo**: integrar as vias de uma caixa (ou sub + caixa no mesmo sinal) no ponto do microfone. O **alvo da soma das vias** é **plano** por padrão; a curva de tonalidade da sala fica para o EQ de sala (dá para escolher "Usar a curva-alvo da aba Sala"). O EQ por via só faz correções largas nos graves (Q ≤ 2 abaixo de 300 Hz): modos da sala são assunto do EQ de sala. **Cortes diferentes em cada via** (opção ligada por padrão): o passa-baixas de uma via e o passa-altas da seguinte podem ter frequência (até ±1/3 oitava) e inclinação próprias. O app calcula a solução com cortes iguais e a com cortes independentes, e só usa a segunda se a soma prevista final ficar melhor. Isso costuma acontecer quando os falantes caem naturalmente de forma diferente e há pouco EQ por via. O passa-altas nunca desce abaixo do limite seguro.
**Função de custo** (quadro no app): mostra os pesos e o valor de cada termo por par (erro em relação ao alvo, perda de coerência, diferença de atraso de grupo, penalidades) e o custo global da soma de todas as vias, antes e depois do refino conjunto dos delays. Os pesos foram calibrados em casos sintéticos, não em medições reais.
**Sweep de controle de tempo**: depois de medir todas as vias no app, o botão ⏱ mede de novo a primeira via sem mexer em nada e compara o tempo de chegada. Uma falha de buffer da placa pode deslocar a latência sem aviso. Se a diferença passar de 0,05 ms (≈ 1,7 cm), o app **recusa** o cálculo e pede para medir todas as vias de novo. Sem o controle, o cálculo avisa que ele não foi feito.
**Reflexões**: se uma reflexão forte (até 10 dB abaixo do som direto) chega dentro da janela de análise usada na frequência de corte, o app avisa. Perto do corte, a medição mistura som direto e sala, e o delay e a polaridade podem sair errados. A solução é mudar o microfone de lugar ou medir mais perto, na mesma posição para todas as vias.
O cálculo **não avalia** outras posições da plateia, cobertura e diretividade, potência e distorção, sub em outro lugar da sala ou caixas de reforço. Isso está escrito também no app, em "De onde vêm esses números".

Botão **Vias / Crossover** no topo. O app faz tudo: mede cada via, calcula e exporta.

1. **Questionário** (passo 1): ambiente (casa, carro, palco, estúdio), número de vias, composição (em 3 vias: *grave + médio + agudo* ou *sub + médio-grave + agudo*), lado, inclinações a testar, busca de delay, filtros de EQ por via. Para cada via: tipo (sub, grave, médio, agudo), faixa segura do falante, Fs e diâmetro (opcionais, apertam a faixa útil), início do sweep, **filtro de proteção que está ligado no DSP durante a medição** (o app desconta esse filtro) e saída de áudio (L+R se o DSP separa as vias, ou um canal da interface).
2. **Medir cada via** (passo 2), uma por vez, com o microfone **parado no mesmo lugar** (é isso que permite achar o delay e a fase):
   - DSP sem crossover, EQ ou delay; só a proteção informada.
   - **Proteja o tweeter**: passa-altas no DSP (ex.: 1,5 kHz 12 dB/oit) e sweep começando em ~1 kHz.
   - Toque só a via medida (mute nas outras); não mexa no volume nem nos ganhos do amplificador entre as vias.
   - Meça todas as vias em sequência, sem desligar o áudio (o app avisa se a sessão mudou, porque a latência pode mudar).
   - Também dá para usar uma medição já feita (lista "usar…"), desde que feita com sweep neste app.
   - **Picos do impulso (informativo)**: assim que duas vias são medidas, o app mostra em que momento fica o pico de cada uma. **Isso não é o delay a aplicar**: vias de faixas diferentes têm o pico em tempos diferentes mesmo alinhadas (os filtros atrasam mais os graves). O delay sai em Calcular.
3. **Calcular** (passo 3): o app testa frequências de corte, inclinações (LR24, LR48, BW24, LR12), delay e polaridade de cada par de vias, buscando a soma mais coerente (fases sobrepostas no corte), depois ajusta o ganho e um EQ paramétrico por via. Resultado no rodapé: passa-altas, passa-baixas, ganho, **delay (ms e cm)**, **polaridade** e EQ de cada via. Pode **fixar** um corte/inclinação e recalcular. A caixa **Atrasos a aplicar** diz quanto atrasar cada via, com o nome do menu do PA2 (ex.: *MID DELAY ON · LENGTH 0,10 ms*). O delay é o que deixa as fases das vias iguais em toda a faixa de sobreposição (1/3 a 3× o corte). Quando há duas soluções quase iguais (por exemplo, a meio ciclo de distância), o app escolhe a que iguala o atraso de grupo das vias no corte, e não a do pico do impulso. Se o modelo de um médio ou agudo não foi informado, o passa-altas dele aparece como **⚠ provisório**, e a folha exportada começa com um aviso: não programe um corte abaixo da proteção que já existe até confirmar o limite do fabricante. Clique no gráfico de baixo para alternar entre a fase e o **impulso das vias**, que mostra a chegada de cada uma (linha cheia) e onde ela fica depois do delay (tracejada).
4. **Verificar**: digite os valores no DSP, ligue todas as vias e clique em "medir sistema completo". O app compara a soma medida com a prevista e diz se o alinhamento foi aplicado (dica de teste: inverter a polaridade de uma via deve abrir um vale profundo no corte).
5. **Exportar**: relatório .txt (para digitar em qualquer DSP) ou configuração CamillaDSP.

Os gráficos mostram: em cima, a resposta bruta de cada via (tracejada), a resposta após o ajuste e a soma prevista; embaixo, a fase de cada via após o ajuste.

### Importar a resposta de cada via (REW, Open Sound Meter)
No modo Vias, o botão **📂** de cada via importa um arquivo texto com **frequência, magnitude e fase**. Aceita o REW (*File → Export → Measurement as text*), o CSV do Open Sound Meter e arquivos .frd. Arquivo sem fase é recusado, porque sem fase não dá para calcular delay nem polaridade.
- Meça todas as vias com o microfone no mesmo lugar e com a **mesma referência de tempo**. No REW, use a referência por loopback ou acústica. No OSM, use o mesmo delay para todas as vias. Exporte sem suavização.
- Para cada arquivo, informe a **compensação de delay** que o analisador tinha aplicado (OSM/Smaart: o valor do campo de delay da medição; REW com referência de tempo e sem ajuste: 0) e um **ajuste de nível** se algum arquivo foi exportado com outro offset.
- Marque a confirmação de que todos os arquivos têm a mesma referência de tempo e a mesma escala de nível. **Sem ela, o app não calcula** delay nem polaridade. Cada arquivo novo exige confirmar de novo.
- Vias importadas misturadas com vias medidas no app, ou vias medidas em sessões de áudio diferentes: o cálculo é recusado.
- O app avisa quando a magnitude parece linear (e não em dB), quando o arquivo parece normalizado (máximo exatamente 0 dB) e quando linhas foram ignoradas.
- Ao importar, o app pergunta se o arquivo foi medido **com o filtro de proteção** da via ligado. A resposta precisa ser a verdade, porque o app desconta esse filtro da resposta.
- Uma via importada não tem nota de qualidade: sem os dados brutos não dá para medir ruído, distorção nem coerência. Se o arquivo do OSM trouxer coerência, o app avisa quando ela estiver baixa.

### Como conferir que os números são calculados
- Depois de **Calcular**, abra **De onde vêm esses números**. Ali aparece o que veio da medição, qual filtro de proteção foi descontado e o que é premissa: faixa segura de cada falante, curva-alvo e limites do processador.
- O script `testes/verificar.js` confere o app com um cálculo independente. Ele monta alto-falantes com resposta conhecida, deixa o app calcular e aplica os valores recomendados aos falantes "verdadeiros" com filtros escritos à parte. Depois mede o desvio da soma em relação ao alvo e compara com a previsão do app. Também testa a importação nos formatos REW e OSM. Rode na pasta do app com `node testes/verificar.js`; com `--exportar`, ele grava os arquivos de exemplo `testes/exemplo-rew-*.txt`, que servem para testar a importação.
- A prova final é medir de novo com tudo ligado (botão **Verificar**).

## Como o Auto-EQ decide
- Suaviza a medição (variável: 1/48 oit abaixo de 100 Hz até 1/3 oit acima de 10 kHz).
- Só equaliza entre o primeiro e o último ponto em que a medição cruza o alvo (vales profundos fora disso não recebem reforço).
- Coloca filtros um a um no desvio de maior área. Picos recebem cortes e vales recebem reforços, limitados (reforço de Q alto é contido para o decaimento ficar abaixo de ~0,5 s).
- Otimiza ganho, Q e frequência de todos os filtros juntos (Levenberg–Marquardt). Respeita o reforço total máximo e descarta filtros de ganho irrelevante.
- Dica: corrija com EQ principalmente abaixo de ~300 Hz (modos da sala). Acima disso, prefira o posicionamento e o tratamento acústico.

## Arquivos
- `dsp.js`: núcleo de processamento (FFT, sweep, deconvolução, suavização, alvo, biquads RBJ, otimizador, avaliação de qualidade, cálculo de crossover, exportações).
- `app.js`: interface, captura de áudio e gráficos do modo Sala / EQ.
- `xover.js`: questionário, medição por via e resultados do modo Vias / Crossover.
- `index.html`: layout.
