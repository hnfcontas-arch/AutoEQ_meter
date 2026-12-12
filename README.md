# AutoEQ Meter

Medidor acústico no navegador (no estilo do Open Sound Meter) que calcula **EQ de sala** e **crossover de 2 a 4 vias** (cortes, ganhos, delays, polaridade e EQ por via). Tem perfis dos principais processadores (dbx, Behringer, Xilica, Yamaha, XTA, miniDSP, Ashly, Taramps), com os limites tirados dos manuais.

**Usar online:** https://hnfcontas-arch.github.io/AutoEQ_meter/
(Chrome, Edge ou Safari; o navegador pede permissão para o microfone.)

- Manual de uso: [LEIAME.md](LEIAME.md)
- Auditoria técnica e situação das correções: [AUDITORIA.md](AUDITORIA.md)
- Testes de cálculo (Node.js): `node testes/verificar.js` e `node testes/auditoria-diag.js`

## Rodar no computador
macOS: dois cliques em `Iniciar AutoEQ Meter.command`. Outros sistemas: na pasta do app, rode `python3 -m http.server 8765` e abra http://localhost:8765.

## Arquivos
| Arquivo | O que é |
|---|---|
| `index.html` | tela e estilos |
| `app.js` | áudio, medição, gráficos, EQ de sala, projetos (salvar/abrir/novo) |
| `xover.js` | assistente de crossover |
| `dsp.js` | cálculos (FFT, sweep, janelas, filtros, Auto-EQ, crossover, exportações) |
| `testes/` | verificação independente dos cálculos |

Os projetos salvos (`*.aeqm.json`) ficam no seu computador e não entram no repositório (veja `.gitignore`).
