'use client';

import { useEffect, useState } from 'react';
import { Pill } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useProfissionais } from '@/lib/gestao';
import { useClinicaAtual } from '@/lib/useClinicaAtual';
import { dadosSetAdditionalData, dadosSetPaciente, dadosSetWorkplace, type SexoPaciente } from '@/lib/memed';
import type { Paciente } from '@/types/database';
import { AssinarDocumento } from '@/components/AssinarDocumento';
import { textoReceitaMemed } from '@/lib/memed-assinatura';

type MdHubTipo = {
  command: { send: (modulo: string, comando: string, dados?: unknown) => Promise<unknown> };
  module: { show: (modulo: string) => Promise<unknown> | void };
  event: { add: (nome: string, fn: (dados: any) => void) => void }; // eslint-disable-line @typescript-eslint/no-explicit-any
};

declare global {
  interface Window {
    MdHub?: MdHubTipo;
    MdSinapsePrescricao?: {
      event: { add: (nome: string, fn: (modulo: { name?: string }) => void) => void };
    };
  }
}

const MODULO = 'plataforma.prescricao';
const ID_SCRIPT = 'memed-prescricao-script';

// A Memed pede o script uma única vez por sessão (o prescritor é fixo no token).
// Para trocar de dentista, recarrega a página.
let scriptDoPrescritor: string | null = null;
let moduloPronto: Promise<void> | null = null;
let ouvintesRegistrados = false;
// Quem está na tela recebe a última receita emitida (o ouvinte da Memed é registrado uma vez só).
let aoEmitirReceita: ((dados: unknown) => void) | null = null;

function carregarScript(url: string, token: string, aoReceberEventos: () => void): Promise<void> {
  if (document.getElementById(ID_SCRIPT)) {
    if (scriptDoPrescritor !== token) {
      return Promise.reject(new Error('Para prescrever com outro dentista, recarregue a página (F5).'));
    }
    return moduloPronto ?? Promise.resolve();
  }
  scriptDoPrescritor = token;
  moduloPronto = new Promise<void>((resolve, reject) => {
    // Se falhar (sem conexão, demora), solta o script e o estado: senão a Promise rejeitada
    // ficava guardada e "tente de novo" só funcionava recarregando a página.
    const falhar = (erro: Error) => {
      document.getElementById(ID_SCRIPT)?.remove();
      scriptDoPrescritor = null;
      moduloPronto = null;
      reject(erro);
    };
    const s = document.createElement('script');
    s.id = ID_SCRIPT;
    s.type = 'text/javascript';
    s.src = url;
    s.setAttribute('data-token', token);
    s.addEventListener('error', () => falhar(new Error('Não foi possível carregar a Memed. Confira a conexão.')));
    s.addEventListener('load', () => {
      const inicio = Date.now();
      const espera = setInterval(() => {
        if (window.MdSinapsePrescricao) {
          clearInterval(espera);
          window.MdSinapsePrescricao.event.add('core:moduleInit', (modulo) => {
            if (modulo.name !== MODULO) return;
            if (!ouvintesRegistrados) {
              ouvintesRegistrados = true;
              aoReceberEventos();
            }
            resolve();
          });
        } else if (Date.now() - inicio > 15000) {
          clearInterval(espera);
          falhar(new Error('A Memed demorou para iniciar. Tente de novo.'));
        }
      }, 100);
    });
    document.head.appendChild(s);
  });
  return moduloPronto;
}

async function chamarApi(metodo: 'POST' | 'DELETE', caminho: string, corpo?: unknown) {
  const { data } = await supabase.auth.getSession();
  if (!data.session) return;
  await fetch(caminho, {
    method: metodo,
    headers: { Authorization: `Bearer ${data.session.access_token}`, 'Content-Type': 'application/json' },
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
}

/** Abre a prescrição da Memed já com o paciente preenchido e guarda o que for emitido. */
export function PrescricaoMemed({ paciente }: { paciente: Paciente }) {
  const { profissionais } = useProfissionais();
  const clinica = useClinicaAtual();
  const ativos = profissionais.filter((p) => p.ativo);
  const [profissionalId, setProfissionalId] = useState('');
  // O sexo vem da ficha do paciente; a escolha feita aqui só vale se a ficha estiver sem sexo.
  const [sexoEscolhido, setSexo] = useState<SexoPaciente | ''>('');
  const sexo: SexoPaciente | '' = paciente.sexo ?? sexoEscolhido;
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  // null = ainda consultando; enquanto não souber, o botão segue ativo (o servidor também confere).
  const [configurada, setConfigurada] = useState<boolean | null>(null);

  useEffect(() => {
    let ativo = true;
    (async () => {
      const { data } = await supabase.auth.getSession();
      if (!data.session) return;
      const res = await fetch('/api/memed/prescritor', { headers: { Authorization: `Bearer ${data.session.access_token}` } });
      const corpo = await res.json().catch(() => ({}));
      if (ativo && res.ok && typeof corpo.configurada === 'boolean') setConfigurada(corpo.configurada);
    })().catch(() => {});
    return () => {
      ativo = false;
    };
  }, []);
  const [receita, setReceita] = useState<unknown>(null);
  useEffect(() => {
    aoEmitirReceita = setReceita;
    return () => {
      aoEmitirReceita = null;
    };
  }, []);
  const escolhido = profissionalId || ativos.find((p) => p.padrao)?.id || ativos[0]?.id || '';

  async function abrir() {
    if (!sexo) {
      setErro('Informe o sexo do paciente (também pode ser cadastrado em Dados Cadastrais): a Memed exige para emitir a receita.');
      return;
    }
    setOcupado(true);
    setErro(null);
    try {
      const { data } = await supabase.auth.getSession();
      if (!data.session) throw new Error('Sessão expirada. Entre novamente.');
      const res = await fetch('/api/memed/prescritor', {
        method: 'POST',
        headers: { Authorization: `Bearer ${data.session.access_token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ profissionalId: escolhido }),
      });
      const corpo = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(corpo.error ?? 'Não foi possível abrir a Memed.');

      // Eventos obrigatórios: guardar a receita emitida e sinalizar a excluída.
      await carregarScript(corpo.scriptUrl, corpo.token, () => {
        window.MdHub?.event.add('prescricaoImpressa', (p) => {
          aoEmitirReceita?.(p);
          void chamarApi('POST', '/api/memed/prescricoes', {
            pacienteId: paciente.id,
            profissionalId: escolhido,
            memedId: p?.prescricao?.id ?? p?.id ?? p?.idExterno ?? `${paciente.id}-${Date.now()}`,
            dados: p,
          });
        });
        window.MdHub?.event.add('prescricaoExcluida', (p) => {
          if (p?.id != null) void chamarApi('DELETE', `/api/memed/prescricoes?memedId=${encodeURIComponent(String(p.id))}`);
        });
      });

      // Guarda o sexo na ficha do paciente para as próximas vezes.
      if (sexo !== paciente.sexo) await supabase.from('pacientes').update({ sexo }).eq('id', paciente.id);

      const hub = window.MdHub;
      if (!hub) throw new Error('A Memed não iniciou.');
      await hub.command.send(MODULO, 'setPaciente', dadosSetPaciente(paciente, sexo));
      // Dados do dentista e da clínica já preenchidos no receituário.
      const prof = ativos.find((p) => p.id === escolhido);
      if (prof) {
        const local = dadosSetWorkplace({ clinicaNome: clinica?.nome, cidade: prof.cidade, uf: prof.uf, telefone: prof.telefone });
        if (Object.keys(local).length > 0) await hub.command.send(MODULO, 'setWorkplace', local);
        await hub.command.send(MODULO, 'setAdditionalData', dadosSetAdditionalData(prof, clinica?.nome));
      }
      await hub.module.show(MODULO);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro inesperado.');
    }
    setOcupado(false);
  }

  return (
    <div className="space-y-2 rounded-lg border border-slate-200 bg-white p-4">
      <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-800">
        <Pill size={20} className="text-marca-600" /> Prescrição digital Memed
      </h3>
      <p className="text-xs text-slate-500">Receita com base de medicamentos, interações e envio ao paciente. Abre já com os dados de {paciente.nome}.</p>
      <div className="grid grid-cols-2 gap-2">
        <select value={escolhido} onChange={(e) => setProfissionalId(e.target.value)} className="rounded-md border border-slate-300 px-3 py-1.5 text-sm">
          {ativos.map((p) => (
            <option key={p.id} value={p.id}>{p.nome_completo || p.nome}{p.cro ? ` — CRO ${p.cro}` : ''}</option>
          ))}
        </select>
        <select value={sexo} disabled={!!paciente.sexo} title={paciente.sexo ? "Vem da ficha do paciente (Dados Cadastrais)" : undefined} onChange={(e) => setSexo(e.target.value as SexoPaciente | '')} className="rounded-md border border-slate-300 px-3 py-1.5 text-sm">
          <option value="">Sexo do paciente...</option>
          <option value="Feminino">Feminino</option>
          <option value="Masculino">Masculino</option>
        </select>
      </div>
      <button type="button" onClick={abrir} disabled={ocupado || !escolhido || configurada === false} className="w-full rounded-lg bg-marca-600 py-2.5 text-sm font-semibold text-white hover:bg-marca-700 disabled:opacity-40">
        {ocupado ? 'Abrindo...' : configurada === false ? 'Memed em configuração' : 'Prescrever com a Memed'}
      </button>
      {configurada === false && (
        <p className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">
          A integração com a Memed ainda está sendo configurada neste sistema. A prescrição digital será liberada assim que as chaves de acesso forem cadastradas.
        </p>
      )}
      {erro && <p className="text-sm text-red-600">{erro}</p>}
      {receita !== null && (
        <AssinarDocumento
          titulo={`Receita Memed - ${paciente.nome}`}
          cabecalho={[clinica?.nome, ativos.find((p) => p.id === escolhido)?.nome_completo || ativos.find((p) => p.id === escolhido)?.nome].filter(Boolean).join(' - ')}
          texto={textoReceitaMemed(receita, {
            paciente: paciente.nome,
            profissional: ativos.find((p) => p.id === escolhido)?.nome_completo || ativos.find((p) => p.id === escolhido)?.nome,
            cro: ativos.find((p) => p.id === escolhido)?.cro,
            clinica: clinica?.nome,
          })}
        />
      )}
    </div>
  );
}
