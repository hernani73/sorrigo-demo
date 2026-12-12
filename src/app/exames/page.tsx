'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { ExameIdoc } from '@/types/database';
import { ehArquivoModelo3D } from '@/lib/modelo3d';
import { Box, Search, ExternalLink, Eye, User } from 'lucide-react';
import { dataBR } from '@/lib/formatar';
import { Carregando } from '@/components/ui/Carregando';
import dynamic from 'next/dynamic';

const EstudioImagem = dynamic(() => import('@/components/imagens/EstudioImagem').then((m) => m.EstudioImagem));
const Visualizador3D = dynamic(() => import('@/components/exames/Visualizador3D').then((m) => m.Visualizador3D));

export default function CentralIdocPage() {
  const [exames, setExames] = useState<ExameIdoc[]>([]);
  const [busca, setBusca] = useState('');
  const [filtroTipo, setFiltroTipo] = useState('TODOS');
  const [loading, setLoading] = useState(true);
  // Incrementa para recarregar a lista (ex.: depois de salvar uma imagem editada).
  const [versao, setVersao] = useState(0);

  // Exame aberto no Estúdio de Imagem (modal em tela cheia)
  const [exameAberto, setExameAberto] = useState<ExameIdoc | null>(null);

  useEffect(() => {
    let ativo = true;

    // A tabela exames_idoc não tem chave estrangeira para pacientes no banco,
    // então o join "pacientes(nome)" falha (PGRST200). Buscamos os nomes à parte.
    async function buscarExames(): Promise<ExameIdoc[]> {
      const { data: lista, error } = await supabase
        .from('exames_idoc')
        .select('*')
        .order('data_exame', { ascending: false });
      if (error || !lista) {
        if (error) console.error('Erro ao carregar exames:', error);
        return [];
      }

      const ids = [...new Set(lista.map((ex) => ex.paciente_id).filter(Boolean))];
      const nomes = new Map<string, string>();
      if (ids.length > 0) {
        const { data: pacientes } = await supabase
          .from('pacientes')
          .select('id, nome')
          .in('id', ids);
        for (const p of pacientes ?? []) nomes.set(p.id, p.nome);
      }

      return lista.map((ex) => ({
        ...ex,
        pacientes: nomes.has(ex.paciente_id) ? { nome: nomes.get(ex.paciente_id)! } : null,
      })) as ExameIdoc[];
    }

    buscarExames().then((lista) => {
      if (!ativo) return;
      setExames(lista);
      setLoading(false);
    });
    return () => {
      ativo = false;
    };
  }, [versao]);

  const examesFiltrados = exames.filter((ex) => {
    const termo = busca.toLowerCase();
    const matchTexto =
      ex.titulo.toLowerCase().includes(termo) ||
      (ex.pacientes?.nome && ex.pacientes.nome.toLowerCase().includes(termo));
    const matchTipo = filtroTipo === 'TODOS' || ex.tipo === filtroTipo;
    return matchTexto && matchTipo;
  });

  return (
    <div className="p-8 max-w-7xl mx-auto space-y-6">
      {/* Cabeçalho */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-800">Central de Imagens & iDoc</h1>
          <p className="text-sm text-slate-600">
            Todas as radiografias, tomografias e links do portal iDoc da clínica em um só lugar
          </p>
        </div>

        {/* Abre sempre na mesma aba ("idoc"), reaproveitando o login já feito */}
        <a
          href="https://idoc.radiomemory.com.br/"
          target="idoc"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 bg-marca-600 hover:bg-marca-700 text-white px-4 py-2.5 rounded-lg text-sm font-semibold shadow-sm transition"
        >
          Acessar Portal iDoc <ExternalLink size={20} />
        </a>
      </div>

      {/* Barra de Busca e Filtro por Modalidade */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex flex-col md:flex-row gap-4">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-2.5 text-slate-400" size={22} />
          <input
            type="text"
            placeholder="Buscar por nome do paciente ou descrição do exame..."
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            className="w-full pl-10 pr-4 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-marca-500"
          />
        </div>

        <select
          value={filtroTipo}
          onChange={(e) => setFiltroTipo(e.target.value)}
          className="border border-slate-300 rounded-lg px-3 py-2 text-sm font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-marca-500"
        >
          <option value="TODOS">Todas as Modalidades</option>
          <option value="PANORAMICA">Panorâmica</option>
          <option value="PERIAPICAL">Periapical</option>
          <option value="TOMOGRAFIA">Tomografia</option>
          <option value="DOCUMENTACAO">Documentação Ortodôntica</option>
        </select>
      </div>

      {/* Lista de Todos os Exames */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        {loading ? (
          <Carregando texto="Carregando banco de imagens..." className="p-8 text-center text-slate-600" />
        ) : examesFiltrados.length === 0 ? (
          <div className="p-10 text-center text-slate-600">
            Nenhuma imagem encontrada. Adicione imagens dentro da aba <strong>Imagens (iDoc)</strong> no
            prontuário de cada paciente.
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {examesFiltrados.map((exame) => (
              <div
                key={exame.id}
                className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-slate-50"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2 py-0.5 bg-marca-100 text-marca-800 text-xs font-bold rounded">
                      {exame.tipo}
                    </span>
                    {exame.dente_relacionado && (
                      <span className="px-2 py-0.5 bg-slate-800 text-white text-xs font-bold rounded">
                        Dente {exame.dente_relacionado}
                      </span>
                    )}
                    <span className="text-xs font-medium text-slate-600">{dataBR(exame.data_exame)}</span>
                  </div>

                  <div className="font-bold text-slate-800 text-sm mt-1">{exame.titulo}</div>

                  {exame.pacientes?.nome && (
                    <div className="flex items-center gap-1 text-xs text-slate-600 mt-0.5">
                      <User size={15} className="text-marca-600" />
                      Paciente: <strong className="text-slate-700">{exame.pacientes.nome}</strong>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {exame.imagem_url && (
                    <button
                      type="button"
                      onClick={() => setExameAberto(exame)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-medium transition"
                    >
                      {ehArquivoModelo3D(exame.imagem_url) ? <Box size={18} /> : <Eye size={18} />}
                      {ehArquivoModelo3D(exame.imagem_url) ? 'Ver em 3D' : 'Estúdio de Imagem'}
                    </button>
                  )}

                  {exame.url_idoc && (
                    <a
                      href={exame.url_idoc}
                      target="idoc"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-marca-50 hover:bg-marca-100 text-marca-800 rounded-lg text-xs font-semibold transition"
                    >
                      <ExternalLink size={18} />
                      Abrir iDoc
                    </a>
                  )}

                  <Link
                    href={`/pacientes/${exame.paciente_id}`}
                    className="inline-flex items-center gap-1 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-medium transition"
                  >
                    Ir ao Prontuário
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Estúdio de Imagem em tela cheia (sempre visível, independente da rolagem) */}
      {exameAberto && exameAberto.imagem_url && ehArquivoModelo3D(exameAberto.imagem_url) && (
        <Visualizador3D
          arquivoUrl={exameAberto.imagem_url}
          titulo={`${exameAberto.titulo}${
            exameAberto.pacientes?.nome ? ` — ${exameAberto.pacientes.nome}` : ''
          }`}
          onFechar={() => setExameAberto(null)}
        />
      )}
      {exameAberto && exameAberto.imagem_url && !ehArquivoModelo3D(exameAberto.imagem_url) && (
        <EstudioImagem
          imagemUrl={exameAberto.imagem_url}
          pacienteId={exameAberto.paciente_id}
          imagensPaciente={exames.filter((ex) => ex.paciente_id === exameAberto.paciente_id)}
          onSalvo={() => setVersao((v) => v + 1)}
          titulo={`${exameAberto.titulo}${
            exameAberto.pacientes?.nome ? ` — ${exameAberto.pacientes.nome}` : ''
          }`}
          onFechar={() => setExameAberto(null)}
        />
      )}
    </div>
  );
}
