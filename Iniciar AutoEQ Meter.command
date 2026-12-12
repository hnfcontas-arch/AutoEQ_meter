#!/bin/zsh
# Abre o AutoEQ Meter no navegador padrão (servidor local; o microfone exige http://localhost)
cd "$(dirname "$0")"
PORT=8765
(sleep 1; open "http://localhost:$PORT/") &
python3 -m http.server $PORT --bind 127.0.0.1
