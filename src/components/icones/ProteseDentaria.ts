import { createLucideIcon } from 'lucide-react';

// Dente com coroa protética encaixada: ícone de Prótese (o Lucide não tem dente).
// Mesmo traço dos ícones do Lucide (24×24, linha de 2).
export const ProteseDentaria = createLucideIcon('ProteseDentaria', [
  ['path', { d: 'M5 10.5V8a4 4 0 0 1 4-4c1.2 0 2 .6 3 .6S13.8 4 15 4a4 4 0 0 1 4 4v2.5', key: 'coroa' }],
  ['path', { d: 'M5 10.5h14', key: 'margem' }],
  [
    'path',
    {
      d: 'M6 10.5c.4 2.1.8 4.4 1.1 7.2.1 1 .8 2.3 1.9 2.3s1.4-1.2 1.7-2.4l.5-2.1c.2-.6.5-1 .8-1s.6.4.8 1l.5 2.1c.3 1.2.6 2.4 1.7 2.4s1.8-1.3 1.9-2.3c.3-2.8.7-5.1 1.1-7.2',
      key: 'raiz',
    },
  ],
]);
