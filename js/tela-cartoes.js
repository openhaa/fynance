// Aba Cartões: os cartões desenhados, a fatura de cada um e as parcelas que já estão nas próximas.
import * as db from './dados.js';
import { h, icone, botaoIcone, nomeMes, barra } from './ui.js';
import { BANCOS, contasDe, reais, dataBR, hojeISO, podeEditar } from './regras.js';
import { arquivoLogo, logoDe } from './logos.js';
import { iconeTag } from './icones-tag.js';
import { cartoesDe, comprasDaFatura, diaDoBanco, faturasAtuais, noMesDaFatura, parcelasFuturas, proximasFaturas } from './faturas.js';
import { lugar } from './painel.js';
import { diferenca } from './graficos.js';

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

const chaveDe = (c) => `${c.pessoa || ''}|${c.instituicao}`.toLowerCase();
// Como na Carteira do iPhone: os cartões abertos em leque. O tocado sobe e fica sozinho; os outros descem e se juntam embaixo. Tocar neles, ou no escolhido, abre o leque de novo.
// Só as posições mudam aqui; quem anima é o CSS, então tocar no meio do movimento continua de onde está.
function carteira(faturas, escolhido, aoMudar) {
  const varios = faturas.length > 1, cartoes = faturas.map((c) => {
    const nome = `${c.instituicao}${c.pessoa ? ` de ${c.pessoa}` : ''}`, botao = h('button', { type: 'button', class: 'tocar-cartao', 'data-foco': `cartao-${chaveDe(c)}`, 'aria-label': `${nome}, ${reais(c.total)}`, onclick: () => mudar(chaveDe(c) === escolhido ? null : chaveDe(c)) });
    return { k: chaveDe(c), botao, li: h('li', { class: `cartao-credito banco-${arquivoLogo(c.instituicao) || 'outro'}` }, botao,
      h('div', { class: 'topo-cartao' }, logoDe(c.instituicao), h('span', { class: 'meio' }, h('b', {}, c.instituicao), h('small', {}, c.pessoa)), h('b', { class: 'valor-topo' }, reais(c.total))),
      h('div', { class: 'meio-cartao', 'aria-hidden': 'true' }, h('span', { class: 'chip-cartao' }), icone('aproximacao')),
      h('div', { class: 'pe-cartao', 'aria-hidden': 'true' }, h('span', {}, 'Vence', h('b', {}, c.vence ? diaMes(c.vence) : 'Sem data')), h('span', {}, 'Total', h('b', {}, reais(c.total))))) };
  });
  const monte = varios && h('button', { type: 'button', class: 'abrir-leque', 'aria-label': 'Ver todos os cartões', onclick: () => mudar(null) });
  const lista = h('ul', { class: 'carteira', 'aria-label': 'Cartões' }, cartoes.map((x) => x.li)), tudo = h('div', { class: 'caixa-carteira' }, lista, monte);
  tudo.style.setProperty('--n', faturas.length);
  function arrumar() {
    lista.classList.toggle('com-escolhido', Boolean(escolhido)); if (monte) monte.hidden = !escolhido; let n = 0;
    cartoes.forEach(({ k, li, botao }, lugar) => {
      const eu = k === escolhido; li.style.setProperty('--lugar', escolhido && !eu ? n++ : lugar); li.classList.toggle('escolhido', eu);
      botao.disabled = Boolean(escolhido) && (!eu || !varios); botao.setAttribute('aria-pressed', String(eu));
    });
  }
  function mudar(k) {
    const antes = escolhido; escolhido = k; arrumar(); aoMudar(k);
    // O botão que abriu o leque some: o foco volta ao cartão que estava escolhido.
    if (!k && antes) cartoes.find((x) => x.k === antes)?.botao.focus({ preventScroll: true });
    if (tudo.getBoundingClientRect().top < 0) tudo.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
  arrumar(); return { tudo };
}

export function telaCartoes(E, p) {
  const { cabecalho, irPara, desenhar } = p, hoje = hojeISO(), manda = podeEditar(E.papel), { cartoes, futuras, faturas, proximas } = dosCartoes(E, hoje);
  const topo = cabecalho('Cartões', manda && h('button', { onclick: () => janelaDias(E, {}, p) }, icone('mais'), 'Adicionar cartão'));
  if (!faturas.length) return [topo, h('div', { class: 'vazio' }, h('h2', {}, 'Nenhum cartão ainda'), h('p', {}, 'Os cartões aparecem aqui quando há uma compra no crédito com o banco informado, ou a fatura importada.'))];
  // O de maior fatura fica na frente do leque. Com um cartão só, ele já vem escolhido.
  const leque = [...faturas].reverse(), daVez = () => (faturas.length === 1 ? faturas[0] : faturas.find((c) => chaveDe(c) === E.cartaoEscolhido) || null);
  const nome = (m) => nomeMes(m, m.slice(0, 4) === hoje.slice(0, 4) ? { month: 'long' } : { month: 'long', year: 'numeric' });

  const geral = () => {
    const comData = faturas.filter((c) => c.vence).sort((a, b) => a.vence.localeCompare(b.vence)), sem = faturas.length - comData.length;
    return h('section', { class: 'painel detalhe-cartao' }, h('h2', {}, 'Todos os cartões'), h('p', { class: 'fraco' }, 'Faturas atuais somadas'), h('p', { class: 'grande' }, reais(faturas.reduce((s, c) => s + c.total, 0))),
      comData.length > 0 && [h('h3', {}, 'Próximos vencimentos'), h('ul', { class: 'lista' }, comData.map((c) => h('li', {}, logoDe(c.instituicao), h('span', { class: 'meio' }, c.instituicao, h('small', {}, h('span', {}, `${c.situacao === 'fechada' ? 'fechada' : 'aberta'}, vence ${diaMes(c.vence)}`), c.pessoa && h('span', {}, c.pessoa))), h('span', { class: 'valor' }, reais(c.total)))))],
      sem > 0 && h('p', { class: 'fraco' }, `${sem === 1 ? 'Um cartão está' : `${sem} cartões estão`} sem o dia do vencimento: conta só as compras deste mês.`));
  };
  const detalhe = () => {
    const c = daVez(); if (!c) return geral();
    const semData = c.situacao === 'sem-data', compras = comprasDaFatura(c, cartoes, E.movs, futuras);
    const abrir = () => { E.porFatura = false; irPara('gastos', '', { conta: c.instituicao, pessoa: c.pessoa || '', meio: 'fatura', de: c.de, ate: c.ate }); };
    return h('section', { class: 'painel detalhe-cartao' },
      h('div', { class: 'titulo-detalhe' }, h('h2', {}, c.instituicao, c.pessoa && h('small', {}, c.pessoa)), manda && botaoIcone('editar', `Mudar os dias da fatura do ${c.instituicao}${c.pessoa ? ` de ${c.pessoa}` : ''}`, () => janelaDias(E, c, p))),
      h('p', { class: 'fraco' }, semData ? 'Compras deste mês' : c.situacao === 'fechada' ? 'Fatura fechada' : 'Fatura aberta'), h('p', { class: 'grande' }, reais(c.total)), diferenca(c.total, c.anterior, { contra: 'vs fatura anterior' }),
      semData ? h('p', { class: 'fraco' }, manda ? 'Informe o vencimento no lápis para ver a fatura certa.' : 'Vencimento não informado.')
        : h('dl', { class: 'dias-fatura' }, h('div', {}, h('dt', {}, 'Vence'), h('dd', {}, diaMes(c.vence))), h('div', {}, h('dt', {}, c.situacao === 'fechada' ? 'Fechou' : 'Fecha'), h('dd', {}, diaMes(c.fecha))), c.situacao === 'fechada' && h('div', {}, h('dt', {}, 'Aberta agora'), h('dd', {}, reais(c.aberta.total)))),
      compras.length ? [h('ul', { class: 'lista' }, compras.slice(0, 5).map((x) => h('li', {}, iconeTag(x.tag), h('span', { class: 'meio' }, x.nome || lugar(x.mov, E.nomes) || x.mov.descricao, h('small', {}, h('span', {}, x.prevista ? `parcela ${x.parcela}, ainda vem` : diaMes(x.data)))), h('span', { class: 'valor' }, reais(x.valor))))),
        h('button', { type: 'button', class: 'ver-compras', onclick: abrir }, 'Ver todas as compras')] : h('p', { class: 'fraco' }, 'Nenhuma compra nesta fatura.'));
  };
  const parcelas = () => {
    const c = daVez(), lista = c ? proximasFaturas(futuras.filter((x) => x.cartao && chaveDe(x.cartao) === chaveDe(c)), hoje) : proximas;
    const seguinte = lista[0], depois = lista.slice(1), maior = Math.max(1, ...depois.map((x) => x.total)), itens = seguinte?.itens || [], ver = E.todasParcelas ? itens : itens.slice(0, 8), meses = E.todosMesesFatura ? depois : depois.slice(0, 6);
    return h('div', { class: 'parcelas-cartao' },
      h('div', { class: 'duas iguais' },
        h('section', { class: 'painel proxima-fatura' }, h('h2', {}, seguinte ? `Já comprometido em ${nome(seguinte.mes)}` : 'Próximas faturas'),
          seguinte ? [h('p', { class: 'fraco' }, 'Parcelas de compras que você já fez, na fatura depois da atual.'), h('p', { class: 'grande' }, reais(seguinte.total)),
            h('ul', { class: 'lista' }, ver.map((x) => h('li', {}, logoDe(x.instituicao), h('span', { class: 'meio' }, x.nome, h('small', {}, h('span', {}, `parcela ${x.parcela}`), h('span', {}, x.instituicao || 'Cartão não informado'))), h('span', { class: 'valor' }, reais(x.valor))))),
            itens.length > 8 && h('button', { class: 'link', onclick: () => { E.todasParcelas = !E.todasParcelas; desenhar(); } }, E.todasParcelas ? 'Mostrar menos' : `Mostrar todas as ${itens.length}`)]
            : h('p', { class: 'fraco' }, 'Nenhuma parcela para depois da fatura atual.')),
        depois.length > 0 && h('section', { class: 'painel' }, h('h2', {}, 'As faturas seguintes'), h('p', { class: 'fraco' }, 'Só parcelas já assumidas. As compras novas entram por cima.'),
          h('ul', { class: 'ranking' }, meses.map((x) => h('li', {}, h('div', {}, h('span', { class: 'nome' }, nome(x.mes)), h('span', { class: 'parte' }, `${x.itens.length} ${x.itens.length === 1 ? 'parcela' : 'parcelas'}`), h('span', { class: 'valor' }, reais(x.total)), barra(x.total / maior))))),
          depois.length > 6 && h('button', { class: 'link', onclick: () => { E.todosMesesFatura = !E.todosMesesFatura; desenhar(); } }, E.todosMesesFatura ? 'Mostrar menos' : `Mostrar todos os ${depois.length} meses`))));
  };
  // Trocar de cartão refaz só as informações: os cartões continuam na tela para se mover.
  let info = detalhe(), vem = parcelas();
  const { tudo } = carteira(leque, daVez() && chaveDe(daVez()), (k) => {
    E.cartaoEscolhido = k; E.todasParcelas = E.todosMesesFatura = false;
    const a = detalhe(), b = parcelas(); for (const x of [a, b]) x.classList.add('chegando'); info.replaceWith(a); vem.replaceWith(b); info = a; vem = b;
  });
  return [topo, h('div', { class: 'tela-carteira' }, tudo, info),
    h('p', { class: 'fraco nota' }, 'O valor soma as compras lançadas no Fynance. Quando o banco informa o total da fatura fechada, vale o do banco.'), vem];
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
