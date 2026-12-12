#!/usr/bin/env python3
"""Monta dist/AutoEQ-Meter-Windows.zip a partir dos arquivos do app e desta pasta.
Uso: python3 windows/empacotar.py  (na pasta do projeto)"""
import os, zipfile, pathlib, re
raiz = pathlib.Path(__file__).resolve().parent.parent
win = raiz / 'windows'
html = (raiz / 'index.html').read_text(encoding='utf-8')
versao = (re.search(r'\?v=([\d.]+)', html) or [None, 'dev'])[1]
dist = raiz / 'dist'; dist.mkdir(exist_ok=True)
saida = dist / f'AutoEQ-Meter-Windows-{versao}.zip'
pasta = 'AutoEQ Meter'
BOM = b'\xef\xbb\xbf'  # o PowerShell 5.1 e o Bloco de Notas precisam do BOM para ler acentos em UTF-8
def com_bom(p): d = p.read_bytes(); return d if d.startswith(BOM) else BOM + d
def crlf(d): return d.replace(b'\r\n', b'\n').replace(b'\n', b'\r\n')
with zipfile.ZipFile(saida, 'w', zipfile.ZIP_DEFLATED) as z:
    for nome in ['index.html', 'app.js', 'dsp.js', 'xover.js', 'LEIAME.md', 'README.md']:
        z.write(raiz / nome, f'{pasta}/app/{nome}')
    for nome in ['manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png']:
        z.write(raiz / nome, f'{pasta}/app/{nome}')
    z.write(win / 'autoeq.ico', f'{pasta}/autoeq.ico')
    for nome in ['servidor.ps1', 'instalar.ps1', 'desinstalar.ps1', 'LEIA-ME WINDOWS.txt']:
        z.writestr(f'{pasta}/{nome}', crlf(com_bom(win / nome)))
    for nome in ['Instalar.bat', 'Abrir sem instalar.bat']:
        d = (win / nome).read_bytes(); assert all(b < 128 for b in d), nome + ' precisa ser só ASCII'
        z.writestr(f'{pasta}/{nome}', crlf(d))
print(saida.relative_to(raiz), f'{saida.stat().st_size/1024:.0f} KB')
