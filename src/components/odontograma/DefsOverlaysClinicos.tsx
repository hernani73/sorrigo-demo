// Gradientes e filtro dos trabalhos protéticos e restauradores da vista vestibular
// (coroa, núcleo/pino, inlay/onlay). Ficam uma vez só no odontograma e cada dente usa
// por url(#id); o SVG tem tamanho zero, mas não é display:none (senão o navegador não
// pinta os gradientes). Mesmas cores do protótipo em scripts/odontograma-dentes/geometria_overlays.py.

export function DefsOverlaysClinicos() {
  return (
    <svg aria-hidden width="0" height="0" className="absolute pointer-events-none" focusable="false">
      <defs>
        {/* coroas */}
        <linearGradient id="odonto-coroa-porcelana" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#e9e6dc" />
          <stop offset=".25" stopColor="#fbfaf5" />
          <stop offset=".55" stopColor="#ffffff" />
          <stop offset=".8" stopColor="#f2f1ea" />
          <stop offset="1" stopColor="#dfe5e8" />
        </linearGradient>
        <linearGradient id="odonto-coroa-ouro" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#7a5410" />
          <stop offset=".14" stopColor="#b8861f" />
          <stop offset=".3" stopColor="#f3d27a" />
          <stop offset=".38" stopColor="#fff4cf" />
          <stop offset=".5" stopColor="#e6b94f" />
          <stop offset=".75" stopColor="#b98a26" />
          <stop offset="1" stopColor="#6e4b0c" />
        </linearGradient>
        <linearGradient id="odonto-coroa-provisoria" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#efe4c6" />
          <stop offset=".5" stopColor="#f8f0da" />
          <stop offset="1" stopColor="#e9dbb5" />
        </linearGradient>
        <radialGradient id="odonto-brilho" cx=".5" cy=".5" r=".5">
          <stop offset="0" stopColor="#ffffff" stopOpacity="1" />
          <stop offset=".5" stopColor="#ffffff" stopOpacity=".55" />
          <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
        </radialGradient>

        {/* núcleo metálico fundido (liga prata) e pino de fibra de vidro com núcleo de resina */}
        <linearGradient id="odonto-metal-fundido" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#4f545b" />
          <stop offset=".22" stopColor="#a9afb6" />
          <stop offset=".36" stopColor="#ffffff" />
          <stop offset=".5" stopColor="#d6dade" />
          <stop offset=".78" stopColor="#868d95" />
          <stop offset="1" stopColor="#43484e" />
        </linearGradient>
        <linearGradient id="odonto-fibra" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#cfd5da" />
          <stop offset=".45" stopColor="#ffffff" />
          <stop offset="1" stopColor="#c3cad0" />
        </linearGradient>
        <radialGradient id="odonto-resina-nucleo" cx=".42" cy=".38" r=".75">
          <stop offset="0" stopColor="#fffaf0" />
          <stop offset=".6" stopColor="#f3e6c4" />
          <stop offset="1" stopColor="#dcc796" />
        </radialGradient>

        {/* restaurações indiretas */}
        <radialGradient id="odonto-ceramica" cx=".42" cy=".38" r=".75">
          <stop offset="0" stopColor="#f4fbff" />
          <stop offset=".45" stopColor="#d6e9f6" />
          <stop offset=".8" stopColor="#aecde6" />
          <stop offset="1" stopColor="#8fb6d6" />
        </radialGradient>
        <radialGradient id="odonto-resina" cx=".42" cy=".38" r=".75">
          <stop offset="0" stopColor="#fffdf4" />
          <stop offset=".5" stopColor="#f3e8c8" />
          <stop offset="1" stopColor="#d9c494" />
        </radialGradient>

        {/* borda chanfrada + sombra interna na interface dente-restauração (unidades do quadro 60x110) */}
        <filter id="odonto-chanfro" x="-10%" y="-10%" width="120%" height="120%" colorInterpolationFilters="sRGB">
          <feGaussianBlur in="SourceAlpha" stdDeviation=".6" result="desfoque" />
          <feSpecularLighting in="desfoque" surfaceScale="1.6" specularConstant=".8" specularExponent="18" lightingColor="#ffffff" result="luz">
            <feDistantLight azimuth={225} elevation={52} />
          </feSpecularLighting>
          <feComposite in="luz" in2="SourceAlpha" operator="in" result="chanfro" />
          <feMorphology in="SourceAlpha" operator="erode" radius=".5" result="miolo" />
          <feGaussianBlur in="miolo" stdDeviation=".5" result="mioloSuave" />
          <feComposite in="SourceAlpha" in2="mioloSuave" operator="out" result="borda" />
          <feFlood floodColor="#3a2a14" floodOpacity=".5" />
          <feComposite in2="borda" operator="in" result="sombraInterna" />
          <feMerge>
            <feMergeNode in="SourceGraphic" />
            <feMergeNode in="sombraInterna" />
            <feMergeNode in="chanfro" />
          </feMerge>
        </filter>
      </defs>
    </svg>
  );
}
