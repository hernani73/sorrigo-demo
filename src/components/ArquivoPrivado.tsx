'use client';

import type { AnchorHTMLAttributes, ImgHTMLAttributes, MouseEvent } from 'react';
import { urlAssinada, useUrlAssinada } from '@/lib/arquivosPrivados';
import { avisar } from '@/lib/avisos';

// <img> para fotos e exames dos buckets privados: troca o endereço gravado
// no banco por um link temporário assinado. Não desenha nada até o link existir.
// Por padrão só baixa a imagem quando ela chega perto da tela (galerias longas);
// passe loading="eager" para a foto principal visível logo ao abrir.
export function ImgPrivada({ src, alt, ...resto }: ImgHTMLAttributes<HTMLImageElement> & { src?: string | null }) {
  const url = useUrlAssinada(typeof src === 'string' ? src : null);
  if (!url) return null;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt={alt ?? ''} loading="lazy" decoding="async" {...resto} />;
}

// <a> que abre um arquivo dos buckets privados em nova aba.
// O link é gerado no clique, então nunca abre um link vencido.
export function LinkPrivado({
  href,
  children,
  onClick,
  ...resto
}: AnchorHTMLAttributes<HTMLAnchorElement> & { href?: string | null }) {
  async function abrir(e: MouseEvent<HTMLAnchorElement>) {
    onClick?.(e);
    if (e.defaultPrevented || !href) return;
    e.preventDefault();
    // Abre a aba já no clique (senão o navegador bloqueia como pop-up)
    // e só depois aponta para o link assinado.
    const aba = window.open('', '_blank');
    const url = await urlAssinada(href);
    if (!url) {
      aba?.close();
      avisar.erro('Não foi possível abrir o arquivo.');
      return;
    }
    if (aba) {
      aba.opener = null;
      aba.location.href = url;
    } else {
      window.location.href = url;
    }
  }

  return (
    <a href={href ?? '#'} onClick={abrir} {...resto}>
      {children}
    </a>
  );
}
