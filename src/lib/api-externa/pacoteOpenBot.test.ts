import { describe, expect, it } from 'vitest';
import { arquivosDoPacote, comandoClaudeCode, configuracaoMcp, crc32, mensagemInstalacao, montarZip, PASTA_SKILL } from './pacoteOpenBot';
import { skillOpenBot } from './skillOpenBot';

const BASE = 'https://www.sorrigo.com.br';
const CHAVE = 'sg_live_abcdefghijklmnopqrstuvwxyz0123456789ABCD';

describe('pacote do OpenBot', () => {
  it('crc32 bate com o valor conhecido', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  });

  it('leva a chave só no sorrigo.env e a URL certa', () => {
    const a = arquivosDoPacote(BASE, CHAVE, 'Clínica Sorriso');
    expect(Object.keys(a).sort()).toEqual(
      ['LEIA-ME.txt', 'sorrigo.env', ...['SKILL.md', 'scripts/sorrigo.ps1', 'scripts/sorrigo.sh'].map((f) => `${PASTA_SKILL}/${f}`)].sort()
    );
    expect(a['sorrigo.env']).toContain(`SORRIGO_API_KEY=${CHAVE}`);
    expect(a['sorrigo.env']).toContain(`SORRIGO_URL=${BASE}`);
    for (const [nome, texto] of Object.entries(a)) {
      if (nome !== 'sorrigo.env') expect(texto).not.toContain(CHAVE);
    }
    expect(a[`${PASTA_SKILL}/SKILL.md`]).toMatch(/^---\nname: /);
    expect(a['LEIA-ME.txt']).toContain('Clínica Sorriso');
  });

  it('monta um ZIP válido com os arquivos', () => {
    const zip = montarZip({ 'p/a.txt': 'olá', 'p/scripts/b.sh': '#!/bin/sh\n' });
    const dv = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
    expect(dv.getUint32(0, true)).toBe(0x04034b50);
    const fim = zip.byteLength - 22;
    expect(dv.getUint32(fim, true)).toBe(0x06054b50);
    expect(dv.getUint16(fim + 10, true)).toBe(2);
    expect(new TextDecoder().decode(zip)).toContain('p/scripts/b.sh');
  });

  it('comandos para técnicos já vêm com a chave', () => {
    expect(comandoClaudeCode(BASE, CHAVE)).toContain(`${BASE}/api/v1/mcp`);
    expect(comandoClaudeCode(BASE, CHAVE)).toContain(`Bearer ${CHAVE}`);
    const mcp = JSON.parse(configuracaoMcp(BASE, CHAVE));
    expect(mcp.mcpServers.sorrigo.headers.Authorization).toBe(`Bearer ${CHAVE}`);
  });

  it('a mensagem de instalação não leva a chave', () => {
    const m = mensagemInstalacao();
    expect(m).toContain(`${PASTA_SKILL}.zip`);
    expect(m).toContain('create_skill');
    expect(m).toContain('{"sourcePath": "sorrigo-agenda"}');
    expect(m).not.toContain('sg_live_');
  });
});

describe('skill do OpenBot', () => {
  it('versão genérica usa curl e a variável de ambiente', () => {
    const s = skillOpenBot(BASE);
    expect(s).toContain('curl');
    expect(s).toContain('$SORRIGO_API_KEY');
  });

  it('versão do pacote usa o script com campo=valor', () => {
    const s = skillOpenBot(BASE, { comScripts: true });
    expect(s).toContain('sorrigo POST "/patients" "name=Maria Souza" phone=15991234567');
    expect(s).not.toContain('curl -s');
  });
});
