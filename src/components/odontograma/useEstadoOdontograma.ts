'use client';

// Estado de tela do odontograma, separado em três grupos: menus, seleção no mapa e formulário.
import { useCallback, useState } from 'react';
import type { MenuProcedimentoAberto } from '@/components/prontuario/MenuAcoesProcedimento';
import type { MenuDenteAberto } from '@/components/odontograma/MenuContextoDente';
import type { StatusClinico } from '@/lib/odontograma/regras';

export const PROCEDIMENTO_INICIAL = 'Restauração em Resina Fotopolimerizável (1 Face)';

/** Menus de contexto abertos (clique no procedimento / no dente). */
export function useMenusOdontograma() {
  const [menuProcedimento, setMenuProcedimento] = useState<MenuProcedimentoAberto | null>(null);
  const fecharMenuProcedimento = useCallback(() => setMenuProcedimento(null), []);
  const [menuDente, setMenuDente] = useState<MenuDenteAberto | null>(null);
  const fecharMenuDente = useCallback(() => setMenuDente(null), []);
  return { menuProcedimento, setMenuProcedimento, fecharMenuProcedimento, menuDente, setMenuDente, fecharMenuDente };
}

/** Dentes e faces marcados no mapa. */
export function useSelecaoDentes() {
  const [dentesSelecionados, setDentesSelecionados] = useState<number[]>([]);
  const [facesSelecionadas, setFacesSelecionadas] = useState<string[]>([]);
  return { dentesSelecionados, setDentesSelecionados, facesSelecionadas, setFacesSelecionadas };
}

/** Campos do formulário de lançamento de procedimento. */
export function useFormularioProcedimento() {
  // Formulário aberto sem dente selecionado, para lançar na boca toda.
  const [formBocaToda, setFormBocaToda] = useState(false);
  const [procedimento, setProcedimento] = useState<string>(PROCEDIMENTO_INICIAL);
  const [buscaProc, setBuscaProc] = useState('');
  // Filtro/select de texto ficam ocultos por padrão: os ícones já cobrem a escolha.
  const [buscaTextoAberta, setBuscaTextoAberta] = useState(false);
  // Nome digitado em "+ Outro procedimento personalizado..." (procedimento === 'CUSTOM').
  const [nomePersonalizado, setNomePersonalizado] = useState('');
  const [status, setStatus] = useState<StatusClinico>('PLANEJADO');
  const [profissionalId, setProfissionalId] = useState('');
  const [valor, setValor] = useState('');
  const [salvando, setSalvando] = useState(false);
  return {
    formBocaToda, setFormBocaToda, procedimento, setProcedimento, buscaProc, setBuscaProc,
    buscaTextoAberta, setBuscaTextoAberta, nomePersonalizado, setNomePersonalizado,
    status, setStatus, profissionalId, setProfissionalId, valor, setValor, salvando, setSalvando,
  };
}
