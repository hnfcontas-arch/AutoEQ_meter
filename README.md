# TargetTune

Medidor acústico no navegador (no estilo do Open Sound Meter) que calcula **EQ de sala** e **crossover de 2 a 4 vias** (cortes, ganhos, delays, polaridade e EQ por via). Tem perfis dos principais processadores (dbx, Behringer, Xilica, Yamaha, XTA, miniDSP, Ashly, Taramps), com os limites tirados dos manuais.

Funciona no Chrome, no Edge ou no Safari; o navegador pede permissão para o microfone.

- Manual de uso: [LEIAME.md](LEIAME.md)
- Auditoria técnica e situação das correções: [AUDITORIA.md](AUDITORIA.md)
- Testes de cálculo (Node.js): `node testes/verificar.js` e `node testes/auditoria-diag.js`

## Instalar
Baixe o pacote do seu sistema em **[Releases](https://github.com/hnfcontas-arch/TargetTune/releases/latest)**. Não precisa de Python nem de conta no GitHub.

- **Windows 10/11** (`TargetTune-Windows-….zip`): clique com o botão direito no .zip > *Propriedades* > *Desbloquear* (se aparecer), extraia tudo e rode **Instalar.bat**. Ele cria os atalhos na Área de Trabalho e no Menu Iniciar.
- **macOS 13 ou mais novo** (`TargetTune-Mac-….dmg`): abra o .dmg, arraste o TargetTune para **Aplicativos** e abra por lá. Na primeira vez o macOS bloqueia, porque o app não tem assinatura paga da Apple: vá em *Ajustes do Sistema > Privacidade e Segurança > Abrir Mesmo Assim*.

O botão *Code > Download ZIP* traz o código-fonte, não o instalador.

## Rodar pelo código-fonte
macOS: dois cliques em `Iniciar TargetTune.command`. Outros sistemas: na pasta do app, rode `python3 -m http.server 8765` e abra http://localhost:8765.

## Arquivos
| Arquivo | O que é |
|---|---|
| `index.html` | tela e estilos |
| `app.js` | áudio, medição, gráficos, EQ de sala, projetos (salvar/abrir/novo) |
| `xover.js` | assistente de crossover |
| `dsp.js` | cálculos (FFT, sweep, janelas, filtros, Auto-EQ, crossover, exportações) |
| `testes/` | verificação independente dos cálculos |
| `windows/`, `mac/` | instaladores; `python3 windows/empacotar.py` e `./mac/empacotar.sh` geram os pacotes em `dist/` |

Os projetos salvos (`*.aeqm.json`) ficam no seu computador e não entram no repositório (veja `.gitignore`).
