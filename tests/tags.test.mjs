import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
import { analisarTags, camposTags, comLigadas, comTags, limparTags, porTag, sugerirTags, tagsDe, temTodas, todasTags } from '../js/tags.js';
import { orcamento } from '../js/planejar.js'; import { calorMeses, painel } from '../js/painel.js'; import { multasEImpostos } from '../js/metricas.js';
const HOJE = '2026-03-31', g = (data, valor, tags, x = {}) => comTags({ natureza: 'gasto', data, valor, valor_total: valor, local: 'X', descricao: 'Y', detalhado: true, tags, ...x });

test('limpa sem mudar a ordem e a primeira é a principal', () => {
  assert.deepEqual(limparTags([' Casa ', 'casa', '', null, 'Café  da manhã', 'CAFE DA MANHA']), ['Casa', 'Café da manhã']);
  assert.deepEqual(camposTags(['Moradia', 'IPTU', 'Imposto']), { tags: ['Moradia', 'IPTU', 'Imposto'], categoria: 'Moradia', subcategoria: 'IPTU', etiqueta: null });
  assert.deepEqual(camposTags(['Salário'], true), { tags: ['Salário'], categoria: 'Salário' });
});
test('IPTU também é Imposto, e registro antigo ganha tags', () => {
  assert.deepEqual(tagsDe({ categoria: 'Moradia', subcategoria: 'IPTU' }), ['Moradia', 'IPTU', 'Imposto']); assert.deepEqual(comLigadas(['Imposto', 'INSS']), ['Imposto', 'INSS']);
  assert.deepEqual(tagsDe({ categoria: 'Lazer', etiqueta: 'Ano Novo', tags: [] }), ['Lazer', 'Ano Novo']); assert.deepEqual(tagsDe({ categoria: 'Sem detalhe', tags: [] }), ['Sem detalhe']);
  assert.ok(temTodas({ tags: ['Moradia', 'Imposto'] }, ['imposto', 'MORADIA'])); assert.ok(!temTodas({ tags: ['Moradia'] }, ['Moradia', 'Imposto']));
});
test('a lista de tags ligadas é a mesma no banco', () => {
  const sql = readFileSync(new URL('../banco/022-tags.sql', import.meta.url), 'utf8').match(/in \(('iptu'[^)]*)\)/)[1].split(', ').map((t) => t.slice(1, -1));
  for (const t of sql) assert.deepEqual(comLigadas([t]), [t, 'Imposto']); assert.equal(sql.length, 8);
});
const movs = [g('2026-03-02', 100, ['Moradia', 'IPTU', 'Imposto']), g('2026-03-05', 40, ['Imposto', 'INSS']), g('2026-03-06', 1000, ['Moradia']), g('2026-03-20', 60, ['Moradia', 'IPTU', 'Imposto'], { a_pagar: true }), g('2026-02-06', 7, ['Imposto']), g('2026-03-07', 30, ['Imposto'], { natureza: 'ganho' })];
test('impostos em geral somam o IPTU', () => {
  const a = analisarTags(movs, ['Imposto'], '2026-03-01', '2026-03-31', HOJE);
  assert.deepEqual([a.gastos, a.nGastos, a.ganhos, a.aPagar], [140, 2, 30, 60]); assert.deepEqual(a.juntoGastos.map((t) => [t.nome, t.total]), [['Moradia', 100], ['IPTU', 100], ['INSS', 40]]);
  assert.equal(analisarTags(movs, ['Imposto', 'Moradia'], '2026-03-01', '2026-03-31', HOJE).gastos, 100);
  assert.equal(porTag(movs.slice(0, 3))[0].total, 1100); assert.equal(multasEImpostos(movs.slice(0, 3), '2026-01-01', HOJE, HOJE)[1].total, 100);
});
test('painel: a principal soma o total e todas as tags se repetem', () => {
  const p = painel(movs, { de: '2026-03-01', ate: HOJE, antesDe: '2026-02-01', antesAte: '2026-02-28' }, HOJE);
  assert.equal(p.categorias.reduce((s, c) => s + c.total, 0), p.gastos); assert.deepEqual(p.tags.find((t) => t.nome === 'Imposto'), { nome: 'Imposto', total: 140, vezes: 2, antes: 7, compras: 2 });
  assert.deepEqual(calorMeses(movs, HOJE, 2, HOJE, 8, true).linhas.find((l) => l.nome === 'Imposto').valores, [7, 140]); assert.deepEqual(calorMeses(movs, HOJE, 2, HOJE).linhas.find((l) => l.nome === 'Imposto').valores, [7, 40]);
});
test('limite por tag: cada uma soma tudo, e o total conta uma vez', () => {
  const o = orcamento([{ categoria: 'Imposto', valor: 200 }, { categoria: 'Moradia', valor: 2000 }], movs, '2026-03', HOJE);
  assert.deepEqual(o.linhas.map((l) => l.gasto).sort((a, b) => a - b), [140, 1100]); assert.equal(o.total.gasto, 1140); assert.equal(o.fora, 0);
});
test('sugere o que costuma vir junto', () => {
  assert.deepEqual(sugerirTags(['IPTU'], movs).slice(0, 2).sort(), ['Imposto', 'Moradia']); assert.deepEqual(sugerirTags([], movs).slice(0, 2).sort(), ['Imposto', 'Moradia']); assert.ok(todasTags(movs).includes('Restaurante'));
});
