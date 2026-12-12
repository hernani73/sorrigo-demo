import { supabase } from '@/lib/supabase';

// Arquiva (ou reativa) o paciente pela rota do servidor. O prontuário, os exames e
// as fotos continuam guardados: o paciente só sai das listas e da agenda.
// Lança um Error com mensagem pronta para mostrar ao usuário.
export async function arquivarPacienteNoServidor(
  pacienteId: string,
  arquivar: boolean,
  motivo?: string
): Promise<void> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error('Sessão expirada. Entre novamente.');

  const res = await fetch(`/api/pacientes/${pacienteId}`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ arquivar, motivo: motivo ?? null }),
  });
  const corpo = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      corpo.error ?? (arquivar ? 'Não foi possível arquivar o paciente.' : 'Não foi possível reativar o paciente.')
    );
  }
}

// Exclusão definitiva (opção ao arquivamento). O servidor só apaga se vier a confirmação
// dupla: "entendi que não dá para desfazer" marcado e o nome do paciente digitado.
export async function excluirPacienteNoServidor(pacienteId: string, confirmacao: string): Promise<void> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error('Sessão expirada. Entre novamente.');

  const res = await fetch(`/api/pacientes/${pacienteId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ confirmacao, entendiNaoDesfaz: true }),
  });
  const corpo = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(corpo.error ?? 'Não foi possível excluir o paciente.');
}
