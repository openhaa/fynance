import test from 'node:test';
import assert from 'node:assert/strict';
import { casarTransferencias, precisaColetar, traduzirBanco } from '../js/bancos.js';
import { semRepetidos } from '../js/extratos.js';
import { dia, entrar, lerBanco, lerSituacao } from '../supabase/functions/coletar-bancos/pluggy.js';

const t = (id, data, descricao, valor, x = {}) => ({ id, data, descricao, valor, moeda: 'BRL', tipo: valor < 0 ? 'DEBIT' : 'CREDIT', parcela: null, parcelas: null, ...x });
const ler = (origem, transacoes, x = {}) => traduzirBanco({ desde: { extrato: '2026-03-01', fatura: '2026-03-01' }, contas: [{ origem, saldo: 10, limite_livre: null, transacoes, ...x }] }, { titular: 'Bia Exemplo da Silva' }, '2026-03-20');
const resumo = (r) => r.origens[0].linhas.map((l) => [l.descricao, l.valor, l.tipo, l.motivo]);

test('extrato do banco', () => {
  assert.deepEqual(resumo(ler('extrato', [t('1', '2026-03-02', 'Transferência Recebida|Caio Souza', 38), t('2', '2026-03-02', 'Transferência Recebida|BIA EXEMPLO DA SILVA', 5), t('3', '2026-03-02', 'Aplicação RDB', -20), t('4', '2026-03-02', 'Pagamento de fatura', -200), t('5', '2026-03-02', 'Resgate de Cashback', 13.05), t('6', '2026-03-02', 'Transferência enviada pelo Pix|LOJA', -81.5), t('7', '2026-04-02', 'Pix agendado', -1)])), [
    ['Transferência Recebida - Caio Souza', 38, 'ganho', null], ['Transferência Recebida - BIA EXEMPLO DA SILVA', 5, 'ignorar', 'Entre contas próprias'], ['Aplicação RDB', 20, 'ignorar', 'Aplicação ou resgate'],
    ['Pagamento de fatura', 200, 'ignorar', 'Pagamento de fatura'], ['Resgate de Cashback', 13.05, 'ganho', null], ['Transferência enviada pelo Pix - LOJA', 81.5, 'gasto', null]]);
});
test('fatura do banco: parcela, estorno, IOF e moeda', () => {
  const c = (id, d, v, x) => t(id, '2026-03-06', d, v, { tipo: v > 0 ? 'DEBIT' : 'CREDIT', ...x });
  const r = ler('fatura', [c('1', 'Loja 2/3', 57.07), c('2', 'Outra', 10, { parcela: 1, parcelas: 4 }), c('3', 'Pagamento recebido', -200), c('4', 'IOF de compra internacional', 1.03), c('5', 'IOF de volta de App', -1.03), c('6', 'App', 5, { moeda: 'USD' }), c('7', 'Livraria', 30), c('8', 'Estorno de Livraria', -30), c('9', 'Futura 3/3', 57.07, { data: '2026-04-06' })], { saldo: 90, limite_livre: 3.78 });
  assert.deepEqual(resumo(r), [['Loja - Parcela 2/3', 57.07, 'gasto', null], ['Outra - Parcela 1/4', 10, 'gasto', null], ['Pagamento recebido', 200, 'ignorar', 'Pagamento ou estorno'], ['IOF de compra internacional', 1.03, 'ignorar', 'Compra estornada'], ['IOF de volta de App', 1.03, 'ignorar', 'Pagamento ou estorno'], ['Livraria', 30, 'ignorar', 'Compra estornada'], ['Estorno de Livraria', 30, 'ignorar', 'Pagamento ou estorno']]);
  assert.equal(r.limite_livre, 3.78); assert.equal(r.saldo, null);
});
test('arquivo importado depois da coleta não repete', () => {
  const l = (id_externo, data, valor = 20) => ({ origem: 'fatura', id_externo, data, valor, pagador: 'Bia', instituicao: 'X' });
  assert.deepEqual(semRepetidos([l('a', '2026-03-04'), l('b', '2026-03-05'), l('c', '2026-03-09')], [l('pluggy|1', '2026-03-03'), l('pluggy|2', '2026-03-04')]).map((x) => x.id_externo), ['c']);
  assert.equal(semRepetidos([l('ofx|1', '2026-03-05')], [l('b', '2026-03-04')]).length, 1);
});
test('coleta uma vez por dia', () => {
  const agora = Date.parse('2026-03-10T12:00:00Z');
  assert.equal(precisaColetar([{ ativa: true, tentado_em: null }], agora), true); assert.equal(precisaColetar([{ ativa: true, tentado_em: '2026-03-10T08:00:00Z' }], agora), false);
  assert.equal(precisaColetar([{ ativa: true, tentado_em: '2026-03-09T12:00:00Z' }], agora), true); assert.equal(precisaColetar([{ ativa: false, tentado_em: null }], agora), false);
});
test('leitura do Pluggy: páginas, fuso e erros sem segredo', async () => {
  assert.equal(dia('2026-03-05T00:00:00.000Z'), '2026-03-05'); assert.equal(dia('2026-03-05T02:30:00.000Z'), '2026-03-04'); assert.equal(dia('2026-03-05T03:00:00.000Z'), '2026-03-05');
  const pedidos = [], ok = (x) => ({ ok: true, json: async () => x });
  const buscar = async (url) => { pedidos.push(url);
    if (url.includes('/bills')) return ok({ results: [{ dueDate: '2026-02-13T00:00:00.000Z', totalAmount: 10.5, totalAmountCurrencyCode: 'BRL' }, { dueDate: '2026-03-13T00:00:00.000Z', totalAmount: 20 }, { dueDate: null }] });
    if (url.includes('/items/')) return ok({ status: 'LOGIN_ERROR', lastUpdatedAt: '2026-03-01T03:00:00.000Z' });
    if (url.endsWith('/auth')) return ok({ apiKey: 'k' }); if (url.includes('/accounts')) return ok({ results: [{ id: 'c1', type: 'CREDIT', balance: 5, creditData: { availableCreditLimit: 2 } }] });
    return ok(url.includes('after') ? { results: [{ id: 'y', date: '2026-03-02T03:00:00.000Z', description: 'B', amount: 5, amountInAccountCurrency: 29.46, currencyCode: 'USD', type: 'DEBIT' }], next: null } : { results: [{ id: 'x', date: '2026-03-01T03:00:00.000Z', description: 'A', amount: 1, currencyCode: 'BRL', type: 'DEBIT', creditCardMetadata: { installmentNumber: 1, totalInstallments: 2 } }], next: '?accountId=c1&after=abc' }); };
  const [c] = await lerBanco(await entrar('i', 's', buscar), 'item', { extrato: '2026-01-01', fatura: '2026-02-01' }, buscar);
  assert.equal(c.origem, 'fatura'); assert.equal(c.limite_livre, 2); assert.deepEqual(c.transacoes.map((x) => [x.id, x.valor, x.moeda, x.parcelas]), [['x', 1, 'BRL', 2], ['y', 29.46, 'BRL', null]]);
  assert.deepEqual(c.faturas, [{ vence: '2026-03-13', total: 20 }, { vence: '2026-02-13', total: 10.5 }]); assert.deepEqual(await lerSituacao('k', 'item', buscar), { estado: 'LOGIN_ERROR', atualizado_em: '2026-03-01T03:00:00.000Z', consentimento_ate: null });
  // Sem situação ou faturas, a coleta segue.
  assert.equal(await lerSituacao('k', 'item', async () => ({ ok: false, status: 500 })), null); assert.deepEqual((await lerBanco('k', 'item', { extrato: '2026-01-01', fatura: '2026-02-01' }, async (u) => (u.includes('/bills') ? { ok: false, status: 404 } : buscar(u))))[0].faturas, []);
  assert.match(pedidos[2], /v2\/transactions\?accountId=c1&dateFrom=2026-02-01$/); assert.match(pedidos[3], /transactions\?accountId=c1&after=abc$/);
  await assert.rejects(entrar('i', 's3cr3t', async () => ({ ok: false, status: 401 })), (e) => /recusou as chaves/.test(e.message) && !/s3cr3t/.test(e.message));
});
test('outros bancos: repasse da Uber, fatura, pendente e Pix sem nome', () => {
  const uber = ler('extrato', [t('1', '2026-03-05', 'GANHOS UBER', 12.08), t('2', '2026-03-05', 'DEBITO ENVIO PIX', -137.5), t('3', '2026-03-05', 'DEBITO ENVIO PIX', -9), t('4', '2026-03-05', 'DEBITO ENVIO PIX', -8, { propria: true })]);
  const outro = ler('extrato', [t('5', '2026-03-06', 'Transferência Recebida|Bia Exemplo da Silva', 137.5), t('6', '2026-03-06', 'PGTO FAT CARTAO X', -64.87), t('7', '2026-03-06', 'Saída RENEGOCIACAO 05/48', -476.94, { pendente: true })]);
  casarTransferencias([uber, outro]);
  assert.deepEqual(resumo(uber).map((x) => x[3]), ['Repasse da Uber, corridas já contadas', 'Entre contas próprias', null, 'Entre contas próprias']);
  assert.deepEqual(resumo(outro).map((x) => x[3]), ['Entre contas próprias', 'Pagamento de fatura']);
  assert.equal(ler('fatura', [t('8', '2026-03-06', 'Loja', 5, { pendente: true })]).origens[0].linhas.length, 1);
});
