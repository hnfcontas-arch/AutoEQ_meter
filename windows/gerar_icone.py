#!/usr/bin/env python3
"""Gera os ícones do AutoEQ Meter a partir do logo (o mesmo desenho do favicon e do cabeçalho).
Saída: icons/icon.svg, icons/icon-192.png, icons/icon-512.png e windows/autoeq.ico (16 a 256 px).
Python puro (sem Pillow/numpy): o desenho é só um quadrado arredondado e uma curva grossa.
Uso: python3 windows/gerar_icone.py  (na pasta do projeto)"""
import math, pathlib, struct, zlib

raiz = pathlib.Path(__file__).resolve().parent.parent
FUNDO, TRACO = (0x3d, 0xa9, 0xfc), (0x06, 0x12, 0x1f)
RAIO, LARG = 7.0, 2.6            # no desenho de 32×32
# curva do logo, em segmentos cúbicos absolutos (path "M5 19c3 0 4-8 7-8s3 10 6 10 3-6 5-6 3 2 4 2")
CUBICAS = [((5, 19), (8, 19), (9, 11), (12, 11)), ((12, 11), (15, 11), (15, 21), (18, 21)),
           ((18, 21), (21, 21), (21, 15), (23, 15)), ((23, 15), (25, 15), (26, 17), (27, 17))]
SVG = ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="#3da9fc"/>'
       '<path d="M5 19c3 0 4-8 7-8s3 10 6 10 3-6 5-6 3 2 4 2" fill="none" stroke="#06121f" stroke-width="2.6" '
       'stroke-linecap="round" stroke-linejoin="round"/></svg>\n')

def polilinha(n=24):
    pts = []
    for p0, p1, p2, p3 in CUBICAS:
        for k in range(n + (1 if (p0, p1, p2, p3) == CUBICAS[-1] else 0)):
            t = k / n; u = 1 - t
            pts.append(tuple(u**3 * a + 3 * u * u * t * b + 3 * u * t * t * c + t**3 * d for a, b, c, d in zip(p0, p1, p2, p3)))
    return list(zip(pts, pts[1:]))
SEGS = polilinha()

def dist_seg(px, py, a, b):
    (ax, ay), (bx, by) = a, b; dx, dy = bx - ax, by - ay
    t = max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy or 1)))
    return math.hypot(px - ax - t * dx, py - ay - t * dy)

def dentro_ret(x, y):  # quadrado arredondado 0..32
    cx, cy = min(max(x, RAIO), 32 - RAIO), min(max(y, RAIO), 32 - RAIO)
    return 0 <= x <= 32 and 0 <= y <= 32 and math.hypot(x - cx, y - cy) <= RAIO

def render(n):
    s = 32 / n; SS = 4; img = bytearray()
    for j in range(n):
        y0 = j * s; segs = [g for g in SEGS if min(g[0][1], g[1][1]) - LARG <= y0 + s and max(g[0][1], g[1][1]) + LARG >= y0]
        img.append(0)  # filtro PNG "nenhum" no início de cada linha
        for i in range(n):
            x0 = i * s; cx, cy = x0 + s / 2, y0 + s / 2
            dc = min((dist_seg(cx, cy, a, b) for a, b in segs), default=99)
            borda_ret = not (RAIO <= cx <= 32 - RAIO or RAIO <= cy <= 32 - RAIO) or cx < s or cy < s or cx > 32 - s or cy > 32 - s
            if abs(dc - LARG / 2) > s and not borda_ret:  # pixel inteiro: uma amostra basta
                cob_f, cob_t = 1.0, (1.0 if dc < LARG / 2 else 0.0)
            else:
                f = t = 0
                for a in range(SS):
                    for b in range(SS):
                        x, y = x0 + (a + .5) * s / SS, y0 + (b + .5) * s / SS
                        if dentro_ret(x, y):
                            f += 1
                            if min((dist_seg(x, y, p, q) for p, q in segs), default=99) <= LARG / 2: t += 1
                cob_f, cob_t = f / SS**2, (t / f if f else 0)
            r, g, bb = (round(FUNDO[k] * (1 - cob_t) + TRACO[k] * cob_t) for k in range(3))
            img += bytes((r, g, bb, round(255 * cob_f)))
    return img

def png(n):
    def chunk(tipo, dados): return struct.pack('>I', len(dados)) + tipo + dados + struct.pack('>I', zlib.crc32(tipo + dados) & 0xffffffff)
    return (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', n, n, 8, 6, 0, 0, 0))
            + chunk(b'IDAT', zlib.compress(bytes(render(n)), 9)) + chunk(b'IEND', b''))

def ico(tamanhos):  # ICO com imagens PNG dentro (aceito pelo Windows desde o Vista)
    imgs = [png(n) for n in tamanhos]; off = 6 + 16 * len(imgs); cab = struct.pack('<HHH', 0, 1, len(imgs)); dir_ = b''
    for n, d in zip(tamanhos, imgs):
        dir_ += struct.pack('<BBBBHHII', n % 256, n % 256, 0, 0, 1, 32, len(d), off); off += len(d)
    return cab + dir_ + b''.join(imgs)

pasta = raiz / 'icons'; pasta.mkdir(exist_ok=True)
(pasta / 'icon.svg').write_text(SVG, encoding='utf-8')
for n in (192, 512): (pasta / f'icon-{n}.png').write_bytes(png(n))
(raiz / 'windows' / 'autoeq.ico').write_bytes(ico([16, 24, 32, 48, 64, 128, 256]))
print('ok:', ', '.join(str(p.relative_to(raiz)) for p in [pasta / 'icon.svg', pasta / 'icon-192.png', pasta / 'icon-512.png', raiz / 'windows' / 'autoeq.ico']))
