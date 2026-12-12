-- CEP do paciente (preenche o endereço automaticamente e entra no contrato/TCLE).
ALTER TABLE public.pacientes ADD COLUMN IF NOT EXISTS cep text;
