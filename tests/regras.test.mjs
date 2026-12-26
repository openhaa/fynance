import test from 'node:test'; import a from 'node:assert/strict';
import { contasDe, parcelar, mesmasPartes, numero, lerNubank, classificar, lerPacote, resumo, porMes, resumoDividas, podeNegociar, canalDe } from '../js/regras.js';
test('números brasileiros', () => { a.equal(numero('R$ 1.234,56'), 1234.56); a.equal(numero('0,206'), 0.206); a.equal(numero('12.5'), 12.5); a.equal(numero('abc'), null); a.equal(numero(''), null); });
test('extrato Nubank', () => {
  const r = lerNubank('Data,Valor,Identificador,Descrição\n05/03/2020,-10.50,x1,"Compra, débito"\n05/03/2020,-900.00,x2,Pagamento da fatura - Cartão\n06/03/2020,300.00,x3,Transferência Recebida - Maria Exemplo - 1\n06/03/2020,-44.32,x4,Pagamento de boleto efetuado - Banco\n07/03/2020,44.32,x5,Pagamento de boleto devolvido - Banco\n', 'Maria Exemplo');
  a.deepEqual(r.map((x) => x.tipo), ['gasto', 'ignorar', 'ignorar', 'ignorar', 'ignorar']); a.equal(r[0].data, '2020-03-05'); a.equal(r[0].valor, 10.5); a.equal(r[0].descricao, 'Compra, débito');
});
test('fatura Nubank separa compras iguais', () => {
  const r = lerNubank('date,title,amount\n2026-01-02,Padaria,8.00\n2026-01-02,Padaria,8.00\n2026-01-03,Pagamento recebido,-500.00');
  a.equal(new Set(r.map((x) => x.id_externo)).size, 3); a.deepEqual(r.map((x) => x.tipo), ['gasto', 'gasto', 'ignorar']);
});
test('arquivo desconhecido é recusado', () => { a.throws(() => lerNubank('a,b\n1,2')); a.throws(() => lerPacote('{}')); });
test('ganho de terceiro conta', () => a.equal(classificar('Transferência Recebida - Empresa X', 100, 'Maria Exemplo')[0], 'ganho'));
test('empresa da pessoa é conta própria', () => {
  const t = 'Maria Exemplo; Exemplo Soluções em TI';
  for (const [d, v] of [['Transferência enviada pelo Pix - EXEMPLO SOLUCOES EM TI - 00.000.000/0001-00', -10], ['Pix recebido: Exemplo Solucoes em Ti', 10], ['Transferência Recebida - MARIA EXEMPLO', 10]]) a.deepEqual(classificar(d, v, t), ['ignorar', 'Entre contas próprias']);
  a.equal(classificar('Transferência Recebida - Empresa X', 100, t)[0], 'ganho'); a.equal(classificar('Transferência Recebida - Empresa X', 100, 'Maria Exemplo; ')[0], 'ganho');
  a.equal(classificar('Compra no débito - Exemplo Soluções em TI', -10, t)[0], 'gasto');
});
test('dívida renegociada e saldo anterior não contam de novo', () => {
  a.deepEqual(['Saldo em atraso', 'Valor pendente do mês anterior', 'Renegociação de pendências (27/Agosto) - 1/2', 'Efetivação de Acordo (11/Março) - 2/24', 'Resgate de empréstimo'].map((d) => classificar(d, -10)[0]), Array(5).fill('ignorar'));
  a.equal(classificar('Resgate de empréstimo', -10)[1], 'Pagamento de empréstimo'); a.equal(classificar('Juros de atraso', -10)[0], 'gasto');
});
test('futuro fica fora do gasto do mês', () => {
  const r = resumo([{ natureza: 'gasto', data: '2026-12-10', valor: 10, categoria: 'A', detalhado: true }, { natureza: 'gasto', data: '2026-12-30', valor: 5, categoria: 'A', detalhado: true }, { natureza: 'ganho', data: '2026-12-01', valor: 50 }], '2026-12', '2026-12-24');
  a.deepEqual([r.gastos, r.aPagar, r.ganhos], [10, 5, 50]);
});

test('fatura: estorno anula a compra e fatura parcelada não conta de novo', () => {
  const r = lerNubank('date,title,amount\n2026-01-02,Loja Azul,50.00\n2026-01-03,Loja Azul,30.00\n2026-01-05,"Estorno de ""Loja Azul""",-50.00\n2026-01-06,Parcelamento de Fatura - 1/3,100.00\n', '');
  a.deepEqual(r.map((x) => x.tipo), ['ignorar', 'gasto', 'ignorar', 'ignorar']);
  a.equal(r[0].motivo, 'Compra estornada');
});

test('extrato: fatura, Pix no crédito, estorno e nome com "?" não contam', () => {
  const r = lerNubank('Data,Valor,Identificador,Descrição\n01/02/2024,-100.00,a,Pagamento de fatura\n01/02/2024,50.00,b,Valor adicionado na conta por cartão de crédito - Valor adicionado para Pix no Crédito\n01/02/2024,-50.00,c,Transferência enviada pelo Pix - Loja\n02/02/2024,-22.00,d,Transferência enviada pelo Pix - Fulano\n02/02/2024,22.00,d,Estorno - Transferência enviada pelo Pix - Fulano\n03/02/2024,300.00,e,Transferência Recebida - MARIA JOS? EXEMPLO - 1\n04/02/2024,-7.00,f,Compra no débito - Padaria\n', 'Maria José Exemplo');
  a.deepEqual(r.map((x) => x.tipo), ['ignorar', 'ignorar', 'ignorar', 'ignorar', 'ignorar', 'ignorar', 'gasto']);
  a.equal(new Set(r.map((x) => x.id_externo)).size, 7);
});

test('candidatos: inclui compra inteira parecida e ordena pela diferença', async () => {
  const { candidatos } = await import('../js/regras.js');
  const g = (id, data, local, v, x = {}) => ({ id, data, local, descricao: id, valor_total: v, ...x });
  const r = candidatos({ data: '2021-07-06', valor: 100 }, [
    g('a', '2021-07-01', 'Consórcio', 96), g('b', '2021-07-05', 'Feira', 60), g('c', '2021-07-05', 'Feira', 40),
    g('d', '2021-07-06', 'Longe', 80), g('e', '2021-07-20', 'Tarde', 100), g('f', '2021-07-06', 'Ligado', 100, { transacao_id: 'x' })]);
  a.deepEqual(r.map((x) => x.ids), [['b', 'c'], ['a']]);
});

test('ganhos e gastos por mês, sem o que ainda vai vencer', () => {
  const m = (data, natureza, valor) => ({ data, natureza, valor });
  a.deepEqual(porMes([m('2026-01-05', 'gasto', '10.5'), m('2026-01-09', 'gasto', 2), m('2026-02-01', 'ganho', 100), m('2026-02-20', 'gasto', 9)], '2026-02-10'),
    { '2026-01': { ganhos: 0, gastos: 12.5 }, '2026-02': { ganhos: 100, gastos: 0 } });
});
test('parcelas: uma por mês, somando o total exato', async () => {
  const { parcelar } = await import('../js/regras.js');
  const itens = [3.99, 3.99, 6.49, 0.01, 10].map((v, i) => ({ id: i, data: '2026-01-31', local: 'A', valor_total: v, parcelas: 3 }));
  const l = parcelar([...itens, { id: 9, data: '2026-01-31', local: 'A', valor_total: 5, parcelas: 1 }]);
  a.equal(l.length, 16); a.deepEqual([...new Set(l.map((x) => x.data))], ['2026-01-31', '2026-02-28', '2026-03-31']);
  const soma = (f) => Math.round(l.filter((x) => x.parcela && f(x)).reduce((s, x) => s + x.valor_total, 0) * 100) / 100;
  for (const i of itens) a.equal(soma((x) => x.id === i.id), i.valor_total);
  a.deepEqual(['1/3', '2/3', '3/3'].map((p) => soma((x) => x.parcela === p)), [8.16, 8.16, 8.16]);
});

test('conta pendente não vira gasto quando vence e aparece agrupada', async () => {
  const { contasAPagar, prazo, resumo: r } = await import('../js/regras.js');
  const m = [{ data: '2026-01-05', natureza: 'gasto', valor: 10, a_pagar: true, categoria: 'X' }, { data: '2026-01-05', natureza: 'gasto', valor: 3, categoria: 'X', detalhado: true }];
  const s = r(m, '2026-01', '2026-01-20'); a.deepEqual([s.gastos, s.aPagar, porMes(m, '2026-01-20')['2026-01'].gastos], [3, 10, 3]);
  const g = (id, x) => ({ id, a_pagar: true, data: '2026-01-05', local: 'L', descricao: id, valor_total: 0.1, ...x });
  const { atrasos, diasDeAtraso } = await import('../js/regras.js'), at = atrasos([g('v', { data: '2026-01-10', valor_total: 5 }), g('f', { data: '2026-03-20' }), g('p', { a_pagar: false, data: '2026-02-20', vencimento: '2026-02-10', valor_total: 7 }), g('e', { a_pagar: false, data: '2026-02-10', vencimento: '2026-02-10' })], '2026-03-01');
  a.deepEqual([at.abertas.map((x) => x.dias), at.totalAberto, at.pagas.map((x) => x.dias), at.totalPago, at.media], [[50], 5, [10], 7, 10]);
  a.equal(atrasos([g('p', { a_pagar: false, data: '2026-02-20', vencimento: '2026-02-10' })], '2026-03-01', '2026-03-01', '2026-03-31').pagas.length, 0); a.equal(diasDeAtraso({ data: '2026-01-01' }), 0);
  const c = contasAPagar([g('a', { data: '2026-02-01' }), g('b', { fonte: 'nota', id_externo: 'k|1|X' }), g('c', { fonte: 'nota', id_externo: 'k|2|Y', valor_total: 0.2 }), g('d', { a_pagar: false })]);
  a.deepEqual(c.map((x) => [x.ids, x.total]), [[['b', 'c'], 0.3], [['a'], 0.1]]);
  a.deepEqual(['2026-01-01', '2026-01-02', '2026-01-03', '2026-01-05'].map((d) => prazo(d, '2026-01-02')), ['Venceu há 1 dia', 'Vence hoje', 'Vence amanhã', 'Vence em 3 dias']);
});
test('CNPJ, nome oficial e subcategorias da categoria', async () => {
  const { cnpjValido, bonito, lerEmpresa } = await import('../js/empresas.js'), { subcategorias, categorias } = await import('../js/categorias.js');
  a.equal(cnpjValido('11.222.333/0001-81'), '11222333000181'); a.equal(cnpjValido('11222333000182'), null); a.equal(cnpjValido('Mercado'), null);
  a.equal(bonito('PADARIA DO SOL LTDA - ME'), 'Padaria do Sol'); a.equal(bonito('JOAO DA SILVA 12345678909'), 'Joao da Silva', 'CPF não entra');
  a.equal(lerEmpresa('1', { razao_social: 'A LTDA', nome_fantasia: 'LOJA B' }).nome, 'Loja B'); a.equal(lerEmpresa('1', {}), null);
  const g = [{ categoria: 'transporte', subcategoria: 'Balsa' }, { categoria: 'Hobby', subcategoria: 'Tinta' }];
  a.ok(subcategorias('Transporte', g).includes('Balsa') && !subcategorias('Transporte', g).includes('Tinta')); a.deepEqual(subcategorias('Hobby', g), ['Tinta']); a.equal(categorias(g).filter((c) => /transporte/i.test(c)).length, 1);
});

test('contas de cada pessoa juntam o cadastro e o que já foi usado', () => {
  const r = contasDe([{ pessoa: 'Caio', instituicao: 'Nubank' }], [{ pagador: 'Bia' }, { pagador: 'Caio', instituicao: 'Itaú' }, { pagador: 'Caio', instituicao: 'Nubank' }, {}]);
  a.deepEqual([...r], [['Bia', []], ['Caio', ['Itaú', 'Nubank']]]);
});
test('compra paga em partes: cada mês leva o que se paga nele', () => {
  const partes = [{ forma: 'Pix', valor: 40, parcelas: 1 }, { forma: 'Crédito', valor: 60, parcelas: 3 }], g = (id, v) => ({ id, data: '2026-01-31', local: 'Loja', valor_total: v, parcelas: 1, compra: 'k', partes });
  const r = parcelar([g('a', 33.33), g('b', 66.67)]), mes = (m) => Math.round(r.filter((x) => x.data.startsWith(m)).reduce((s, x) => s + x.valor_total * 100, 0));
  a.deepEqual([mes('2026-01'), mes('2026-02'), mes('2026-03')], [6000, 2000, 2000]); a.equal(parcelar([{ ...g('a', 100), partes: [partes[0], { ...partes[1], parcelas: 1 }] }]).length, 1);
  a.ok(mesmasPartes(partes, [...partes].reverse())); a.ok(!mesmasPartes(partes, null)); a.ok(mesmasPartes(null, undefined));
});
test('dívidas: a conta ligada soma uma vez, e quitar a conta quita a dívida', () => {
  const g = (id, a_pagar, data, valor_total) => ({ id, a_pagar, data, vencimento: '2026-01-10', valor_total, local: 'Loja', descricao: 'Parcela' }), d = (id, x) => ({ id, pessoa: 'Bia', tipo: 'negativacao', situacao: 'aberta', somar: true, valor: '100.00', ...x });
  const r = resumoDividas([d(1, { gasto_id: 'a' }), d(2, { tipo: 'protesto', somar: false }), d(3, { gasto_id: 'b' }), d(4, { pessoa: 'Caio', valor: '0.10' }), d(5, { situacao: 'paga' })], [g('a', true, '2026-01-10', 90), g('b', false, '2026-02-01', 100), g('c', true, '2026-01-10', 50.2)], '2026-03-01');
  a.equal(r.total, 150.3); a.equal(r.fora, 100); a.equal(r.totalContas, 50.2); a.deepEqual(r.pessoas.map((p) => [p.pessoa, p.total, p.lista.length]), [['Bia', 100, 2], ['Caio', 0.1, 1]]);
  a.deepEqual([r.protestos.n, r.negativacoes.n], [1, 2]); a.deepEqual(r.pagas.map((x) => [x.id, x.paga_em]), [[3, '2026-02-01'], [5, undefined]]);
});
test('negociação: o acordo troca o valor, e o canal aparece só depois de 3 meses', () => {
  const d = { id: 1, pessoa: 'Bia', tipo: 'negativacao', situacao: 'aberta', somar: true, valor: '100.00', vencimento: '2025-11-30' }, n = (situacao) => ({ divida_id: 1, situacao, valor: '40.00', parcelas: 2 });
  a.equal(resumoDividas([d], [], '2026-03-01', [n('proposta')]).total, 100);
  const r = resumoDividas([d], [], '2026-03-01', [n('proposta'), n('aceita')]); a.equal(r.total, 40); a.deepEqual([r.pessoas[0].lista[0].situacao, r.pessoas[0].lista[0].valor_original], ['acordo', '100.00']);
  a.equal(podeNegociar(d, '2026-02-28'), false); a.equal(podeNegociar(d, '2026-03-01'), true); a.equal(podeNegociar({ ...d, vencimento: null }, '2026-03-01'), false); a.equal(podeNegociar({ ...d, vencimento: null, registrado_em: '2025-01-01' }, '2026-03-01'), true);
  for (const x of [{ situacao: 'contestada' }, { credor_empresa: false }, { situacao: 'paga' }]) a.equal(podeNegociar({ ...d, ...x }, '2026-03-01'), false);
  a.equal(canalDe([{ credor: 'Itaú' }], ' ITAU ').credor, 'Itaú'); a.equal(canalDe([{ credor: 'Itaú' }], null), null);
});
test('acordo que cobre várias dívidas conta uma vez', () => {
  const d = (id, valor, situacao = 'aberta') => ({ id, pessoa: 'Bia', tipo: 'negativacao', situacao, somar: true, valor }), n = (situacao) => [{ divida_id: 1, cobre: [2], situacao, valor: '250.00', parcelas: 1 }];
  a.equal(resumoDividas([d(1, '100.00'), d(2, '110.00'), d(3, '5.00')], [], '2026-03-01', n('proposta')).total, 215);
  const r = resumoDividas([d(1, '100.00'), d(2, '110.00'), d(3, '5.00')], [], '2026-03-01', n('aceita')); a.equal(r.total, 255); a.deepEqual(r.pessoas[0].lista.map((x) => [x.id, x.situacao]), [[1, 'acordo'], [3, 'aberta'], [2, 'acordo']]);
  const p = resumoDividas([d(1, '100.00', 'paga'), d(2, '110.00')], [], '2026-03-01', n('aceita')); a.equal(p.total, 0); a.equal(p.pagas.length, 2);
});
