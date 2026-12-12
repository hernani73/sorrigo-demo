// Gera as imagens (WebP) da vista oclusal do odontograma em public/odontograma/.
// Uso: node scripts/gerar-imagens-odontograma.mjs
//
// As imagens são PROVISÓRIAS (desenhadas por computador). Para trocar por imagens
// definitivas, substitua os arquivos mantendo o mesmo enquadramento:
// - raiz-*.webp e coroa-*.webp: gerados por scripts/odontograma-dentes/exportar.py.
// - oclusal-*.webp: 400x400, dente visto de cima, centrado na elipse do odontograma.
// Os contornos abaixo são os mesmos usados nas marcações do OdontogramaSVG.tsx.
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const saida = path.join(__dirname, '..', 'public', 'odontograma');
fs.mkdirSync(saida, { recursive: true });

// Raiz e coroa de todos os dentes (permanentes e decíduos) vêm de
// scripts/odontograma-dentes/exportar.py. Os implantes vestibulares (implante-*.webp e
// pilar-*.webp) também vêm de lá. Aqui fica só a vista oclusal.

const OCLUSAIS = {
  anterior: {
    contorno: '<ellipse cx="50" cy="50" rx="42" ry="45"/>',
    sulcos: 'M24,50 Q50,44 76,50',
    cuspides: [[50, 40, 18, 7]],
  },
  'pre-molar': {
    contorno: '<ellipse cx="50" cy="50" rx="46" ry="45"/>',
    sulcos: 'M22,50 Q36,46 50,50 Q64,54 78,50 M22,50 L14,40 M22,50 L14,60 M78,50 L86,40 M78,50 L86,60',
    cuspides: [[50, 28, 18, 12], [50, 72, 16, 11]],
  },
  molar: {
    contorno: '<ellipse cx="50" cy="50" rx="46" ry="45"/>',
    sulcos: 'M18,46 Q34,52 50,50 Q66,48 82,54 M50,50 L46,14 M50,50 L54,86 M18,46 L10,36 M82,54 L90,66',
    cuspides: [[31, 30, 15, 12], [69, 30, 15, 12], [31, 70, 15, 12], [69, 70, 15, 12]],
  },
};

function svgOclusal(d, seed) {
  const cusp = d.cuspides
    .map(([cx, cy, rx, ry]) => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="url(#cuspide)"/>`)
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 100 100">
<defs>
  <filter id="ruido" x="0" y="0" width="100%" height="100%">
    <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="4" seed="${seed}"/>
    <feColorMatrix type="saturate" values="0"/>
    <feComponentTransfer><feFuncA type="table" tableValues="0 0.2"/></feComponentTransfer>
  </filter>
  <filter id="suave"><feGaussianBlur stdDeviation="2.4"/></filter>
  <filter id="sulco"><feGaussianBlur stdDeviation="1.1"/></filter>
  <filter id="sombra" x="-10%" y="-10%" width="120%" height="120%">
    <feDropShadow dx="1" dy="1.5" stdDeviation="1.6" flood-color="#3b3226" flood-opacity="0.35"/>
  </filter>
  <radialGradient id="base" cx="0.45" cy="0.42" r="0.65">
    <stop offset="0" stop-color="#f4eee1"/><stop offset="0.75" stop-color="#e2d7bf"/>
    <stop offset="1" stop-color="#b3a585"/>
  </radialGradient>
  <radialGradient id="cuspide" cx="0.4" cy="0.35" r="0.7">
    <stop offset="0" stop-color="#ffffff" stop-opacity="0.95"/>
    <stop offset="1" stop-color="#ffffff" stop-opacity="0"/>
  </radialGradient>
  <clipPath id="c">${d.contorno}</clipPath>
</defs>
<g filter="url(#sombra)">${d.contorno.replace('/>', ' fill="url(#base)"/>')}</g>
<g clip-path="url(#c)">
  <g filter="url(#suave)">${cusp}</g>
  <path d="${d.sulcos}" stroke="#6e5a3c" stroke-width="2.6" fill="none" opacity="0.6" filter="url(#sulco)" stroke-linecap="round"/>
  <path d="${d.sulcos}" stroke="#4a3b26" stroke-width="0.8" fill="none" opacity="0.55" stroke-linecap="round"/>
  <rect width="100" height="100" filter="url(#ruido)"/>
</g>
${d.contorno.replace('/>', ' fill="none" stroke="#8a7c62" stroke-width="0.8" opacity="0.6"/>')}
</svg>`;
}

function hexagono(cx, cy, r) {
  const p = [];
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 3) * i + Math.PI / 6;
    p.push(`${(cx + r * Math.cos(a)).toFixed(2)},${(cy + r * Math.sin(a)).toFixed(2)}`);
  }
  return p.join(' ');
}

const svgImplanteOclusal = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 100 100">
<defs>
  <radialGradient id="aro" cx="0.38" cy="0.32" r="0.75">
    <stop offset="0" stop-color="#f4f6f8"/><stop offset="0.55" stop-color="#a8b0b9"/>
    <stop offset="1" stop-color="#4b525b"/>
  </radialGradient>
  <radialGradient id="fundo" cx="0.6" cy="0.65" r="0.7">
    <stop offset="0" stop-color="#7b838d"/><stop offset="1" stop-color="#2f343b"/>
  </radialGradient>
  <filter id="ruido" x="0" y="0" width="100%" height="100%">
    <feTurbulence type="fractalNoise" baseFrequency="1.1" numOctaves="3" seed="5"/>
    <feColorMatrix type="saturate" values="0"/>
    <feComponentTransfer><feFuncA type="table" tableValues="0 0.2"/></feComponentTransfer>
  </filter>
  <filter id="sombra" x="-10%" y="-10%" width="120%" height="120%">
    <feDropShadow dx="1" dy="1.5" stdDeviation="1.6" flood-color="#1f2937" flood-opacity="0.4"/>
  </filter>
  <filter id="suave"><feGaussianBlur stdDeviation="2"/></filter>
  <clipPath id="c"><circle cx="50" cy="50" r="34"/></clipPath>
</defs>
<g filter="url(#sombra)"><circle cx="50" cy="50" r="34" fill="url(#aro)"/></g>
<g clip-path="url(#c)">
  <circle cx="50" cy="50" r="27" fill="none" stroke="#5a6069" stroke-width="1" opacity="0.6"/>
  <polygon points="${hexagono(50, 50, 16)}" fill="url(#fundo)" stroke="#2f343b" stroke-width="1.2"/>
  <circle cx="50" cy="50" r="6" fill="#1f2328"/>
  <ellipse cx="40" cy="34" rx="12" ry="6" fill="#ffffff" opacity="0.55" filter="url(#suave)"/>
  <rect width="100" height="100" filter="url(#ruido)"/>
</g>
<circle cx="50" cy="50" r="34" fill="none" stroke="#3d434b" stroke-width="0.8" opacity="0.7"/>
</svg>`;

async function salvar(nome, svg) {
  await sharp(Buffer.from(svg))
    .webp({ quality: 82, alphaQuality: 90 })
    .toFile(path.join(saida, `${nome}.webp`));
}

(async () => {
  // Mesmas sementes de antes (após os 14 dentes que este script desenhava): oclusais iguais.
  let seed = 73;
  for (const [nome, d] of Object.entries(OCLUSAIS)) {
    await salvar(`oclusal-${nome}`, svgOclusal(d, seed));
    seed += 5;
  }
  await salvar('oclusal-implante', svgImplanteOclusal);

  let total = 0;
  for (const f of fs.readdirSync(saida)) total += fs.statSync(path.join(saida, f)).size;
  console.log(`${fs.readdirSync(saida).length} imagens, ${(total / 1024).toFixed(0)} KB em ${saida}`);
})();
