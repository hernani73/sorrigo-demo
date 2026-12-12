'use client';

import { useState } from 'react';
import { supabase } from '@/lib/supabase';
import { clinicaAtualId } from '@/lib/clinica';
import { comprimirImagem } from '@/lib/comprimirImagem';
import { ImgPrivada } from '@/components/ArquivoPrivado';
import { useRecorteFoto } from '@/components/RecorteFoto';
import { avisar } from '@/lib/avisos';

interface FotoPacienteProps {
  pacienteId: string;
  fotoAtualUrl?: string | null;
  onFotoAtualizada: (novaUrl: string) => void;
}

export function FotoPacienteMobile({
  pacienteId,
  fotoAtualUrl,
  onFotoAtualizada,
}: FotoPacienteProps) {
  const [enviando, setEnviando] = useState(false);
  const { recortarAutomatico, modalRecorte } = useRecorteFoto();

  const handleCapturarFoto = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const foto = event.target.files?.item(0);
    event.target.value = '';
    if (!foto) return;
    const { arquivo: arquivoOriginal } = await recortarAutomatico(foto, 'ROSTO');

    try {
      setEnviando(true);

      let arquivoPronto: File;
      try {
        arquivoPronto = await comprimirImagem(arquivoOriginal);
      } catch {
        arquivoPronto = arquivoOriginal;
      }

      const clinicaId = await clinicaAtualId();
      if (!clinicaId) throw new Error('Clínica não encontrada');
      const caminhoArquivo = `${clinicaId}/${pacienteId}_${Date.now()}.jpg`;

      const { error: uploadError } = await supabase.storage
        .from('fotos_pacientes')
        .upload(caminhoArquivo, arquivoPronto, {
          contentType: 'image/jpeg',
          upsert: true,
        });

      if (uploadError) throw uploadError;

      const { data: urlData } = supabase.storage
        .from('fotos_pacientes')
        .getPublicUrl(caminhoArquivo);

      const novaUrl = urlData.publicUrl;

      const { error: dbError } = await supabase
        .from('pacientes')
        .update({ foto_url: novaUrl })
        .eq('id', pacienteId);

      if (dbError) throw dbError;

      if (fotoAtualUrl && fotoAtualUrl.includes('/fotos_pacientes/')) {
        const nomeAntigo = fotoAtualUrl.split('/fotos_pacientes/').pop();
        if (nomeAntigo) {
          await supabase.storage.from('fotos_pacientes').remove([nomeAntigo]);
        }
      }

      onFotoAtualizada(novaUrl);
      avisar.sucesso('Foto atualizada no prontuário!');
    } catch (erro: unknown) {
      const mensagem = erro instanceof Error ? erro.message : 'Erro desconhecido';
      console.error('Erro ao salvar foto:', erro);
      avisar.erro('Erro ao salvar a foto: ' + mensagem);
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className="flex flex-col items-center gap-3 p-4 border border-slate-200 rounded-lg bg-white shadow-sm">
      {modalRecorte}
      <div className="w-28 h-28 rounded-full overflow-hidden bg-slate-100 border-2 border-marca-700 flex items-center justify-center">
        {fotoAtualUrl ? (
           
          <ImgPrivada
            src={fotoAtualUrl}
            alt="Rosto do Paciente"
            className="w-full h-full object-cover"
          />
        ) : (
          <span className="text-slate-400 text-xs text-center px-2">Sem foto</span>
        )}
      </div>

      <label className="cursor-pointer bg-marca-700 hover:bg-marca-800 text-white text-sm font-medium py-2.5 px-4 rounded-md transition flex items-center gap-2">
        <span>📷</span>
        <span>{enviando ? 'Salvando foto...' : 'Tirar Foto do Rosto'}</span>
        <input
          type="file"
          accept="image/*"
          capture="environment"
          onChange={handleCapturarFoto}
          disabled={enviando}
          className="hidden"
        />
      </label>
    </div>
  );
}
