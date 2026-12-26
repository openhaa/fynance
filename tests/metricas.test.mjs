import test from 'node:test'; import a from 'node:assert/strict';
import { intervalo, vizinho, compras, metricas, historico, nomeLocal, catalogo, apelidos, multasEImpostos } from '../js/metricas.js';
const g = (data, local, descricao, valor_total, x = {}) => ({ data, local, descricao, valor_total, quantidade: 1, medida: 'UN', tipo_custo: 'Variável', categoria: 'Alimentação', ...x });

test('intervalos', () => {
  a.deepEqual(intervalo('semana', '2026-12-24'), ['2026-12-21', '2026-12-27']);
  a.deepEqual(intervalo('semana', '2026-12-27'), ['2026-12-21', '2026-12-27']);
  a.deepEqual(intervalo('mes', '2024-02-10'), ['2024-02-01', '2024-02-29']);
  a.equal(vizinho('mes', '2026-01-15', -1), '2025-12-31'); a.equal(vizinho('ano', '2026-05-05', 1), '2027-01-01');
});
test('parcelas viram uma compra com o preço cheio', () => {
  const p = (d) => g(d, 'Loja', 'Monitor', 100, { medida: 'PARCELA' });
  const c = compras([p('2026-01-10'), p('2026-02-10'), p('2026-03-10'), p('2027-01-10')]);
  a.deepEqual(c.map((x) => [x.data, x.preco, x.parcelas]), [['2026-01-10', 300, 3], ['2027-01-10', 100, 1]]);
});
test('métricas do período ignoram contas e o futuro', () => {
  const c = compras([g('2026-01-05', 'Mercado A', 'Arroz', 20, { quantidade: 2 }), g('2026-01-12', 'mercado a', 'arroz ', 12), g('2026-01-12', 'Mercado A', 'Azeite', 40),
    g('2026-01-20', 'Banco', 'Seguro', 900, { tipo_custo: 'Fixo' }), g('2026-01-31', 'Mercado A', 'Vinho', 500), g('2025-12-30', 'Mercado A', 'Peru', 90)]);
  const movs = [{ natureza: 'gasto', detalhado: false, conferir: false, categoria: 'Sem detalhe', data: '2026-01-07', local: 'Padaria - 1/2', valor: 8 }];
  const o = { ini: '2026-01-01', fim: '2026-01-31', hoje: '2026-01-25' }, m = metricas(c, movs, o);
  a.equal(m.caros[0].descricao, 'Azeite'); a.deepEqual([m.comprados[0].nome, m.comprados[0].vezes, m.comprados[0].qtd, m.comprados[0].total], ['Arroz', 2, 3, 32]);
  a.deepEqual(m.locais.map((l) => [l.nome, l.vezes]), [['Mercado A', 2], ['Padaria', 1]]);
  a.equal(metricas(c, [], { ...o, contas: true }).caros[0].descricao, 'Seguro');
});
test('histórico separa menor, maior e mercados', () => {
  const c = compras([g('2026-01-05', 'A', 'Arroz', 20, { quantidade: 2 }), g('2026-02-05', 'B', 'Arroz', 15), g('2026-03-05', 'A', 'Arroz', 12), g('2030-01-01', 'A', 'Arroz', 1)]);
  const r = historico(c, 'arroz|un', '2026-12-24');
  a.deepEqual([r.menor.preco, r.maior.preco, r.ultimo.preco, r.pontos.length], [10, 15, 12, 3]);
  a.equal(r.mercados[0].nome, 'A'); a.equal(historico(c, 'nada', '2026-12-24'), null); a.equal(catalogo(c, '2026-12-24')[0].vezes, 3);
});
test('nome do local vindo do banco', () => {
  a.equal(nomeLocal('Transferência enviada pelo Pix - FULANO DE TAL - •••.123 - BANCO'), 'FULANO DE TAL');
  a.equal(nomeLocal('Antecipada - Loja X - 5/6'), 'Loja X'); a.equal(nomeLocal('Pagamento de boleto efetuado - ZEMA SA'), 'ZEMA SA'); a.equal(nomeLocal('Uber *Uber *Trip'), 'Uber'); a.equal(nomeLocal('Mercpago*Mercadolivre - 1/12'), 'Mercado Livre'); a.equal(nomeLocal('Mercpag*Mercadolivre'), 'Mercado Livre');
});
test('apelidos aprendidos com as compras ligadas', () => {
  const l = (local, descricao) => ({ local, transacoes: { descricao } });
  const n = apelidos([l('São Vicente', 'Sup Sao Vicente'), l('São Vicente', 'Sup Sao Vicente'), l('Outro', 'Sup Sao Vicente'), l('A', 'X'), l('B', 'X'), { local: 'C' }]);
  a.deepEqual(n, { 'sup sao vicente': 'São Vicente' });
  const movs = [{ natureza: 'gasto', detalhado: false, categoria: 'Sem detalhe', data: '2026-01-07', local: 'Sup Sao Vicente', valor: 8 }];
  a.equal(metricas([], movs, { ini: '2026-01-01', fim: '2026-01-31', hoje: '2026-02-01', nomes: n }).locais[0].nome, 'São Vicente');
});

test('multas por atraso, IPTU e multas de trânsito não se misturam', () => {
  const g = (data, descricao, categoria, subcategoria, valor_total, a_pagar = false) => ({ data, descricao, categoria, subcategoria, valor_total, a_pagar });
  const r = multasEImpostos([g('2026-02-01', 'Multa por atraso', 'Juros e tarifas', 'Multa por atraso', 150), g('2026-03-01', 'Multa Atraso', 'Juros e tarifas', 'Juros e multas', 5.5), g('2026-03-01', 'Juros de Mora', 'Juros e tarifas', 'Juros e multas', 9), g('2026-04-01', 'Multa por atraso', 'Juros e tarifas', 'Multa por atraso', 20, true), g('2026-02-01', 'IPTU', 'Moradia', 'IPTU', 100), g('2025-02-01', 'IPTU', 'Moradia', 'IPTU', 95), g('2026-02-01', 'Multa: pedágio', 'Transporte', 'Multa', 40)], '2026-01-01', '2026-12-31', '2026-05-01');
  a.deepEqual(r.map((x) => [x.nome, x.total, x.pagos.length, x.aPagar]), [['Multas por atraso', 155.5, 2, 20], ['IPTU', 100, 1, 0], ['Multas de trânsito', 40, 1, 0]]);
});
