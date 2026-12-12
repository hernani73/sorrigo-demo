#!/usr/bin/env python3
"""Geometria anatômica dos dentes permanentes (FDI 11–48) e protótipo HTML.

Uso direto: python3 geometria.py saida.html  → odontograma interativo de referência.
O app usa exportar.py, que reaproveita estas curvas para gerar as imagens e contornos.

Todas as formas são curvas de Bézier cúbicas (C) paramétricas em milímetros,
convertidas para px por S. Mesial = +x (o quadrante 1 fica à esquerda da
linha média), vestibular = topo na vista oclusal, coroa para baixo na
vista vestibular (dente superior).
"""
import math, sys

S = 10            # px por mm
GAP = 18          # espaço entre dentes (px)
MARGIN = 52
CEJ_Y = 205       # linha amelocementária na vista vestibular
OCC_Y = 452       # centro da vista oclusal
LABEL_Y = 328


def n(v):
    s = f"{v:.2f}".rstrip("0").rstrip(".")
    return "0" if s in ("-0", "") else s


def p(x, y):
    return f"{n(x)},{n(y)}"


# ---------------------------------------------------------------- dentes ----
TEETH = {
    18: dict(nome="3º Molar", kind="molar", w=8.6, cw=7.0, h=6.6, dip=.3, b=10.2,
             roots=dict(t=5.0, Ldb=10, Lmb=10.5, Lp=11, dbx=-.2, mbx=.14, fx=-.04, shift=-.06)),
    17: dict(nome="2º Molar", kind="molar", w=9.2, cw=7.6, h=7.0, dip=.35, b=11,
             roots=dict(t=4.5, Ldb=11, Lmb=11.5, Lp=12, dbx=-.27, mbx=.22, fx=-.02, shift=-.03)),
    16: dict(nome="1º Molar", kind="molar", w=10.2, cw=8.0, h=7.5, dip=.4, b=11,
             roots=dict(t=4.0, Ldb=11.5, Lmb=12, Lp=13, dbx=-.33, mbx=.29, fx=-.02, shift=0)),
    15: dict(nome="2º Pré-molar", kind="premolar", w=6.6, cw=4.9, h=8.2, dip=1.0, b=9.0,
             root=dict(L=14, ax=-.06), tipx=0.0),
    14: dict(nome="1º Pré-molar", kind="premolar", w=7.0, cw=5.0, h=8.5, dip=1.0, b=9.0,
             roots=dict(t=6.0, Ldb=13, Lmb=13.6, Lp=None, dbx=-.27, mbx=.26, fx=0, shift=-.02),
             tipx=-.05),
    13: dict(nome="Canino", kind="canine", w=7.6, cw=5.6, h=10.0, dip=1.5, b=8.0,
             root=dict(L=17, ax=-.12)),
    12: dict(nome="Incisivo Lateral", kind="incisor", w=6.6, cw=5.0, h=9.0, dip=1.5, b=6.0,
             root=dict(L=13, ax=-.2), cd=.62, cm=.76),
    11: dict(nome="Incisivo Central", kind="incisor", w=8.6, cw=6.4, h=10.5, dip=1.7, b=7.0,
             root=dict(L=13, ax=-.06), cd=.68, cm=.84),
}
ORDER = [18, 17, 16, 15, 14, 13, 12, 11]

# Mandíbula (Q3). Medidas médias em mm (Wheeler). Raízes dos molares: mesial e distal.
LOWER = {
    31: dict(nome="Inc. Central", kind="l_incisor", w=5.0, cw=3.6, h=9.0, dip=1.4, b=6.0,
             root=dict(L=12.5, ax=-.04), cd=.84, cm=.86, rd=.08, rm=.07),
    32: dict(nome="Inc. Lateral", kind="l_incisor", w=5.5, cw=4.0, h=9.5, dip=1.4, b=6.4,
             root=dict(L=14, ax=-.14), cd=.78, cm=.86, rd=.13, rm=.07),
    33: dict(nome="Canino", kind="l_canine", w=7.0, cw=5.4, h=11.0, dip=1.4, b=7.6,
             root=dict(L=16, ax=-.1), tipx=.08),
    34: dict(nome="1º Pré-molar", kind="l_premolar", w=7.0, cw=5.0, h=8.5, dip=.9, b=7.6,
             root=dict(L=14, ax=-.1), tipx=.03),
    35: dict(nome="2º Pré-molar", kind="l_premolar", w=7.1, cw=5.0, h=8.0, dip=.9, b=8.2,
             root=dict(L=14.5, ax=-.1), tipx=0),
    36: dict(nome="1º Molar", kind="l_molar", w=11.0, cw=9.0, h=7.5, dip=.4, b=10.4,
             roots=dict(t=3.0, Ldb=13, Lmb=14, Lp=None, dbx=-.3, mbx=.3, fx=-.02, shift=-.04),
             cusps=[(-.5, .5), (-.45, .8), (-.34, .97), (-.21, .84), (-.06, 1.0), (.08, .82), (.25, 1.01), (.41, .9), (.5, .6)],
             notches=[(-.21, .84), (.08, .82)]),
    37: dict(nome="2º Molar", kind="l_molar", w=10.5, cw=8.2, h=7.0, dip=.35, b=10.0,
             roots=dict(t=4.0, Ldb=12, Lmb=13, Lp=None, dbx=-.24, mbx=.24, fx=-.02, shift=-.06),
             cusps=[(-.5, .5), (-.44, .82), (-.24, 1.0), (.0, .84), (.24, 1.01), (.42, .88), (.5, .6)],
             notches=[(.0, .84)]),
    38: dict(nome="3º Molar", kind="l_molar", w=10.0, cw=7.6, h=6.6, dip=.3, b=9.6,
             roots=dict(t=5.0, Ldb=10.5, Lmb=11, Lp=None, dbx=-.16, mbx=.14, fx=-.03, shift=-.12),
             cusps=[(-.5, .5), (-.43, .82), (-.25, .99), (-.02, .9), (.22, 1.0), (.41, .88), (.5, .6)],
             notches=[(-.02, .9)]),
}
TEETH.update(LOWER)

# Contorno oclusal: 4 cantos (frações de w,b) em ordem horária a partir do
# disto‑vestibular; ângulo da tangente em cada canto; tensão por lado
# (vestibular, mesial, palatina, distal).
OCC = {
    11: dict(P=[(-.47, -.20), (.48, -.18), (.17, .40), (-.16, .40)], T=[-28, 30, 150, 212], k=[.42, .5, .78, .5],
             I=[(-.36, -.12), (.37, -.11), (.30, -.03), (-.30, -.03)], IT=[-10, 12, 170, 192], ik=[.4, .7, .4, .7]),
    12: dict(P=[(-.46, -.19), (.47, -.17), (.18, .40), (-.17, .40)], T=[-32, 34, 150, 210], k=[.42, .5, .8, .5],
             I=[(-.34, -.11), (.35, -.10), (.28, -.02), (-.28, -.02)], IT=[-10, 12, 170, 192], ik=[.4, .7, .4, .7]),
    13: dict(P=[(-.46, -.08), (.46, -.10), (.26, .32), (-.28, .30)], T=[-42, 40, 145, 215], k=[.5, .5, .75, .5],
             I=[(-.32, -.10), (.32, -.12), (.22, .02), (-.24, .03)], IT=[-28, 26, 165, 197], ik=[.45, .6, .4, .6]),
    14: dict(P=[(-.44, -.28), (.46, -.28), (.36, .30), (-.36, .30)], T=[-48, 50, 132, 228], k=[.45, .5, .6, .5]),
    15: dict(P=[(-.45, -.27), (.45, -.27), (.40, .28), (-.40, .28)], T=[-50, 50, 130, 230], k=[.45, .5, .55, .5]),
    16: dict(P=[(-.40, -.40), (.50, -.38), (.42, .36), (-.48, .22)], T=[-30, 72, 160, 250], k=[.4, .45, .55, .45]),
    17: dict(P=[(-.40, -.40), (.50, -.36), (.40, .34), (-.42, .18)], T=[-28, 75, 165, 248], k=[.4, .45, .55, .45]),
    18: dict(P=[(-.38, -.40), (.50, -.34), (.30, .36), (-.36, .12)], T=[-25, 80, 175, 235], k=[.45, .45, .6, .55]),
}
OCC.update({
    31: dict(P=[(-.46, -.22), (.46, -.22), (.2, .38), (-.2, .38)], T=[-22, 22, 150, 210], k=[.4, .5, .7, .5],
             I=[(-.38, -.04), (.38, -.04), (.32, .05), (-.32, .05)], IT=[-6, 6, 174, 186], ik=[.4, .7, .4, .7]),
    32: dict(P=[(-.46, -.2), (.47, -.24), (.21, .37), (-.2, .39)], T=[-18, 26, 150, 210], k=[.4, .5, .7, .5],
             I=[(-.38, .03), (.38, -.09), (.33, .0), (-.32, .12)], IT=[-22, -10, 166, 160], ik=[.4, .7, .4, .7]),
    33: dict(P=[(-.46, -.06), (.44, -.12), (.25, .32), (-.28, .3)], T=[-40, 40, 145, 215], k=[.5, .5, .75, .5],
             I=[(-.32, -.08), (.3, -.14), (.2, .0), (-.24, .03)], IT=[-28, 22, 165, 197], ik=[.45, .6, .4, .6]),
    34: dict(P=[(-.44, -.2), (.44, -.22), (.24, .32), (-.27, .32)], T=[-52, 48, 142, 222], k=[.48, .5, .65, .5]),
    35: dict(P=[(-.44, -.28), (.44, -.28), (.42, .3), (-.42, .3)], T=[-45, 45, 135, 225], k=[.45, .5, .5, .5]),
    36: dict(P=[(-.47, -.3), (.48, -.34), (.46, .36), (-.44, .34)], T=[-25, 70, 170, 255], k=[.42, .45, .45, .5]),
    37: dict(P=[(-.46, -.34), (.48, -.36), (.46, .36), (-.44, .34)], T=[-35, 60, 145, 238], k=[.4, .45, .5, .45]),
    38: dict(P=[(-.42, -.3), (.48, -.34), (.46, .34), (-.4, .3)], T=[-40, 65, 140, 230], k=[.45, .45, .55, .5]),
})
for fdi in (34, 35, 36, 37, 38):
    o = OCC[fdi]
    sc, cy = {34: (.5, .06), 35: (.58, .0)}.get(fdi, (.6, .0))
    o["I"] = [(x * sc, cy + y * sc) for x, y in o["P"]]
    o["IT"], o["ik"] = o["T"], o["k"]
for fdi in (14, 15, 16, 17, 18):
    o = OCC[fdi]
    sc, cy = (.56, -.01) if fdi in (14, 15) else (.6, -.02)
    o["I"] = [(x * sc, cy + y * sc) for x, y in o["P"]]
    o["IT"] = o["T"]
    o["ik"] = o["k"]


def d(a):
    r = math.radians(a)
    return math.cos(r), math.sin(r)


def outline_segs(P, T, k, w, b):
    pts = [(x * w, y * b) for x, y in P]
    segs = []
    for i in range(4):
        a, z = pts[i], pts[(i + 1) % 4]
        ch = math.dist(a, z)
        ta, tz = d(T[i]), d(T[(i + 1) % 4])
        c1 = (a[0] + ta[0] * k[i] * ch, a[1] + ta[1] * k[i] * ch)
        c2 = (z[0] - tz[0] * k[i] * ch, z[1] - tz[1] * k[i] * ch)
        segs.append((a, c1, c2, z))
    return segs


def closed(segs):
    s = f"M{p(*segs[0][0])}"
    for _, c1, c2, z in segs:
        s += f" C{p(*c1)} {p(*c2)} {p(*z)}"
    return s + " Z"


def lerp(a, b, t):
    return (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)


def connector(a, b):
    return f" C{p(*lerp(a, b, 1/3))} {p(*lerp(a, b, 2/3))} {p(*b)}"


def face_path(o, i):
    a, c1, c2, z = o["outer"][i]
    ia, ic1, ic2, iz = o["inner"][i]
    return (f"M{p(*a)} C{p(*c1)} {p(*c2)} {p(*z)}" + connector(z, iz)
            + f" C{p(*ic2)} {p(*ic1)} {p(*ia)}" + connector(ia, a) + " Z")


def blob(cx, cy, rx, ry, rot=0, wob=(1, 1, 1, 1)):
    """Elipse orgânica em 4 Béziers (raios levemente irregulares)."""
    K = .5523
    r = [rx * wob[0], ry * wob[1], rx * wob[2], ry * wob[3]]
    pts = [(r[0], 0), (0, r[1]), (-r[2], 0), (0, -r[3])]
    tans = [(0, 1), (-1, 0), (0, -1), (1, 0)]
    cr, sr = math.cos(math.radians(rot)), math.sin(math.radians(rot))
    R = lambda q: (cx + q[0] * cr - q[1] * sr, cy + q[0] * sr + q[1] * cr)
    s = f"M{p(*R(pts[0]))}"
    for i in range(4):
        a, z = pts[i], pts[(i + 1) % 4]
        la = K * (r[(i + 1) % 4] if i % 2 == 0 else r[(i + 1) % 4])
        c1 = (a[0] + tans[i][0] * K * r[(i + 1) % 4], a[1] + tans[i][1] * K * r[(i + 1) % 4])
        c2 = (z[0] - tans[(i + 1) % 4][0] * K * r[i], z[1] - tans[(i + 1) % 4][1] * K * r[i])
        s += f" C{p(*R(c1))} {p(*R(c2))} {p(*R(z))}"
    return s + " Z"


def curve(*pts):
    """M p0 C p1 p2 p3 [C ...] a partir de pontos já em px."""
    s = f"M{p(*pts[0])}"
    for i in range(1, len(pts), 3):
        s += f" C{p(*pts[i])} {p(*pts[i+1])} {p(*pts[i+2])}"
    return s


# ------------------------------------------------------ vista vestibular ----
def cej(cw, dip):
    return f" C{p(cw*.25, -dip*1.33)} {p(-cw*.25, -dip*1.33)} {p(-cw/2, 0)} Z"


def crown_incisor(w, cw, h, dip, cd, cm, rd=.17, rm=.07):
    return (f"M{p(-cw/2, 0)}"
            f" C{p(-cw/2-.02*w, .22*h)} {p(-w/2, .34*h)} {p(-w/2, cd*h)}"
            f" C{p(-w/2, max(.9, cd+.05)*h)} {p(-w/2+.05*w, h)} {p(-w/2+rd*w, h)}"
            f" C{p(-.12*w, 1.016*h)} {p(.12*w, 1.016*h)} {p(w/2-rm*w, .997*h)}"
            f" C{p(w/2-.01*w, .99*h)} {p(w/2, max(.955, cm+.05)*h)} {p(w/2, cm*h)}"
            f" C{p(w/2, .4*h)} {p(cw/2+.02*w, .22*h)} {p(cw/2, 0)}" + cej(cw, dip))


def crown_pointed(w, cw, h, dip, cd, sd, cm, sm, tx):
    tx *= w
    return (f"M{p(-cw/2, 0)}"
            f" C{p(-cw/2-.02*w, .2*h)} {p(-w/2, .3*h)} {p(-w/2, cd*h)}"
            f" C{p(-w/2, (cd+.1)*h)} {p(-w/2+.05*w, sd*h)} {p(-w/2+.16*w, (sd+.04)*h)}"
            f" C{p(-w/2+.3*w, (sd+.1)*h)} {p(tx-.15*w, .985*h)} {p(tx, h)}"
            f" C{p(tx+.13*w, .985*h)} {p(w/2-.28*w, (sm+.1)*h)} {p(w/2-.14*w, (sm+.04)*h)}"
            f" C{p(w/2-.04*w, sm*h)} {p(w/2, (cm+.08)*h)} {p(w/2, cm*h)}"
            f" C{p(w/2, .32*h)} {p(cw/2+.02*w, .2*h)} {p(cw/2, 0)}" + cej(cw, dip))


def crown_molar(w, cw, h, dip):
    return (f"M{p(-cw/2, 0)}"
            f" C{p(-cw/2-.03*w, .2*h)} {p(-w/2, .3*h)} {p(-w/2, .52*h)}"
            f" C{p(-w/2, .75*h)} {p(-.42*w, .9*h)} {p(-.3*w, .98*h)}"
            f" C{p(-.25*w, 1.01*h)} {p(-.19*w, 1.0*h)} {p(-.13*w, .96*h)}"
            f" C{p(-.09*w, .92*h)} {p(-.06*w, .86*h)} {p(-.03*w, .85*h)}"
            f" C{p(0, .86*h)} {p(.05*w, .93*h)} {p(.12*w, .975*h)}"
            f" C{p(.2*w, 1.015*h)} {p(.28*w, 1.0*h)} {p(.35*w, .95*h)}"
            f" C{p(.44*w, .88*h)} {p(w/2, .74*h)} {p(w/2, .55*h)}"
            f" C{p(w/2, .32*h)} {p(cw/2+.03*w, .2*h)} {p(cw/2, 0)}" + cej(cw, dip))


def catmull(pts):
    s = ""
    for i in range(len(pts) - 1):
        p0, p1, p2 = pts[max(i-1, 0)], pts[i], pts[i+1]
        p3 = pts[min(i+2, len(pts)-1)]
        c1 = (p1[0] + (p2[0]-p0[0])/6, p1[1] + (p2[1]-p0[1])/6)
        c2 = (p2[0] - (p3[0]-p1[0])/6, p2[1] - (p3[1]-p1[1])/6)
        s += f" C{p(*c1)} {p(*c2)} {p(*p2)}"
    return s


def crown_lmolar(w, cw, h, dip, cusps):
    pts = [(x*w, y*h) for x, y in cusps]
    return (f"M{p(-cw/2, 0)} C{p(-cw/2-.03*w, .2*h)} {p(-w/2, .3*h)} {p(*pts[0])}" + catmull(pts)
            + f" C{p(w/2, .34*h)} {p(cw/2+.03*w, .2*h)} {p(cw/2, 0)}" + cej(cw, dip))


def root_single(cw, L, ax):
    ax *= cw
    return (f"M{p(-cw/2, 3)}"
            f" C{p(-cw/2-.02*cw, -.35*L)} {p(-.3*cw+ax*.5, -.8*L)} {p(ax-.1*cw, -.965*L)}"
            f" C{p(ax-.06*cw, -1.008*L)} {p(ax+.06*cw, -1.008*L)} {p(ax+.1*cw, -.965*L)}"
            f" C{p(.3*cw+ax*.5, -.8*L)} {p(cw/2+.02*cw, -.35*L)} {p(cw/2, 3)}"
            f" C{p(.2*cw, 4)} {p(-.2*cw, 4)} {p(-cw/2, 3)} Z")


def root_double(cw, t, Ldb, Lmb, dbx, mbx, fx, shift):
    dbx = (dbx + shift) * cw
    mbx = (mbx + shift) * cw
    fx *= cw
    return (f"M{p(-cw/2, 3)}"
            f" C{p(-cw/2-.07*cw, -.35*Ldb)} {p(dbx-.15*cw, -.8*Ldb)} {p(dbx-.08*cw, -.975*Ldb)}"
            f" C{p(dbx-.04*cw, -1.01*Ldb)} {p(dbx+.05*cw, -1.01*Ldb)} {p(dbx+.08*cw, -.965*Ldb)}"
            f" C{p(dbx+.12*cw, -.7*Ldb)} {p(fx-.12*cw, -t-.08*Ldb)} {p(fx-.07*cw, -t-.015*Ldb)}"
            f" C{p(fx-.04*cw, -t+.01*Ldb)} {p(fx+.04*cw, -t+.01*Ldb)} {p(fx+.07*cw, -t-.015*Lmb)}"
            f" C{p(fx+.12*cw, -t-.08*Lmb)} {p(mbx-.12*cw, -.7*Lmb)} {p(mbx-.08*cw, -.965*Lmb)}"
            f" C{p(mbx-.05*cw, -1.01*Lmb)} {p(mbx+.04*cw, -1.01*Lmb)} {p(mbx+.08*cw, -.975*Lmb)}"
            f" C{p(mbx+.16*cw, -.8*Lmb)} {p(cw/2+.07*cw, -.35*Lmb)} {p(cw/2, 3)}"
            f" C{p(.2*cw, 4)} {p(-.2*cw, 4)} {p(-cw/2, 3)} Z")


def root_palatal(cw, t, Lp, shift):
    ax = shift * cw + .02 * cw
    return (f"M{p(-.24*cw, -.4*t)}"
            f" C{p(-.27*cw, -.6*Lp)} {p(ax-.12*cw, -.95*Lp)} {p(ax, -1.0*Lp)}"
            f" C{p(ax+.12*cw, -.97*Lp)} {p(.24*cw, -.6*Lp)} {p(.22*cw, -.4*t)}"
            f" C{p(.1*cw, -.2*t)} {p(-.12*cw, -.2*t)} {p(-.24*cw, -.4*t)} Z")


LAST = {}   # peças da última vista vestibular (usado por exportar.py)


def vestibular_view(fdi, t):
    w, cw, h, dip = t["w"]*S, t["cw"]*S, t["h"]*S, t["dip"]*S
    kind = t["kind"]
    out = []
    # ---- raízes
    roots = []
    furc = None
    if "root" in t:
        r = t["root"]
        rp = root_single(cw, r["L"]*S, r["ax"])
    else:
        r = t["roots"]
        L = lambda v: v*S if v else None
        if r["Lp"]:
            roots.append(root_palatal(cw, r["t"]*S, r["Lp"]*S, r["shift"]))
        rp = root_double(cw, r["t"]*S, r["Ldb"]*S, r["Lmb"]*S, r["dbx"], r["mbx"], r["fx"], r["shift"])
        furc = (r["fx"]*cw, -r["t"]*S - .08*r["Ldb"]*S)
    out.append('<g class="layer-root">')
    for pr in roots:
        out.append(f'<path class="root palatal" d="{pr}" fill="url(#root-grad)"/>')
        out.append(f'<path d="{pr}" fill="url(#root-apex-shade)"/>')
        out.append(f'<path d="{pr}" fill="#5b3c1c" opacity=".22" stroke="#8a6c45" stroke-width=".8"/>')
    out.append(f'<path class="root" d="{rp}" fill="url(#root-grad)"/>')
    out.append(f'<path d="{rp}" fill="url(#root-apex-shade)" stroke="#8a6c45" stroke-width=".9"/>')
    if furc:
        out.append(f'<path class="furcation" d="{blob(furc[0], furc[1], .2*cw, .12*t["roots"]["Ldb"]*S)}" fill="url(#fissure-shadow)" opacity=".7"/>')
    # canal radicular sugerido (linha de luz central)
    out.append('</g>')

    # ---- coroa
    if kind in ("incisor", "l_incisor"):
        cp = crown_incisor(w, cw, h, dip, t["cd"], t["cm"], t.get("rd", .17), t.get("rm", .07))
        cd, cm = t["cd"], t["cm"]
    elif kind == "l_canine":   # vertente mesial curta e contorno mesial quase reto
        cp = crown_pointed(w, cw, h, dip, .58, .74, .74, .8, t["tipx"])
        cd, cm = .58, .74
    elif kind == "l_premolar":
        cp = crown_pointed(w, cw, h, dip, .52, .72, .56, .74, t["tipx"])
        cd, cm = .52, .56
    elif kind == "l_molar":
        cp = crown_lmolar(w, cw, h, dip, t["cusps"])
        cd, cm = .5, .6
    elif kind == "canine":
        cp = crown_pointed(w, cw, h, dip, .55, .7, .64, .74, .04)
        cd, cm = .55, .64
    elif kind == "premolar":
        cp = crown_pointed(w, cw, h, dip, .5, .7, .55, .72, t["tipx"])
        cd, cm = .5, .55
    else:
        cp = crown_molar(w, cw, h, dip)
        cd, cm = .52, .55
    out.append('<g class="layer-crown">')
    out.append(f'<path class="enamel" d="{cp}" fill="url(#enamel-grad)"/>')
    out.append(f'<path d="{cp}" fill="url(#dentin-cervical)"/>')
    out.append(f'<path d="{cp}" fill="url(#crown-side-shade)"/>')
    # ameias interproximais (sombra nas áreas de contato)
    out.append(f'<path d="{blob(-w/2+.05*w, cd*h, .07*w, .16*h)}" fill="url(#fissure-shadow)" opacity=".55"/>')
    out.append(f'<path d="{blob(w/2-.05*w, cm*h, .07*w, .16*h)}" fill="url(#fissure-shadow)" opacity=".55"/>')
    # relevos de superfície
    if kind in ("incisor", "l_incisor"):
        for xs in ((-.18, .18) if kind == "incisor" else (-.15, .15)):
            out.append(f'<path d="{curve((xs*w, .3*h), (xs*w-.01*w, .5*h), (xs*w+.01*w, .72*h), (xs*w, .93*h))}" '
                       'class="lobe" stroke="#a08460" stroke-opacity=".22" stroke-width="2.2" fill="none" filter="url(#soft-blur)"/>')
        out.append(f'<path d="{curve((-.36*w, .97*h), (-.12*w, 1.0*h), (.12*w, 1.0*h), (.4*w, .97*h))}" '
                   'stroke="#ffffff" stroke-opacity=".55" stroke-width="1.6" fill="none" filter="url(#soft-blur)"/>')
    elif kind in ("canine", "premolar", "l_canine", "l_premolar"):
        tx = (.04 if kind == "canine" else t["tipx"]) * w
        out.append(f'<path d="{curve((0, .2*h), (-.02*w, .5*h), (tx, .8*h), (tx, .95*h))}" '
                   'stroke="#ffffff" stroke-opacity=".75" stroke-width="4" fill="none" filter="url(#ridge-blur)"/>')
        for xs in (-.24, .24):
            out.append(f'<path d="{curve((xs*w, .35*h), (xs*w, .55*h), (xs*w*.9, .72*h), (xs*w*.75, .86*h))}" '
                       'stroke="#9c7f58" stroke-opacity=".2" stroke-width="2.4" fill="none" filter="url(#soft-blur)"/>')
    else:
        for nx, ny in t.get("notches", [(-.03, .85)]):
            gy = .5 if ny > .86 or kind == "molar" else .58
            out.append(f'<path class="groove" d="{curve((nx*w, ny*h), (nx*w+.01*w, .74*h), (nx*w-.01*w, .62*h), (nx*w+.01*w, gy*h))}" '
                       'stroke="#7a5a36" stroke-opacity=".55" stroke-width="1.1" fill="none" filter="url(#soft-blur)"/>')
            out.append(f'<path d="{blob(nx*w+.01*w, gy*h, .03*w, .035*h)}" fill="url(#fissure-shadow)"/>')
        for xs in ((-.22, .24) if kind == "molar" else [((a[0]+b[0])/2) for a, b in zip([(-.5, 0)] + t["notches"], t["notches"] + [(.5, 0)])]):
            out.append(f'<path d="{curve((xs*w, .45*h), (xs*w, .65*h), (xs*w, .8*h), (xs*w, .93*h))}" '
                       'stroke="#ffffff" stroke-opacity=".7" stroke-width="4" fill="none" filter="url(#ridge-blur)"/>')
    # reflexo especular no terço médio
    out.append(f'<path class="specular" d="{blob(-.1*w, .47*h, .17*w, .2*h, -8, (1, 1.1, .9, 1))}" fill="url(#spec-grad)"/>')
    out.append('</g>')

    # ---- contorno
    out.append('<g class="layer-outline" fill="none" stroke-linejoin="round">')
    out.append(f'<path d="{cp}" stroke="#8f7d62" stroke-width="1"/>')
    out.append(f'<path class="cej" d="M{p(-cw/2, 0)} C{p(-cw*.25, -dip*1.33)} {p(cw*.25, -dip*1.33)} {p(cw/2, 0)}" '
               'stroke="#b08a4e" stroke-width="1.2" stroke-opacity=".6"/>')
    out.append('</g>')

    # ---- overlay clínico + face clicável (vestibular)
    inset = f'transform="translate(0 {n(.55*h)}) scale(.78 .66) translate(0 {n(-.55*h)})"'
    out.append('<g class="layer-overlays">')
    out.append(f'<path class="resin" data-overlay-face="vestibular" d="{cp}" {inset}/>')
    out.append('</g>')
    LAST.clear()
    LAST.update(rp=rp, palatal=roots, cp=cp, w=w, cw=cw, h=h, dip=dip, furc=furc)
    out.append('<g class="layer-faces">')
    out.append(f'<path class="face-hit face-vest" data-face="vestibular" d="{cp}"><title>Dente {fdi} — Vestibular</title></path>')
    out.append('</g>')
    return "\n".join(out)


# --------------------------------------------------------- vista oclusal ----
def groove(dd, wdt=1.1, op=.85):
    return (f'<path d="{dd}" stroke="#4a3018" stroke-opacity=".2" stroke-width="{n(wdt*2.6)}" fill="none" filter="url(#soft-blur)"/>'
            f'<path class="groove" d="{dd}" stroke="#7a5836" stroke-opacity="{n(op*.75)}" stroke-width="{n(wdt)}" fill="none" stroke-linecap="round"/>'
            f'<path d="{dd}" stroke="#ffffff" stroke-opacity=".55" stroke-width=".7" fill="none" transform="translate(.9 .9)"/>')


def ridge(dd, wdt=3.2, op=.75):
    return f'<path class="ridge" d="{dd}" stroke="#ffffff" stroke-opacity="{op}" stroke-width="{n(wdt)}" fill="none" stroke-linecap="round" filter="url(#ridge-blur)"/>'


def cusp(x, y, rx, ry, rot=0):
    return f'<path class="cusp" d="{blob(x, y, rx, ry, rot, (1.05, .95, 1, 1.05))}" fill="url(#cusp-light)"/>'


def pit(x, y, r):
    return f'<path class="pit" d="{blob(x, y, r, r*.85)}" fill="url(#fissure-shadow)"/>'


def occlusal_anatomy(fdi, t, w, b):
    X = lambda fx, fy: (fx*w, fy*b)
    C = lambda *pts: curve(*[X(*q) for q in pts])
    k = t["kind"]
    o = []
    if k == "incisor":
        o.append(f'<path d="{blob(0, .12*b, .22*w, .16*b)}" fill="url(#fissure-shadow)" opacity=".6"/>')
        o.append(ridge(C((-.3, -.03), (-.28, .12), (-.18, .28), (-.06, .34))))
        o.append(ridge(C((.31, -.02), (.29, .12), (.19, .28), (.07, .34))))
        o.append(cusp(0, .3*b, .14*w, .08*b))
        o.append(ridge(C((-.38, -.2), (-.1, -.31), (.1, -.31), (.39, -.19)), 3, .5))
        o.append(ridge(C((-.34, -.075), (-.1, -.115), (.1, -.115), (.35, -.07)), 2.2, .9))
        if fdi == 12:
            o.append(pit(0, .22*b, .04*w))
    elif k == "canine":
        o.append(f'<path d="{blob(-.17*w, .1*b, .12*w, .1*b)}" fill="url(#fissure-shadow)" opacity=".55"/>')
        o.append(f'<path d="{blob(.16*w, .09*b, .12*w, .1*b)}" fill="url(#fissure-shadow)" opacity=".55"/>')
        o.append(ridge(C((.03, -.12), (.02, .04), (0, .14), (0, .25)), 4))
        o.append(ridge(C((-.32, -.08), (-.18, -.15), (-.06, -.17), (.03, -.18)), 2.6, .9))
        o.append(ridge(C((.03, -.18), (.12, -.17), (.22, -.15), (.32, -.1)), 2.6, .9))
        o.append(cusp(.03*w, -.16*b, .1*w, .07*b))
        o.append(cusp(0, .27*b, .13*w, .07*b))
        o.append(ridge(C((-.4, -.14), (-.15, -.32), (.15, -.33), (.4, -.15)), 3, .45))
    elif k == "premolar":
        is14 = fdi == 14
        bx, px = (-.05, .05) if is14 else (0, 0)
        mp, dp = (.24, -.22) if is14 else (.15, -.15)
        o.append(cusp(bx*w, -.2*b, .26*w, .12*b))
        o.append(cusp(px*w, .2*b, .22*w, .11*b) if is14 else cusp(0, .2*b, .25*w, .12*b))
        o.append(ridge(C((bx, -.2), (bx, -.12), (0, -.06), (0, -.03)), 3.4))
        o.append(ridge(C((px, .2), (px, .12), (0, .06), (0, .03)), 3.4))
        o.append(ridge(C((.31, -.16), (.37, -.06), (.37, .06), (.31, .16)), 3, .8))
        o.append(ridge(C((-.31, -.16), (-.37, -.06), (-.37, .06), (-.31, .16)), 3, .8))
        o.append(groove(C((dp, 0), (dp*.4, .03), (mp*.4, .03), (mp, 0))))
        for sx in (dp, mp):
            sgn = 1 if sx > 0 else -1
            o.append(groove(C((sx, 0), (sx+.03*sgn, -.06), (sx+.06*sgn, -.11), (sx+.09*sgn, -.15)), .8, .7))
            o.append(groove(C((sx, 0), (sx+.03*sgn, .06), (sx+.06*sgn, .11), (sx+.09*sgn, .15)), .8, .7))
            o.append(pit(sx*w, 0, .05*w))
        if is14:  # sulco marginal mesial, típico do 14
            o.append(groove(C((mp, 0), (.3, -.01), (.36, -.02), (.44, -.03)), .9, .8))
        else:     # sulcos suplementares do 15
            o.append(groove(C((-.05, .02), (-.07, -.05), (-.1, -.09), (-.12, -.12)), .6, .5))
            o.append(groove(C((.06, .02), (.08, .08), (.1, .11), (.12, .14)), .6, .5))
    elif k == "l_incisor":
        o.append(f'<path d="{blob(0, .14*b, .2*w, .13*b)}" fill="url(#fissure-shadow)" opacity=".35"/>')
        o.append(ridge(C((-.32, .05), (-.28, .16), (-.18, .28), (-.06, .32)), 2.6, .6))
        o.append(ridge(C((.32, .05), (.28, .16), (.18, .28), (.06, .32)), 2.6, .6))
        o.append(cusp(0, .3*b, .12*w, .06*b))
        o.append(ridge(C((-.38, -.2), (-.1, -.3), (.1, -.3), (.38, -.2)), 3, .5))
        e = ((-.36, .0), (-.1, -.01), (.1, -.01), (.36, .0)) if fdi == 31 else ((-.36, .08), (-.1, .03), (.1, -.03), (.36, -.06))
        o.append(ridge(C(*e), 2.2, .9))
    elif k == "l_canine":
        o.append(f'<path d="{blob(-.16*w, .1*b, .11*w, .09*b)}" fill="url(#fissure-shadow)" opacity=".4"/>')
        o.append(f'<path d="{blob(.15*w, .09*b, .11*w, .09*b)}" fill="url(#fissure-shadow)" opacity=".4"/>')
        o.append(ridge(C((.06, -.1), (.04, .04), (.01, .14), (0, .24)), 3.4, .65))
        o.append(ridge(C((-.32, -.06), (-.18, -.13), (-.04, -.16), (.06, -.17)), 2.6, .9))
        o.append(ridge(C((.06, -.17), (.14, -.16), (.22, -.14), (.3, -.12)), 2.6, .9))
        o.append(cusp(.06*w, -.15*b, .1*w, .07*b))
        o.append(cusp(0, .26*b, .11*w, .06*b))
    elif k == "l_premolar" and fdi == 34:
        # cúspide vestibular dominante, lingual rudimentar, crista transversa separando as fossetas
        o.append(cusp(.02*w, -.08*b, .3*w, .16*b))
        o.append(cusp(0, .27*b, .12*w, .06*b))
        o.append(ridge(C((.02, -.08), (.02, .04), (0, .14), (0, .24)), 4.4, .85))
        o.append(ridge(C((.3, -.12), (.34, -.02), (.3, .1), (.2, .2)), 2.6, .75))
        o.append(ridge(C((-.3, -.12), (-.34, -.02), (-.3, .1), (-.2, .2)), 2.6, .75))
        for sx in (-.17, .17):
            o.append(f'<path d="{blob(sx*w, .1*b, .09*w, .07*b)}" fill="url(#fissure-shadow)" opacity=".7"/>')
            o.append(pit(sx*w, .1*b, .045*w))
        o.append(groove(C((.17, .1), (.2, .18), (.2, .24), (.18, .31)), .8, .7))  # sulco mesiolingual
    elif k == "l_premolar":
        # 35 tricuspidado: sulco em "Y"
        o.append(cusp(0, -.18*b, .28*w, .13*b))
        o.append(cusp(.19*w, .19*b, .15*w, .1*b))
        o.append(cusp(-.2*w, .2*b, .13*w, .09*b))
        o.append(ridge(C((0, -.18), (0, -.12), (0, -.07), (0, -.02)), 3.4))
        o.append(ridge(C((.31, -.16), (.37, -.06), (.37, .06), (.31, .16)), 3, .75))
        o.append(ridge(C((-.31, -.16), (-.37, -.06), (-.37, .06), (-.31, .16)), 3, .75))
        Cp = (-.02, .04)
        o.append(f'<path d="{blob(Cp[0]*w, Cp[1]*b, .12*w, .08*b)}" fill="url(#fissure-shadow)" opacity=".6"/>')
        o.append(groove(C(Cp, (.08, .02), (.16, .0), (.25, -.01))))
        o.append(groove(C(Cp, (-.1, .02), (-.18, .0), (-.25, -.01))))
        o.append(groove(C(Cp, (-.03, .14), (-.02, .24), (-.03, .36)), 1))
        for q in (Cp, (.25, -.01), (-.25, -.01)):
            o.append(pit(q[0]*w, q[1]*b, .045*w))
    elif k == "l_molar":
        if fdi == 36:
            cs = dict(MB=(.28, -.2, .17, .14), DB=(-.04, -.23, .16, .13), D=(-.33, -.08, .11, .1),
                      ML=(.25, .22, .18, .14), DL=(-.17, .22, .16, .13))
            Cp, Mp, Dp = (.04, .02), (.34, -.02), (-.3, .04)
        elif fdi == 37:
            cs = dict(MB=(.25, -.2, .19, .14), DB=(-.22, -.2, .18, .13), ML=(.25, .2, .19, .14), DL=(-.22, .2, .17, .13))
            Cp, Mp, Dp = (.02, .0), (.33, -.01), (-.3, .0)
        else:
            cs = dict(MB=(.25, -.18, .18, .13), DB=(-.17, -.18, .16, .12), ML=(.25, .2, .17, .13), DL=(-.18, .18, .15, .12))
            Cp, Mp, Dp = (.04, .02), (.32, .0), (-.26, .02)
        for nm, (x, y, rx, ry) in cs.items():
            o.append(cusp(x*w, y*b, rx*w, ry*b, -6))
        o.append(ridge(C((.44, -.28), (.48, -.1), (.48, .1), (.42, .28)), 3, .8))
        o.append(ridge(C((-.4, -.2), (-.44, -.06), (-.43, .1), (-.37, .26)), 3, .8))
        o.append(f'<path d="{blob(Cp[0]*w, Cp[1]*b, .16*w, .12*b)}" fill="url(#fissure-shadow)" opacity=".7"/>')
        if fdi == 36:
            J = (-.14, .04)  # junção do sulco distovestibular no sulco central (zigue-zague)
            o.append(groove(C(Mp, (.24, .03), (.14, -.02), Cp), 1))
            o.append(groove(C(Cp, (-.03, .06), (-.08, .01), J), 1))
            o.append(groove(C(J, (-.2, .07), (-.24, .02), Dp), 1))
            o.append(groove(C(Cp, (.09, -.12), (.07, -.26), (.09, -.42)), .95))        # mesiovestibular
            o.append(groove(C(J, (-.18, -.08), (-.2, -.18), (-.22, -.33)), .9))       # distovestibular
            o.append(groove(C(Cp, (.0, .14), (.04, .28), (.03, .44)), .95))            # lingual
        else:
            o.append(groove(C(Mp, (.22, .02), (.12, -.02), Cp), 1))
            o.append(groove(C(Cp, (-.1, .02), (-.2, .02), Dp), 1))
            o.append(groove(C(Cp, (.03, -.14), (-.01, -.28), (.01, -.42)), .95))      # vestibular
            o.append(groove(C(Cp, (.03, .14), (.0, .28), (.02, .42)), .95))            # lingual
        o.append(groove(C(Mp, (.37, -.1), (.39, -.16), (.42, -.22)), .75, .65))
        o.append(groove(C(Mp, (.37, .06), (.39, .12), (.41, .18)), .75, .65))
        o.append(groove(C(Dp, (-.34, -.06), (-.36, -.1), (-.38, -.14)), .7, .6))
        o.append(groove(C(Dp, (-.33, .1), (-.35, .15), (-.36, .2)), .7, .6))
        for q, r in ((Cp, .05), (Mp, .042), (Dp, .042)):
            o.append(pit(q[0]*w, q[1]*b, r*w))
        if fdi == 38:
            o.append(groove(C((-.08, .02), (-.1, .1), (-.06, .16), (-.1, .24)), .6, .5))
            o.append(groove(C((.16, -.02), (.18, -.1), (.14, -.16), (.18, -.24)), .6, .5))
            o.append(groove(C((.18, .03), (.2, .1), (.16, .14), (.2, .22)), .6, .5))
    else:  # molares
        if fdi == 16:
            cs = dict(MB=(.26, -.22, .2, .14), DB=(-.22, -.24, .17, .13), MP=(.17, .17, .25, .16), DP=(-.28, .1, .14, .11))
            Cp, Mp, Dp = (.04, -.03), (.32, -.1), (-.22, .06)
        elif fdi == 17:
            cs = dict(MB=(.26, -.22, .2, .14), DB=(-.2, -.24, .16, .12), MP=(.15, .16, .24, .15), DP=(-.26, .06, .1, .08))
            Cp, Mp, Dp = (.04, -.04), (.32, -.1), (-.2, .03)
        else:
            cs = dict(MB=(.24, -.2, .2, .14), DB=(-.18, -.22, .15, .12), MP=(.12, .16, .24, .15))
            Cp, Mp, Dp = (.04, -.03), (.32, -.08), (-.16, .02)
        for nm, (x, y, rx, ry) in cs.items():
            o.append(cusp(x*w, y*b, rx*w, ry*b, -10))
        mb, db, mpc = cs["MB"], cs["DB"], cs["MP"]
        o.append(ridge(C((mpc[0], mpc[1]), (.04, .06), (-.1, -.08), (db[0], db[1])), 5, .7))  # crista oblíqua
        o.append(ridge(C((mb[0], mb[1]), (.2, -.12), (.12, -.08), (.08, -.05)), 3.2))
        o.append(ridge(C((.42, -.28), (.47, -.1), (.46, .1), (.38, .26)), 3, .8))   # crista marginal mesial
        o.append(ridge(C((-.34, -.32), (-.41, -.15), (-.43, 0), (-.38, .12)), 3, .8))  # crista marginal distal
        o.append(f'<path d="{blob(Cp[0]*w+.04*w, Cp[1]*b, .14*w, .1*b)}" fill="url(#fissure-shadow)" opacity=".7"/>')
        o.append(f'<path d="{blob(Dp[0]*w, Dp[1]*b+.04*b, .09*w, .09*b)}" fill="url(#fissure-shadow)" opacity=".6"/>')
        o.append(groove(C(Cp, (.14, -.06), (.24, -.09), Mp), .95))                       # sulco central
        o.append(groove(C(Cp, (.02, -.15), (-.03, -.3), (-.02, -.43)), .95))             # sulco vestibular
        o.append(groove(C(Cp, (-.06, .0), (-.14, .03), Dp), .7, .45))                    # transverso da crista oblíqua
        o.append(groove(C(Dp, (-.2, .16), (-.12, .26), (-.07, .37)), .9))               # disto-palatino
        o.append(groove(C(Dp, (-.28, .03), (-.34, .02), (-.39, .01)), .8, .7))           # distal
        o.append(groove(C(Mp, (.35, -.15), (.38, -.2), (.41, -.25)), .8, .7))            # triangulares mesiais
        o.append(groove(C(Mp, (.35, -.04), (.37, .02), (.39, .07)), .8, .7))
        for q, r in ((Cp, .055), (Mp, .045), (Dp, .045)):
            o.append(pit(q[0]*w, q[1]*b, r*w))
        if fdi == 16:  # tubérculo de Carabelli
            o.append(cusp(.33*w, .34*b, .07*w, .05*b, -25))
            o.append(groove(C((.24, .36), (.28, .3), (.36, .28), (.42, .3)), .6, .5))
        if fdi == 18:  # sulcos suplementares irregulares
            o.append(groove(C((.0, .02), (-.05, .1), (-.02, .16), (-.06, .24)), .6, .5))
            o.append(groove(C((.2, -.08), (.2, .02), (.24, .08), (.22, .16)), .6, .5))
    return "\n".join(o)


def occlusal_view(fdi, t):
    w, b = t["w"]*S, t["b"]*S
    oc = OCC[fdi]
    o = dict(outer=outline_segs(oc["P"], oc["T"], oc["k"], w, b),
             inner=outline_segs(oc["I"], oc["IT"], oc["ik"], w, b))
    outer, inner = closed(o["outer"]), closed(o["inner"])
    out = ['<g class="layer-base">',
           f'<path class="enamel" d="{outer}" fill="url(#enamel-occ)"/>',
           f'<path d="{outer}" fill="url(#occ-rim-shade)"/>',
           f'<path class="occlusal-table" d="{inner}" fill="url(#fissure-shadow)" opacity="{".35" if "molar" in t["kind"] else ".18"}"/>',
           '</g>',
           '<g class="layer-anatomy">', occlusal_anatomy(fdi, t, w, b), '</g>',
           '<g class="layer-outline" fill="none">',
           f'<path d="{outer}" stroke="#8f7d62" stroke-width="1"/>', '</g>']
    names = ["vestibular", "mesial", "lingual", "distal"]
    labels = {"vestibular": "Vestibular", "mesial": "Mesial", "lingual": "Palatina (lingual)", "distal": "Distal",
              "oclusal": "Incisal" if ("incisor" in t["kind"] or "canine" in t["kind"]) else "Oclusal"}
    paths = {nm: face_path(o, i) for i, nm in enumerate(names)}
    paths["oclusal"] = inner
    out.append('<g class="layer-overlays">')
    for nm, dd in paths.items():
        out.append(f'<path class="resin" data-overlay-face="{nm}" d="{dd}"/>')
    out.append('</g>')
    out.append('<g class="layer-faces">')
    for nm, dd in paths.items():
        out.append(f'<path class="face-hit" data-face="{nm}" d="{dd}"><title>Dente {fdi} — {labels[nm]}</title></path>')
    out.append('</g>')
    return "\n".join(out)


# ----------------------------------------------------------------- página ---
DEFS = """
<defs>
  <linearGradient id="enamel-grad" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#e6d3a2"/>
    <stop offset=".16" stop-color="#f1e6c9"/>
    <stop offset=".38" stop-color="#fbf8ef"/>
    <stop offset=".52" stop-color="#ffffff"/>
    <stop offset=".7" stop-color="#f6f3ec"/>
    <stop offset=".88" stop-color="#e6e7e3"/>
    <stop offset="1" stop-color="#c6d0d6"/>
  </linearGradient>
  <radialGradient id="enamel-occ" cx=".42" cy=".38" r=".72">
    <stop offset="0" stop-color="#ffffff"/>
    <stop offset=".4" stop-color="#f8f4ea"/>
    <stop offset=".78" stop-color="#ebe1ca"/>
    <stop offset="1" stop-color="#d4c5a2"/>
  </radialGradient>
  <radialGradient id="occ-rim-shade" cx=".5" cy=".5" r=".55">
    <stop offset=".72" stop-color="#7a5c34" stop-opacity="0"/>
    <stop offset="1" stop-color="#7a5c34" stop-opacity=".28"/>
  </radialGradient>
  <linearGradient id="dentin-cervical" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#d4a85e" stop-opacity=".55"/>
    <stop offset=".12" stop-color="#e2c48c" stop-opacity=".3"/>
    <stop offset=".3" stop-color="#e8d2a2" stop-opacity=".18"/>
    <stop offset=".45" stop-color="#f3e7cc" stop-opacity="0"/>
  </linearGradient>
  <linearGradient id="crown-side-shade" x1="0" y1="0" x2="1" y2="0">
    <stop offset="0" stop-color="#6e5330" stop-opacity=".38"/>
    <stop offset=".16" stop-color="#6e5330" stop-opacity=".06"/>
    <stop offset=".3" stop-color="#6e5330" stop-opacity="0"/>
    <stop offset=".74" stop-color="#6e5330" stop-opacity="0"/>
    <stop offset=".88" stop-color="#6e5330" stop-opacity=".1"/>
    <stop offset="1" stop-color="#6e5330" stop-opacity=".36"/>
  </linearGradient>
  <linearGradient id="root-grad" x1="0" y1="0" x2="1" y2="0">
    <stop offset="0" stop-color="#b38b55"/>
    <stop offset=".22" stop-color="#d7ba87"/>
    <stop offset=".46" stop-color="#e8d5ac"/>
    <stop offset=".7" stop-color="#d9bc89"/>
    <stop offset="1" stop-color="#ad8550"/>
  </linearGradient>
  <linearGradient id="root-apex-shade" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#6b4520" stop-opacity=".5"/>
    <stop offset=".22" stop-color="#7a5428" stop-opacity=".18"/>
    <stop offset=".55" stop-color="#7a5428" stop-opacity="0"/>
    <stop offset=".9" stop-color="#c79a5a" stop-opacity="0"/>
    <stop offset="1" stop-color="#c79a5a" stop-opacity=".35"/>
  </linearGradient>
  <radialGradient id="fissure-shadow" cx=".5" cy=".5" r=".5">
    <stop offset="0" stop-color="#4e3317" stop-opacity=".62"/>
    <stop offset=".5" stop-color="#77552f" stop-opacity=".26"/>
    <stop offset="1" stop-color="#8a6a42" stop-opacity="0"/>
  </radialGradient>
  <radialGradient id="spec-grad" cx=".45" cy=".45" r=".5">
    <stop offset="0" stop-color="#ffffff" stop-opacity=".95"/>
    <stop offset=".45" stop-color="#ffffff" stop-opacity=".4"/>
    <stop offset="1" stop-color="#ffffff" stop-opacity="0"/>
  </radialGradient>
  <radialGradient id="cusp-light" cx=".42" cy=".4" r=".55">
    <stop offset="0" stop-color="#ffffff" stop-opacity=".95"/>
    <stop offset=".55" stop-color="#fffbf0" stop-opacity=".35"/>
    <stop offset="1" stop-color="#fffbf0" stop-opacity="0"/>
  </radialGradient>
  <radialGradient id="resin-grad" cx=".4" cy=".35" r=".7">
    <stop offset="0" stop-color="#8fd0ff" stop-opacity=".78"/>
    <stop offset=".6" stop-color="#3d93f0" stop-opacity=".6"/>
    <stop offset="1" stop-color="#1c63c9" stop-opacity=".62"/>
  </radialGradient>
  <filter id="tooth-3d-shadow" x="-25%" y="-15%" width="150%" height="130%">
    <feDropShadow dx=".8" dy="1.8" stdDeviation="1.8" flood-color="#3b2a12" flood-opacity=".3"/>
  </filter>
  <filter id="soft-blur" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation=".55"/></filter>
  <filter id="ridge-blur" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="1.3"/></filter>
</defs>"""

CSS = """
:root{--bg:#f4f1ea;--ink:#2f2a22;--muted:#7a705f;--resin:#1f6fd6}
*{box-sizing:border-box}
body{margin:0;background:radial-gradient(circle at 50% 0,#fbfaf6,var(--bg));font:15px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:var(--ink)}
header{padding:18px 20px 4px;max-width:1680px;margin:auto}
h1{font-size:19px;margin:0 0 4px}
header p{margin:0;color:var(--muted);font-size:13px}
.wrap{overflow-x:auto;padding:4px 10px 0;max-width:1700px;margin:auto}
svg#odontograma-q1{display:block;width:100%;min-width:1100px;height:auto;max-height:none}
.face-hit{fill:#fff;fill-opacity:.001;stroke:#5a6b85;stroke-opacity:.28;stroke-width:.6;stroke-dasharray:2 2;cursor:pointer;transition:fill-opacity .15s,fill .15s}
.face-vest{stroke:none}
.face-hit.hover,.face-hit:hover{fill:#4aa3ff;fill-opacity:.2}
.face-hit:focus{outline:none}
.face-hit:focus-visible{stroke:#1f6fd6;stroke-opacity:1;stroke-dasharray:none;stroke-width:1.4}
.resin{fill:url(#resin-grad);stroke:#1a5fc2;stroke-width:.9;stroke-opacity:.9;opacity:0;pointer-events:none;transition:opacity .18s}
.resin.on{opacity:1}
.tooth-label{font:600 15px system-ui,sans-serif;fill:#3a3328;text-anchor:middle}
.tooth-name{font:11px system-ui,sans-serif;fill:#8a7f6c;text-anchor:middle}
.q4-hint{font:italic 14px system-ui,sans-serif;fill:#c2b8a5}
.view-title{font:600 10px system-ui,sans-serif;letter-spacing:.12em;fill:#a39782;text-transform:uppercase}
#status{max-width:1680px;margin:6px auto 22px;padding:0 20px;font-size:13px;color:var(--muted);min-height:1.4em}
#status b{color:var(--resin)}
"""

JS = r"""
(() => {
  const svg = document.getElementById('odontograma-q1');
  const status = document.getElementById('status');
  // estado clínico: { "16": Set(["oclusal","mesial"]) }
  const estado = {};
  const hits = (tooth, face) => tooth.querySelectorAll(`.face-hit[data-face="${face}"]`);

  svg.querySelectorAll('.face-hit').forEach((el) => {
    el.setAttribute('tabindex', '0');
    el.setAttribute('role', 'button');
    const tooth = el.closest('.tooth');
    const face = el.dataset.face;
    el.addEventListener('mouseenter', () => hits(tooth, face).forEach((h) => h.classList.add('hover')));
    el.addEventListener('mouseleave', () => hits(tooth, face).forEach((h) => h.classList.remove('hover')));
    const alternar = () => {
      const fdi = tooth.dataset.fdi;
      const faces = (estado[fdi] ||= new Set());
      const restaurada = !faces.has(face);
      restaurada ? faces.add(face) : faces.delete(face);
      tooth.querySelectorAll(`.resin[data-overlay-face="${face}"]`)
        .forEach((r) => r.classList.toggle('on', restaurada));
      console.log(`[Odontograma] Dente ${fdi} (FDI) — face ${face}: restauração em resina ${restaurada ? 'ADICIONADA' : 'REMOVIDA'}`,
        { fdi: Number(fdi), face, restaurada, facesRestauradas: [...faces] });
      status.innerHTML = `Dente <b>${fdi}</b> · face <b>${face}</b> — resina ${restaurada ? 'adicionada' : 'removida'}`;
      svg.dispatchEvent(new CustomEvent('odontograma:face', { detail: { fdi: Number(fdi), face, restaurada } }));
    };
    el.addEventListener('click', alternar);
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); alternar(); } });
  });
})();
"""


OCC_L_Y = 628      # centro da vista oclusal inferior
LABEL_L_Y = 706
CEJ_L_Y = 858      # junção amelocementária inferior (coroa para cima)


def tooth_group(real, base, cx, flip_x, lower):
    """Monta um dente. Q1 é a convenção de desenho; Q2 espelha em x;
    Q3 gira 180° (espelho em x e y): mesial à linha média, raiz para baixo,
    lingual no topo da vista oclusal."""
    t = TEETH[base]
    sx, sy = (-1 if flip_x else 1), (-1 if lower else 1)
    flip = f' transform="scale({sx} {sy})"' if (sx, sy) != (1, 1) else ''
    g = [f'<g id="tooth-{real}" class="tooth" data-fdi="{real}" data-quadrant="{real//10}" '
         f'data-arch="{"inferior" if lower else "superior"}" data-type="{t["kind"]}" transform="translate({n(cx)} 0)">']
    views = ((("view-vestibular", CEJ_L_Y if lower else CEJ_Y, vestibular_view)),
             (("view-occlusal", OCC_L_Y if lower else OCC_Y, occlusal_view)))
    for cls, ty, fn in views:
        v = fn(base, t).replace(f"Dente {base} —", f"Dente {real} —")
        cut = v.index('<g class="layer-overlays">')
        # sombra aplicada fora do espelho: a luz vem sempre de cima/esquerda
        g.append(f'<g class="{cls}" transform="translate(0 {ty})">'
                 f'<g filter="url(#tooth-3d-shadow)"><g{flip}>{v[:cut]}</g></g>'
                 f'<g{flip}>{v[cut:]}</g></g>')
    ly = LABEL_L_Y if lower else LABEL_Y
    g.append(f'<text class="tooth-label" y="{ly}">{real}</text>')
    g.append(f'<text class="tooth-name" y="{ly+15}">{t["nome"]}</text>')
    g.append('</g>')
    return "\n".join(g)


def build():
    # Superior: Q1 (18→11) | Q2 (21→28). Inferior: Q4 (próxima etapa) | Q3 (31→38).
    upper = [(f, f, False) for f in ORDER] + [(20 + f % 10, f, True) for f in reversed(ORDER)]
    MID_GAP = 30
    xs = []
    x = MARGIN
    for i, (real, base, mir) in enumerate(upper):
        w = TEETH[base]["w"]*S
        if i == 8:
            mid = x - GAP + MID_GAP/2
            x += MID_GAP - GAP
        xs.append(x + w/2)
        x += w + GAP
    width = x - GAP + MARGIN
    # Q3 centralizado em colunas sob o Q2 (mesmo passo de cada posição dentária)
    q3 = [30 + i for i in range(1, 9)]
    q3x = []
    x = mid + MID_GAP/2
    for real in q3:
        w = TEETH[real]["w"]*S
        q3x.append(x + w/2)
        x += w + GAP
    shift = (width - MARGIN - (x - GAP)) / 2       # distribui a sobra lateral
    q3x = [c + shift if shift > 0 else c for c in q3x]
    height = 1050
    g = [tooth_group(real, base, cx, mir, False) for (real, base, mir), cx in zip(upper, xs)]
    g += [tooth_group(real, real, cx, True, True) for real, cx in zip(q3, q3x)]
    # Q4 = espelho do Q3 (mesma anatomia mandibular, mesial voltada à linha média)
    q4, q4x = [], []
    x = mid - MID_GAP/2
    for base in q3:
        w = TEETH[base]["w"]*S
        q4.append((40 + base % 10, base))
        q4x.append(x - w/2)
        x -= w + GAP
    q4x = [c - shift if shift > 0 else c for c in q4x]
    g += [tooth_group(real, base, cx, False, True) for (real, base), cx in zip(q4, q4x)]
    R = n(width - MARGIN)
    svg = (f'<svg id="odontograma-q1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {n(width)} {height}" '
           f'role="img" aria-label="Odontograma FDI — Arcadas completas, dentes 11 a 48">{DEFS}'
           f'<text class="view-title" x="{MARGIN}" y="22">Q1 · Superior direito · Vista vestibular</text>'
           f'<text class="view-title" x="{R}" y="22" text-anchor="end">Q2 · Superior esquerdo · Vista vestibular</text>'
           f'<text class="view-title" x="{MARGIN}" y="{OCC_Y-74}">Vista oclusal / incisal</text>'
           f'<text class="view-title" x="{R}" y="{OCC_Y-74}" text-anchor="end">Vista oclusal / incisal</text>'
           f'<path d="M{MARGIN},{n(OCC_Y+80)} C{n(width*.35)},{n(OCC_Y+80)} {n(width*.65)},{n(OCC_Y+80)} {R},{n(OCC_Y+80)}" stroke="#cfc4ae" stroke-width="1" stroke-dasharray="2 6" fill="none"/>'
           f'<text class="view-title" x="{MARGIN}" y="{n(OCC_Y+76)}">plano oclusal</text>'
           f'<text class="view-title" x="{R}" y="{n(OCC_Y+104)}" text-anchor="end">Vista oclusal / incisal (lingual no topo)</text>'
           f'<text class="view-title" x="{R}" y="{height-12}" text-anchor="end">Q3 · Inferior esquerdo · Vista vestibular</text>'
           f'<text class="view-title" x="{MARGIN}" y="{n(OCC_Y+104)}">Vista oclusal / incisal (lingual no topo)</text>'
           f'<text class="view-title" x="{MARGIN}" y="{height-12}">Q4 · Inferior direito · Vista vestibular</text>'
           f'<path d="M{n(mid)},14 C{n(mid)},300 {n(mid)},700 {n(mid)},{height-30}" stroke="#b9ad97" stroke-width="1" stroke-dasharray="4 5" fill="none"/>'
           f'<text class="view-title" x="{n(mid)}" y="{n(OCC_Y+104)}" text-anchor="middle">linha média</text>'
           + "\n".join(g) + "</svg>")
    html = f"""<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Odontograma FDI — Permanentes (11–48)</title>
<style>{CSS}</style>
</head>
<body>
<header>
  <h1>Odontograma FDI · Dentição permanente completa (Q1–Q4)</h1>
  <p>Toque ou clique em uma face para alternar uma restauração em resina. Vestibular no topo da vista oclusal; mesial voltada para a linha média.</p>
</header>
<div class="wrap">
{svg}
</div>
<div id="status">Nenhuma face selecionada.</div>
<script>{JS}</script>
</body>
</html>
"""
    return html


if __name__ == "__main__":
    out = sys.argv[1] if len(sys.argv) > 1 else "odontograma-permanente.html"
    with open(out, "w", encoding="utf-8") as fh:
        fh.write(build())
    print("ok", out)
