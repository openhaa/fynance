import test from 'node:test'; import assert from 'node:assert/strict';
import { calorMeses, fluxo, janelaPainel, mediana, painel, revisaoSemana, ritmo } from '../js/painel.js';
import { recorrentes } from '../js/recorrentes.js';
import { meta, orcamento, patrimonio, plano, quitacao, sugerirOrcamento } from '../js/planejar.js';
import { aplicarRegras, classificacaoDoLocal, faltando, jaAnotados, repartirPagamento, semDetalhe, textoRegra } from '../js/regras-categoria.js';
import { decodificar, lerCSVBanco, lerOFX, semRepetidos } from '../js/extratos.js';
const HOJE = '2026-03-15'; let n = 0;
const g = (data, valor, x = {}) => ({ id: `m${n++}`, natureza: 'gasto', data, valor, local: 'Mercado', descricao: 'Compra', categoria: 'Alimentação', detalhado: true, ...x });
const banco = (data, valor, local, x = {}) => g(data, valor, { local, descricao: local, categoria: 'Sem detalhe', detalhado: false, ...x });

test('período compara com o trecho anterior de mesmo tamanho', () => {
  assert.deepEqual(janelaPainel('mes', '2026-03-31', []), { de: '2026-03-01', ate: '2026-03-31', antesDe: '2026-02-01', antesAte: '2026-02-28' });
  assert.deepEqual(janelaPainel('3m', HOJE, []), { de: '2026-01-01', ate: HOJE, antesDe: '2025-10-01', antesAte: '2025-12-15' });
  assert.deepEqual(janelaPainel('ano', HOJE, []), { de: '2026-01-01', ate: HOJE, antesDe: '2025-01-01', antesAte: '2025-03-15' });
  assert.deepEqual(janelaPainel('datas', HOJE, [], { de: '2026-03-01', ate: '2026-03-10' }), { de: '2026-03-01', ate: '2026-03-10', antesDe: '2026-02-19', antesAte: '2026-02-28' });
  assert.equal(janelaPainel('datas', HOJE, [], { de: '2026-03-10', ate: '2026-03-01' }).de, '2026-03-01');
});
test('painel soma só o que já aconteceu', () => {
  const movs = [g('2026-03-02', 100), g('2026-03-20', 999), g('2026-03-03', 50, { a_pagar: true }), g('2026-03-04', 40, { categoria: 'Moradia', local: 'Aluguel' }), banco('2026-03-05', 10, 'X Y Z'), g('2026-03-01', 500, { natureza: 'ganho', categoria: 'Salário' }), g('2026-02-10', 80), g('2026-01-20', 5)];
  const p = painel(movs, janelaPainel('mes', HOJE, movs), HOJE);
  assert.equal(p.gastos, 150); assert.equal(p.ganhos, 500); assert.equal(p.sobra, 350); assert.equal(p.antes.gastos, 80); assert.equal(p.porDia, 10);
  assert.deepEqual(p.tipos, { contas: 40, dia: 100, sem: 10 }); assert.equal(p.categorias[0].antes, 80); assert.equal(p.categorias[1].antes, 0);
  assert.equal(p.fluxo.tipo, 'dia'); assert.equal(p.fluxo.linhas.length, 15); assert.equal(p.fontes[0].nome, 'Salário');
  assert.equal(p.semana[0], 50); // dia 2 foi segunda; houve duas segundas até o dia 15
  assert.equal(painel(movs.slice(0, -1), janelaPainel('mes', HOJE, movs), HOJE).antes, null, 'sem histórico completo não há comparação');
});
test('passos do gráfico crescem com o período', () => {
  assert.equal(fluxo([], '2026-01-01', '2026-02-15').tipo, 'semana'); assert.equal(fluxo([], '2025-04-01', HOJE).linhas.length, 12); assert.equal(fluxo([], '2020-01-01', HOJE).linhas.length, 7);
});
test('ritmo acumula e para em hoje', () => { const r = ritmo([g('2026-03-02', 10), g('2026-03-10', 5), g('2026-02-28', 7)], '2026-03', HOJE); assert.equal(r.atual.length, 15); assert.equal(r.atual.at(-1), 15); assert.equal(r.anterior.length, 28); assert.equal(r.anterior[27], 7); });
test('mapa de categorias por mês', () => { const c = calorMeses([g('2026-01-02', 10), g('2026-03-02', 30), g('2026-03-30', 99)], HOJE, 3, HOJE); assert.deepEqual(c.meses, ['2026-01', '2026-02', '2026-03']); assert.deepEqual(c.linhas[0].valores, [10, 0, 30]); assert.equal(c.maior, 30); });
test('revisão da semana', () => { const r = revisaoSemana([g('2026-03-14', 100), g('2026-02-20', 40), g('2026-03-18', 60), g('2026-03-10', 5, { a_pagar: true })], HOJE); assert.equal(r.total, 100); assert.equal(r.media, 10); assert.equal(r.altas[0].nome, 'Alimentação'); assert.deepEqual(r.vence, { n: 1, total: 60 }); });

const mensal = (f, meses = ['2025-10', '2025-11', '2025-12', '2026-01', '2026-02', '2026-03']) => meses.map(f);
test('assinatura, preço maior, conta variável e compra comum', () => {
  const movs = [...mensal((m, i) => banco(`${m}-05`, i === 5 ? 25.9 : 20.9, i % 2 ? 'Netflix.Com' : 'Netflix Entretenimento')), ...mensal((m, i) => banco(`${m}-08`, 100 + i * 17, 'Flexpag*Cpfl')), ...mensal((m, i) => g(`${m}-${10 + i * 3 > 14 && i === 5 ? 11 : 10 + i * 3}`, 80 + i * 40)), ...mensal((m) => banco(`${m}-03`, 200, 'Loja - Parcela 1/6'))];
  const r = recorrentes(movs, HOJE); assert.deepEqual(r.map((x) => x.tipo).sort(), ['assinatura', 'conta']);
  const net = r.find((x) => x.tipo === 'assinatura'); assert.equal(net.valor, 25.9); assert.equal(net.subiu, 20.9); assert.equal(net.proxima, '2026-04-05'); assert.match(net.link, /netflix/);
  assert.equal(r.find((x) => x.tipo === 'conta').estavel, false);
});
test('anual, lançamento futuro, parada e cobrança dobrada', () => {
  const prime = [g('2024-04-27', 119, { local: 'Amazon', descricao: 'Prime', categoria: 'Assinaturas' }), g('2025-04-27', 119, { local: 'Amazon', descricao: 'Prime', categoria: 'Assinaturas' })];
  let r = recorrentes(prime, HOJE); assert.equal(r[0].ritmo, 'ano'); assert.equal(r[0].porMes, 9.92); assert.equal(r[0].proxima, '2026-04-27');
  r = recorrentes([...mensal((m) => g(`${m}-15`, 30, { local: 'Spotify', descricao: 'Plano', categoria: 'Assinaturas' })), g('2026-04-16', 30, { local: 'Spotify', descricao: 'Plano', categoria: 'Assinaturas' })], HOJE); assert.equal(r[0].proxima, '2026-04-16');
  assert.equal(recorrentes(mensal((m) => banco(`${m}-05`, 30, 'Serviço X'), ['2025-07', '2025-08', '2025-09', '2025-10']), HOJE).length, 0);
  r = recorrentes([...mensal((m) => banco(`${m}-05`, 30, 'Serviço X')), banco('2026-03-06', 30, 'Serviço X')], HOJE); assert.equal(r[0].dobrada, 30);
});

test('orçamento: ritmo, alerta e sugestão pela mediana', () => {
  const movs = [g('2025-12-01', 100), g('2026-01-05', 900), g('2026-02-05', 203), g('2026-03-02', 170), g('2026-03-02', 60, { categoria: 'Saúde' }), banco('2026-03-03', 5, 'abc')];
  assert.deepEqual(sugerirOrcamento(movs, HOJE), { Alimentação: 210 });
  const o = orcamento([{ categoria: 'alimentacao', valor: 200 }], movs, '2026-03', HOJE), l = o.linhas[0];
  assert.equal(l.gasto, 170); assert.equal(l.estado, 'perto'); assert.equal(l.porDia, 30 / 16); assert.equal(l.ano.gasto, 1273); assert.equal(l.ano.limite, 600); assert.equal(o.fora, 60); assert.equal(o.semDetalhe, 5);
  assert.equal(orcamento([{ categoria: 'Alimentação', valor: 100 }], movs, '2026-02', HOJE).linhas[0].estado, 'passou'); assert.equal(mediana([1, 9]), 5);
});
test('fim da dívida', () => {
  assert.deepEqual(quitacao(100, 0, 30), { meses: 4, juros: 0, total: 100 }); assert.equal(quitacao(1000, 10, 100).nunca, true); assert.equal(quitacao(100, 1, null), null);
  const q = quitacao(1000, 2, 100); assert.equal(q.meses, 12); assert.ok(Math.abs(q.juros - 126.8) < 5);
});
test('patrimônio usa o último saldo conhecido', () => {
  const p = patrimonio([{ id: 'a', nome: 'Conta', tipo: 'conta', reserva: true }, { id: 'b', nome: 'Carro', tipo: 'financiamento' }], [{ bem_id: 'a', data: '2026-01-10', valor: 100 }, { bem_id: 'a', data: '2026-03-01', valor: 300 }, { bem_id: 'b', data: '2026-02-01', valor: 50 }], HOJE, 20);
  assert.equal(p.liquido, 230); assert.equal(p.reserva, 300); assert.deepEqual(p.linha, [{ mes: '2026-01', valor: 100 }, { mes: '2026-02', valor: 50 }, { mes: '2026-03', valor: 250 }]);
});
test('metas e ordem do plano', () => {
  assert.equal(meta({ valor: 1000, guardado: 400, prazo: '2026-06-30' }, HOJE).porMes, 200); assert.equal(meta({ valor: 10, guardado: 0, prazo: '2026-01-01' }, HOJE).vencida, true);
  const movs = ['2026-01', '2026-02'].flatMap((m) => [g(`${m}-01`, 1000), g(`${m}-01`, 1500, { natureza: 'ganho' })]);
  const p = plano({ movs, hoje: HOJE, atraso: 0, dividas: 900, reserva: 200, metas: [] }); assert.equal(p.sobra, 500); assert.deepEqual(p.passos.map((x) => x.estado), ['feito', 'feito', 'agora', 'depois', 'depois', 'depois']); assert.equal(p.passos[2].emMeses, 2);
});

test('regra de categoria vale só para o genérico', () => {
  const movs = [banco('2026-03-01', 50, 'POSTO SÃO JOSÉ'), banco('2026-03-01', 20, 'Padaria Boa'), g('2026-03-01', 5, { local: 'Posto São José' })];
  assert.equal(textoRegra('POSTO SÃO JOSÉ'), 'posto sao jose');
  const r = aplicarRegras(movs, [{ texto: 'posto', categoria: 'Outros' }, { texto: 'posto sao jose', categoria: 'Transporte' }]); assert.deepEqual(r.map((m) => m.categoria), ['Transporte', 'Sem detalhe', 'Alimentação']); assert.equal(movs[0].categoria, 'Sem detalhe');
  const s = semDetalhe(r, [{ local: 'Padaria Boa', categoria: 'Restaurante', valor_total: 9 }], HOJE); assert.deepEqual(s.map((x) => [x.nome, x.tags, x.sugestao]), [['Posto São José', ['Transporte'], null], ['Padaria Boa', [], ['Restaurante']]]);
});
test('o que falta em cada lançamento do banco', () => {
  assert.deepEqual(faltando({ local: 'Barbearia' }), ['o que foi', 'ao menos uma tag', 'tipo de custo']); assert.deepEqual(faltando({ local: 'X', descricao: ' ', tags: ['Outros'], tipo: 'Fixo' }), ['o que foi']);
  const pix = 'Transferência enviada pelo Pix - 11.222.333 FULANO DE TAL - 11.222.333/0001-81 - BANCO', movs = [{ ...banco('2026-03-01', 25, pix), id: 'a' }, { ...banco('2026-03-02', 30, pix), id: 'b' }, { ...banco('2026-03-02', 9, 'Repetido'), id: 'c', conferir: true }];
  const [l, ...resto] = semDetalhe(movs, [], HOJE); assert.equal(resto.length, 0); assert.equal(l.nome, 'Fulano de Tal'); assert.deepEqual(l.movs.map((m) => m.id), ['b', 'a']); assert.equal(l.total, 55);
  assert.equal(semDetalhe(movs, [], HOJE, {}, '0000', new Set(['a']))[0].vezes, 1);
  assert.deepEqual(faltando({ local: 'Fulano', tipo: 'Fixo' }, true), ['o que foi', 'ao menos uma tag']);
  const veio = ['Transferência Recebida - Fulana Exemplo - •••.111.222-•• - BANCO Agência: 1 Conta: 2-3', 'Transferência recebida pelo Pix - FULANA EXEMPLO - •••.111.222-•• - BANCO Agência: 1 Conta: 2-3'].map((d, i) => ({ ...banco(`2026-03-0${i + 1}`, 10, d), id: `v${i}`, natureza: 'ganho' }));
  assert.equal(semDetalhe(veio, [], HOJE).length, 0); assert.deepEqual(semDetalhe(veio, [], HOJE, {}, '0000', new Set(), 'ganho').map((x) => [x.texto, x.vezes, x.total]), [['fulana exemplo', 2, 20]]);
  assert.equal(classificacaoDoLocal('fulana', [{ local: 'Fulana', data: '2026-01-01', categoria: 'Família', valor: 5 }]).categoria, 'Família');
  const c = (data, categoria, valor_total, subcategoria) => ({ local: 'Fulano', data, categoria, valor_total, subcategoria });
  assert.equal(classificacaoDoLocal('FULANO', [c('2026-01-01', 'Saúde', 60, 'Exame'), c('2026-02-01', 'Saúde', 60, 'Consulta'), c('2026-03-01', 'Outros', 5)]).subcategoria, 'Consulta'); assert.equal(classificacaoDoLocal('Fulano', [c('2026-01-01', 'Saúde', 5), c('2026-01-01', 'Outros', 5)]), null);
});

const ofx = (extra = '') => `OFXHEADER:100\n<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKACCTFROM><ACCTID>12345-6</BANKACCTFROM><BANKTRANLIST>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20260302120000[-3:BRT]<TRNAMT>-45.90<FITID>A1<MEMO>Padaria &amp; Cia</STMTTRN>
<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20260303<TRNAMT>1500,00<FITID>A2<NAME>Empresa</NAME><MEMO>Salario</MEMO></STMTTRN>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20260304<TRNAMT>-300.00<FITID>A3<MEMO>PAGTO FATURA CARTAO</STMTTRN>${extra}</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;
test('OFX de banco', () => {
  const l = lerOFX(ofx()); assert.deepEqual(l.map((x) => [x.data, x.descricao, x.valor, x.tipo, x.origem]), [['2026-03-02', 'Padaria & Cia', 45.9, 'gasto', 'extrato'], ['2026-03-03', 'Empresa - Salario', 1500, 'ganho', 'extrato'], ['2026-03-04', 'PAGTO FATURA CARTAO', 300, 'ignorar', 'extrato']]);
  assert.ok(!l.some((x) => x.id_externo.includes('12345'))); assert.deepEqual(lerOFX(ofx()), l); assert.throws(() => lerOFX('oi'), /não é um OFX/);
});
test('CSV de outros bancos', () => {
  const inter = 'Extrato Conta Corrente\nConta ;123\n\nData Lançamento;Histórico;Descrição;Valor;Saldo\n02/03/2026;Pix enviado;Fulano;-1.234,56;10,00\n03/03/2026;Pix recebido;Bia;50,00;60,00\n';
  assert.deepEqual(lerCSVBanco(inter).map((x) => [x.data, x.descricao, x.valor, x.tipo]), [['2026-03-02', 'Pix enviado - Fulano', 1234.56, 'gasto'], ['2026-03-03', 'Pix recebido - Bia', 50, 'ganho']]);
  assert.deepEqual(lerCSVBanco('Data;Histórico;Crédito;Débito\n02/03/26;Luz;;90,10\n02/03/26;SALDO;;5\n').map((x) => [x.valor, x.tipo]), [[90.1, 'gasto']]);
  assert.deepEqual(lerCSVBanco('Data,Lançamento,Valor\n02/03/2026,Loja,"R$ 10,00"\n03/03/2026,Pagamento,"-R$ 99,00"\n', '', true).map((x) => [x.origem, x.valor, x.tipo]), [['fatura', 10, 'gasto'], ['fatura', 99, 'ignorar']]);
  assert.throws(() => lerCSVBanco('a,b\n1,2'), /colunas/);
  assert.equal(decodificar(new Uint8Array([0x50, 0xe3, 0x6f])), 'Pão');
});
test('o mesmo lançamento vindo de outro arquivo não entra de novo', () => {
  const novas = lerOFX(ofx('<STMTTRN><DTPOSTED>20260302<TRNAMT>-45.90<FITID>A4<MEMO>Padaria</STMTTRN>')), jaTem = [{ origem: 'extrato', data: '2026-03-02', valor: '45.90', id_externo: 'uuid-1' }];
  assert.equal(semRepetidos(novas, jaTem).length, 3); assert.equal(semRepetidos(novas, novas).length, 4);
});

test('separa um pagamento só com os itens que fecham o valor', () => {
  const outros = [100, 95, 150]; // imposto deste ano, imposto do ano passado, multa
  assert.deepEqual(repartirPagamento(1100, 1000, outros), [0]);
  assert.deepEqual(repartirPagamento(1250, 1000, outros), [0, 2]);
  assert.deepEqual(repartirPagamento(1245, 1000, outros), [1, 2]);
  assert.deepEqual(repartirPagamento(1000, 1000, outros), []);
  assert.equal(repartirPagamento(1111, 1000, outros), null);
  assert.equal(repartirPagamento(1100, 1000, [100, 60, 40]), null, 'dois jeitos de fechar não valem');
  assert.equal(repartirPagamento(900, 1000, outros), null);
  assert.deepEqual(repartirPagamento(0.3, 0.1, [0.2]), [0]);
});
test('o item já anotado é achado uma vez, e nunca o de outra pessoa', () => {
  const g = (id, data, extra) => ({ id, data, local: 'Imobiliária', valor_total: 1000, fonte: 'planilha', ...extra }), m = (id, data, valor = 1100) => ({ id, data, valor, pagador: 'Bia', instituicao: 'Itaú' });
  const r = jaAnotados([m('b', '2026-02-07', 1000), m('a', '2026-02-07', 1245), m('c', '2026-01-08')], [g('1', '2025-12-15'), g('2', '2026-01-15')], 'imobiliaria', 1000);
  assert.deepEqual([...r].map(([k, x]) => [k, x.id]), [['c', '1'], ['a', '2']]);
  assert.equal(jaAnotados([m('a', '2026-01-08')], [g('1', '2026-01-05', { pagador: 'Caio' }), g('2', '2026-01-05', { transacao_id: 'x' }), g('3', '2026-01-05', { a_pagar: true })], 'Imobiliária', 1000).size, 0);
});

test('OFX: desfaz acento codificado duas vezes, reconhece a pessoa e anula pagamento cancelado', () => {
  const t = (id, v, nome, memo) => `<STMTTRN><DTPOSTED>20230315<TRNAMT>${v}<FITID>${id}<NAME>${nome}<MEMO>${memo}</STMTTRN>`;
  const r = lerOFX(`<OFX><ACCTID>1${t('1', '100', 'JosÃ© Exemplo da Silva', 'TransferÃªncia Pix recebida')}${t('2', '-50.10', 'Banco X', 'Pagamento de contas')}${t('3', '50.10', 'Banco X', 'Pagamento de contas cancelado')}${t('4', '-5', 'São João', 'Pagamento mínimo da fatura')}${t('5', '900', 'Mercado Crédito', 'Empréstimo Pessoal creditado')}${t('6', '-7', 'Padaria Ã', 'Compra')}</OFX>`, 'José Exemplo da Silva');
  assert.equal(r[0].descricao, 'José Exemplo da Silva - Transferência Pix recebida'); assert.equal(r[0].motivo, 'Entre contas próprias');
  assert.deepEqual(r.slice(1, 5).map((x) => x.motivo), ['Pagamento devolvido', 'Pagamento devolvido', 'Pagamento de fatura', 'Empréstimo recebido']);
  assert.deepEqual([r[5].tipo, r[5].descricao], ['gasto', 'Padaria Ã - Compra']);
});
test('no mês da fatura, compara com a fatura anterior inteira', () => {
  const ls = [g('2026-02-01', 10), g('2026-02-28', 90, { comprada: '2026-02-10' }), g('2026-02-28', 500), g('2026-03-15', 50, { comprada: '2026-03-02' })], p = painel(ls, janelaPainel('mes', HOJE, ls), HOJE);
  assert.equal(p.categorias[0].antes, 100); assert.equal(p.antes.gastos, 100); assert.equal(p.categorias[0].total, 50);
});
