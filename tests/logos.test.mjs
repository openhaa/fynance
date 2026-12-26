import test from 'node:test'; import assert from 'node:assert/strict'; import { existsSync } from 'node:fs';
import { arquivoLogo } from '../js/logos.js'; import { BANCOS } from '../js/regras.js';

test('toda instituição sugerida tem logo, menos Dinheiro', () => {
  for (const b of [...BANCOS, 'Uber Conta', 'Dryver']) {
    const a = arquivoLogo(b); if (b === 'Dinheiro') { assert.equal(a, null); continue; }
    assert.ok(a && existsSync(new URL(`../assets/logos/${a}.webp`, import.meta.url)), b);
  }
});
test('reconhece variações e não confunde nomes parecidos', () => {
  assert.equal(arquivoLogo('ITAU Uniclass'), 'itau'); assert.equal(arquivoLogo('Inter'), 'inter'); assert.equal(arquivoLogo('Caixa Econômica Federal'), 'caixa');
  for (const n of ['Banco Internacional', 'Panamericano', 'Banco X', '', null]) assert.equal(arquivoLogo(n), null);
});
