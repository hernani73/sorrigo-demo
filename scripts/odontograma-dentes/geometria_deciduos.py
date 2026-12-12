#!/usr/bin/env python3
"""Geometria anatômica dos dentes DECÍDUOS (FDI 51–85) e protótipo HTML (python3 geometria_deciduos.py saida.html).
O app usa exportar.py, que reaproveita estas curvas. Dentição decídua completa (FDI 51–55, 61–65, 71–75, 81–85),
apenas vista vestibular, em SVG pseudo-3D.

Convenção de desenho (local de cada dente): origem na junção amelocementária, coroa para +y,
mesial para +x. Q5 usa direto (coroa para baixo); Q8 espelha em y (coroa para cima). Os dois
quadrantes do lado direito ficam à esquerda da linha média, então a mesial aponta para ela.
Medidas médias em mm (Ash & Nelson / Wheeler, dentes decíduos).
"""
import math
import sys

S = 14            # px por mm (decíduos são pequenos: escala maior que a dos permanentes)
GAP = 24
MID_X = 690       # linha média
CEJ_SUP = 232     # cervical do Q5 (coroa para baixo)
CEJ_INF = 482     # cervical do Q8 (coroa para cima)
LABEL_SUP = 346
LABEL_INF = 384
W_TOTAL, H_TOTAL = 1380, 700


def n(v):
    s = f"{v:.2f}".rstrip("0").rstrip(".")
    return "0" if s in ("-0", "") else s


def p(x, y):
    return f"{n(x)},{n(y)}"


def curve(*pts):
    s = f"M{p(*pts[0])}"
    for i in range(1, len(pts), 3):
        s += f" C{p(*pts[i])} {p(*pts[i+1])} {p(*pts[i+2])}"
    return s


def blob(cx, cy, rx, ry, rot=0):
    K = .5523
    pts = [(rx, 0), (0, ry), (-rx, 0), (0, -ry)]
    c = [((rx, K*ry), (K*rx, ry)), ((-K*rx, ry), (-rx, K*ry)), ((-rx, -K*ry), (-K*rx, -ry)), ((K*rx, -ry), (rx, -K*ry))]
    cr, sr = math.cos(math.radians(rot)), math.sin(math.radians(rot))
    R = lambda q: (cx + q[0]*cr - q[1]*sr, cy + q[0]*sr + q[1]*cr)
    s = f"M{p(*R(pts[0]))}"
    for i in range(4):
        s += f" C{p(*R(c[i][0]))} {p(*R(c[i][1]))} {p(*R(pts[(i+1) % 4]))}"
    return s + " Z"


def catmull(pts):
    s = ""
    for i in range(len(pts) - 1):
        p0, p1, p2 = pts[max(i-1, 0)], pts[i], pts[i+1]
        p3 = pts[min(i+2, len(pts)-1)]
        c1 = (p1[0] + (p2[0]-p0[0])/6, p1[1] + (p2[1]-p0[1])/6)
        c2 = (p2[0] - (p3[0]-p1[0])/6, p2[1] - (p3[1]-p1[1])/6)
        s += f" C{p(*c1)} {p(*c2)} {p(*p2)}"
    return s


# --------------------------------------------------------------- dentes ----
# w: largura MD da coroa; cw: largura cervical (constrição bem marcada); h: altura da coroa;
# dip: curvatura da linha cervical; L: raiz. Molares: lista de pontos do contorno oclusal
# (frações de w,h) e raízes divergentes (apex x em frações de cw, além da largura da coroa).
DENTES = {
    55: dict(nome="2º Molar", kind="molar", w=8.2, cw=5.6, h=5.7, dip=.35,
             perfil=[(-.5, .5), (-.45, .8), (-.3, .98), (-.15, .93), (-.05, .85), (.06, .92), (.22, 1.0), (.4, .9), (.5, .56)],
             sulcos=[(-.05, .85)], cristaM=.1,
             raizes=dict(t=1.4, Ld=10.6, Lm=11.2, Lp=11.8, dx=-.72, mx=.7, fx=-.02, curva=.26)),
    54: dict(nome="1º Molar", kind="molar", w=7.3, cw=4.6, h=5.1, dip=.3,
             perfil=[(-.5, .46), (-.44, .78), (-.3, .95), (-.16, .87), (.1, 1.0), (.36, .93), (.5, .54)],
             sulcos=[(-.16, .87)], cristaM=.2,   # crista cervical mesial proeminente
             raizes=dict(t=1.2, Ld=9.6, Lm=10.0, Lp=10.6, dx=-.74, mx=.72, fx=-.02, curva=.28)),
    53: dict(nome="Canino", kind="canino", w=7.0, cw=4.6, h=6.5, dip=.7,
             tipx=-.08, cd=.55, sd=.74, cm=.5, sm=.68,   # 53: vertente MESIAL mais longa
             raiz=dict(L=13.5, ax=-.12)),
    52: dict(nome="Incisivo Lateral", kind="incisivo", w=5.1, cw=3.3, h=5.6, dip=.6, rd=.24, rm=.16,
             raiz=dict(L=11.4, ax=-.16)),
    51: dict(nome="Incisivo Central", kind="incisivo", w=6.5, cw=4.0, h=6.0, dip=.7, rd=.2, rm=.12,
             raiz=dict(L=10.0, ax=-.08)),
    85: dict(nome="2º Molar", kind="molar", w=9.9, cw=6.6, h=5.5, dip=.3,
             perfil=[(-.5, .5), (-.45, .8), (-.33, .97), (-.2, .88), (-.04, 1.0), (.1, .88), (.27, 1.0), (.42, .88), (.5, .56)],
             sulcos=[(-.2, .88), (.1, .88)], cristaM=.1,
             raizes=dict(t=1.3, Ld=10.6, Lm=11.3, Lp=None, dx=-.6, mx=.62, fx=-.02, curva=.24)),
    84: dict(nome="1º Molar", kind="molar", w=7.7, cw=5.2, h=6.0, dip=.3,
             perfil=[(-.5, .55), (-.42, .84), (-.26, .97), (-.1, .87), (.18, 1.0), (.4, .9), (.5, .5)],
             sulcos=[(-.1, .87)], cristaM=.24,   # crista cervical mesial muito marcada
             raizes=dict(t=1.2, Ld=9.0, Lm=9.8, Lp=None, dx=-.64, mx=.62, fx=-.02, curva=.26)),
    83: dict(nome="Canino", kind="canino", w=5.0, cw=3.3, h=6.0, dip=.6,
             tipx=.06, cd=.5, sd=.68, cm=.56, sm=.74,   # 83: vertente mesial mais curta
             raiz=dict(L=11.5, ax=-.1)),
    82: dict(nome="Incisivo Lateral", kind="incisivo", w=4.1, cw=2.7, h=5.2, dip=.55, rd=.22, rm=.14,
             raiz=dict(L=10.0, ax=-.14)),
    81: dict(nome="Incisivo Central", kind="incisivo", w=4.2, cw=2.7, h=5.0, dip=.55, rd=.14, rm=.12,
             raiz=dict(L=9.0, ax=-.04)),
}


def cej_close(cw, dip):
    return f" C{p(cw*.25, -dip*1.33)} {p(-cw*.25, -dip*1.33)} {p(-cw/2, 0)} Z"


def cervical_out(cw, w, h, lado, crista=0.1):
    """Constrição cervical: sai estreita do colo e abaúla logo no terço cervical."""
    s = 1 if lado > 0 else -1
    return (s*(cw/2 + crista*.25*w), .11*h), (s*(w/2 - .01*w), .1*h + crista*.2*h)


def coroa_incisivo(t, w, cw, h, dip):
    (d1, d2), (m1, m2) = cervical_out(cw, w, h, -1), cervical_out(cw, w, h, 1)
    rd, rm = t["rd"], t["rm"]
    return (f"M{p(-cw/2, 0)} C{p(*d1)} {p(*d2)} {p(-w/2, .5*h)}"
            f" C{p(-w/2, .78*h)} {p(-w/2+.04*w, h)} {p(-w/2+rd*w, h)}"
            f" C{p(-.16*w, 1.012*h)} {p(.16*w, 1.012*h)} {p(w/2-rm*w, h)}"
            f" C{p(w/2-.03*w, .99*h)} {p(w/2, .82*h)} {p(w/2, .52*h)}"
            f" C{p(m2[0], m2[1])} {p(*m1)} {p(cw/2, 0)}" + cej_close(cw, dip))


def coroa_canino(t, w, cw, h, dip):
    (d1, d2), (m1, m2) = cervical_out(cw, w, h, -1), cervical_out(cw, w, h, 1)
    tx = t["tipx"]*w
    cd, sd, cm, sm = t["cd"], t["sd"], t["cm"], t["sm"]
    return (f"M{p(-cw/2, 0)} C{p(*d1)} {p(*d2)} {p(-w/2, cd*h)}"
            f" C{p(-w/2, (cd+.1)*h)} {p(-w/2+.05*w, sd*h)} {p(-w/2+.17*w, (sd+.04)*h)}"
            f" C{p(-w/2+.3*w, (sd+.1)*h)} {p(tx-.13*w, .99*h)} {p(tx, h)}"
            f" C{p(tx+.13*w, .99*h)} {p(w/2-.3*w, (sm+.1)*h)} {p(w/2-.17*w, (sm+.04)*h)}"
            f" C{p(w/2-.05*w, sm*h)} {p(w/2, (cm+.1)*h)} {p(w/2, cm*h)}"
            f" C{p(*m2)} {p(*m1)} {p(cw/2, 0)}" + cej_close(cw, dip))


def coroa_molar(t, w, cw, h, dip):
    (d1, d2) = cervical_out(cw, w, h, -1)
    (m1, m2) = cervical_out(cw, w, h, 1, t["cristaM"])
    pts = [(x*w, y*h) for x, y in t["perfil"]]
    return (f"M{p(-cw/2, 0)} C{p(*d1)} {p(*d2)} {p(*pts[0])}" + catmull(pts)
            + f" C{p(*m2)} {p(*m1)} {p(cw/2, 0)}" + cej_close(cw, dip))


def raiz_unica(cw, L, ax):
    """Raiz decídua anterior: longa, fina e afilada."""
    ax *= cw
    return (f"M{p(-cw/2, 3)}"
            f" C{p(-cw/2+.02*cw, -.3*L)} {p(ax-.2*cw, -.78*L)} {p(ax-.07*cw, -.975*L)}"
            f" C{p(ax-.04*cw, -1.006*L)} {p(ax+.04*cw, -1.006*L)} {p(ax+.07*cw, -.975*L)}"
            f" C{p(ax+.2*cw, -.78*L)} {p(cw/2-.02*cw, -.3*L)} {p(cw/2, 3)}"
            f" C{p(.2*cw, 4)} {p(-.2*cw, 4)} {p(-cw/2, 3)} Z")


def raizes_divergentes(cw, r):
    """Duas raízes finas, abertas e arqueadas (tronco curto) — espaço para o germe."""
    S_ = S
    t, Ld, Lm = r["t"]*S_, r["Ld"]*S_, r["Lm"]*S_
    dx, mx, fx, k = r["dx"]*cw, r["mx"]*cw, r["fx"]*cw, r["curva"]*cw
    return (f"M{p(-cw/2, 3)}"
            f" C{p(-cw/2-.3*cw, -.3*Ld)} {p(dx-k, -.66*Ld)} {p(dx+.02*cw, -.97*Ld)}"     # face externa distal
            f" C{p(dx+.04*cw, -1.008*Ld)} {p(dx+.1*cw, -1.006*Ld)} {p(dx+.11*cw, -.96*Ld)}"  # ápice afilado
            f" C{p(dx-k+.36*cw, -.64*Ld)} {p(fx-.3*cw, -t-.2*Ld)} {p(fx-.07*cw, -t-.02*Ld)}"   # face interna
            f" C{p(fx-.035*cw, -t+.004*Ld)} {p(fx+.035*cw, -t+.004*Lm)} {p(fx+.07*cw, -t-.02*Lm)}"  # furca
            f" C{p(fx+.3*cw, -t-.2*Lm)} {p(mx+k-.36*cw, -.64*Lm)} {p(mx-.11*cw, -.96*Lm)}"
            f" C{p(mx-.1*cw, -1.006*Lm)} {p(mx-.04*cw, -1.008*Lm)} {p(mx-.02*cw, -.97*Lm)}"
            f" C{p(mx+k, -.66*Lm)} {p(cw/2+.3*cw, -.3*Lm)} {p(cw/2, 3)}"
            f" C{p(.2*cw, 4)} {p(-.2*cw, 4)} {p(-cw/2, 3)} Z")


def raiz_palatina(cw, r):
    t, Lp = r["t"]*S, r["Lp"]*S
    return (f"M{p(-.2*cw, -t*.6)}"
            f" C{p(-.3*cw, -.5*Lp)} {p(-.06*cw, -.92*Lp)} {p(.02*cw, -Lp)}"
            f" C{p(.1*cw, -.96*Lp)} {p(.26*cw, -.5*Lp)} {p(.18*cw, -t*.6)}"
            f" C{p(.08*cw, -t*.3)} {p(-.1*cw, -t*.3)} {p(-.2*cw, -t*.6)} Z")


def faixa_cervical(cw, w, dip, b_up, b_dn):
    """Faixa que acompanha a linha cervical (zona clicável 'cervical')."""
    W = w*.75
    def arco(off):
        return [((-W, off), (-W*.7, off), (-cw*.7, off), (-cw/2, off)),
                ((-cw/2, off), (-cw*.25, off-dip*1.33), (cw*.25, off-dip*1.33), (cw/2, off)),
                ((cw/2, off), (cw*.7, off), (W*.7, off), (W, off))]
    top, bot = arco(-b_up), arco(b_dn)
    s = f"M{p(*top[0][0])}" + "".join(f" C{p(*a)} {p(*b)} {p(*c)}" for _, a, b, c in top)
    s += f" C{p(W, -b_up/3)} {p(W, b_dn/3)} {p(W, b_dn)}"
    for a0, a, b, c in reversed(bot):
        s += f" C{p(*b)} {p(*a)} {p(*a0)}"
    s += f" C{p(-W, b_dn/3)} {p(-W, -b_up/3)} {p(-W, -b_up)} Z"
    return s


LAST = {}   # peças do último dente desenhado (usado por exportar.py)


def dente(fdi, t, cx, inferior, espelho=False):
    w, cw, h, dip = t["w"]*S, t["cw"]*S, t["h"]*S, t["dip"]*S
    k = t["kind"]
    if k == "incisivo":
        coroa = coroa_incisivo(t, w, cw, h, dip)
    elif k == "canino":
        coroa = coroa_canino(t, w, cw, h, dip)
    else:
        coroa = coroa_molar(t, w, cw, h, dip)

    raizes_atras, furca, Lmax = [], None, 0
    if "raiz" in t:
        raiz = raiz_unica(cw, t["raiz"]["L"]*S, t["raiz"]["ax"])
        Lmax = t["raiz"]["L"]*S
    else:
        r = t["raizes"]
        if r["Lp"]:
            raizes_atras.append(raiz_palatina(cw, r))
        raiz = raizes_divergentes(cw, r)
        furca = (r["fx"]*cw, -r["t"]*S - .05*r["Ld"]*S)
        Lmax = max(r["Ld"], r["Lm"], r["Lp"] or 0)*S

    LAST.clear()
    LAST.update(raiz=raiz, atras=raizes_atras, coroa=coroa, w=w, cw=cw, h=h, dip=dip)
    cid = f"clip-{fdi}"
    tooth_union = " ".join(raizes_atras + [raiz, coroa])
    o = []
    sx, sy = (-1 if espelho else 1), (-1 if inferior else 1)
    flip = f' transform="scale({sx} {sy})"' if (sx, sy) != (1, 1) else ''
    cej_y = CEJ_INF if inferior else CEJ_SUP
    o.append(f'<g id="tooth-{fdi}" class="tooth" data-fdi="{fdi}" data-quadrant="{fdi//10}" '
             f'data-arch="{"inferior" if inferior else "superior"}" data-type="{k}" tabindex="0" role="button" '
             f'aria-label="Dente {fdi} — {t["nome"]} decíduo" transform="translate({n(cx)} {cej_y})">')
    o.append(f'<title>Dente {fdi} — {t["nome"]} decíduo</title>')
    o.append(f'<g{flip}>')
    # um <path> por peça: unidas num só path, raiz e coroa (sentidos opostos) se anulariam no colo
    o.append(f'<clipPath id="{cid}">' + "".join(f'<path d="{d}"/>' for d in raizes_atras + [raiz, coroa]) + '</clipPath>')

    # ---------- anatomia base (com sombra)
    o.append('<g class="layer-anatomy" filter="url(#tooth-shadow)">')
    # raízes
    o.append('<g class="layer-root">')
    for pr in raizes_atras:
        o.append(f'<path class="root palatal" d="{pr}" fill="url(#deciduous-root)"/>')
        o.append(f'<path d="{pr}" fill="url(#deciduous-root-depth)"/>')
        o.append(f'<path d="{pr}" fill="#6b4a22" fill-opacity=".2" stroke="#a88a5c" stroke-width=".8"/>')
    o.append(f'<path class="root" d="{raiz}" fill="url(#deciduous-root)"/>')
    o.append(f'<path d="{raiz}" fill="url(#deciduous-root-depth)"/>')
    if furca:
        o.append(f'<path class="furcation" d="{blob(furca[0], furca[1], .26*cw, .07*Lmax)}" fill="url(#deciduous-furcation)"/>')
    # brilho translúcido central da raiz
    o.append(f'<path d="{curve((0, -.08*Lmax), (-.02*cw, -.35*Lmax), (0, -.6*Lmax), (-.02*cw, -.82*Lmax))}" '
             'stroke="#fffaf0" stroke-opacity=".45" stroke-width="3" fill="none" filter="url(#soft)" '
             f'clip-path="url(#{cid})"/>')
    o.append(f'<path d="{raiz}" fill="none" stroke="#a88a5c" stroke-width="1"/>')
    o.append('</g>')
    # coroa
    o.append('<g class="layer-crown">')
    o.append(f'<path class="enamel" d="{coroa}" fill="url(#deciduous-enamel)"/>')
    o.append(f'<path d="{coroa}" fill="url(#deciduous-volume)"/>')
    o.append(f'<path d="{coroa}" fill="url(#deciduous-cervical)"/>')
    # bossa (crista) cervical vestibular: faixa de luz no terço cervical, típica dos decíduos
    o.append(f'<path d="{curve((-.36*w, .2*h), (-.15*w, .13*h), (.15*w, .13*h), (.38*w, .2*h))}" '
             'stroke="#ffffff" stroke-opacity=".85" stroke-width="5" fill="none" stroke-linecap="round" filter="url(#soft)" '
             f'clip-path="url(#{cid})"/>')
    if k == "molar":
        if t["cristaM"] >= .2:   # crista cervical mesial proeminente (54/84)
            o.append(f'<path d="{blob(.3*w, .17*h, .16*w, .1*h, -15)}" fill="url(#spec-diffuse)" opacity=".9"/>')
        for sx, sy in t["sulcos"]:
            o.append(f'<path class="groove" d="{curve((sx*w, sy*h), (sx*w+.01*w, .74*h), (sx*w-.01*w, .62*h), (sx*w, .52*h))}" '
                     'stroke="#9a8160" stroke-opacity=".55" stroke-width="1.1" fill="none" filter="url(#soft-fine)"/>')
            o.append(f'<path d="{blob(sx*w, .52*h, .025*w, .03*h)}" fill="url(#deciduous-furcation)" opacity=".7"/>')
    elif k == "canino":
        tx = t["tipx"]*w
        o.append(f'<path d="{curve((0, .3*h), (-.01*w, .55*h), (tx, .8*h), (tx, .95*h))}" '
                 'stroke="#ffffff" stroke-opacity=".8" stroke-width="4" fill="none" filter="url(#soft)"/>')
    # reflexo especular difuso na bossa vestibular
    o.append(f'<path class="specular" d="{blob(-.1*w, .42*h, .2*w, .2*h, -10)}" fill="url(#spec-diffuse)"/>')
    # sombra das ameias (contatos proximais)
    for sx in (-1, 1):
        o.append(f'<path d="{blob(sx*(w/2-.05*w), .55*h, .06*w, .2*h)}" fill="url(#deciduous-furcation)" opacity=".35"/>')
    o.append(f'<path d="{coroa}" fill="none" stroke="#a49478" stroke-width="1"/>')
    # junção amelocementária nítida
    o.append(f'<path class="cej" d="M{p(-cw/2, 0)} C{p(-cw*.25, -dip*1.33)} {p(cw*.25, -dip*1.33)} {p(cw/2, 0)}" '
             'stroke="#a07c46" stroke-width="1.3" stroke-opacity=".75" fill="none"/>')
    o.append('</g></g>')

    # ---------- destaque de seleção do dente inteiro
    o.append(f'<path class="sel-outline" d="{tooth_union}"/>')

    # ---------- zonas clicáveis (raiz < coroa < cervical por cima)
    faixa = faixa_cervical(cw, w, dip, b_up=.09*Lmax, b_dn=.18*h)
    o.append('<g class="layer-zones">')
    o.append(f'<path class="zone" data-zone="raiz" d="{" ".join(raizes_atras + [raiz])}"><title>Dente {fdi} — Raiz</title></path>')
    o.append(f'<path class="zone" data-zone="coroa" d="{coroa}"><title>Dente {fdi} — Coroa</title></path>')
    o.append(f'<path class="zone" data-zone="cervical" d="{faixa}" clip-path="url(#{cid})"><title>Dente {fdi} — Cervical (colo)</title></path>')
    o.append('</g>')
    o.append('</g>')
    # número FDI discreto, entre as arcadas
    ly = (LABEL_INF if inferior else LABEL_SUP) - cej_y
    o.append(f'<text class="fdi" y="{ly}">{fdi}</text>')
    o.append('</g>')
    return "\n".join(o)


DEFS = """
<defs>
  <linearGradient id="deciduous-enamel" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#eee7d6"/>
    <stop offset=".16" stop-color="#f8f5ec"/>
    <stop offset=".42" stop-color="#ffffff"/>
    <stop offset=".75" stop-color="#fbfaf7"/>
    <stop offset="1" stop-color="#eeeeeb"/>
  </linearGradient>
  <linearGradient id="deciduous-volume" x1="0" y1="0" x2="1" y2="0">
    <stop offset="0" stop-color="#8a7556" stop-opacity=".32"/>
    <stop offset=".18" stop-color="#8a7556" stop-opacity=".04"/>
    <stop offset=".7" stop-color="#8a7556" stop-opacity="0"/>
    <stop offset=".88" stop-color="#8a7556" stop-opacity=".08"/>
    <stop offset="1" stop-color="#8a7556" stop-opacity=".3"/>
  </linearGradient>
  <linearGradient id="deciduous-cervical" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#9c7a48" stop-opacity=".5"/>
    <stop offset=".1" stop-color="#c9ab7c" stop-opacity=".22"/>
    <stop offset=".22" stop-color="#ffffff" stop-opacity="0"/>
  </linearGradient>
  <linearGradient id="deciduous-root" x1="0" y1="0" x2="1" y2="0">
    <stop offset="0" stop-color="#d3bb8a" stop-opacity=".96"/>
    <stop offset=".3" stop-color="#ecdcb8" stop-opacity=".92"/>
    <stop offset=".52" stop-color="#f5ead0" stop-opacity=".9"/>
    <stop offset=".75" stop-color="#e8d6ae" stop-opacity=".92"/>
    <stop offset="1" stop-color="#cbb17f" stop-opacity=".96"/>
  </linearGradient>
  <linearGradient id="deciduous-root-depth" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#7e5c2c" stop-opacity=".42"/>
    <stop offset=".2" stop-color="#7e5c2c" stop-opacity=".12"/>
    <stop offset=".5" stop-color="#7e5c2c" stop-opacity="0"/>
    <stop offset=".9" stop-color="#b08b52" stop-opacity="0"/>
    <stop offset="1" stop-color="#b08b52" stop-opacity=".3"/>
  </linearGradient>
  <radialGradient id="deciduous-furcation" cx=".5" cy=".5" r=".5">
    <stop offset="0" stop-color="#5e4220" stop-opacity=".55"/>
    <stop offset=".55" stop-color="#7d5d34" stop-opacity=".2"/>
    <stop offset="1" stop-color="#7d5d34" stop-opacity="0"/>
  </radialGradient>
  <radialGradient id="spec-diffuse" cx=".45" cy=".45" r=".5">
    <stop offset="0" stop-color="#ffffff" stop-opacity=".9"/>
    <stop offset=".5" stop-color="#ffffff" stop-opacity=".35"/>
    <stop offset="1" stop-color="#ffffff" stop-opacity="0"/>
  </radialGradient>
  <filter id="tooth-shadow" x="-25%" y="-10%" width="150%" height="120%">
    <feDropShadow dx=".8" dy="1.6" stdDeviation="1.7" flood-color="#3e2f18" flood-opacity=".26"/>
  </filter>
  <filter id="soft" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="1.4"/></filter>
  <filter id="soft-fine" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation=".5"/></filter>
  <filter id="sel-glow" x="-30%" y="-15%" width="160%" height="130%">
    <feDropShadow dx="0" dy="0" stdDeviation="2.4" flood-color="#2f7cf6" flood-opacity=".8"/>
  </filter>
</defs>"""

CSS = """
:root{--ink:#2f2a22;--muted:#7a705f;--sel:#2563eb}
*{box-sizing:border-box}
body{margin:0;background:radial-gradient(circle at 50% 0,#fbfaf6,#f3efe7);font:15px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:var(--ink)}
header{padding:18px 20px 4px;max-width:1400px;margin:auto}
h1{font-size:19px;margin:0 0 4px}
header p{margin:0;color:var(--muted);font-size:13px}
.wrap{overflow-x:auto;padding:4px 10px 0;max-width:1420px;margin:auto}
svg#odontograma-deciduo{display:block;width:100%;min-width:980px;height:auto}
.tooth{cursor:pointer;outline:none}
.zone{fill:#fff;fill-opacity:.001;stroke:none;transition:fill-opacity .15s,fill .15s}
.zone[data-zone=coroa]:hover,.zone[data-zone=coroa].on{fill:#4aa3ff;fill-opacity:.22}
.zone[data-zone=cervical]:hover,.zone[data-zone=cervical].on{fill:#f59e0b;fill-opacity:.32}
.zone[data-zone=raiz]:hover,.zone[data-zone=raiz].on{fill:#10b981;fill-opacity:.24}
.sel-outline{fill:none;stroke:var(--sel);stroke-width:2;opacity:0;pointer-events:none;filter:url(#sel-glow);transition:opacity .15s}
.tooth.selected .sel-outline{opacity:1}
.tooth:focus-visible .sel-outline{opacity:.6}
.fdi{font:600 13px system-ui,sans-serif;fill:#8f8471;text-anchor:middle;pointer-events:none}
.tooth.selected .fdi{fill:var(--sel)}
.view-title{font:600 10px system-ui,sans-serif;letter-spacing:.12em;fill:#a39782;text-transform:uppercase}
.legend{max-width:1400px;margin:6px auto 0;padding:0 20px;font-size:12px;color:var(--muted);display:flex;gap:14px;flex-wrap:wrap}
.legend i{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:5px;vertical-align:-1px}
#status{max-width:1400px;margin:8px auto 22px;padding:0 20px;font-size:13px;color:var(--muted);min-height:1.4em}
#status b{color:var(--sel)}
"""

JS = r"""
(() => {
  const svg = document.getElementById('odontograma-deciduo');
  const status = document.getElementById('status');
  const estado = {}; // { "54": { selecionado: true, zona: "cervical" } }

  const aplicar = (tooth, e) => {
    tooth.classList.toggle('selected', e.selecionado);
    tooth.querySelectorAll('.zone').forEach((z) => z.classList.toggle('on', e.selecionado && z.dataset.zone === e.zona));
  };

  const clicar = (tooth, zona) => {
    const fdi = tooth.dataset.fdi;
    const e = (estado[fdi] ||= { selecionado: false, zona: null });
    if (e.selecionado && (e.zona === zona || !zona)) { e.selecionado = false; e.zona = null; }
    else { e.selecionado = true; e.zona = zona || 'coroa'; }
    aplicar(tooth, e);
    console.log(`[Odontograma decíduo] Dente ${fdi} (FDI) — ${e.selecionado ? 'SELECIONADO, zona ' + e.zona : 'desmarcado'}`,
      { fdi: Number(fdi), zona: e.zona, selecionado: e.selecionado });
    status.innerHTML = e.selecionado ? `Dente <b>${fdi}</b> selecionado · zona <b>${e.zona}</b>` : `Dente <b>${fdi}</b> desmarcado`;
    svg.dispatchEvent(new CustomEvent('odontograma:dente', { detail: { fdi: Number(fdi), zona: e.zona, selecionado: e.selecionado } }));
  };

  svg.querySelectorAll('.tooth').forEach((tooth) => {
    tooth.querySelectorAll('.zone').forEach((z) =>
      z.addEventListener('click', (ev) => { ev.stopPropagation(); clicar(tooth, z.dataset.zone); }));
    tooth.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); clicar(tooth, null); }
    });
  });
})();
"""


def build():
    g = []
    # Lado direito (Q5/Q8) à esquerda da linha média; esquerdo (Q6/Q7) espelhado em x.
    for base, inferior in ((50, False), (80, True)):
        for lado in (-1, 1):
            x = MID_X + lado*GAP/2
            for u in range(1, 6):                  # da linha média para distal
                fdi = base + u if lado < 0 else {50: 60, 80: 70}[base] + u
                t = DENTES[base + u]
                w = t["w"]*S
                g.append(dente(fdi, t, x + lado*w/2, inferior, espelho=lado > 0))
                x += lado*(w + GAP)
    svg = (f'<svg id="odontograma-deciduo" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W_TOTAL} {H_TOTAL}" '
           f'role="group" aria-label="Odontograma decíduo — quadrantes 5 a 8, vista vestibular">{DEFS}'
           f'<text class="view-title" x="40" y="24">Q5 · Superior direito decíduo · vista vestibular</text>'
           f'<text class="view-title" x="40" y="{H_TOTAL-14}">Q8 · Inferior direito decíduo · vista vestibular</text>'
           f'<text class="view-title" x="{W_TOTAL-40}" y="24" text-anchor="end">Q6 · Superior esquerdo decíduo · vista vestibular</text>'
           f'<text class="view-title" x="{W_TOTAL-40}" y="{H_TOTAL-14}" text-anchor="end">Q7 · Inferior esquerdo decíduo · vista vestibular</text>'
           f'<path d="M40,{(LABEL_SUP+LABEL_INF)//2 - 4} C500,{(LABEL_SUP+LABEL_INF)//2 - 4} 880,{(LABEL_SUP+LABEL_INF)//2 - 4} {W_TOTAL-40},{(LABEL_SUP+LABEL_INF)//2 - 4}" '
           f'stroke="#d2c8b4" stroke-dasharray="2 6" fill="none"/>'
           f'<path d="M{MID_X},16 C{MID_X},240 {MID_X},460 {MID_X},{H_TOTAL-34}" stroke="#b9ad97" stroke-dasharray="4 5" fill="none"/>'
           f'<text class="view-title" x="{MID_X+8}" y="{(LABEL_SUP+LABEL_INF)//2}" transform="rotate(-90 {MID_X+8} {(LABEL_SUP+LABEL_INF)//2})" text-anchor="middle" dy="10">linha média</text>'
           + "\n".join(g) + "</svg>")
    return f"""<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Odontograma decíduo — Q5 a Q8 (vista vestibular)</title>
<style>{CSS}</style>
</head>
<body>
<header>
  <h1>Odontograma decíduo · Q5 a Q8 (vista vestibular)</h1>
  <p>Toque em coroa, colo ou raiz para selecionar o dente e a zona; toque de novo na mesma zona para desmarcar. Mesial voltada à linha média.</p>
</header>
<div class="wrap">
{svg}
</div>
<div class="legend"><span><i style="background:#4aa3ff"></i>coroa</span><span><i style="background:#f59e0b"></i>cervical (colo)</span><span><i style="background:#10b981"></i>raiz</span></div>
<div id="status">Nenhum dente selecionado.</div>
<script>{JS}</script>
</body>
</html>
"""


if __name__ == "__main__":
    out = sys.argv[1] if len(sys.argv) > 1 else "odontograma-deciduos.html"
    with open(out, "w", encoding="utf-8") as fh:
        fh.write(build())
    print("ok", out)
