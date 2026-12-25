import test from 'node:test'; import a from 'node:assert/strict';
import { traduzir } from '../js/dryver.js';
const arq = (id, rows) => ({ colecao: 'arquivo', id, dados: { rows } });
test('corridas: junta arquivo e site sem repetir a 99', () => {
  const { ganhos } = traduzir({ painel: [arq('corridas_arquivo#1', [{ id: 'b', app: '99', data: '2026-01-02', inicio: '08:00', recebido: 9 }]), arq('corridas_arquivo#0', [{ id: 'a', app: 'Uber', tipo: 'UberX', km: 3.11, data: '2026-01-01', inicio: '09:58', recebido: 7.16, pago_usuario: 10, pagamento: 'Dinheiro' }])],
    corridas: [{ id: 'x', app: '99', data: '2026-01-02', inicio: '08:00:00', valor: 9 }, { id: 'y', app: 'Particular', cliente: 'Ana', data: '2026-01-03', inicio: '10:00:00', valor: 50, gorjeta: 5, pagamento: 'Pix' }, { id: 'z', app: 'Uber', data: '2026-01-03', inicio: '11:00:00', valor: 0 }] });
  a.deepEqual(ganhos.map((g) => [g.id_externo, g.local, g.descricao, g.valor, g.valor_pago]), [['corrida:a', 'Uber', 'UberX, 3,1 km (dinheiro)', 7.16, 10], ['corrida:b', '99', 'Corrida', 9, null], ['corrida:m_y', 'Ana', 'Corrida particular (pix)', 55, 55]]);
});
test('combustível: total fecha com o valor pago e o Drivvo não repete', () => {
  const { gastos } = traduzir({ painel: [arq('abastecimentos#0', [{ id: 'dv_1', data: '2026-01-01', combustivel: 'Etanol', litros: 36.66, valor: 153.6, odometro: 10, posto: 'Posto A' }]), arq('diario_carro#0', [{ data: '2024-01-01', carro: 'X', gasto_combustivel: 80, litros: 20, combustivel: 'Gasolina Comum', fonte: 'planilha' }, { data: '2026-01-01', carro: 'Y', gasto_combustivel: 153.6, litros: 36.66, fonte: 'Drivvo' }, { data: '2024-01-02', carro: 'X', gasto_combustivel: 0, pedagio: 9 }])],
    abastecimentos: [{ id: 's1', fonte: 'drivvo', odometro: 10, pagamento: 'Crédito + Dinheiro', data: '2026-01-01', valor: 153.6 }, { id: 's2', fonte: 'site', odometro: 10, data: '2026-01-01', valor: 153.6 }, { id: 's3', fonte: 'site', odometro: 20, data: '2026-01-05', combustivel: 'Gasolina comum', litros: 10, valor: 55, desconto: 5, posto: null }] });
  a.deepEqual(gastos.map((g) => g.id_externo), ['abastecimento:dv_1', 'abastecimento:s3', 'abastecimento:diario-2024-01-01-X']);
  a.deepEqual(gastos.map((g) => Math.round((g.quantidade * g.valor_unitario - g.desconto_total) * 100) / 100), [153.6, 55, 80]);
  a.equal(gastos[0].descricao, 'Etanol Comum'); a.deepEqual(gastos.map((g) => g.pagamento), ['Crédito + Dinheiro', null, null]);
});
test('despesas: oficina sai da descrição e comida vira Alimentação', () => {
  const { gastos } = traduzir({ painel: [arq('drivvo_despesas#0', [{ id: 'd1', fonte: 'Drivvo', data: '2026-01-01', categoria: 'Freios', descricao: 'Conserto (parcela 1/3), Oficina B', valor: 700 }])],
    despesas: [{ id: 'r', fonte: 'site', data: '2026-01-01', tipo: 'Freios', valor: 700 }, { id: 'e', fonte: 'site', data: '2026-01-02', tipo: 'Alimentação: Bebida', descricao: 'Água', valor: 4 }] });
  a.deepEqual(gastos.map((g) => [g.local, g.descricao, g.categoria, g.subcategoria]), [['Oficina B', 'Conserto (parcela 1/3)', 'Transporte', 'Manutenção'], ['Local não informado', 'Água', 'Bebida', 'Durante o trabalho']]);
});
test('pedágios: estorno anula a passagem e o da corrida não repete o da fatura', () => {
  const { gastos } = traduzir({ painel: [arq('pedagios#0', [{ id: 'p1', data: '2026-01-01', valor: 34.4 }, { id: 'p2', data: '2026-01-04', valor: -34.4 }, { id: 'p3', data: '2026-01-05', valor: 20.3 }])],
    corridas: [{ id: 'k', app: 'Particular', data: '2026-01-05', valor: 10, pedagio: 20.3 }, { id: 'l', app: 'Particular', data: '2026-01-06', valor: 10, pedagio: 20.3 }] });
  a.deepEqual(gastos.map((g) => g.id_externo), ['pedagio:p3', 'pedagio:corrida-l']);
});
