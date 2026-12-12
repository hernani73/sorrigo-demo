import { describe, expect, it } from 'vitest';
import {
  ambienteMemed, corpoCadastroPrescritor, dadosSetPaciente, faltasDoPrescritor, memedConfigurada, separarCro, URL_MEMED,
} from './memed';

const dentista = {
  id: 'abc',
  nome: 'Dr. Hernani',
  nome_completo: 'Hernani Godinho de Souza',
  cpf: '123.456.789-09',
  data_nascimento: '1973-04-09',
  email: 'h@x.com',
  telefone: '(11) 98765-4321',
  cro: 'SP-12345',
};

describe('memed', () => {
  it('separa o CRO em vários formatos', () => {
    expect(separarCro('SP-12345')).toEqual({ numero: '12345', uf: 'SP' });
    expect(separarCro('12345/rj')).toEqual({ numero: '12345', uf: 'RJ' });
    expect(separarCro('CRO-MG 998')).toEqual({ numero: '998', uf: 'MG' });
    expect(separarCro('12345', 'sp')).toEqual({ numero: '12345', uf: 'SP' });
    expect(separarCro('', null)).toEqual({ numero: '', uf: '' });
  });

  it('lista o que falta no cadastro do dentista', () => {
    expect(faltasDoPrescritor(dentista)).toEqual([]);
    expect(faltasDoPrescritor({ id: 'x', nome: 'Dr. A' })).toEqual([
      'nome completo (nome e sobrenome)', 'CPF', 'data de nascimento', 'e-mail', 'CRO com a UF (ex.: SP-12345)',
    ]);
  });

  it('monta o corpo do cadastro no formato da Memed', () => {
    const a = corpoCadastroPrescritor(dentista).data.attributes;
    expect(a).toMatchObject({
      external_id: 'abc', nome: 'Hernani', sobrenome: 'Godinho de Souza', cpf: '12345678909',
      data_nascimento: '09/04/1973', telefone: '11987654321',
      board: { board_code: 'CRO', board_number: '12345', board_state: 'SP' },
    });
    expect(a).not.toHaveProperty('cidade');
  });

  it('monta o setPaciente com os campos obrigatórios e opcionais válidos', () => {
    expect(dadosSetPaciente({ id: 'p1', nome: 'Maria', cpf: '390.533.447-05', telefone: '(11) 98765-4321', data_nascimento: '1985-05-15' }, 'Feminino'))
      .toEqual({ idExterno: 'p1', nome: 'Maria', sexo: 'Feminino', cpf: '39053344705', data_nascimento: '15/05/1985', telefone: '11987654321' });
    expect(dadosSetPaciente({ id: 'p2', nome: 'João', cpf: '123' }, 'Masculino'))
      .toEqual({ idExterno: 'p2', nome: 'João', sexo: 'Masculino' });
  });

  it('só considera configurada com as duas chaves preenchidas', () => {
    const env = (e: Record<string, string>) => e as unknown as NodeJS.ProcessEnv;
    expect(memedConfigurada(env({}))).toBe(false);
    expect(memedConfigurada(env({ MEMED_API_KEY: 'a' }))).toBe(false);
    expect(memedConfigurada(env({ MEMED_API_KEY: 'a', MEMED_SECRET_KEY: '  ' }))).toBe(false);
    expect(memedConfigurada(env({ MEMED_API_KEY: 'a', MEMED_SECRET_KEY: 'b' }))).toBe(true);
  });

  it('usa homologação, a não ser que peçam produção', () => {
    expect(ambienteMemed({} as NodeJS.ProcessEnv)).toBe('homologacao');
    expect(ambienteMemed({ MEMED_AMBIENTE: 'producao' } as unknown as NodeJS.ProcessEnv)).toBe('producao');
    expect(URL_MEMED.homologacao.script).toContain('plataforma.sinapse-prescricao');
  });
});

import { dadosSetAdditionalData, dadosSetWorkplace } from './memed';

describe('dados do receituário (dentista e clínica)', () => {
  it('monta o local de trabalho com o nome da clínica', () => {
    expect(dadosSetWorkplace({ clinicaNome: ' Clínica X ', cidade: 'Bauru', uf: 'sp', telefone: '(14) 99999-0000' })).toEqual({
      local_name: 'Clínica X', city: 'Bauru', state: 'SP', phone: '14999990000',
    });
    expect(dadosSetWorkplace({})).toEqual({});
  });
  it('monta o cabeçalho com dentista, CRO e clínica', () => {
    expect(dadosSetAdditionalData({ nome: 'Ana', nome_completo: 'Ana Souza', cro: 'SP-123' }, 'Clínica X')).toEqual({
      header: [{ Profissional: 'Ana Souza (CRO: SP-123)' }, { Clínica: 'Clínica X' }],
    });
  });
});
