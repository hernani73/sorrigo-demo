#!/usr/bin/env python3
"""Exporta os dentes do odontograma (permanentes e decíduos, vista vestibular) para o app.

Uso (na raiz do repositório):
    python3 scripts/odontograma-dentes/exportar.py

Gera, a partir das curvas anatômicas de geometria_permanentes.py e geometria_deciduos.py
(medidas médias em mm por dente):
  - public/odontograma/raiz-<tipo>.webp e coroa-<tipo>.webp (360x660, quadro 60x110)
  - src/lib/odontograma/formas-dentes.ts (contornos de raiz, coroa, faceta, canais e
    ápices no mesmo quadro, para as marcações vetoriais do Dente.tsx)

Permanentes e decíduos usam a mesma escala (3,7 unidades do quadro por mm), então o
decíduo fica naturalmente menor na mesma moldura.

Convenção do quadro (a mesma do Dente.tsx): dente desenhado com a coroa para baixo e
a linha cervical em y=65.
  - Superiores: mesial à ESQUERDA (Q2 sem transformação; Q1 espelha em x).
  - Inferiores: mesial à DIREITA (Q3 gira 180° → mesial à esquerda; Q4 gira e
    espelha → mesial à direita). Assim a mesial fica sempre voltada à linha média.

Requer: Python 3, rsvg-convert (librsvg) e ImageMagick (convert/magick) com WebP.
A vista oclusal continua em scripts/gerar-imagens-odontograma.mjs. O implante (fixação +
pescoço transmucoso e pilar) vem de geometria_overlays.py, em um tamanho por tipo de dente.
"""
import os
import re
import shutil
import subprocess
import sys
import tempfile

AQUI = os.path.dirname(os.path.abspath(__file__))
RAIZ_REPO = os.path.abspath(os.path.join(AQUI, "..", ".."))
sys.path.insert(0, AQUI)
import geometria_deciduos as gd  # noqa: E402
import geometria_permanentes as g  # noqa: E402
import geometria_overlays as ov  # noqa: E402

K = 0.37          # unidades do quadro por px da geometria permanente (S=10 px/mm → 3,7 un/mm)
KD = 3.7 / gd.S   # decíduos: mesma escala em mm (geometria com S=14 px/mm)
CEJ = 65          # linha cervical no quadro 60x110
LARG, ALT = 360, 660

TIPOS = {
    11: "incisivo-central-sup", 12: "incisivo-lateral-sup", 13: "canino-sup",
    14: "primeiro-pre-molar-sup", 15: "segundo-pre-molar-sup", 16: "primeiro-molar-sup",
    17: "segundo-molar-sup", 18: "terceiro-molar-sup",
    31: "incisivo-central-inf", 32: "incisivo-lateral-inf", 33: "canino-inf",
    34: "primeiro-pre-molar-inf", 35: "segundo-pre-molar-inf", 36: "primeiro-molar-inf",
    37: "segundo-molar-inf", 38: "terceiro-molar-inf",
}
TIPOS_DECIDUOS = {
    51: "deciduo-incisivo-central-sup", 52: "deciduo-incisivo-lateral-sup", 53: "deciduo-canino-sup",
    54: "deciduo-primeiro-molar-sup", 55: "deciduo-segundo-molar-sup",
    81: "deciduo-incisivo-central-inf", 82: "deciduo-incisivo-lateral-inf", 83: "deciduo-canino-inf",
    84: "deciduo-primeiro-molar-inf", 85: "deciduo-segundo-molar-inf",
}
# Canais desenhados por raiz, coerentes com canaisPadraoDoDente (detalhesClinicos.ts).
DOIS_CANAIS_RAIZ_UNICA = {15}          # 15: Vestibular + Palatino numa raiz
DOIS_CANAIS_RAIZ_MESIAL = {16, 36, 37, 38}  # 16: MV + MV2; inferiores: MV + ML

PAR = re.compile(r"(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)")


def no_quadro(d, sx, k=K):
    """Converte um path da geometria (origem na cervical, px) para o quadro 60x110."""
    def f(m):
        x, y = float(m.group(1)), float(m.group(2))
        return f"{fmt(30 + sx * k * x)},{fmt(CEJ + k * y)}"
    return PAR.sub(f, d)


def fmt(v):
    s = f"{v:.1f}"
    return "0" if s in ("-0.0", "0.0") else s.rstrip("0").rstrip(".")


def ponto(x, y, sx, k=K):
    return [float(fmt(30 + sx * k * x)), float(fmt(CEJ + k * y))]


def canais_e_apices(fdi, t, P):
    """Linhas dos canais (do ápice até a câmara pulpar) e pontos dos ápices, em px locais."""
    S, cw, h = g.S, P["cw"], P["h"]
    cam = .2 * h  # câmara pulpar, no terço cervical da coroa
    canais, apices = [], []
    if "root" in t:
        L, ax = t["root"]["L"] * S, t["root"]["ax"] * cw
        apices.append((ax, -L))
        lados = (-1, 1) if fdi in DOIS_CANAIS_RAIZ_UNICA else (0,)
        for s in lados:
            o = .11 * cw * s
            canais.append(g.curve((ax + .3 * o, -.9 * L), (ax * .6 + o, -.6 * L), (o * 1.1, -.25 * L), (o, cam)))
        return canais, apices
    r = t["roots"]
    tt = r["t"] * S
    raizes = [  # (x do ápice, comprimento, centro da base da raiz, é mesial?)
        ((r["dbx"] + r["shift"]) * cw, r["Ldb"] * S, (-cw / 2 + r["fx"] * cw) / 2, False),
        ((r["mbx"] + r["shift"]) * cw, r["Lmb"] * S, (cw / 2 + r["fx"] * cw) / 2, True),
    ]
    for ax, L, xb, mesial in raizes:
        apices.append((ax, -L))
        lados = (-1, 1) if (mesial and fdi in DOIS_CANAIS_RAIZ_MESIAL) else (0,)
        for s in lados:
            o = .05 * cw * s
            canais.append(g.curve((ax + o * .4, -.92 * L), (ax + o, -.6 * L), (xb + o, -tt - .08 * L), (xb * .55 + o, cam)))
    if r["Lp"]:
        Lp, ax = r["Lp"] * S, r["shift"] * cw + .02 * cw
        apices.append((ax, -Lp))
        canais.append(g.curve((ax, -.93 * Lp), (ax, -.6 * Lp), (0, -.4 * tt), (0, cam)))
    return canais, apices


def canais_e_apices_deciduo(fdi, t, P):
    """Decíduos: anteriores com 1 canal; molares superiores MV/DV/P (uma por raiz);
    inferiores MV+ML na raiz mesial e D na distal (canaisPadraoDoDente)."""
    S, cw, h = gd.S, P["cw"], P["h"]
    cam = .22 * h
    if "raiz" in t:
        L, ax = t["raiz"]["L"] * S, t["raiz"]["ax"] * cw
        return [gd.curve((ax, -.9 * L), (ax * .6, -.6 * L), (0, -.25 * L), (0, cam))], [(ax, -L)]
    r = t["raizes"]
    tt, k = r["t"] * S, r["curva"] * cw
    canais, apices = [], []
    for ax, L, xb, mesial in (((r["dx"] + .065) * cw, r["Ld"] * S, (-cw / 2 + r["fx"] * cw) / 2, False),
                              ((r["mx"] - .065) * cw, r["Lm"] * S, (cw / 2 + r["fx"] * cw) / 2, True)):
        apices.append((ax, -L))
        lado = 1 if mesial else -1
        offs = (-.04, .04) if (mesial and r["Lp"] is None) else (0,)
        for o in offs:
            o *= cw
            canais.append(gd.curve((ax + o * .3, -.9 * L), (ax + lado * k * .45 + o, -.6 * L),
                                   (xb + o, -tt - .2 * L), (xb * .45 + o, cam)))
    if r["Lp"]:
        Lp = r["Lp"] * S
        apices.append((.02 * cw, -Lp))
        canais.append(gd.curve((.02 * cw, -.92 * Lp), (0, -.6 * Lp), (0, -.3 * tt), (0, cam)))
    return canais, apices


def bloco(markup, classe):
    """Extrai <g class="classe"> ... </g> da marcação gerada pela geometria."""
    ini = markup.index(f'<g class="{classe}"')
    fim = markup.index("</g>\n<g class=", ini) + 4
    return markup[ini:fim]


def svg_imagem(conteudo, sx, k=K, defs=None, filtro="tooth-3d-shadow"):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{LARG}" height="{ALT}" viewBox="0 0 60 110">'
            f'{defs or g.DEFS}<g transform="translate(30 {CEJ}) scale({sx * k} {k})">'
            f'<g filter="url(#{filtro})">{conteudo}</g></g></svg>')


def faceta_de(cp, h, n):
    return re.sub(PAR, lambda m: f"{n(float(m.group(1)) * .78)},{n(.55 * h + (float(m.group(2)) - .55 * h) * .66)}", cp)


def rasterizar(svg, destino, tmp):
    arq_svg = os.path.join(tmp, "d.svg")
    arq_png = os.path.join(tmp, "d.png")
    with open(arq_svg, "w", encoding="utf-8") as fh:
        fh.write(svg)
    subprocess.run(["rsvg-convert", "-w", str(LARG), "-h", str(ALT), "-o", arq_png, arq_svg], check=True)
    im = shutil.which("magick") or shutil.which("convert")
    subprocess.run([im, arq_png, "-quality", "90", "-define", "webp:method=6",
                    "-define", "webp:alpha-quality=100", destino], check=True)


# ------------------------------------------------- overlays clínicos (app) ----
# Implante por tipo de dente: o dente representativo em geometria_overlays.IMPLANTE.
CLASSES_IMPLANTE = {"molar": 16, "pre-molar": 15, "canino": 13, "incisivo": 11, "incisivo-estreito": 12}


def classe_implante(tipo):
    if "molar" in tipo and "pre-molar" not in tipo:
        return "pre-molar" if tipo.startswith("deciduo") else "molar"
    if "pre-molar" in tipo:
        return "pre-molar"
    if tipo.startswith("deciduo"):
        return "incisivo-estreito"
    if "canino" in tipo:
        return "canino"
    return "incisivo" if tipo == "incisivo-central-sup" else "incisivo-estreito"


def ret_arredondado(xa, xb, yt, yb, r):
    """Retângulo de cantos arredondados só com cúbicas."""
    k = .45 * r
    return (f"M{g.p(xa + r, yt)}" + ov.reta((xa + r, yt), (xb - r, yt))
            + f" C{g.p(xb - r + k, yt)} {g.p(xb, yt + r - k)} {g.p(xb, yt + r)}" + ov.reta((xb, yt + r), (xb, yb - r))
            + f" C{g.p(xb, yb - r + k)} {g.p(xb - r + k, yb)} {g.p(xb - r, yb)}" + ov.reta((xb - r, yb), (xa + r, yb))
            + f" C{g.p(xa + r - k, yb)} {g.p(xa, yb - r + k)} {g.p(xa, yb - r)}" + ov.reta((xa, yb - r), (xa, yt + r))
            + f" C{g.p(xa, yt + r - k)} {g.p(xa + r - k, yt)} {g.p(xa + r, yt)} Z")


def extras_coroa(w, cw, h, dip, posterior):
    """Margem cervical, brilho vítreo, projeção do inlay e regiões/degraus do onlay (px locais)."""
    margem = g.curve((-cw / 2, 0), (-cw * .25, -dip * 1.33), (cw * .25, -dip * 1.33), (cw / 2, 0))
    brilho = g.blob(-.12 * w, .45 * h, .1 * w, .28 * h, -6)
    if posterior:  # caixa oclusal vista por vestibular (fossetas mesial e central)
        inlay = ret_arredondado(-.12 * w, .36 * w, .58 * h, .9 * h, .05 * w)
    else:          # anteriores: caixa palatina/incisal pequena e centrada
        inlay = ret_arredondado(-.16 * w, .16 * w, .52 * h, .82 * h, .05 * w)
    nx = -.03 * w
    onlay, degrau = {}, {}
    for lado, sx in (("mesial", 1), ("distal", -1)):
        # degrau do preparo a ~meia altura da coroa: redução de cúspide típica do onlay
        a, z = (nx, .7 * h), (sx * .58 * w, .5 * h)
        curva = f" C{g.p(nx + sx * .14 * w, .67 * h)} {g.p(sx * .38 * w, .58 * h)} {g.p(*z)}"
        onlay[lado] = (f"M{g.p(*a)}" + curva + ov.reta(z, (z[0], 1.25 * h)) + ov.reta((z[0], 1.25 * h), (nx, 1.25 * h))
                       + ov.reta((nx, 1.25 * h), a) + " Z")
        degrau[lado] = f"M{g.p(*a)}" + curva
    return dict(margem=margem, brilho=brilho, inlay=inlay, onlay=onlay, degrau=degrau)


def bezier(P, t):
    u = 1 - t
    return (u**3 * P[0][0] + 3 * u * u * t * P[1][0] + 3 * u * t * t * P[2][0] + t**3 * P[3][0],
            u**3 * P[0][1] + 3 * u * u * t * P[1][1] + 3 * u * t * t * P[2][1] + t**3 * P[3][1])


def retentor(canal, w, cw, h, S, t0=.3):
    """Pino ao longo do canal principal (2/3 coronários da raiz) e núcleo de preenchimento.

    Devolve o pino sozinho (fibra de vidro), as fibras, o núcleo sozinho (resina) e a peça
    única pino + núcleo (núcleo metálico fundido), em px locais.
    """
    P = [tuple(map(float, m)) for m in PAR.findall(canal)][:4]
    y_de = lambda t: bezier(P, t)[1]
    lo, hi = 0., 1.
    for _ in range(40):  # t em que o canal cruza a linha cervical (y = 0)
        mid = (lo + hi) / 2
        lo, hi = (mid, hi) if y_de(mid) < 0 else (lo, mid)
    tc = lo
    hw0, hw1 = .45 * S, .8 * S
    A, B, eixo = [], [], []
    N = 7
    for i in range(N):
        t = t0 + (tc - t0) * i / (N - 1)
        x, y = bezier(P, t)
        dx, dy = bezier(P, min(t + .01, 1))[0] - bezier(P, max(t - .01, 0))[0], bezier(P, min(t + .01, 1))[1] - bezier(P, max(t - .01, 0))[1]
        L = (dx * dx + dy * dy) ** .5
        nx_, ny_ = -dy / L, dx / L
        hw = hw0 + (hw1 - hw0) * i / (N - 1)
        A.append((x + nx_ * hw, y + ny_ * hw))
        B.append((x - nx_ * hw, y - ny_ * hw))
        eixo.append((x, y, nx_, ny_, hw))
    if A[-1][0] > B[-1][0]:
        A, B = B, A
    tan = (eixo[0][0] - eixo[1][0], eixo[0][1] - eixo[1][1])
    tl = (tan[0] ** 2 + tan[1] ** 2) ** .5
    tan = (tan[0] / tl * hw0 * 1.3, tan[1] / tl * hw0 * 1.3)
    ponta = f" C{g.p(B[0][0] + tan[0], B[0][1] + tan[1])} {g.p(A[0][0] + tan[0], A[0][1] + tan[1])} {g.p(*A[0])} Z"
    lado_a = f"M{g.p(*A[0])}" + g.catmull(A)
    lado_b = g.catmull(B[::-1])

    pino = lado_a + ov.reta(A[-1], B[-1]) + lado_b + ponta
    fibras = []
    for f in (-.45, .45):
        pts = [(x + nx_ * hw * f, y + ny_ * hw * f) for x, y, nx_, ny_, hw in eixo]
        fibras.append(f"M{g.p(*pts[0])}" + g.catmull(pts))

    bh, th, yt = .34 * cw, .19 * w, .66 * h
    flancos = (f" C{g.p(-bh, .25 * yt)} {g.p(-th - .03 * w, .75 * yt)} {g.p(-th, yt)}"
               f" C{g.p(-th * .55, yt + .1 * h)} {g.p(th * .55, yt + .1 * h)} {g.p(th, yt)}"
               f" C{g.p(th + .03 * w, .75 * yt)} {g.p(bh, .25 * yt)} {g.p(bh, 0)}")
    nucleo = f"M{g.p(-bh, 0)}" + flancos + f" C{g.p(bh * .4, -.04 * h)} {g.p(-bh * .4, -.04 * h)} {g.p(-bh, 0)} Z"
    metalico = lado_a + ov.reta(A[-1], (-bh, 0)) + flancos + ov.reta((bh, 0), B[-1]) + lado_b + ponta
    return dict(pino=pino, fibras=fibras, nucleo=nucleo, nucleoMetalico=metalico)


def canal_principal(fdi, canais):
    """Canal do pino: palatino nos molares superiores, distal nos inferiores, o único nos demais."""
    return canais[0] if fdi in (36, 37, 38, 84, 85) else canais[-1]


def imagens_implante(pasta_img, tmp):
    formas = {}
    defs = g.DEFS.replace("</defs>", ov.DEFS_EXTRA + "</defs>")
    for classe, fdi in CLASSES_IMPLANTE.items():
        clip, _, _ = ov.implante_vestibular(fdi)
        I = dict(ov.LAST_IMPLANTE)
        d = defs.replace("</defs>", clip + "</defs>")
        rasterizar(svg_imagem(I["fixacao"], -1, K, d, "tooth-3d-shadow"), os.path.join(pasta_img, f"implante-{classe}.webp"), tmp)
        rasterizar(svg_imagem(I["pilar_g"], -1, K, d, "tooth-3d-shadow"), os.path.join(pasta_img, f"pilar-{classe}.webp"), tmp)
        formas[classe] = dict(contorno=no_quadro(I["corpo"], -1), colar=no_quadro(I["colar"], -1),
                              pilar=no_quadro(I["pilar"], -1))
        print("ok implante", classe)
    return formas


def quadro_extras(e, sx, k):
    q = lambda d: no_quadro(d, sx, k)
    return dict(margem=q(e["margem"]), brilho=q(e["brilho"]), inlay=q(e["inlay"]),
                onlay={l: q(d) for l, d in e["onlay"].items()}, degrau={l: q(d) for l, d in e["degrau"].items()},
                pino=q(e["pino"]), fibras=[q(d) for d in e["fibras"]], nucleo=q(e["nucleo"]),
                nucleoMetalico=q(e["nucleoMetalico"]))


def ts(v, ind=4):
    """Serializa dict/list/str/número no estilo do repositório (aspas simples)."""
    if isinstance(v, str):
        return f"'{v}'"
    if isinstance(v, (int, float)):
        return fmt(v)
    if isinstance(v, list):
        if v and isinstance(v[0], (int, float)):
            return "[" + ", ".join(ts(x) for x in v) + "]"
        return "[" + ", ".join(ts(x, ind) for x in v) + "]"
    pad = " " * ind
    return "{\n" + "".join(f"{pad}  {k}: {ts(x, ind + 2)},\n" for k, x in v.items()) + pad + "}"


def main():
    pasta_img = os.path.join(RAIZ_REPO, "public", "odontograma")
    os.makedirs(pasta_img, exist_ok=True)
    formas = {}
    with tempfile.TemporaryDirectory() as tmp:
        for fdi, tipo in TIPOS.items():
            t = g.TEETH[fdi]
            sx = -1 if fdi < 30 else 1
            markup = g.vestibular_view(fdi, t)
            P = dict(g.LAST)
            raiz_svg = bloco(markup, "layer-root")
            coroa_svg = bloco(markup, "layer-crown") + bloco(markup, "layer-outline")
            rasterizar(svg_imagem(raiz_svg, sx), os.path.join(pasta_img, f"raiz-{tipo}.webp"), tmp)
            rasterizar(svg_imagem(coroa_svg, sx), os.path.join(pasta_img, f"coroa-{tipo}.webp"), tmp)

            faceta = faceta_de(P["cp"], P["h"], g.n)
            canais, apices = canais_e_apices(fdi, t, P)
            formas[tipo] = dict(
                raiz=" ".join(no_quadro(d, sx) for d in P["palatal"] + [P["rp"]]),
                coroa=no_quadro(P["cp"], sx),
                faceta=no_quadro(faceta, sx),
                canais=[no_quadro(c, sx) for c in canais],
                # ápice um pouco para dentro da raiz, para o círculo não sair do quadro
                apices=[ponto(x, y + 4, sx) for x, y in apices],
            )
            posterior = t["kind"] in ("molar", "premolar", "l_molar", "l_premolar")
            extras = extras_coroa(P["w"], P["cw"], P["h"], P["dip"], posterior)
            extras.update(retentor(canal_principal(fdi, canais), P["w"], P["cw"], P["h"], g.S))
            formas[tipo].update(quadro_extras(extras, sx, K), implante=classe_implante(tipo))
            print("ok", tipo)

        for fdi, tipo in TIPOS_DECIDUOS.items():
            t = gd.DENTES[fdi]
            sx = -1 if fdi < 80 else 1
            markup = gd.dente(fdi, t, 0, False)
            P = dict(gd.LAST)
            clip = markup[markup.index("<clipPath"):markup.index("</clipPath>") + 11]
            ini = markup.index('<g class="layer-root">')
            meio = markup.index('<g class="layer-crown">')
            fim = markup.index("</g></g>", meio) + 4
            raiz_svg, coroa_svg = markup[ini:meio], markup[meio:fim]
            defs = gd.DEFS.replace("</defs>", clip + "</defs>")
            rasterizar(svg_imagem(raiz_svg, sx, KD, defs, "tooth-shadow"), os.path.join(pasta_img, f"raiz-{tipo}.webp"), tmp)
            rasterizar(svg_imagem(coroa_svg, sx, KD, defs, "tooth-shadow"), os.path.join(pasta_img, f"coroa-{tipo}.webp"), tmp)
            canais, apices = canais_e_apices_deciduo(fdi, t, P)
            formas[tipo] = dict(
                raiz=" ".join(no_quadro(d, sx, KD) for d in P["atras"] + [P["raiz"]]),
                coroa=no_quadro(P["coroa"], sx, KD),
                faceta=no_quadro(faceta_de(P["coroa"], P["h"], gd.n), sx, KD),
                canais=[no_quadro(c, sx, KD) for c in canais],
                apices=[ponto(x, y + 6, sx, KD) for x, y in apices],
            )
            extras = extras_coroa(P["w"], P["cw"], P["h"], P["dip"], "molar" in tipo)
            # decíduos: pino curto, só no terço cervical (as raízes são finas e divergentes)
            extras.update(retentor(canal_principal(fdi, canais), P["w"], P["cw"], P["h"], gd.S, .62))
            formas[tipo].update(quadro_extras(extras, sx, KD), implante=classe_implante(tipo))
            print("ok", tipo)

        formas_implante = imagens_implante(pasta_img, tmp)

    linhas = [
        "// GERADO por scripts/odontograma-dentes/exportar.py — não edite à mão.",
        "// Dentes permanentes e decíduos no quadro 60x110 (coroa para baixo, cervical em y=65).",
        "// Superiores com a mesial à esquerda; inferiores com a mesial à direita (o Dente.tsx",
        "// gira/espelha por quadrante e a mesial fica sempre voltada à linha média).",
        "",
        "export interface FormaDente {",
        "  raiz: string;",
        "  coroa: string;",
        "  /** Contorno da faceta (vestibular, dentro da coroa). */",
        "  faceta: string;",
        "  /** Um path por canal, do ápice até a câmara pulpar (coerente com canaisPadraoDoDente). */",
        "  canais: string[];",
        "  /** Centro do marcador de ápice de cada raiz. */",
        "  apices: [number, number][];",
        "  /** Linha da margem cervical (coroa protética). */",
        "  margem: string;",
        "  /** Reflexo do brilho vítreo da coroa protética. */",
        "  brilho: string;",
        "  /** Caixa intracoronária do inlay projetada na vista vestibular (fica tracejada). */",
        "  inlay: string;",
        "  /** Regiões das cúspides vestibulares recobertas pelo onlay (recortar pela coroa). */",
        "  onlay: { mesial: string; distal: string };",
        "  /** Linha do degrau do preparo do onlay, uma por cúspide. */",
        "  degrau: { mesial: string; distal: string };",
        "  /** Pino no canal principal (2/3 coronários da raiz). */",
        "  pino: string;",
        "  /** Fibras longitudinais do pino de fibra de vidro. */",
        "  fibras: string[];",
        "  /** Núcleo de preenchimento (resina) dentro da coroa. */",
        "  nucleo: string;",
        "  /** Núcleo metálico fundido: pino e núcleo numa peça só. */",
        "  nucleoMetalico: string;",
        "  /** Tamanho do implante deste dente (chave de FORMAS_IMPLANTE e das imagens). */",
        "  implante: ClasseImplante;",
        "}",
        "",
        "export type ClasseImplante = " + " | ".join(f"'{c}'" for c in CLASSES_IMPLANTE) + ";",
        "",
        "export interface FormaImplante {",
        "  /** Fixação com as roscas. */",
        "  contorno: string;",
        "  /** Pescoço transmucoso (onde a cor do status aparece). */",
        "  colar: string;",
        "  /** Pilar protético (abutment). */",
        "  pilar: string;",
        "}",
        "",
        "export const FORMAS_DENTES = {",
    ]
    for tipo, f in formas.items():
        linhas += ["  '" + tipo + "': " + ts(f, 2) + ","]
    linhas += ["} satisfies Record<string, FormaDente>;", ""]
    linhas += ["export const FORMAS_IMPLANTE: Record<ClasseImplante, FormaImplante> = {"]
    for classe, f in formas_implante.items():
        linhas += ["  '" + classe + "': " + ts(f, 2) + ","]
    linhas += ["};", ""]
    destino = os.path.join(RAIZ_REPO, "src", "lib", "odontograma", "formas-dentes.ts")
    with open(destino, "w", encoding="utf-8") as fh:
        fh.write("\n".join(linhas))
    print("ok", os.path.relpath(destino, RAIZ_REPO))


if __name__ == "__main__":
    main()
