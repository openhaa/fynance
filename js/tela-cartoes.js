// Aba Cartões: os cartões desenhados, a fatura de cada um e as parcelas que já estão nas próximas.
import * as db from './dados.js';
import { h, icone, botaoIcone, nomeMes, barra } from './ui.js';
import { BANCOS, contasDe, reais, dataBR, hojeISO, podeEditar } from './regras.js';
import { arquivoLogo, logoDe } from './logos.js';
import { cartoesDe, diaDoBanco, faturasAtuais, noMesDaFatura, parcelasFuturas, proximasFaturas } from './faturas.js';
import { lugar } from './painel.js';

const diaMes = (d) => dataBR(d).slice(0, 5), mesmo = (a, b) => (a || '').toLowerCase() === (b || '').toLowerCase();
let memo = {};
// Tudo sobre os cartões, calculado uma vez por carga.
export function dosCartoes(E, hoje = hojeISO()) {
  if (memo.movs === E.movs && memo.hoje === hoje) return memo;
  const ligacao = (c) => (E.ligacoes || []).find((l) => mesmo(l.instituicao, c.instituicao) && (!c.pessoa || mesmo(l.pagador, c.pessoa)));
  // Sem dia informado, usa o das faturas que o banco mandou.
  const cartoes = cartoesDe(E.contas, E.movs, hoje).map((c) => (c.vencimento ? c : { ...c, vencimento: diaDoBanco(ligacao(c)?.faturas) }));
  const futuras = parcelasFuturas(E.movs, cartoes, hoje, (m) => lugar(m, E.nomes));
  memo = { movs: E.movs, hoje, cartoes, futuras, proximas: proximasFaturas(futuras, hoje), faturas: faturasAtuais(cartoes, E.movs, futuras, hoje, (c) => ligacao(c)?.faturas || []) };
  return memo;
}
const vistos = new WeakMap();
// A mesma lista, com a compra do cartão no mês em que a fatura vence, quando a pessoa escolhe ver assim.
export function naVisao(E, lista) {
  if (!E.porFatura) return lista;
  if (!vistos.has(lista)) vistos.set(lista, noMesDaFatura(lista, dosCartoes(E).cartoes, hojeISO()));
  return vistos.get(lista);
}
export const VISOES = [['', 'No dia da compra'], ['fatura', 'No mês em que a fatura vence']];

export function telaCartoes(E, p) {
  const { cabecalho, irPara, desenhar } = p, hoje = hojeISO(), manda = podeEditar(E.papel), { faturas, proximas } = dosCartoes(E, hoje);
  const topo = cabecalho('Cartões', manda && h('button', { onclick: () => janelaDias(E, {}, p) }, icone('mais'), 'Adicionar cartão'));
  if (!faturas.length) return [topo, h('div', { class: 'vazio' }, h('h2', {}, 'Nenhum cartão ainda'), h('p', {}, 'Os cartões aparecem aqui quando há uma compra no crédito com o banco informado, ou a fatura importada.'))];
  const abrir = (c, de, ate) => { E.porFatura = false; irPara('gastos', '', { conta: c.instituicao, pessoa: c.pessoa || '', meio: 'fatura', de, ate }); };
  const cartao = (c) => {
    const semData = c.situacao === 'sem-data', titulo = semData ? 'Compras deste mês' : c.situacao === 'fechada' ? 'Fatura fechada' : 'Fatura aberta';
    return h('li', { class: `cartao-credito banco-${arquivoLogo(c.instituicao) || 'outro'}` },
      h('div', { class: 'topo-cartao' }, logoDe(c.instituicao), h('span', { class: 'meio' }, h('b', {}, c.instituicao), h('small', {}, c.pessoa)), manda && botaoIcone('editar', `Mudar os dias da fatura do ${c.instituicao}${c.pessoa ? ` de ${c.pessoa}` : ''}`, () => janelaDias(E, c, p))),
      h('button', { type: 'button', class: 'valor-cartao', onclick: () => abrir(c, c.de, c.ate) }, h('span', {}, titulo), h('b', {}, reais(c.total)), h('span', { class: 'so-leitor' }, 'Ver as compras')),
      h('div', { class: 'pe-cartao' }, semData ? h('span', {}, manda ? 'Informe o vencimento no lápis' : 'Vencimento não informado') : [h('span', {}, 'Vence', h('b', {}, diaMes(c.vence))), c.situacao === 'fechada' ? h('span', {}, 'Aberta agora', h('b', {}, reais(c.aberta.total))) : h('span', {}, 'Fecha', h('b', {}, diaMes(c.fecha)))]));
  };
  const seguinte = proximas[0], depois = proximas.slice(1), maior = Math.max(1, ...depois.map((x) => x.total)), itens = seguinte?.itens || [], ver = E.todasParcelas ? itens : itens.slice(0, 8), meses = E.todosMesesFatura ? depois : depois.slice(0, 6), nome = (m) => nomeMes(m, m.slice(0, 4) === hoje.slice(0, 4) ? { month: 'long' } : { month: 'long', year: 'numeric' });
  return [topo, h('ul', { class: 'cartoes-credito' }, faturas.map(cartao)),
    h('p', { class: 'fraco nota' }, 'O valor soma as compras lançadas no Fynance. Quando o banco informa o total da fatura fechada, vale o do banco. Toque no valor para ver as compras.'),
    h('div', { class: 'duas iguais' },
      h('section', { class: 'painel proxima-fatura' }, h('h2', {}, seguinte ? `Já comprometido em ${nome(seguinte.mes)}` : 'Próximas faturas'),
        seguinte ? [h('p', { class: 'fraco' }, 'Parcelas de compras que você já fez, na fatura depois da atual.'), h('p', { class: 'grande' }, reais(seguinte.total)),
          h('ul', { class: 'lista' }, ver.map((x) => h('li', {}, logoDe(x.instituicao), h('span', { class: 'meio' }, x.nome, h('small', {}, h('span', {}, `parcela ${x.parcela}`), h('span', {}, x.instituicao || 'Cartão não informado'))), h('span', { class: 'valor' }, reais(x.valor))))),
          itens.length > 8 && h('button', { class: 'link', onclick: () => { E.todasParcelas = !E.todasParcelas; desenhar(); } }, E.todasParcelas ? 'Mostrar menos' : `Mostrar todas as ${itens.length}`)]
          : h('p', { class: 'fraco' }, 'Nenhuma parcela para depois da fatura atual.')),
      depois.length > 0 && h('section', { class: 'painel' }, h('h2', {}, 'As faturas seguintes'), h('p', { class: 'fraco' }, 'Só parcelas já assumidas. As compras novas entram por cima.'),
        h('ul', { class: 'ranking' }, meses.map((x) => h('li', {}, h('div', {}, h('span', { class: 'nome' }, nome(x.mes)), h('span', { class: 'parte' }, `${x.itens.length} ${x.itens.length === 1 ? 'parcela' : 'parcelas'}`), h('span', { class: 'valor' }, reais(x.total)), barra(x.total / maior))))),
        depois.length > 6 && h('button', { class: 'link', onclick: () => { E.todosMesesFatura = !E.todosMesesFatura; desenhar(); } }, E.todosMesesFatura ? 'Mostrar menos' : `Mostrar todos os ${depois.length} meses`)))];
}

function janelaDias(E, c, { abrirJanela, fechar, formulario, campo, sugestoes, enviarBtn, avisar, recarregar }) {
  const dia = (t, nome) => { if (!String(t || '').trim()) return null; const n = Number(t); if (!Number.isInteger(n) || n < 1 || n > 31) throw new Error(`Confira o dia ${nome}: use um número de 1 a 31.`); return n; };
  const pessoa = c.pessoa || '', attrs = { type: 'number', inputmode: 'numeric', min: 1, max: 31 };
  abrirJanela(c.instituicao ? `Fatura do ${c.instituicao}` : 'Adicionar cartão', h('p', { class: 'fraco' }, 'Os dois dias estão na fatura e no aplicativo do banco. Sem o dia de fechamento, o Fynance usa sete dias antes do vencimento.'), formulario(async (d) => {
    const vencimento = dia(d.vencimento, 'do vencimento'), fechamento = dia(d.fechamento, 'do fechamento'); if (!vencimento && (fechamento || !c.instituicao)) throw new Error('Informe o dia do vencimento.');
    await db.gravar('contas', { controle_id: E.atual.id, pessoa: pessoa || d.pessoa.trim(), instituicao: c.instituicao || d.instituicao.trim(), vencimento, fechamento }, 'controle_id,pessoa,instituicao'); fechar(); avisar('Dias da fatura salvos.'); await recarregar();
  }, (!pessoa || !c.instituicao) && h('div', { class: 'dupla' }, !c.instituicao && campo('Banco', 'instituicao', { required: true, maxlength: 60, list: 'd-banco' }), !pessoa && campo('De quem é o cartão', 'pessoa', { required: true, maxlength: 60, list: 'd-pessoa' })),
  sugestoes('d-banco', BANCOS), sugestoes('d-pessoa', [...contasDe(E.contas, E.movs).keys()]), h('div', { class: 'dupla' }, campo('Dia do vencimento', 'vencimento', { ...attrs, value: c.vencimento || '' }), campo('Dia do fechamento', 'fechamento', { ...attrs, value: c.fechamento || '' })), enviarBtn('Salvar')));
}
