'use client';

import { useEffect, useState, Suspense } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { estadoAcesso } from '@/lib/clinica';
import { estadoDoisFatores, ROTA_VERIFICACAO } from '@/lib/doisFatores';
import { SaidaPorInatividade } from './SaidaPorInatividade';
import { precisaTrocarSenha, ROTA_NOVA_SENHA } from '@/lib/primeiroAcesso';
import { ehRotaPublica } from '@/lib/publico';
import { Carregando } from '@/components/ui/Carregando';
import { ROTA_INICIAL } from '@/lib/demo';

// Rotas que aparecem sem o gate normal do gerenciador:
// login, cadastro de clínica nova, a tela de assinatura (para quem está bloqueado) e a
// do segundo fator (/verificacao), que faz a própria checagem.
// /desenvolvedor (painel) e /desenvolvedor/backup também: quem confere a permissão é a API (não depende de clínica).
const ROTAS_ABERTAS = ['/login', '/cadastro', '/assinatura', ROTA_VERIFICACAO, ROTA_NOVA_SENHA, '/desenvolvedor', '/desenvolvedor/backup'];

function GuardiaoSessao({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [verificando, setVerificando] = useState(true);
  const [autenticado, setAutenticado] = useState(false);

  const isPaginaLogin = pathname === '/login';
  const isRotaAberta = pathname ? ROTAS_ABERTAS.includes(pathname) : false;
  // Páginas do paciente (confirmação de consulta, orçamento) abrem sem login.
  const isPaginaPublica = ehRotaPublica(pathname);

  useEffect(() => {
    if (isPaginaPublica) return;
    let ativo = true;

    // Decide o acesso: membro de clínica ativa entra; clínica suspensa/trial vencido
    // vai para /assinatura; quem não é da equipe (paciente) volta para o login.
    async function avaliar() {
      const { data } = await supabase.auth.getSession();
      if (!ativo) return;

      if (!data.session) {
        setAutenticado(false);
        setVerificando(false);
        if (!isPaginaLogin && pathname !== '/cadastro') router.replace('/login');
        return;
      }

      const estado = await estadoAcesso();
      if (!ativo) return;
      setVerificando(false);

      if (estado === 'liberado') {
        // Segundo fator: sem o código do aplicativo, o banco não devolve dados.
        const doisFatores = await estadoDoisFatores();
        if (!ativo) return;
        if (doisFatores !== 'ok') {
          setAutenticado(false);
          if (pathname !== ROTA_VERIFICACAO) router.replace(ROTA_VERIFICACAO);
          return;
        }
        // Senha provisória (cadastrado pelo admin na aba Equipe): troca antes de usar.
        if (precisaTrocarSenha(data.session.user)) {
          setAutenticado(false);
          if (pathname !== ROTA_NOVA_SENHA) router.replace(ROTA_NOVA_SENHA);
          return;
        }
        setAutenticado(true);
        if (isPaginaLogin) router.replace(ROTA_INICIAL);
        return;
      }

      setAutenticado(false);
      if (estado === 'bloqueado') {
        if (pathname !== '/assinatura') router.replace('/assinatura');
      } else {
        // nao_membro: paciente com conta no site não entra no gerenciador.
        await supabase.auth.signOut();
        if (pathname !== '/login') router.replace('/login?acesso=negado');
      }
    }

    avaliar();

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!session) {
        setAutenticado(false);
        if (!ROTAS_ABERTAS.includes(pathname ?? '')) router.replace('/login');
        return;
      }
      // Não chamar o Supabase direto dentro deste callback (pode travar o cliente).
      setTimeout(() => {
        if (ativo) avaliar();
      }, 0);
    });

    return () => {
      ativo = false;
      listener.subscription.unsubscribe();
    };
  }, [pathname, isPaginaLogin, isPaginaPublica, router]);

  if (isRotaAberta || isPaginaPublica) {
    return <>{children}</>;
  }

  return (
    <div className={verificando || !autenticado ? 'opacity-0 pointer-events-none' : ''}>
      {autenticado && <SaidaPorInatividade />}
      {children}
    </div>
  );
}

export function ProtetorAcesso({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<Carregando texto="Carregando..." className="p-8 text-sm text-slate-500" />}>
      <GuardiaoSessao>{children}</GuardiaoSessao>
    </Suspense>
  );
}
