import test from 'node:test'; import assert from 'node:assert/strict';
import { avisos, pedemAtencao } from '../js/avisos.js'; import { situacaoDoBanco } from '../js/bancos.js'; import { ocultarValores, reais } from '../js/regras.js';
const HOJE = '2026-06-20', AGORA = Date.parse('2026-06-20T12:00:00Z'); let n = 0;
const g = (data, valor, categoria = 'Alimentação', x = {}) => ({ id: `a${++n}`, natureza: 'gasto', data, valor, local: 'Mercado', descricao: 'Compra', categoria, tags: [categoria], detalhado: true, ...x });
const banco = (data, valor, local) => g(data, valor, 'Sem detalhe', { tags: [], detalhado: false, local, descricao: local, instituicao: 'Banco Azul' });
const base = ['03', '04', '05'].flatMap((m) => [g(`2026-${m}-02`, 300), g(`2026-${m}-03`, 100, 'Transporte', { local: 'Posto' })]);
const ver = (movs, x = {}) => avisos({ movs, gastos: movs.filter((m) => m.detalhado).map((m) => ({ ...m, valor_total: m.valor })), hoje: HOJE, agora: AGORA, ...x }), ids = (r) => r.map((a) => a.id.split('|').slice(0, 2).join('|'));

test('cobrança repetida, menos pedágio e valores diferentes', () => {
  const r = ver([banco('2026-06-10', 50, 'LOJA UM'), banco('2026-06-10', 50, 'LOJA UM'), banco('2026-06-11', 20, 'Transação de NuTag'), banco('2026-06-11', 20, 'Transação de NuTag'), banco('2026-06-12', 9, 'BAR'), banco('2026-06-12', 8, 'BAR')]).filter((a) => a.id.startsWith('repetida'));
  assert.equal(r.length, 1); assert.match(r[0].texto, /2 vezes em 10\/06, no Banco Azul/); assert.deepEqual(r[0].ir, { aba: 'gastos', busca: 'LOJA UM', filtros: { de: '2026-06-10', ate: '2026-06-10' } });
  const ligado = (id) => ({ ...g('2026-06-10', 50), valor_total: 50, transacao_id: id, transacoes: { descricao: 'LOJA', valor: 50, data: '2026-06-10' } });
  assert.equal(avisos({ movs: [], gastos: [ligado('t1'), ligado('t2'), ligado('t1')], hoje: HOJE }).filter((a) => a.id.startsWith('repetida')).length, 1); assert.equal(avisos({ movs: [], gastos: [ligado('t1'), ligado('t1')], hoje: HOJE }).length, 0);
});
test('juros, mês acima da média e tag que disparou', () => {
  const r = ver([...base, g('2026-06-05', 700), g('2026-06-06', 12, 'Juros e tarifas')]), i = ids(r);
  assert.ok(i.includes('juros|2026-06') && i.includes('mes|2026-06') && i.includes('subiu|Alimentação') && i.includes('caiu|Transporte')); assert.equal(r[0].nivel, 'ruim'); assert.match(r.find((a) => a.id.startsWith('subiu')).texto, /700,00 neste mês, contra R\$\s300,00/);
  assert.ok(pedemAtencao(r).every((a) => ['ruim', 'atencao'].includes(a.nivel))); assert.ok(!ids(ver([...base, g('2026-06-05', 310), g('2026-06-05', 100, 'Transporte')])).some((x) => /^(mes|subiu|caiu)/.test(x)));
});
test('compras pequenas contam a nota inteira uma vez', () => {
  const itens = Array.from({ length: 12 }, () => g('2026-06-05', 10)), soltas = Array.from({ length: 10 }, (_, i) => g('2026-06-07', 10, 'Bebida', { local: `Bar ${i}` }));
  assert.ok(!ids(ver(itens)).includes('pequenas|2026-06')); assert.ok(ids(ver(soltas)).includes('pequenas|2026-06'));
});
test('contas, orçamento, recorrentes e parcelas', () => {
  const conta = (data, local) => ({ ...g(data, 80, 'Moradia', { local, a_pagar: true }), valor_total: 80 }), i = ids(avisos({ movs: [g('2026-06-02', 95)], gastos: [conta('2026-06-01', 'Luz'), conta('2026-06-22', 'Água')], orcamentos: [{ categoria: 'Alimentação', valor: 90 }], hoje: HOJE, recorrentes: [{ chave: 'x', nome: 'Filmes', tipo: 'assinatura', subiu: 40, valor: 50, porMes: 50 }], proximas: [{ mes: '2026-07', total: 60, itens: [{}] }] }));
  assert.deepEqual(i.map((x) => x.split('|')[0]).sort(), ['aumentou', 'limite', 'parcelas', 'vence', 'vencidas']);
});
test('banco desconectado', () => {
  const s = (x) => situacaoDoBanco({ instituicao: 'Banco Azul', ...x }, AGORA)?.tipo ?? null, dia = (d) => new Date(AGORA - d * 864e5).toISOString();
  assert.equal(s({}), null); assert.equal(s({ situacao: 'UPDATED', atualizado_em: dia(1), consentimento_ate: dia(-200) }), null); assert.equal(s({ situacao: 'UPDATING', atualizado_em: dia(1) }), null); assert.equal(s({ situacao: 'LOGIN_ERROR' }), 'reconectar'); assert.equal(s({ situacao: 'WAITING_USER_INPUT' }), 'reconectar'); assert.equal(s({ situacao: 'OUTDATED', atualizado_em: dia(1) }), 'atrasado');
  assert.equal(s({ situacao: 'UPDATED', atualizado_em: dia(5) }), 'parado'); assert.equal(s({ consentimento_ate: dia(1) }), 'vencida'); assert.equal(s({ consentimento_ate: dia(-3) }), 'vencendo'); assert.equal(s({ erro: 'O Pluggy não respondeu.' }), 'erro');
  assert.equal(avisos({ movs: [], gastos: [], hoje: HOJE, agora: AGORA, ligacoes: [{ id: 'l', ativa: true, instituicao: 'Banco Azul', situacao: 'LOGIN_ERROR' }] })[0].ir.aba, 'importar');
});
test('olho fechado esconde os valores', () => { ocultarValores(true); assert.equal(reais(12), 'R$ ••••'); ocultarValores(false); assert.match(reais(12), /12,00/); });
