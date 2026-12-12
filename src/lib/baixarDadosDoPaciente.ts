import { supabase } from '@/lib/supabase';

// Baixa a cópia dos dados do paciente (JSON) pela rota do servidor.
// Lança um Error com mensagem pronta para mostrar ao usuário.
export async function baixarDadosDoPaciente(pacienteId: string): Promise<void> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error('Sessão expirada. Entre novamente.');

  const res = await fetch(`/api/pacientes/${pacienteId}/exportar`, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) {
    const corpo = await res.json().catch(() => ({}));
    throw new Error(corpo.error ?? 'Não foi possível exportar os dados.');
  }
  const blob = await res.blob();
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `dados-paciente-${pacienteId}.json`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(link.href);
}
