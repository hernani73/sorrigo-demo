import { useEffect, useState } from 'react';
import { tokenSessao } from '@/lib/gestao';

export interface EnderecoClinica {
  cep: string;
  endereco: string;
  numero: string;
  complemento: string;
  bairro: string;
  cidade: string;
  uf: string;
  /** O usuário logado é administrador da clínica (pode alterar). */
  admin: boolean;
}

/** Endereço cadastrado da clínica (null enquanto carrega ou se não houver sessão). */
export function useEnderecoClinica(): EnderecoClinica | null {
  const [dados, setDados] = useState<EnderecoClinica | null>(null);
  useEffect(() => {
    let ativo = true;
    (async () => {
      const token = await tokenSessao();
      if (!token) return;
      const r = await fetch('/api/clinicas/endereco', { headers: { Authorization: `Bearer ${token}` } });
      if (r.ok && ativo) setDados(await r.json());
    })().catch((e) => console.error('endereço da clínica não carregado', e));
    return () => {
      ativo = false;
    };
  }, []);
  return dados;
}
