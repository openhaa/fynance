import test from 'node:test'; import assert from 'node:assert/strict';
import { cartoesDe, comprasDaFatura, diaDoBanco, doBanco, fatias, faturaDe, faturasAtuais, noMesDaFatura, origemDe, parcelasFuturas, periodoDaFatura, porMeio, proximasFaturas } from '../js/faturas.js';
import { arquivoTag } from '../js/icones-tag.js'; import { CATEGORIAS, categoriasGanhos } from '../js/categorias.js'; import { access } from 'node:fs/promises';
const HOJE = '2026-03-10', AZUL = { pessoa: 'Bia', instituicao: 'Banco Azul', vencimento: 13, fechamento: 6 }, VERDE = { pessoa: 'Bia', instituicao: 'Banco Verde', vencimento: 5, fechamento: 28 }; let n = 0;
const f = (data, valor, local, x = {}) => ({ id: `f${++n}`, natureza: 'gasto', data, valor, local, descricao: local, categoria: 'Sem detalhe', detalhado: false, origem: 'fatura', pagador: 'Bia', instituicao: 'Banco Azul', ...x });

test('a compra entra na fatura certa', () => {
  assert.equal(faturaDe('2026-03-05', AZUL), '2026-03-13'); assert.equal(faturaDe('2026-03-06', AZUL), '2026-04-13'); assert.equal(faturaDe('2026-12-20', AZUL), '2027-01-13');
  // Fecha no fim do mês e vence no começo do outro.
  assert.equal(faturaDe('2026-02-27', VERDE), '2026-03-05'); assert.equal(faturaDe('2026-02-28', VERDE), '2026-04-05');
  assert.equal(faturaDe('2026-01-31', { vencimento: 31, fechamento: 24 }), '2026-02-28');
  assert.equal(faturaDe('2026-03-02', { vencimento: 10 }), '2026-03-10'); assert.equal(faturaDe('2026-03-03', { vencimento: 10 }), '2026-04-10'); assert.equal(faturaDe('2026-02-27', { vencimento: 5 }), '2026-03-05');
});
test('o período da fatura combina com a data de cada compra', () => {
  assert.deepEqual(periodoDaFatura('2026-04-13', AZUL), { de: '2026-03-06', ate: '2026-04-05', fecha: '2026-04-06' });
  for (const c of [AZUL, VERDE, { vencimento: 31 }, { vencimento: 3 }]) for (let d = Date.parse('2026-01-01'); d < Date.parse('2027-01-05'); d += 864e5) { const x = new Date(d).toISOString().slice(0, 10), p = periodoDaFatura(faturaDe(x, c), c); assert.ok(p.de <= x && x <= p.ate, `${x} ${JSON.stringify(c)} ${JSON.stringify(p)}`); }
});
test('forma de pagamento e compra dividida', () => {
  assert.equal(origemDe({ pagamento: 'Crédito + Vale' }), 'fatura'); assert.equal(origemDe({ pagamento: 'Pix' }), 'extrato'); assert.equal(origemDe({ pagamento: 'Vale' }), null); assert.equal(origemDe({ origem: 'extrato', pagamento: 'Crédito' }), 'extrato');
  const m = { natureza: 'gasto', valor: 100, partes: [{ forma: 'Crédito', instituicao: 'Banco Azul', valor: 33.33 }, { forma: 'Pix', instituicao: 'Banco Verde', valor: 66.67 }] };
  assert.deepEqual(fatias(m).map((x) => [x.valor, x.origem]), [[33.33, 'fatura'], [66.67, 'extrato']]); const r = porMeio([m, f('2026-03-01', 10, 'Loja')]);
  assert.deepEqual([r.fatura, r.extrato, r.sem], [43.33, 66.67, 0]); assert.deepEqual(r.bancos.map((b) => [b.nome, b.total]), [['Banco Verde', 66.67], ['Banco Azul', 43.33]]); assert.equal(doBanco([m], 'Banco Verde')[0].valor, 66.67);
});
test('mês da fatura só muda a data, nunca o valor', () => {
  const movs = [f('2026-02-20', 50, 'A'), f('2026-03-07', 30, 'B'), f('2026-03-01', 5, 'Pix', { origem: 'extrato' }), f('2026-03-08', 9, 'C', { instituicao: 'Outro' }), f('2026-03-01', 70, 'Ganho', { natureza: 'ganho' })], r = noMesDaFatura(movs, [AZUL], HOJE);
  // A fatura de março ainda vai vencer no dia 13, mas já conta em março.
  assert.deepEqual(r.map((m) => m.data), [HOJE, '2026-04-13', '2026-03-01', '2026-03-08', '2026-03-01']); assert.equal(r[0].comprada, '2026-02-20'); assert.deepEqual(r.map((m) => m.valor), movs.map((m) => m.valor)); assert.equal(movs[0].data, '2026-02-20');
});
test('cartões vêm das compras no crédito e do cadastro', () => {
  const cs = cartoesDe([AZUL, { pessoa: 'Caio', instituicao: 'Banco Verde' }], [f('2026-03-01', 5, 'x', { instituicao: 'Banco Verde', pagador: null }), f('2026-03-01', 5, 'x', { instituicao: 'Roxo', origem: 'extrato' }), f('2024-03-01', 5, 'x', { instituicao: 'Antigo' })], HOJE);
  assert.deepEqual(cs.map((c) => [c.pessoa, c.instituicao]), [['Bia', 'Banco Azul'], ['Caio', 'Banco Verde']]); assert.equal(diaDoBanco([{ vence: '2026-03-13' }, { vence: '2026-02-13' }, { vence: '2025-12-15' }]), 13); assert.equal(diaDoBanco([]), null);
});
test('parcelas que ainda vêm, sem repetir nem ressuscitar compra antiga', () => {
  const movs = [f('2026-02-04', 40, 'Loja - Parcela 1/4'), f('2026-02-06', 40, 'Loja - Parcela 2/4'), f('2026-03-06', 40, 'Loja - Parcela 3/4'), f('2026-03-06', 15, 'Fim - Parcela 2/2'), f('2025-11-06', 99, 'Velha - Parcela 2/9'),
    f('2026-03-08', 25, 'Sapato - Parcela 1/3'), f('2026-04-08', 25, 'Sapataria', { detalhado: true, descricao: 'Sapato', parcela: '2/3' }), f('2026-05-08', 25, 'Sapataria', { detalhado: true, descricao: 'Sapato', parcela: '3/3' })];
  const fut = parcelasFuturas(movs, [AZUL], HOJE), prox = proximasFaturas(fut, HOJE);
  assert.deepEqual(prox.map((p) => [p.mes, p.total, p.itens.map((i) => i.parcela)]), [['2026-05', 65, ['4/4', '2/3']], ['2026-06', 25, ['3/3']]]);
});
test('fatura aberta, fechada e total informado pelo banco', () => {
  const movs = [f('2026-02-10', 100, 'A'), f('2026-03-05', 20, 'B'), f('2026-03-07', 30, 'C')], um = (banco) => faturasAtuais([AZUL], movs, [], HOJE, () => banco)[0];
  assert.deepEqual([um([]).situacao, um([]).vence, um([]).total, um([]).aberta.total], ['fechada', '2026-03-13', 120, 30]);
  assert.deepEqual([um([{ vence: '2026-03-16', total: 133 }]).total, um([{ vence: '2026-03-16', total: 133 }]).vence], [133, '2026-03-16']); assert.equal(um([{ vence: '2026-03-13', total: 13300 }]).total, 120);
  const [x] = faturasAtuais([AZUL], movs, [], '2026-03-20'); assert.deepEqual([x.situacao, x.vence, x.total, x.fecha], ['aberta', '2026-04-13', 30, '2026-04-06']); assert.equal(faturasAtuais([{ ...AZUL, vencimento: null }], movs, [], HOJE)[0].total, 50);
});
test('fatura anterior, para comparar', () => {
  const movs = [f('2026-01-10', 80, 'A'), f('2026-02-10', 100, 'B'), f('2026-03-07', 30, 'C')], de = (hoje, banco = []) => faturasAtuais([AZUL], movs, [], hoje, () => banco)[0].anterior;
  assert.equal(de(HOJE), 80); assert.equal(de('2026-03-20'), 100); assert.equal(de('2026-03-20', [{ vence: '2026-03-13', total: 104 }]), 104); assert.equal(de('2026-03-20', [{ vence: '2026-03-13', total: 10400 }]), 100); assert.equal(de('2026-02-20'), 80); assert.equal(de('2026-02-10'), null);
});
test('as compras mostradas somam o total da fatura', () => {
  const movs = [f('2026-02-10', 100, 'A'), f('2026-03-05', 20, 'B'), f('2026-03-07', 30, 'C')], [x] = faturasAtuais([AZUL], movs, [], HOJE), l = comprasDaFatura(x, [AZUL], movs, []);
  assert.deepEqual(l.map((y) => y.valor), [20, 100]); assert.equal(l.reduce((s, y) => s + y.valor, 0), x.total);
  assert.deepEqual(comprasDaFatura({ ...x, instituicao: 'Outro' }, [AZUL], movs, []), []);
  const vem = [{ nome: 'D', parcela: '2/3', valor: 7, mes: '2026-03', cartao: AZUL, detalhada: false }], [y] = faturasAtuais([AZUL], movs, vem, HOJE), m = comprasDaFatura(y, [AZUL], movs, vem); assert.equal(m.at(-1).prevista, true); assert.equal(m.reduce((s, z) => s + z.valor, 0), y.total);
});
test('toda tag principal tem ícone, e o arquivo existe', async () => {
  for (const t of [...Object.keys(CATEGORIAS), ...categoriasGanhos([]), 'Sem detalhe']) assert.notEqual(arquivoTag(t), 'etiqueta', t);
  for (const t of [...Object.keys(CATEGORIAS), ...Object.values(CATEGORIAS).flat(), ...categoriasGanhos([]), 'Sem detalhe', 'Inventada']) await access(new URL(`../assets/tags/${arquivoTag(t)}.webp`, import.meta.url));
  assert.equal(arquivoTag('Inventada'), 'etiqueta'); assert.equal(arquivoTag('Ração'), 'pets');
});
