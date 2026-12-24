import test from 'node:test'; import a from 'node:assert/strict';
import { numero, lerNubank, classificar, lerPacote, resumo } from '../js/regras.js';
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
test('futuro fica fora do gasto do mês', () => {
  const r = resumo([{ natureza: 'gasto', data: '2026-12-10', valor: 10, categoria: 'A', detalhado: true }, { natureza: 'gasto', data: '2026-12-30', valor: 5, categoria: 'A', detalhado: true }, { natureza: 'ganho', data: '2026-12-01', valor: 50 }], '2026-12', '2026-12-24');
  a.deepEqual([r.gastos, r.aPagar, r.ganhos], [10, 5, 50]);
});

test('fatura: estorno anula a compra e fatura parcelada não conta de novo', () => {
  const r = lerNubank('date,title,amount\n2026-01-02,Loja Azul,50.00\n2026-01-03,Loja Azul,30.00\n2026-01-05,"Estorno de ""Loja Azul""",-50.00\n2026-01-06,Parcelamento de Fatura - 1/3,100.00\n', '');
  a.deepEqual(r.map((x) => x.tipo), ['ignorar', 'gasto', 'ignorar', 'ignorar']);
  a.equal(r[0].motivo, 'Compra estornada');
});
