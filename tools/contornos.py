"""
Contornos de edificações para o Telhado 3D (App.Satelite), em blocos.

Fonte: GlobalMLBuildingFootprints, da Microsoft (licença CDLA-Permissive 2.0, em LICENCA.txt):
https://github.com/microsoft/GlobalMLBuildingFootprints

Para incluir outra cidade: baixe os arquivos .csv.gz do Brasil nos quadrantes dela (zoom 9, pela tabela dataset-links.csv da fonte) e
rode, com os que já estavam e os novos, a partir da raiz do projeto:

    python3 tools/contornos.py 2026-07-24 caminho/*.gz

Formato: indice.json traz a lista de blocos, e cada bloco "z-x-y.json" é uma lista de contornos [x, y, dx, dy, dx, dy, …] em pixels do
zoom 21 da projeção dos mapas da web (uns 7 cm em Corumbá): o primeiro ponto a partir do canto do bloco e cada um dos outros a partir do
anterior. O contorno fica no bloco do seu centro. Onde há muitas casas, o bloco é dividido em quatro.
"""
import collections
import glob
import gzip
import json
import math
import os
import sys

BASE, MAIOR, CHEIO, MENOR_AREA, FINO = 11, 16, 1200, 10, 21


def ponto(lon, lat):
    n = 2 ** FINO * 256
    r = math.radians(lat)
    return (lon + 180) / 360 * n, (1 - math.log(math.tan(r) + 1 / math.cos(r)) / math.pi) / 2 * n


def ler(arquivos):
    for a in arquivos:
        with gzip.open(a, 'rt', encoding='utf-8') as f:
            for linha in f:
                g = json.loads(linha)['geometry']
                for anel in ([g['coordinates'][0]] if g['type'] == 'Polygon' else [p[0] for p in g['coordinates']]):
                    P = [ponto(*p[:2]) for p in anel[:-1]]
                    if len(P) < 3:
                        continue
                    lat = math.radians(anel[0][1])
                    m = 156543.03392 * math.cos(lat) / 2 ** FINO          # metros por pixel
                    area = abs(sum(P[i - 1][0] * P[i][1] - P[i][0] * P[i - 1][1] for i in range(len(P)))) / 2 * m * m
                    if area >= MENOR_AREA:
                        yield P, sum(p[0] for p in P) / len(P), sum(p[1] for p in P) / len(P)


def dividir(z, x, y, casas, saida):
    if len(casas) <= CHEIO or z >= MAIOR:
        saida[(z, x, y)] = casas
        return
    lado = 2 ** (FINO - z - 1) * 256
    partes = collections.defaultdict(list)
    for c in casas:
        partes[(int(c[1] // lado), int(c[2] // lado))].append(c)
    for (px, py), l in partes.items():
        dividir(z + 1, px, py, l, saida)


def main():
    versao, arquivos = sys.argv[1], [f for a in sys.argv[2:] for f in sorted(glob.glob(a))]
    pasta = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'dados', 'contornos')
    lado = 2 ** (FINO - BASE) * 256
    grupos, saida = collections.defaultdict(list), {}
    for c in ler(arquivos):
        grupos[(int(c[1] // lado), int(c[2] // lado))].append(c)
    for (x, y), l in grupos.items():
        dividir(BASE, x, y, l, saida)
    for f in glob.glob(os.path.join(pasta, '[0-9]*-*.json')):
        os.remove(f)
    for (z, x, y), casas in saida.items():
        s, linhas = 2 ** (FINO - z) * 256, []
        for P, _, _ in sorted(casas, key=lambda c: (c[2], c[1])):
            q, a, b = [], x * s, y * s
            for px, py in P:
                u, v = round(px), round(py)
                q += [u - a, v - b]
                a, b = u, v
            linhas.append(json.dumps(q, separators=(',', ':')))
        with open(os.path.join(pasta, f'{z}-{x}-{y}.json'), 'w') as f:
            f.write('[' + ',\n'.join(linhas) + ']\n')
    with open(os.path.join(pasta, 'indice.json'), 'w', encoding='utf-8') as f:
        json.dump({'fonte': 'Microsoft, GlobalMLBuildingFootprints', 'licenca': 'CDLA-Permissive-2.0', 'versao': versao, 'fino': FINO,
                   'casas': sum(map(len, saida.values())), 'blocos': sorted('%d-%d-%d' % k for k in saida)}, f, ensure_ascii=False, indent=1)
        f.write('\n')
    print(len(saida), 'blocos;', sum(map(len, saida.values())), 'contornos; maior bloco', max(map(len, saida.values())))


if __name__ == '__main__':
    main()
