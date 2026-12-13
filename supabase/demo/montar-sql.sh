#!/usr/bin/env bash
# Junta tudo o que um projeto NOVO do Supabase precisa para a demonstração em um
# único arquivo (setup-demo.sql), para colar de uma vez no SQL Editor.
# A migration do webhook das fichas do site (20261120d) fica de fora: na demo não
# há site enviando fichas.
set -euo pipefail
cd "$(dirname "$0")"
M=../migrations
# Uma migration cita tabelas que só existem no banco real (importadas do Easy Dental):
# na demo, esse REVOKE é retirado.
# Também apaga cada regra/gatilho antes de criar, para rodar sobre uma base que já
# tenha parte das migrations.
conteudo() {
  sed '/^REVOKE ALL ON public\.fluxo_caixa/,/;/d' "$1" | perl -0pe '
    s/^([ 	]*)(CREATE POLICY ("[^"]+")\s+ON\s+([\w.]+))/$1DROP POLICY IF EXISTS $3 ON $4;
$1$2/mg;
    s/^([ 	]*)(CREATE TRIGGER (\w+)\s+(?:BEFORE|AFTER)[^;]*?\sON\s+([\w.]+))/$1DROP TRIGGER IF EXISTS $3 ON $4;
$1$2/mg;
  '
}
{
  echo "-- GERADO por supabase/demo/montar-sql.sh — não edite à mão."
  echo "-- Rode SÓ em um projeto novo do Supabase criado para a demonstração."
  for f in 00_base.sql \
           $M/20261120a_acesso_somente_equipe_papeis.sql \
           $M/20261120b_acesso_somente_equipe_regras.sql \
           $M/20261120c_fichas_do_site.sql \
           $M/20261121_vinculo_ficha_site.sql \
           $M/20261122_gestao_clinica.sql \
           $M/20261123_relatorios_caixa.sql \
           $M/20261124_detalhes_procedimentos.sql \
           $M/20261124b_crm_vendas.sql \
           $M/20261201_hardening_search_path.sql \
           $M/20261202_fase0_multi_tenant.sql \
           $M/20261202b_fase1_clinica_id.sql \
           $M/20261203_fase2_rls_por_clinica.sql \
           $M/20261203b_fase2b_storage.sql \
           $M/20261204_fase3_onboarding.sql \
           $M/20261205_fase5_gating_por_plano.sql \
           $M/20261206_aviso_trial_vencendo.sql \
           $M/20261207_tiss_preparo_convenios.sql \
           $M/20261207b_denticao_overrides.sql \
           $M/20261208_autorizacao_convenios.sql \
           $M/20261208_importacao_easydental_ajustes.sql \
           $M/20261209_boletos.sql \
           $M/20261210_boletos_segunda_via.sql \
           $M/20261211_boletos_email.sql \
           $M/20261212_guarda_prontuario.sql \
           $M/20261213_exclusao_definitiva_opcional.sql \
           $M/20261214_assinatura_digital.sql \
           $M/20261215_memed.sql \
           $M/20261216_memed_prescricoes.sql \
           $M/20261217_profissional_sexo.sql \
           $M/20261218_retornos.sql \
           $M/20261219_protese.sql \
           $M/20261220_admin_desenvolvedor.sql \
           $M/20261221_unidades.sql \
           $M/20261222_lgpd_termos_aviso_privacidade.sql \
           $M/20261223_cpf_unico_por_clinica.sql \
           $M/20261224_dados_contrato_documentos.sql \
           $M/20261225_cep_paciente.sql \
           $M/20261226_endereco_clinica.sql \
           $M/20261227_endereco_detalhado.sql \
           $M/20261228_limite_cadastro.sql \
           $M/20261229_protecao_de_dados.sql \
           $M/20261230_crm_automacao.sql \
           80_permissoes.sql \
           85_clinica_demo.sql \
           90_dados_demo.sql; do
    echo; echo "-- ===== $(basename "$f") ====="; conteudo "$f"
  done
} > setup-demo.sql
echo "setup-demo.sql gerado ($(wc -l < setup-demo.sql) linhas)"

# Para a demonstração que JÁ existe (antes das várias clínicas): só o que é novo.
{
  echo "-- GERADO por supabase/demo/montar-sql.sh — não edite à mão."
  echo "-- Rode UMA vez no SQL Editor do projeto Supabase da DEMONSTRAÇÃO já existente."
  for f in $M/202612*.sql 80_permissoes.sql 85_clinica_demo.sql 90_dados_demo.sql; do
    echo; echo "-- ===== $(basename "$f") ====="; conteudo "$f"
  done
} > atualizar-demo.sql
echo "atualizar-demo.sql gerado ($(wc -l < atualizar-demo.sql) linhas)"

# Para a demonstração atualizada até 11/12/2026: só as migrations de 12/12 em diante.
{
  echo "-- GERADO por supabase/demo/montar-sql.sh — não edite à mão."
  echo "-- Rode UMA vez no SQL Editor do projeto Supabase da DEMONSTRAÇÃO (atualização de 12/12/2026)."
  for f in $M/20261212_guarda_prontuario.sql $M/20261213_exclusao_definitiva_opcional.sql $M/20261214_assinatura_digital.sql $M/20261215_memed.sql $M/20261216_memed_prescricoes.sql $M/20261217_profissional_sexo.sql $M/20261218_retornos.sql $M/20261219_protese.sql $M/20261220_admin_desenvolvedor.sql $M/20261221_unidades.sql $M/20261222_lgpd_termos_aviso_privacidade.sql $M/20261223_cpf_unico_por_clinica.sql $M/20261224_dados_contrato_documentos.sql $M/20261225_cep_paciente.sql $M/20261226_endereco_clinica.sql $M/20261227_endereco_detalhado.sql $M/20261228_limite_cadastro.sql $M/20261229_protecao_de_dados.sql $M/20261230_crm_automacao.sql 80_permissoes.sql 85_clinica_demo.sql 90_dados_demo.sql; do
    echo; echo "-- ===== $(basename "$f") ====="; conteudo "$f"
  done
} > atualizar-demo-2026-12-12.sql
echo "atualizar-demo-2026-12-12.sql gerado ($(wc -l < atualizar-demo-2026-12-12.sql) linhas)"
