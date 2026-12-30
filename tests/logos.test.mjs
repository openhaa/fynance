import test from 'node:test'; import assert from 'node:assert/strict'; import { existsSync } from 'node:fs'; import { readFile } from 'node:fs/promises';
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
test('os aplicativos de códigos citados em Ajuda têm logo', async () => {
  const fonte = await readFile(new URL('../js/duas-etapas.js', import.meta.url), 'utf8'), nomes = [...fonte.match(/const APPS = (.*);/)[1].matchAll(/\['([a-z-]+)'/g)].map((m) => m[1]);
  assert.equal(nomes.length, 2); for (const n of nomes) assert.ok(existsSync(new URL(`../assets/logos/${n}.webp`, import.meta.url)), n);
});
