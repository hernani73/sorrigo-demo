#!/usr/bin/env python3
"""Overlays clínicos: implante, coroa total, inlay e onlay (protótipo e geometria do app).

Rodado sozinho, gera overlays-clinicos.html (protótipo interativo com os dentes 16 e 11).
O exportar.py usa a geometria do implante daqui para as imagens do odontograma.

Reaproveita a geometria do odontograma permanente (geometria_permanentes.py): cada overlay
usa o mesmo contorno do próprio dente e encaixa sem ajuste manual.

Convenções (iguais às do odontograma):
  * medidas em mm convertidas por S (10 px/mm);
  * vista vestibular: origem na junção amelocementária (JAC), coroa para +y (dente
    superior), raiz para -y, mesial para +x;
  * vista oclusal: origem no centro da coroa, vestibular para -y, mesial para +x.

Cada procedimento é um <g class="clinical-overlay"> no <defs>, instanciado por <use>
no encaixe de overlays do dente. Material e cúspides do onlay ficam em atributos do
próprio <g> do <defs>, e o CSS que casa com eles vale para as instâncias.
Todos os contornos são Béziers cúbicas (C).
"""
import math
import re
import sys

import geometria_permanentes as g
from geometria_permanentes import S, n, p, TEETH, OCC, blob, curve, outline_segs, closed

CEJ_Y = 215            # JAC na vista vestibular
OCC_Y = 442            # centro da vista oclusal
COLS = {16: 165, 11: 425}


def C(*pts):
    """Segmentos C a partir de trios de pontos (sem o M)."""
    return "".join(f" C{p(*pts[i])} {p(*pts[i+1])} {p(*pts[i+2])}" for i in range(0, len(pts), 3))


def reta(a, b):
    """Segmento reto escrito como cúbica (só comandos C no arquivo)."""
    return f" C{p(a[0] + (b[0]-a[0])/3, a[1] + (b[1]-a[1])/3)} {p(a[0] + 2*(b[0]-a[0])/3, a[1] + 2*(b[1]-a[1])/3)} {p(*b)}"


def poligono(pts):
    s = f"M{p(*pts[0])}"
    for a, b in zip(pts, pts[1:] + pts[:1]):
        s += reta(a, b)
    return s + " Z"


def suave_fechado(pts):
    """Catmull-Rom cíclica convertida em Béziers: contorno orgânico passando pelos pontos."""
    N = len(pts)
    s = f"M{p(*pts[0])}"
    for i in range(N):
        p0, p1, p2, p3 = pts[i-1], pts[i], pts[(i+1) % N], pts[(i+2) % N]
        c1 = (p1[0] + (p2[0]-p0[0])/6, p1[1] + (p2[1]-p0[1])/6)
        c2 = (p2[0] - (p3[0]-p1[0])/6, p2[1] - (p3[1]-p1[1])/6)
        s += f" C{p(*c1)} {p(*c2)} {p(*p2)}"
    return s + " Z"


def escala(d, k, cx=0, cy=0):
    """Escala os pares x,y de um path absoluto em torno de (cx, cy)."""
    return re.sub(r"(-?\d+\.?\d*),(-?\d+\.?\d*)",
                  lambda m: p(cx + (float(m.group(1))-cx)*k, cy + (float(m.group(2))-cy)*k), d)


# ------------------------------------------------------------- geometria ---
def medidas(fdi):
    t = TEETH[fdi]
    return t, t["w"]*S, t["cw"]*S, t["h"]*S, t["dip"]*S, t["b"]*S


def coroa_path(fdi, cw=None, dip=None):
    t, w, cw0, h, dip0, _ = medidas(fdi)
    cw = cw0 if cw is None else cw
    dip = dip0 if dip is None else dip
    if t["kind"] == "incisor":
        return g.crown_incisor(w, cw, h, dip, t["cd"], t["cm"], t.get("rd", .17), t.get("rm", .07))
    return g.crown_molar(w, cw, h, dip)


def contorno_oclusal(fdi):
    t, w, _, _, _, b = medidas(fdi)
    oc = OCC[fdi]
    return closed(outline_segs(oc["P"], oc["T"], oc["k"], w, b))


def natural_vestibular(fdi):
    """Raiz e coroa naturais do gerador, separadas em camadas que o estado pode ocultar."""
    svg = g.vestibular_view(fdi, TEETH[fdi])
    svg = svg[:svg.index('<g class="layer-overlays">')]
    i = svg.index('<g class="layer-crown">')
    raiz, coroa = svg[:i], svg[i:]
    return (f'<g class="natural-raiz">{raiz}</g>\n'
            f'<g class="natural-coroa">{coroa}</g>')


def natural_oclusal(fdi):
    svg = g.occlusal_view(fdi, TEETH[fdi])
    svg = svg[:svg.index('<g class="layer-overlays">')]
    return f'<g class="natural-oclusal">{svg}</g>'


# --------------------------------------------------------------- implante --
# Implante por tipo de dente (o 12 representa os incisivos estreitos: lateral superior e inferiores).
IMPLANTE = {16: dict(D=5.0, L=10.0, nome="Ø5,0 × 10 mm"), 15: dict(D=4.1, L=11.5, nome="Ø4,1 × 11,5 mm"),
            13: dict(D=4.1, L=15.0, nome="Ø4,1 × 15 mm"), 11: dict(D=4.1, L=13.0, nome="Ø4,1 × 13 mm"),
            12: dict(D=3.3, L=12.0, nome="Ø3,3 × 12 mm")}
LAST_IMPLANTE = {}         # paths da última chamada (o exportar.py lê para o quadro do app)
PLATAFORMA = -1.4 * S      # plataforma do implante (nível ósseo), apical à JAC
COLAR_TOPO = .6 * S        # topo do pescoço transmucoso (onde a coroa assenta)


def raio_rosca(y, topo, apice, R):
    """Raio externo das roscas: cilíndrico no corpo e cônico no terço apical."""
    L = topo - apice
    f = (topo - y) / L
    return R if f < .62 else R * (1 - .38 * ((f - .62) / .38) ** 1.3)


def implante_vestibular(fdi):
    D, L = IMPLANTE[fdi]["D"], IMPLANTE[fdi]["L"]
    R = D / 2 * S
    prof = .42 * S                  # profundidade da rosca
    passo = .82 * S
    topo, apice = PLATAFORMA, PLATAFORMA - L * S
    ro = lambda y: raio_rosca(y, topo, apice, R)

    # --- contorno do corpo com o perfil das roscas (lado distal desce, mesial sobe).
    def lado(sinal, fase):
        y = topo - fase * passo
        segs = []
        while y - passo > apice + .9 * S:
            r_ext, r_int = ro(y - passo / 2), ro(y - passo / 2) - prof
            crista = (sinal * r_ext, y - passo / 2)
            vale = (sinal * (ro(y - passo) - prof), y - passo)
            segs.append(((sinal * (ro(y) - prof), y - .18 * passo), (sinal * r_ext, crista[1] + .16 * passo), crista))
            segs.append(((sinal * r_ext, crista[1] - .12 * passo), (vale[0], vale[1] + .2 * passo), vale))
            y -= passo
        return segs, y

    esq, y_esq = lado(-1, .0)
    dir_, y_dir = lado(1, .5)
    rf = ro(apice + .9 * S) - prof * .6
    corpo = f"M{p(-(R - prof), topo)}"
    if esq:
        corpo += reta((-(R - prof), topo), (-(ro(topo) - prof), topo - .02 * S))
        for c1, c2, z in esq:
            corpo += C(c1, c2, z)
        ult = esq[-1][2]
    else:
        ult = (-(R - prof), topo)
    # ápice arredondado (com a câmara de corte)
    corpo += C((ult[0], ult[1] - .5 * S), (-rf, apice + .35 * S), (-rf * .55, apice + .08 * S))
    corpo += C((-rf * .2, apice - .04 * S), (rf * .2, apice - .04 * S), (rf * .55, apice + .08 * S))
    ult_d = dir_[-1][2] if dir_ else (R - prof, topo)
    corpo += C((rf, apice + .35 * S), (ult_d[0], ult_d[1] - .5 * S), ult_d)
    # sobe pelo lado mesial refazendo o perfil de trás para frente
    pontos_d = [(R - prof, topo)] + [s[2] for s in dir_]
    for i in range(len(dir_) - 1, -1, -1):
        c1, c2, z = dir_[i]
        ini = pontos_d[i]
        corpo += C(c2, c1, ini)
    corpo += reta((R - prof, topo), (-(R - prof), topo)) + " Z"

    # --- cristas helicoidais na face visível: projeção da hélice (tangente vertical nas bordas).
    cristas = []
    y = topo - .5 * passo
    while y - passo > apice + 1.2 * S:
        r1, r2 = ro(y), ro(y - passo / 2)
        y1, y2 = y, y - passo / 2
        dy = y2 - y1
        crista = f"M{p(-r1, y1)}" + C((-r1 * .98, y1 + .3 * dy), (r2 * .98, y2 - .3 * dy), (r2, y2))
        cristas.append(crista)
        y -= passo
    sombra_paths = "".join(
        f'<path d="{c}" transform="translate(0 {n(.3 * passo)})" stroke="#24282d" stroke-opacity=".55" stroke-width="1.5" fill="none"/>'
        for c in cristas)
    luz_paths = "".join(
        f'<path d="{c}" stroke="#ffffff" stroke-opacity=".8" stroke-width="1" fill="none"/>' for c in cristas)

    # câmara de corte (autorrosqueante) no terço apical
    camara = (f"M{p(.05 * R, apice + 3.2 * S)}" + C((.32 * R, apice + 2.2 * S), (.3 * R, apice + 1.1 * S), (.12 * R, apice + .35 * S))
              + C((.02 * R, apice + 1.0 * S), (-.04 * R, apice + 2.2 * S), (.05 * R, apice + 3.2 * S)) + " Z")

    # --- pescoço transmucoso polido (plataforma → topo do colar), levemente expulsivo
    rc0, rc1 = R - .1 * S, R + .12 * S
    colar = (f"M{p(-rc0, topo)}" + C((-rc0 - .05 * S, topo + .7 * S), (-rc1, COLAR_TOPO - .8 * S), (-rc1, COLAR_TOPO))
             + C((-.35 * rc1, COLAR_TOPO + .18 * S), (.35 * rc1, COLAR_TOPO + .18 * S), (rc1, COLAR_TOPO))
             + C((rc1, COLAR_TOPO - .8 * S), (rc0 + .05 * S, topo + .7 * S), (rc0, topo))
             + C((.35 * rc0, topo + .16 * S), (-.35 * rc0, topo + .16 * S), (-rc0, topo)) + " Z")
    aneis = "".join(
        f'<path d="M{p(-rc0 - (rc1 - rc0) * f, topo + (COLAR_TOPO - topo) * f)}'
        + C((-.4 * R, topo + (COLAR_TOPO - topo) * f + .14 * S), (.4 * R, topo + (COLAR_TOPO - topo) * f + .14 * S),
            (rc0 + (rc1 - rc0) * f, topo + (COLAR_TOPO - topo) * f))
        + f'" stroke="#ffffff" stroke-opacity="{op}" stroke-width=".8" fill="none"/>'
        for f, op in ((.3, .35), (.62, .5)))

    # --- pilar (abutment): cone truncado com topo arredondado e face plana antirrotacional
    t, w, cw, h, _, _ = medidas(fdi)
    hp = (.6 if fdi == 16 else .66) * h
    rb, rt = rc1 * .86, rc1 * (.56 if fdi == 16 else .5)
    base = COLAR_TOPO
    pilar = (f"M{p(-rb, base)}" + C((-rb, base + .3 * hp), (-rt - .1 * S, base + .72 * hp), (-rt, base + .9 * hp))
             + C((-rt + .05 * S, base + hp + .05 * S), (rt - .05 * S, base + hp + .05 * S), (rt, base + .9 * hp))
             + C((rt + .1 * S, base + .72 * hp), (rb, base + .3 * hp), (rb, base))
             + C((.35 * rb, base - .14 * S), (-.35 * rb, base - .14 * S), (-rb, base)) + " Z")
    faceta = (f"M{p(.12 * rb, base + .1 * hp)}" + C((.14 * rb, base + .4 * hp), (.12 * rt, base + .7 * hp), (.14 * rt, base + .88 * hp))
              + C((.4 * rt, base + .9 * hp), (.55 * rt, base + .88 * hp), (.62 * rt, base + .85 * hp))
              + C((.62 * rt, base + .6 * hp), (.55 * rb, base + .3 * hp), (.5 * rb, base + .1 * hp))
              + C((.4 * rb, base + .12 * hp), (.25 * rb, base + .12 * hp), (.12 * rb, base + .1 * hp)) + " Z")
    ombro = (f"M{p(-rb, base + .07 * hp)}" + C((-.35 * rb, base + .07 * hp + .14 * S), (.35 * rb, base + .07 * hp + .14 * S), (rb, base + .07 * hp)))

    defs = (f'<clipPath id="clip-roscas-{fdi}"><path d="{corpo}"/></clipPath>')
    pilar_g = (f'<g class="pilar">'
               f'<path d="{pilar}" fill="url(#titanium-metal)" stroke="#3c4146" stroke-width=".8"/>'
               f'<path d="{faceta}" fill="#ffffff" opacity=".22"/>'
               f'<path d="{ombro}" stroke="#2c3035" stroke-opacity=".45" stroke-width="1" fill="none"/>'
               f'<path d="{blob(-.3 * rt, base + .55 * hp, .14 * rt, .3 * hp)}" fill="url(#metal-spec)"/>'
               f'</g>')
    corpo_g = (f'<g class="fixacao" filter="url(#implant-shadow)">'
               f'<path d="{corpo}" fill="url(#titanium-metal)"/>'
               f'<g clip-path="url(#clip-roscas-{fdi})">{sombra_paths}{luz_paths}'
               f'<path d="{camara}" fill="#1d2125" opacity=".55"/>'
               f'<path d="M{p(-.18 * R, topo - .3 * S)}' + reta((-.18 * R, topo - .3 * S), (-.18 * R, apice + 2 * S))
               + f'" stroke="#ffffff" stroke-opacity=".55" stroke-width="{n(.22 * R)}" fill="none" filter="url(#metal-blur)"/>'
               f'</g>'
               f'<path d="{corpo}" fill="none" stroke="#2c3035" stroke-width=".9"/>'
               f'</g>')
    colar_g = (f'<g class="pescoco-transmucoso">'
               f'<path d="{colar}" fill="url(#titanium-polished)" stroke="#3c4146" stroke-width=".8"/>{aneis}'
               f'</g>')
    LAST_IMPLANTE.update(corpo=corpo, colar=colar, pilar=pilar, fixacao=corpo_g + colar_g, pilar_g=pilar_g)
    return defs, corpo_g + colar_g + pilar_g, (rb, rt, rc1)


def coroa_sobre_implante_vestibular(fdi, rc1):
    """Coroa protética com perfil de emergência a partir do colar (mesma forma da coroa natural)."""
    t, w, cw, h, dip, _ = medidas(fdi)
    cp = coroa_path(fdi, cw=2 * rc1 * 1.04, dip=dip * .35)
    return f'<g transform="translate(0 {n(COLAR_TOPO)})">' + coroa_vestibular_material(fdi, cp, h, w) + '</g>'


def implante_oclusal(fdi):
    """Vista de cima do pilar: colar polido, cone do pilar e o sextavado do parafuso."""
    D = IMPLANTE[fdi]["D"]
    R = D / 2 * S
    rc1 = R + .12 * S
    rt = rc1 * (.56 if fdi == 16 else .5)
    hexa = []
    for i in range(6):
        a = math.radians(30 + 60 * i)
        hexa.append((.36 * rt * math.cos(a), .36 * rt * math.sin(a)))
    return (f'<path d="{contorno_oclusal(fdi)}" fill="none" stroke="#9a8f7c" stroke-width="1" stroke-dasharray="3 3"/>'
            f'<path d="{blob(0, 0, rc1, rc1)}" fill="url(#titanium-radial)" stroke="#3c4146" stroke-width=".8"/>'
            f'<path d="{blob(0, 0, rc1 * .86, rc1 * .86)}" fill="none" stroke="#2c3035" stroke-opacity=".4" stroke-width=".8"/>'
            f'<path d="{blob(0, 0, rt, rt)}" fill="url(#titanium-radial)" stroke="#3c4146" stroke-width=".7"/>'
            f'<path d="{poligono(hexa)}" fill="#22262a" stroke="#0f1113" stroke-width=".6"/>'
            f'<path d="{blob(-.35 * rc1, -.4 * rc1, .22 * rc1, .12 * rc1, -30)}" fill="url(#metal-spec)"/>')


# ----------------------------------------------------------------- coroas --
def coroa_vestibular_material(fdi, cp, h, w):
    """Coroa protética na vista vestibular. O material vem do data-material do overlay."""
    t = TEETH[fdi]
    incisivo = t["kind"] == "incisor"
    glaze = blob(-.12 * w, .45 * h, .1 * w, .3 * h, -6)
    out = [f'<path class="mat-coroa" d="{cp}"/>',
           f'<path class="coroa-sombra-lateral" d="{cp}" fill="url(#crown-side-shade)"/>']
    if incisivo:  # translucidez incisal da cerâmica
        out.append(f'<path class="so-porcelana" d="{cp}" fill="url(#porcelain-incisal)"/>')
    out += [f'<path class="brilho-vitreo" d="{glaze}" fill="url(#glaze-spec)"/>',
            f'<path class="brilho-vitreo" d="{blob(.2 * w, .62 * h, .05 * w, .18 * h, 4)}" fill="url(#glaze-spec)" opacity=".7"/>',
            f'<path class="contorno-coroa" d="{cp}" fill="none" stroke-width="1.3" stroke-linejoin="round"/>']
    # margem cervical demarcada: faixa e linha na junção coroa-dente/colar
    m = re.match(r"M(-?[\d.]+),", cp)
    x0 = float(m.group(1))
    out.append(f'<path class="margem-cervical" d="M{p(x0, 0)}' + C((x0 * .5, -.7), (-x0 * .5, -.7), (-x0, 0))
               + f'" fill="none" stroke-width="2.4" stroke-linecap="round"/>')
    return "".join(out)


def coroa_oclusal_material(fdi):
    t, w, _, _, _, b = medidas(fdi)
    outer = contorno_oclusal(fdi)
    anat = g.occlusal_anatomy(fdi, t, w, b)
    return (f'<path class="mat-coroa-occ" d="{outer}"/>'
            f'<path d="{outer}" fill="url(#occ-rim-shade)"/>'
            f'<g class="anatomia-protetica" filter="url(#soft-blur)">{anat}</g>'
            f'<path class="brilho-vitreo" d="{blob(-.12 * w, -.18 * b, .16 * w, .1 * b, -20)}" fill="url(#glaze-spec)"/>'
            f'<path class="contorno-coroa" d="{outer}" fill="none" stroke-width="1.3"/>')


# ------------------------------------------------------------ inlay/onlay --
def pontos(fdi, lista):
    _, w, _, _, _, b = medidas(fdi)
    return [(x * w, y * b) for x, y in lista]


# Caixa oclusal do 16: fossetas mesial e central, sulco central e extensão do sulco
# vestibular. Fica longe das vertentes das cúspides (inlay não recobre cúspide).
INLAY_16 = [(.40, -.135), (.42, -.09), (.38, -.055), (.28, -.035), (.17, -.005), (.08, .03),
            (-.02, .035), (-.085, .0), (-.08, -.06), (-.055, -.12), (-.06, -.2), (-.05, -.27),
            (-.015, -.295), (.025, -.27), (.035, -.2), (.06, -.115), (.14, -.105), (.24, -.13),
            (.33, -.155)]

# Setores das cúspides do 16, limitados pelos sulcos (vestibular, central, distal e
# distopalatino) e fechados bem fora do contorno, que recorta cada setor.
Cp, Mp, Dp = (.04, -.03), (.32, -.1), (-.22, .06)
SULCO_V = [(.02, -.15), (-.03, -.3), (-.02, -.45)]
SULCO_M = [(.14, -.06), (.24, -.09), Mp, (.52, -.13)]
SULCO_D = [(-.06, 0), (-.14, .03), Dp, (-.52, .03)]
SULCO_DP = [(-.2, .16), (-.12, .26), (-.06, .47)]
F = .9
SETORES_16 = {
    "MV": [Cp] + SULCO_V + [(-.02, -F), (F, -F), (F, -.13)] + SULCO_M[::-1],
    "DV": [Cp] + SULCO_D + [(-F, .03), (-F, -F), (-.02, -F)] + SULCO_V[::-1],
    "MP": [Cp] + SULCO_M + [(F, -.13), (F, F), (-.06, F)] + SULCO_DP[::-1] + [Dp] + SULCO_D[:2][::-1],
    "DP": [Dp, (-.52, .03), (-F, .03), (-F, F), (-.06, F)] + SULCO_DP[::-1],
}


def inlay_oclusal(fdi, caixa, extra=""):
    t, w, _, _, _, b = medidas(fdi)
    return (f'<g class="restauracao" filter="url(#restoration-bevel)">'
            f'<g clip-path="url(#{caixa})">'
            f'<path class="mat-rest" d="{blob(0, 0, .6 * w, .6 * b)}"/>{extra}</g></g>')


def projecao_vestibular(fdi, x0, x1):
    """Caixa intracoronária vista por vestibular: oculta pelo esmalte, só a projeção tracejada."""
    t, w, cw, h, _, _ = medidas(fdi)
    yt, yb = .58 * h, .9 * h
    xa, xb = x0 * w, x1 * w
    d = (f"M{p(xa + 3, yt)}" + C((xa + 1, yt), (xa, yt + 1), (xa, yt + 3)) + reta((xa, yt + 3), (xa + 2, yb))
         + reta((xa + 2, yb), (xb - 2, yb)) + reta((xb - 2, yb), (xb, yt + 3))
         + C((xb, yt + 1), (xb - 1, yt), (xb - 3, yt)) + reta((xb - 3, yt), (xa + 3, yt)) + " Z")
    return (f'<g class="projecao" clip-path="url(#clip-coroa-{fdi})">'
            f'<path class="mat-rest" d="{d}" opacity=".42"/>'
            f'<path d="{d}" fill="none" stroke="#2b5d8a" stroke-width="1" stroke-dasharray="3 2"/></g>')


def onlay_vestibular_regioes(fdi):
    """Regiões vestibulares das cúspides MV e DV: abaixo da linha do degrau do preparo."""
    t, w, cw, h, _, _ = medidas(fdi)
    nx = -.03 * w
    reg, linha = {}, {}
    for cusp, sx in (("MV", 1), ("DV", -1)):
        a = (nx, .79 * h)
        z = (sx * .58 * w, .62 * h)
        curva = C((nx + sx * .14 * w, .76 * h), (sx * .38 * w, .69 * h), z)
        reg[cusp] = (f"M{p(*a)}" + curva + reta(z, (z[0], 1.25 * h)) + reta((z[0], 1.25 * h), (nx, 1.25 * h))
                     + reta((nx, 1.25 * h), a) + " Z")
        linha[cusp] = f"M{p(*a)}" + curva
    return reg, linha


# ----------------------------------------------------------------- defs ----
DEFS_EXTRA = """
  <!-- titânio usinado: gradiente cilíndrico (grafite nas bordas, reflexo especular vertical) -->
  <linearGradient id="titanium-metal" x1="0" y1="0" x2="1" y2="0">
    <stop offset="0" stop-color="#3a3f45"/>
    <stop offset=".1" stop-color="#6c737b"/>
    <stop offset=".24" stop-color="#b9bfc5"/>
    <stop offset=".33" stop-color="#ffffff"/>
    <stop offset=".39" stop-color="#e6e9ec"/>
    <stop offset=".55" stop-color="#a7aeb5"/>
    <stop offset=".74" stop-color="#7d858d"/>
    <stop offset=".9" stop-color="#565c63"/>
    <stop offset="1" stop-color="#33383d"/>
  </linearGradient>
  <linearGradient id="titanium-polished" x1="0" y1="0" x2="1" y2="0">
    <stop offset="0" stop-color="#5a6168"/>
    <stop offset=".22" stop-color="#d3d8dc"/>
    <stop offset=".32" stop-color="#ffffff"/>
    <stop offset=".45" stop-color="#eef0f2"/>
    <stop offset=".7" stop-color="#a3aab1"/>
    <stop offset="1" stop-color="#4a5056"/>
  </linearGradient>
  <radialGradient id="titanium-radial" cx=".38" cy=".34" r=".7">
    <stop offset="0" stop-color="#ffffff"/>
    <stop offset=".35" stop-color="#cdd2d7"/>
    <stop offset=".75" stop-color="#868d95"/>
    <stop offset="1" stop-color="#4b5157"/>
  </radialGradient>
  <radialGradient id="metal-spec" cx=".5" cy=".5" r=".5">
    <stop offset="0" stop-color="#ffffff" stop-opacity=".95"/>
    <stop offset="1" stop-color="#ffffff" stop-opacity="0"/>
  </radialGradient>

  <!-- coroas protéticas -->
  <linearGradient id="porcelain-crown" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#e9e6dc"/>
    <stop offset=".25" stop-color="#fbfaf5"/>
    <stop offset=".55" stop-color="#ffffff"/>
    <stop offset=".8" stop-color="#f2f1ea"/>
    <stop offset="1" stop-color="#e2e6e8"/>
  </linearGradient>
  <radialGradient id="porcelain-crown-occ" cx=".42" cy=".38" r=".72">
    <stop offset="0" stop-color="#ffffff"/>
    <stop offset=".55" stop-color="#f8f7f1"/>
    <stop offset="1" stop-color="#dfddd3"/>
  </radialGradient>
  <linearGradient id="porcelain-incisal" x1="0" y1="0" x2="0" y2="1">
    <stop offset=".72" stop-color="#bcd3e6" stop-opacity="0"/>
    <stop offset="1" stop-color="#a8c4dc" stop-opacity=".55"/>
  </linearGradient>
  <linearGradient id="gold-crown" x1="0" y1="0" x2="1" y2="0">
    <stop offset="0" stop-color="#7a5410"/>
    <stop offset=".14" stop-color="#b8861f"/>
    <stop offset=".3" stop-color="#f3d27a"/>
    <stop offset=".38" stop-color="#fff4cf"/>
    <stop offset=".5" stop-color="#e6b94f"/>
    <stop offset=".75" stop-color="#b98a26"/>
    <stop offset="1" stop-color="#6e4b0c"/>
  </linearGradient>
  <radialGradient id="gold-crown-occ" cx=".4" cy=".36" r=".72">
    <stop offset="0" stop-color="#fff2c4"/>
    <stop offset=".35" stop-color="#ecc463"/>
    <stop offset=".75" stop-color="#b8861f"/>
    <stop offset="1" stop-color="#7a5410"/>
  </radialGradient>
  <radialGradient id="glaze-spec" cx=".5" cy=".5" r=".5">
    <stop offset="0" stop-color="#ffffff" stop-opacity="1"/>
    <stop offset=".5" stop-color="#ffffff" stop-opacity=".55"/>
    <stop offset="1" stop-color="#ffffff" stop-opacity="0"/>
  </radialGradient>

  <!-- restaurações indiretas (inlay/onlay) -->
  <radialGradient id="ceramic-restoration" cx=".42" cy=".38" r=".75">
    <stop offset="0" stop-color="#f4fbff"/>
    <stop offset=".45" stop-color="#d6e9f6"/>
    <stop offset=".8" stop-color="#aecde6"/>
    <stop offset="1" stop-color="#8fb6d6"/>
  </radialGradient>
  <radialGradient id="ivory-restoration" cx=".42" cy=".38" r=".75">
    <stop offset="0" stop-color="#fffdf4"/>
    <stop offset=".5" stop-color="#f3e8c8"/>
    <stop offset="1" stop-color="#d9c494"/>
  </radialGradient>

  <!-- borda chanfrada + sombra interna na interface dente-restauração -->
  <filter id="restoration-bevel" x="-10%" y="-10%" width="120%" height="120%" color-interpolation-filters="sRGB">
    <feGaussianBlur in="SourceAlpha" stdDeviation="1.4" result="desfoque"/>
    <feSpecularLighting in="desfoque" surfaceScale="2.4" specularConstant=".85" specularExponent="18"
                        lighting-color="#ffffff" result="luz">
      <feDistantLight azimuth="225" elevation="52"/>
    </feSpecularLighting>
    <feComposite in="luz" in2="SourceAlpha" operator="in" result="chanfro"/>
    <feMorphology in="SourceAlpha" operator="erode" radius="1.3" result="miolo"/>
    <feGaussianBlur in="miolo" stdDeviation="1.1" result="miolo-suave"/>
    <feComposite in="SourceAlpha" in2="miolo-suave" operator="out" result="borda"/>
    <feFlood flood-color="#3a2a14" flood-opacity=".5"/>
    <feComposite in2="borda" operator="in" result="sombra-interna"/>
    <feMerge>
      <feMergeNode in="SourceGraphic"/>
      <feMergeNode in="sombra-interna"/>
      <feMergeNode in="chanfro"/>
    </feMerge>
  </filter>
  <filter id="implant-shadow" x="-30%" y="-10%" width="160%" height="120%">
    <feDropShadow dx="1" dy="1.5" stdDeviation="1.5" flood-color="#1b1f24" flood-opacity=".35"/>
  </filter>
  <filter id="metal-blur" x="-50%" y="-10%" width="200%" height="120%"><feGaussianBlur stdDeviation="1.2"/></filter>
"""


def overlay(id_, proc, fdi, vista, conteudo, extra=""):
    return (f'<g class="clinical-overlay" id="{id_}" data-procedimento="{proc}" data-dente="{fdi}" '
            f'data-vista="{vista}"{extra}>{conteudo}</g>')


def biblioteca(fdi):
    """Todos os overlays de um dente: devolve (defs, usos por vista)."""
    t, w, cw, h, dip, b = medidas(fdi)
    cp = coroa_path(fdi)
    outer = contorno_oclusal(fdi)
    defs = [f'<clipPath id="clip-coroa-{fdi}"><path d="{cp}"/></clipPath>',
            f'<clipPath id="clip-occ-{fdi}"><path d="{outer}"/></clipPath>']
    usos = {"vestibular": [], "oclusal": []}

    # implante
    clip, implante, (rb, rt, rc1) = implante_vestibular(fdi)
    defs.append(clip)
    defs.append(overlay(f"implante-{fdi}-vestibular", "implante", fdi, "vestibular", implante))
    defs.append(overlay(f"implante-coroa-{fdi}-vestibular", "implante-coroa", fdi, "vestibular",
                        coroa_sobre_implante_vestibular(fdi, rc1), ' data-material="porcelana"'))
    defs.append(overlay(f"implante-{fdi}-oclusal", "implante", fdi, "oclusal", implante_oclusal(fdi)))
    acesso = (f'<path d="{blob(.03 * w, -.02 * b, .09 * w, .08 * b)}" fill="url(#ivory-restoration)" stroke="#8f7a52" stroke-width=".8"/>'
              f'<path d="{blob(.01 * w, -.04 * b, .04 * w, .03 * b)}" fill="#ffffff" opacity=".6"/>')
    defs.append(overlay(f"implante-coroa-{fdi}-oclusal", "implante-coroa", fdi, "oclusal",
                        coroa_oclusal_material(fdi) + f'<g class="acesso-parafuso">{acesso}</g>', ' data-material="porcelana"'))
    usos["vestibular"] += [("implante", f"implante-{fdi}-vestibular"), ("implante-coroa", f"implante-coroa-{fdi}-vestibular")]
    usos["oclusal"] += [("implante", f"implante-{fdi}-oclusal"), ("implante-coroa", f"implante-coroa-{fdi}-oclusal")]

    # coroa total
    defs.append(overlay(f"coroa-{fdi}-vestibular", "coroa", fdi, "vestibular",
                        coroa_vestibular_material(fdi, cp, h, w), ' data-material="porcelana"'))
    defs.append(overlay(f"coroa-{fdi}-oclusal", "coroa", fdi, "oclusal", coroa_oclusal_material(fdi), ' data-material="porcelana"'))
    usos["vestibular"].append(("coroa", f"coroa-{fdi}-vestibular"))
    usos["oclusal"].append(("coroa", f"coroa-{fdi}-oclusal"))

    if fdi != 16:
        return defs, usos

    # inlay
    caixa = suave_fechado(pontos(fdi, INLAY_16))
    defs.append(f'<clipPath id="clip-inlay-{fdi}"><path d="{caixa}"/></clipPath>')
    xs = [x for x, _ in INLAY_16]
    defs.append(overlay(f"inlay-{fdi}-oclusal", "inlay", fdi, "oclusal", inlay_oclusal(fdi, f"clip-inlay-{fdi}"),
                        ' data-material="ceramica"'))
    defs.append(overlay(f"inlay-{fdi}-vestibular", "inlay", fdi, "vestibular", projecao_vestibular(fdi, min(xs), max(xs)),
                        ' data-material="ceramica"'))
    usos["oclusal"].append(("inlay", f"inlay-{fdi}-oclusal"))
    usos["vestibular"].append(("inlay", f"inlay-{fdi}-vestibular"))

    # onlay: caixa um pouco maior + setores das cúspides escolhidas (união num clipPath)
    caixa_onlay = escala(caixa, 1.12, .14 * w, -.08 * b)
    setores = []
    for cusp, pts in SETORES_16.items():
        defs.append(f'<clipPath id="clip-setor-{cusp}-{fdi}"><path d="{poligono(pontos(fdi, pts))}"/></clipPath>')
        setores.append(f'<path class="cuspide cuspide-{cusp}" d="{outer}" clip-path="url(#clip-setor-{cusp}-{fdi})"/>')
    clip_onlay = f'<clipPath id="clip-onlay-{fdi}"><path d="{caixa_onlay}"/>{"".join(setores)}</clipPath>'
    # linhas de transição sobre as cristas (onde o material desce para a caixa)
    cristas = "".join(
        f'<path class="cuspide cuspide-{c}" d="{curve(*(pontos(fdi, l)))}" stroke="#ffffff" stroke-opacity=".5" stroke-width="2.2" fill="none" filter="url(#ridge-blur)"/>'
        for c, l in (("MV", [(.26, -.32), (.24, -.26), (.22, -.2), (.2, -.14)]),
                     ("DV", [(-.22, -.34), (-.2, -.28), (-.2, -.22), (-.16, -.14)]),
                     ("MP", [(.2, .3), (.18, .22), (.14, .14), (.1, .06)]),
                     ("DP", [(-.3, .22), (-.28, .16), (-.27, .12), (-.24, .07)])))
    defs.append(overlay(f"onlay-{fdi}-oclusal", "onlay", fdi, "oclusal", clip_onlay +
                        inlay_oclusal(fdi, f"clip-onlay-{fdi}", f'<g clip-path="url(#clip-occ-{fdi})">{cristas}</g>'),
                        ' data-material="ceramica" data-cuspides="MV"'))
    reg, linha = onlay_vestibular_regioes(fdi)
    pecas = "".join(f'<path class="cuspide cuspide-{c}" d="{cp}" clip-path="url(#clip-onlay-v-{c}-{fdi})"/>' for c in reg)
    for c, d in reg.items():
        defs.append(f'<clipPath id="clip-onlay-v-{c}-{fdi}"><path d="{d}"/></clipPath>')
    degraus = "".join(
        f'<g class="cuspide cuspide-{c}"><path d="{d}" stroke="#3a2a14" stroke-opacity=".55" stroke-width="1.4" fill="none"/>'
        f'<path d="{d}" transform="translate(0 1.4)" stroke="#ffffff" stroke-opacity=".7" stroke-width=".9" fill="none"/></g>'
        for c, d in linha.items())
    vest = (f'<clipPath id="clip-onlay-v-{fdi}">{pecas}</clipPath>' + projecao_vestibular(fdi, min(xs), max(xs))
            + f'<g class="restauracao" filter="url(#restoration-bevel)"><g clip-path="url(#clip-onlay-v-{fdi})">'
            f'<path class="mat-rest" d="{blob(0, .7 * h, .7 * w, .6 * h)}"/></g></g>'
            f'<g clip-path="url(#clip-coroa-{fdi})">{degraus}</g>')
    defs.append(overlay(f"onlay-{fdi}-vestibular", "onlay", fdi, "vestibular", vest, ' data-material="ceramica" data-cuspides="MV"'))
    usos["oclusal"].append(("onlay", f"onlay-{fdi}-oclusal"))
    usos["vestibular"].append(("onlay", f"onlay-{fdi}-vestibular"))
    return defs, usos


# ----------------------------------------------------------------- página --
CSS = """
:root{--bg:#f4f1ea;--ink:#2f2a22;--muted:#7a705f;--line:#e3dccd;--accent:#1f6fd6}
*{box-sizing:border-box}
body{margin:0;background:radial-gradient(circle at 50% 0,#fbfaf6,var(--bg));font:15px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:var(--ink)}
header{padding:18px 20px 6px;max-width:1180px;margin:auto}
h1{font-size:19px;margin:0 0 4px}
header p{margin:0;color:var(--muted);font-size:13px}
main{max-width:1180px;margin:auto;padding:0 14px 24px;display:grid;grid-template-columns:minmax(0,1fr) 320px;gap:16px;align-items:start}
@media (max-width:900px){main{grid-template-columns:1fr}}
.palco{background:#fff;border:1px solid var(--line);border-radius:14px;padding:6px}
svg#overlays{display:block;width:100%;height:auto}
.painel{display:flex;flex-direction:column;gap:12px}
fieldset{border:1px solid var(--line);border-radius:12px;background:#fff;padding:10px 12px 12px;margin:0}
legend{font-weight:600;font-size:14px;padding:0 4px}
.estados{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:4px}
.estados label{display:flex;align-items:center;gap:6px;border:1px solid var(--line);border-radius:8px;padding:6px 8px;font-size:13px;cursor:pointer}
.estados label:has(input:checked){border-color:var(--accent);background:#eef5ff;color:#123a6e}
.estados label:has(input:disabled){opacity:.45;cursor:not-allowed}
.opcoes{margin-top:10px;display:flex;flex-direction:column;gap:8px;font-size:13px}
.opcoes[hidden]{display:none}
.opcoes select{font:inherit;padding:4px 6px;border-radius:6px;border:1px solid var(--line);background:#fff}
.cusps{display:flex;gap:6px;flex-wrap:wrap}
.cusps label{border:1px solid var(--line);border-radius:6px;padding:3px 7px;cursor:pointer}
.cusps label:has(input:checked){border-color:var(--accent);background:#eef5ff}
.nota{font-size:12px;color:var(--muted);margin:6px 0 0}
#status{font-size:13px;color:var(--muted);min-height:1.4em;padding:0 4px}
#status b{color:var(--accent)}
.tooth-label{font:600 15px system-ui,sans-serif;fill:#3a3328;text-anchor:middle}
.tooth-name{font:11px system-ui,sans-serif;fill:#8a7f6c;text-anchor:middle}
.view-title{font:600 10px system-ui,sans-serif;letter-spacing:.12em;fill:#a39782;text-transform:uppercase}

/* ---- estados: o que some do dente natural e qual overlay aparece ---- */
.overlay-slot use{display:none}
.tooth[data-estado="implante"] .natural-raiz,
.tooth[data-estado="implante"] .natural-coroa,
.tooth[data-estado="implante"] .natural-oclusal,
.tooth[data-estado="coroa"] .natural-coroa,
.tooth[data-estado="coroa"] .natural-oclusal{display:none}
.tooth[data-estado="implante"] use[data-procedimento="implante"],
.tooth[data-estado="implante"][data-coroa-implante="sim"] use[data-procedimento="implante-coroa"],
.tooth[data-estado="coroa"] use[data-procedimento="coroa"],
.tooth[data-estado="inlay"] use[data-procedimento="inlay"],
.tooth[data-estado="onlay"] use[data-procedimento="onlay"]{display:inline}
/* com a coroa sobre o implante, a vista oclusal mostra a coroa e não o pilar */
.tooth[data-estado="implante"][data-coroa-implante="sim"] .vista-oclusal use[data-procedimento="implante"]{display:none}

/* ---- material (atributo no <g> do <defs>: vale para todas as instâncias <use>) ---- */
.clinical-overlay .mat-coroa{fill:url(#porcelain-crown)}
.clinical-overlay .mat-coroa-occ{fill:url(#porcelain-crown-occ)}
.clinical-overlay .contorno-coroa{stroke:#8d8a80}
.clinical-overlay .margem-cervical{stroke:#6f6a5e;stroke-opacity:.75}
.clinical-overlay .anatomia-protetica{opacity:.55}
.clinical-overlay[data-material="ouro"] .mat-coroa{fill:url(#gold-crown)}
.clinical-overlay[data-material="ouro"] .mat-coroa-occ{fill:url(#gold-crown-occ)}
.clinical-overlay[data-material="ouro"] .contorno-coroa{stroke:#6b4a0e}
.clinical-overlay[data-material="ouro"] .margem-cervical{stroke:#5a3d08}
.clinical-overlay[data-material="ouro"] .anatomia-protetica{opacity:.4;mix-blend-mode:multiply}
.clinical-overlay[data-material="ouro"] .so-porcelana,
.clinical-overlay[data-material="ouro"] .coroa-sombra-lateral{display:none}
.clinical-overlay[data-material="ouro"] .brilho-vitreo{opacity:.75}
.clinical-overlay .mat-rest{fill:url(#ceramic-restoration);opacity:.94}
.clinical-overlay[data-material="resina"] .mat-rest{fill:url(#ivory-restoration);opacity:1}

/* ---- cúspides recobertas pelo onlay ---- */
.clinical-overlay .cuspide{display:none}
.clinical-overlay[data-cuspides~="MV"] .cuspide-MV,
.clinical-overlay[data-cuspides~="DV"] .cuspide-DV,
.clinical-overlay[data-cuspides~="MP"] .cuspide-MP,
.clinical-overlay[data-cuspides~="DP"] .cuspide-DP{display:inline}
"""

JS = r"""
(() => {
  const status = document.getElementById('status');
  const ovs = (fdi, proc) => document.querySelectorAll(`defs .clinical-overlay[data-dente="${fdi}"]${proc ? `[data-procedimento="${proc}"]` : ''}`);
  const NOMES = { natural: 'dente natural', implante: 'implante', coroa: 'coroa total', inlay: 'inlay', onlay: 'onlay' };

  document.querySelectorAll('fieldset[data-dente]').forEach((fs) => {
    const fdi = fs.dataset.dente;
    const dente = document.getElementById(`tooth-${fdi}`);
    const valor = (nome) => fs.querySelector(`[name="${nome}-${fdi}"]:checked`)?.value ?? fs.querySelector(`[name="${nome}-${fdi}"]`)?.value;

    const aplicar = (origem) => {
      const estado = valor('estado');
      const coroaImplante = fs.querySelector(`[name="coroa-implante-${fdi}"]`).checked;
      const matCoroa = fs.querySelector(`[name="material-coroa-${fdi}"]`).value;
      const matRest = fs.querySelector(`[name="material-rest-${fdi}"]`)?.value ?? 'ceramica';
      const cuspides = [...fs.querySelectorAll(`[name="cuspide-${fdi}"]:checked`)].map((c) => c.value);

      dente.dataset.estado = estado;
      dente.dataset.coroaImplante = coroaImplante ? 'sim' : 'nao';
      ovs(fdi, 'coroa').forEach((g) => (g.dataset.material = matCoroa));
      ovs(fdi, 'implante-coroa').forEach((g) => (g.dataset.material = matCoroa));
      ['inlay', 'onlay'].forEach((p) => ovs(fdi, p).forEach((g) => (g.dataset.material = matRest)));
      ovs(fdi, 'onlay').forEach((g) => (g.dataset.cuspides = cuspides.join(' ')));

      fs.querySelectorAll('.opcoes').forEach((o) => (o.hidden = !o.dataset.para.split(' ').includes(estado)));
      fs.querySelector('.opcao-material-coroa').hidden = !(estado === 'coroa' || (estado === 'implante' && coroaImplante));

      const detalhe = { fdi: Number(fdi), estado, origem };
      if (estado === 'implante') Object.assign(detalhe, { coroaProtetica: coroaImplante, material: coroaImplante ? matCoroa : null });
      if (estado === 'coroa') detalhe.material = matCoroa;
      if (estado === 'inlay' || estado === 'onlay') detalhe.material = matRest;
      if (estado === 'onlay') detalhe.cuspides = cuspides;
      console.log(`[Odontograma] Dente ${fdi} (FDI): ${NOMES[estado]}`, detalhe);
      status.innerHTML = `Dente <b>${fdi}</b> · <b>${NOMES[estado]}</b>` +
        (detalhe.material ? ` · ${detalhe.material}` : '') + (detalhe.cuspides ? ` · cúspides ${detalhe.cuspides.join(', ') || 'nenhuma'}` : '');
      document.getElementById('overlays').dispatchEvent(new CustomEvent('odontograma:overlay', { detail: detalhe }));
    };
    fs.addEventListener('change', (e) => aplicar(e.target.name.replace(`-${fdi}`, '')));
    aplicar('inicial');
  });
})();
"""


def painel(fdi):
    t = TEETH[fdi]
    posterior = fdi == 16
    estados = [("natural", "Natural"), ("implante", "Implante"), ("coroa", "Coroa total"), ("inlay", "Inlay"), ("onlay", "Onlay")]
    radios = "".join(
        f'<label{"" if posterior or e in ("natural", "implante", "coroa") else " title=\"Inlay e onlay são indicados para dentes posteriores\""}>'
        f'<input type="radio" name="estado-{fdi}" value="{e}"{" checked" if e == "natural" else ""}'
        f'{"" if posterior or e in ("natural", "implante", "coroa") else " disabled"}> {r}</label>'
        for e, r in estados)
    rest = ""
    if posterior:
        rest = (f'<div class="opcoes" data-para="inlay onlay">'
                f'<label>Material <select name="material-rest-{fdi}">'
                f'<option value="ceramica">Cerâmica pérola-azulada</option><option value="resina">Resina marfim</option></select></label></div>'
                f'<div class="opcoes" data-para="onlay"><span>Cúspides recobertas</span><div class="cusps">'
                + "".join(f'<label><input type="checkbox" name="cuspide-{fdi}" value="{c}"{" checked" if c == "MV" else ""}> {c}</label>'
                          for c in ("MV", "DV", "MP", "DP"))
                + '</div><p class="nota">Só MV e DV aparecem na vista vestibular; MP e DP, na oclusal.</p></div>')
    nota = "" if posterior else '<p class="nota">Inlay e onlay ficam desabilitados: são restaurações de dentes posteriores.</p>'
    return (f'<fieldset data-dente="{fdi}"><legend>Dente {fdi} · {t["nome"]}</legend>'
            f'<div class="estados">{radios}</div>'
            f'<div class="opcoes" data-para="implante"><label><input type="checkbox" name="coroa-implante-{fdi}" checked> '
            f'Coroa protética sobre o pilar</label><p class="nota">Implante {IMPLANTE[fdi]["nome"]}</p></div>'
            f'<div class="opcoes opcao-material-coroa" data-para="coroa implante"><label>Material da coroa '
            f'<select name="material-coroa-{fdi}"><option value="porcelana">Porcelana / zircônia</option>'
            f'<option value="ouro">Ouro</option></select></label></div>'
            f'{rest}{nota}</fieldset>')


def build():
    defs_dentes, grupos = [], []
    for fdi, cx in COLS.items():
        t = TEETH[fdi]
        defs, usos = biblioteca(fdi)
        defs_dentes += defs

        def slot(vista):
            return ('<g class="overlay-slot">' + "".join(
                f'<use href="#{ref}" data-procedimento="{proc}"/>' for proc, ref in usos[vista]) + '</g>')

        grupos.append(
            f'<g class="tooth" id="tooth-{fdi}" data-fdi="{fdi}" data-estado="natural" data-coroa-implante="sim">'
            f'<g class="vista-vestibular" transform="translate({cx} {CEJ_Y})" filter="url(#tooth-3d-shadow)">'
            f'{natural_vestibular(fdi)}{slot("vestibular")}</g>'
            f'<g class="vista-oclusal" transform="translate({cx} {OCC_Y})" filter="url(#tooth-3d-shadow)">'
            f'{natural_oclusal(fdi)}{slot("oclusal")}</g>'
            f'<text class="tooth-label" x="{cx}" y="{OCC_Y + 82}">{fdi}</text>'
            f'<text class="tooth-name" x="{cx}" y="{OCC_Y + 97}">{t["nome"]}</text>'
            f'</g>')
    base_defs = g.DEFS.replace("</defs>", DEFS_EXTRA + "\n".join(defs_dentes) + "\n</defs>")
    svg = (f'<svg id="overlays" viewBox="0 0 590 548" xmlns="http://www.w3.org/2000/svg" role="img" '
           f'aria-label="Overlays clínicos sobre os dentes 16 e 11">{base_defs}'
           f'<text class="view-title" x="18" y="24">Vista vestibular</text>'
           f'<text class="view-title" x="18" y="{OCC_Y - 80}">Vista oclusal / incisal</text>'
           f'<line x1="18" x2="572" y1="{OCC_Y - 104}" y2="{OCC_Y - 104}" stroke="#ebe5d8"/>'
           + "".join(grupos) + '</svg>')
    return f"""<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Overlays clínicos · Odontograma FDI</title>
<style>{CSS}</style>
</head>
<body>
<header>
  <h1>Overlays clínicos unitários · dentes 16 e 11</h1>
  <p>Implante, coroa total, inlay e onlay sobre a anatomia do odontograma, nas vistas vestibular e oclusal. Mesial à direita, vestibular no topo da vista oclusal.</p>
</header>
<main>
  <div class="palco">{svg}</div>
  <div class="painel">{painel(16)}{painel(11)}<div id="status"></div></div>
</main>
<script>{JS}</script>
</body>
</html>
"""


if __name__ == "__main__":
    out = sys.argv[1] if len(sys.argv) > 1 else "overlays-clinicos.html"
    with open(out, "w", encoding="utf-8") as fh:
        fh.write(build())
    print("ok", out)
