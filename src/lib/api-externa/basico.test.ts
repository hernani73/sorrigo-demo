import { describe, expect, it } from 'vitest';
import {
  agendamentoParaApi,
  assinaturaWebhook,
  clinicaPodeUsarApi,
  cpfMascarado,
  dentroDoExpediente,
  diaDaSemana,
  ErroValidacao,
  exigirCpf,
  exigirData,
  exigirDuracao,
  exigirHora,
  exigirTelefone,
  extrairChave,
  gerarChave,
  horariosLivres,
  mesmoTelefone,
  normalizarTelefone,
  padraoTelefone,
  pacienteParaApi,
  prefixoVisivel,
  resumoDaChave,
  urlWebhookValida,
} from './basico';

describe('chaves de API', () => {
  it('gera chaves únicas, com prefixo, e só o resumo vai para o banco', () => {
    const a = gerarChave();
    const b = gerarChave();
    expect(a).toMatch(/^sg_live_[A-Za-z0-9_-]{40}$/);
    expect(a).not.toBe(b);
    expect(resumoDaChave(a)).toMatch(/^[0-9a-f]{64}$/);
    expect(resumoDaChave(a)).not.toContain(a);
    expect(prefixoVisivel(a)).toBe(a.slice(0, 12));
  });

  it('lê a chave do Authorization: Bearer ou do X-API-Key', () => {
    const k = gerarChave();
    expect(extrairChave(new Headers({ authorization: `Bearer ${k}` }))).toBe(k);
    expect(extrairChave(new Headers({ 'x-api-key': k }))).toBe(k);
    expect(extrairChave(new Headers({ authorization: `bearer   ${k}` }))).toBe(k);
  });

  it('recusa formato errado (inclusive token de sessão do site)', () => {
    expect(extrairChave(new Headers())).toBeNull();
    expect(extrairChave(new Headers({ authorization: 'Bearer eyJhbGciOiJIUzI1NiJ9.x.y' }))).toBeNull();
    expect(extrairChave(new Headers({ authorization: 'Basic abc' }))).toBeNull();
    expect(extrairChave(new Headers({ 'x-api-key': 'sg_live_curta' }))).toBeNull();
  });
});

describe('plano', () => {
  const agora = new Date('2026-12-14T12:00:00Z');
  it('libera só Consultório e Sistema + site, com assinatura em dia', () => {
    expect(clinicaPodeUsarApi({ plano: 'consultorio', status: 'ativa', trial_ends_at: null }, agora)).toBe(true);
    expect(clinicaPodeUsarApi({ plano: 'sistema_site', status: 'atrasada', trial_ends_at: null }, agora)).toBe(true);
    expect(clinicaPodeUsarApi({ plano: 'essencial', status: 'ativa', trial_ends_at: null }, agora)).toBe(false);
    expect(clinicaPodeUsarApi({ plano: 'consultorio', status: 'suspensa', trial_ends_at: null }, agora)).toBe(false);
    expect(clinicaPodeUsarApi({ plano: 'consultorio', status: 'cancelada', trial_ends_at: null }, agora)).toBe(false);
  });
  it('no teste grátis, só dentro do prazo', () => {
    expect(clinicaPodeUsarApi({ plano: 'consultorio', status: 'trial', trial_ends_at: '2026-12-20T00:00:00Z' }, agora)).toBe(true);
    expect(clinicaPodeUsarApi({ plano: 'consultorio', status: 'trial', trial_ends_at: '2026-12-01T00:00:00Z' }, agora)).toBe(false);
  });
});

describe('validação', () => {
  it('datas e horas', () => {
    expect(exigirData('2027-01-15', 'date')).toBe('2027-01-15');
    expect(() => exigirData('15/01/2027', 'date')).toThrow(ErroValidacao);
    expect(() => exigirData('2027-02-30', 'date')).toThrow(/não é uma data/);
    expect(exigirHora('09:30', 'start_time')).toBe('09:30');
    expect(() => exigirHora('9:30', 'start_time')).toThrow(ErroValidacao);
    expect(() => exigirHora('24:00', 'start_time')).toThrow(ErroValidacao);
  });
  it('duração com padrão e limites', () => {
    expect(exigirDuracao(undefined)).toBe(30);
    expect(exigirDuracao('45')).toBe(45);
    expect(() => exigirDuracao(5)).toThrow(ErroValidacao);
    expect(() => exigirDuracao(30.5)).toThrow(ErroValidacao);
  });
  it('telefone aceita +55, máscara e espaços', () => {
    expect(normalizarTelefone('+55 (15) 99123-4567')).toBe('15991234567');
    expect(exigirTelefone('5515991234567')).toBe('15991234567');
    expect(exigirTelefone('(15) 3232-4455')).toBe('1532324455');
    expect(() => exigirTelefone('99123-4567')).toThrow(/DDD/);
  });
  it('CPF com dígitos verificadores', () => {
    expect(exigirCpf('529.982.247-25')).toBe('52998224725');
    expect(() => exigirCpf('111.111.111-11')).toThrow(ErroValidacao);
  });
});

describe('busca por telefone', () => {
  it('acha o gravado com máscara e o celular antigo sem o 9', () => {
    expect(mesmoTelefone('(15) 99123-4567', '15991234567')).toBe(true);
    expect(mesmoTelefone('(15) 9123-4567', '15991234567')).toBe(true);
    expect(mesmoTelefone('(11) 99123-4567', '15991234567')).toBe(false);
    expect(mesmoTelefone(null, '15991234567')).toBe(false);
  });
  it('monta o padrão do ILIKE com os 8 últimos dígitos', () => {
    expect(padraoTelefone('15991234567')).toBe('%9%1%2%3%4%5%6%7%');
  });
});

describe('respostas sem dados demais', () => {
  it('paciente: CPF mascarado e telefone só com dígitos', () => {
    const r = pacienteParaApi({ id: 'p1', nome: 'Ana', cpf: '529.982.247-25', telefone: '(15) 99123-4567', email: null, data_nascimento: null, arquivado_em: null });
    expect(r).toEqual({ id: 'p1', name: 'Ana', phone: '15991234567', email: null, birth_date: null, cpf_masked: '***.982.***-25', archived: false });
    expect(JSON.stringify(r)).not.toContain('52998224725');
    expect(cpfMascarado(null)).toBeNull();
  });
  it('agendamento: status em inglês e id do profissional pelo nome', () => {
    const r = agendamentoParaApi(
      { id: 'a1', paciente_id: 'p1', paciente_nome: 'Ana', prestador: 'Dr. Carlos', data: '2027-01-15', hora_inicio: '09:30:00', duracao_min: 60, status: 'DESMARCADO', procedimento: 'Canal', unidade: 'Centro', observacoes: null, remarcado_de: null },
      new Map([['Dr. Carlos', 'prof-1']])
    );
    expect(r).toMatchObject({ professional_id: 'prof-1', start_time: '09:30', duration_minutes: 60, status: 'canceled' });
  });
});

describe('horários livres', () => {
  const manha = [{ inicio: '08:00', fim: '12:00' }];

  it('tira os ocupados, respeitando a duração', () => {
    const livres = horariosLivres({ expediente: manha, ocupados: [{ hora_inicio: '09:00:00', duracao_min: 60 }], duracao: 30 });
    expect(livres).toEqual(['08:00', '08:30', '10:00', '10:30', '11:00', '11:30']);
  });

  it('consulta longa só onde cabe inteira', () => {
    const livres = horariosLivres({ expediente: manha, ocupados: [{ hora_inicio: '10:00', duracao_min: 30 }], duracao: 90 });
    expect(livres).toEqual(['08:00', '08:30', '10:30']);
  });

  it('respeita o intervalo de almoço e o horário passado', () => {
    const livres = horariosLivres({
      expediente: [{ inicio: '08:00', fim: '10:00' }, { inicio: '13:00', fim: '14:00' }],
      ocupados: [],
      duracao: 60,
      aPartirDe: '08:15',
    });
    expect(livres).toEqual(['08:30', '09:00', '13:00']);
  });

  it('consulta com duração quebrada ocupa até o fim', () => {
    const livres = horariosLivres({ expediente: manha, ocupados: [{ hora_inicio: '08:00', duracao_min: 45 }], duracao: 30 });
    expect(livres[0]).toBe('09:00');
  });

  it('dentro do expediente e dia da semana', () => {
    expect(dentroDoExpediente(manha, '11:30', 30)).toBe(true);
    expect(dentroDoExpediente(manha, '11:30', 60)).toBe(false);
    expect(dentroDoExpediente(manha, '07:30', 30)).toBe(false);
    expect(diaDaSemana('2026-12-14')).toBe(1); // segunda
    expect(diaDaSemana('2026-12-13')).toBe(0); // domingo
  });
});

describe('webhooks', () => {
  it('assinatura HMAC-SHA256 de "<timestamp>.<corpo>"', () => {
    // Valor conferido com: printf '1700000000.{"a":1}' | openssl dgst -sha256 -hmac whsec_teste
    expect(assinaturaWebhook('whsec_teste', '1700000000', '{"a":1}')).toBe('sha256=9331ca93856adeb864738a2e8bab0271c8c0c56b94b3510f128d2220bd79713b');
    expect(assinaturaWebhook('whsec_teste', '1700000000', '{"a":1}')).not.toBe(assinaturaWebhook('outro', '1700000000', '{"a":1}'));
  });
  it('só aceita URL https pública', () => {
    expect(urlWebhookValida('https://n8n.minhaclinica.com.br/webhook/abc')).toBe(true);
    expect(urlWebhookValida('http://exemplo.com/x')).toBe(false);
    expect(urlWebhookValida('https://localhost/x')).toBe(false);
    expect(urlWebhookValida('https://192.168.0.10/x')).toBe(false);
    expect(urlWebhookValida('https://10.0.0.1/x')).toBe(false);
    expect(urlWebhookValida('https://user:senha@exemplo.com/x')).toBe(false);
    expect(urlWebhookValida('não é url')).toBe(false);
  });
});
