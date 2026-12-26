// Dentro de Conferir: completa o que só existe na fatura ou no extrato. A categoria escolhida para um lugar vira uma regra.
import * as db from './dados.js';
import { h, botaoIcone } from './ui.js';
import { dataBR, reais, hojeISO, semAcento } from './regras.js';
import { categorias, subcategorias } from './categorias.js';
import { semDetalhe } from './regras-categoria.js';
import { DUVIDA, faltas, ficha, frase, retirar, voltar } from './completar.js';

export const classificacao = (g) => [g.categoria, g.subcategoria, `custo ${g.tipo_custo.toLowerCase()}`].filter(Boolean).join(' · ');
export const precisaSub = (E, g) => !g.subcategoria && subcategorias(g.categoria, E.gastos).length > 0;
const vezes = (n) => `${n} ${n === 1 ? 'vez' : 'vezes'}`;

// Gastos iguais, já detalhados, em que só falta a subcategoria.
export function linhaSubcategoria(E, gs, { tentar, recarregar, avisar }) {
  const [g] = gs, s = h('select', { 'aria-label': `Subcategoria de ${g.descricao}`, onchange: () => s.value && tentar(async () => { await db.alterarVarios('gastos', gs.map((x) => x.id), { subcategoria: s.value }); await recarregar(); avisar(`Subcategoria salva: ${s.value}.`); }, s) },
    h('option', { value: '' }, 'Escolha'), subcategorias(g.categoria, E.gastos).map((x) => h('option', { value: x }, x)));
  return h('li', {}, h('span', { class: 'meio' }, g.descricao, h('small', {}, h('span', {}, classificacao(g)), h('span', {}, `${g.local}, ${dataBR(g.data)}`), h('span', {}, reais(gs.reduce((t, x) => t + Number(x.valor_total), 0))), gs.length > 1 && h('span', {}, vezes(gs.length))), h('small', { class: 'falta' }, frase(['subcategoria']))), s);
}
function secaoSubcategorias(E, pecas) {
  const grupos = new Map();
  for (const g of E.gastos) if (precisaSub(E, g)) { const k = `${semAcento(g.descricao)}|${semAcento(g.categoria)}`; if (grupos.has(k)) grupos.get(k).push(g); else grupos.set(k, [g]); }
  if (!grupos.size) return null;
  const lista = [...grupos.values()], limite = E.limiteSubcategorias || 15;
  return h('details', { class: 'painel categorizar', open: Boolean(E.subcategoriasAbertas), ontoggle: (ev) => { E.subcategoriasAbertas = ev.target.open; } }, h('summary', {}, `Gastos sem subcategoria (${lista.length})`),
    h('ul', { class: 'lista' }, lista.slice(0, limite).map((gs) => linhaSubcategoria(E, gs, pecas))),
    lista.length > limite && h('button', { onclick: () => { E.limiteSubcategorias = limite + 30; pecas.desenhar(); } }, `Mostrar mais (${lista.length - limite})`));
}

// A mesma lista serve a gastos e a ganhos. Regra de categoria só existe para gasto.
function secaoIncompletos(E, pecas, natureza) {
  const ganho = natureza === 'ganho', aberto = ganho ? 'completandoGanho' : 'completando', quantos = ganho ? 'limiteGanhos' : 'limiteCategorias';
  const { tentar, recarregar, avisar, desenhar } = pecas, hoje = hojeISO(), desde = E.categorizarTudo ? '0000' : `${Number(hoje.slice(0, 4)) - 1}${hoje.slice(4)}`;
  const fora = new Set([...E.duvidas.map((t) => t.id), ...E.sugestoes.map((s) => (ganho ? s.transferencia_id : s.compra_id))]), lista = semDetalhe(E.movs, ganho ? E.ganhos : E.gastos, hoje, ganho ? {} : E.nomes, desde, fora, natureza), ops = categorias([...E.gastos, ...E.regras_categoria]);
  const limite = E[quantos] || 15, visiveis = lista.slice(0, limite), prontas = ganho ? [] : lista.filter((l) => l.sugestao), total = lista.reduce((s, l) => s + l.total, 0);
  const gravarRegras = (linhas) => db.gravar('regras_categoria', linhas.map((l) => ({ controle_id: E.atual.id, ...l })), 'controle_id,texto');
  const salvar = async (linhas) => { await gravarRegras(linhas); await recarregar(); avisar(linhas.length === 1 ? `Categoria salva: ${linhas[0].categoria}.` : `${linhas.length} lugares com categoria.`); };
  const seletor = (l) => { const s = h('select', { 'aria-label': `Categoria de ${l.nome}`, onchange: () => s.value && tentar(() => salvar([{ texto: l.texto, categoria: s.value }]), s) }, h('option', { value: '' }, 'Escolha'), (l.categoria && !ops.includes(l.categoria) ? [l.categoria, ...ops] : ops).map((c) => h('option', { value: c }, c))); s.value = l.categoria || ''; return s; };

  // Aberto, mostra cada lançamento do lugar e todos os campos. A pessoa diz se vale para um ou para todos.
  const abertura = (l) => {
    const f = ficha(E, l.movs[0], `${natureza}|${l.texto}`), varios = l.movs.length > 1;
    // Caixas de marcar: todos, os de mesmo valor ou os que a pessoa quiser.
    const caixas = varios ? l.movs.map((m) => ({ m, c: h('input', { type: 'checkbox', onchange: () => mudou() }) })) : [], todos = h('input', { type: 'checkbox', onchange: () => { for (const x of caixas) x.c.checked = todos.checked; mudou(); } });
    const marcados = () => caixas.filter((x) => x.c.checked).map((x) => x.m), conta = h('p', { class: 'fraco', role: 'status' });
    const mudou = () => { const ms = marcados(); todos.checked = ms.length === l.movs.length; todos.indeterminate = ms.length > 0 && !todos.checked; conta.textContent = ms.length ? `${ms.length} de ${l.movs.length} marcados, ${reais(ms.reduce((s, m) => s + Number(m.valor), 0))}` : 'Nenhum marcado'; f.para(ms.length ? ms : l.movs); };
    const iguais = [...new Set(l.movs.map((m) => Number(m.valor)))].map((x) => [x, l.movs.filter((m) => Number(m.valor) === x).length]).filter(([, n]) => n > 1 && n < l.movs.length);
    const vale = varios && h('fieldset', { class: 'vale' }, h('legend', {}, 'Vale para'), h('label', { class: 'marcar' }, todos, `Todos os ${l.movs.length} lançamentos${ganho ? '' : ' e a categoria das próximas faturas'}`),
      iguais.length > 0 && h('div', { class: 'acoes' }, iguais.map(([x, n]) => h('button', { type: 'button', onclick: () => { for (const y of caixas) y.c.checked = Number(y.m.valor) === x; mudou(); } }, `Só os ${n} de ${reais(x)}`))),
      h('div', { class: 'escolhas' }, caixas.map(({ m, c }) => h('label', { class: 'marcar' }, c, `${dataBR(m.data)}, ${reais(m.valor)}`))), conta);
    const escolhidos = () => { if (!varios) return l.movs; const ms = marcados(); if (!ms.length) throw new Error('Marque para quais lançamentos vale.'); return ms; };
    mudou();
    return h('div', { class: 'aberta' }, h('p', { class: 'fraco' }, `No banco: ${l.movs[0].local}${varios ? '' : `, ${dataBR(l.movs[0].data)}`}`), vale, f.el,
      h('div', { class: 'acoes' }, h('button', { class: 'forte', onclick: (ev) => tentar(async () => {
        const pedidos = escolhidos(), movs = await f.salvar(pedidos), fora = pedidos.length - movs.length;
        if (!ganho && varios && pedidos.length === l.movs.length) await gravarRegras([{ texto: l.texto, categoria: f.dados.categoria }]);
        E[aberto] = null; await recarregar(); avisar(`${movs.length === 1 ? 'Lançamento completo.' : `${movs.length} lançamentos completos.`}${fora ? ` ${fora === 1 ? 'Um não fechou com os itens e continua' : `${fora} não fecharam com os itens e continuam`} na lista.` : ''}`);
      }, ev.target) }, 'Salvar'), h('button', { onclick: (ev) => tentar(async () => { await retirar(escolhidos()); E[aberto] = null; await recarregar(); avisar('Retirado da conferência. O valor continua na soma.'); }, ev.target) }, DUVIDA)));
  };
  const linha = (l) => {
    const aberta = E[aberto] === l.texto;
    return h('li', {}, h('span', { class: 'meio' }, l.nome, h('small', {}, h('span', {}, vezes(l.vezes)), h('span', {}, reais(l.total)), !ganho && semAcento(l.nome) !== l.texto && h('span', {}, `no banco: ${l.texto}`)),
      !aberta && h('small', { class: 'falta' }, frase(faltas(E, { local: l.nome, categoria: l.categoria }, ganho))),
      !ganho && !aberta && l.sugestao && h('button', { class: 'link', 'aria-label': `Usar ${l.sugestao} em ${l.nome}`, onclick: (ev) => tentar(() => salvar([{ texto: l.texto, categoria: l.sugestao }]), ev.target) }, `Usar ${l.sugestao}`)),
    !ganho && !aberta && seletor(l), h('button', { 'data-foco': `completar-${l.movs[0].id}`, 'aria-expanded': String(aberta), 'aria-label': `${aberta ? 'Fechar' : 'Completar'} ${l.nome}`, onclick: () => { E[aberto] = aberta ? null : l.texto; desenhar(); } }, aberta ? 'Fechar' : 'Completar'), aberta && abertura(l));
  };
  const quando = E.categorizarTudo ? '' : ' nos últimos 12 meses';
  return h('section', { class: 'painel categorizar' }, h('h2', {}, ganho ? 'Ganhos incompletos' : 'Gastos incompletos'),
    h('p', { class: 'fraco' }, !lista.length ? (ganho ? `Tudo que entrou na conta${quando} já está completo.` : `Tudo que veio da fatura ou do extrato${quando} já está completo.`)
      : ganho ? `${lista.length} ${lista.length === 1 ? 'origem soma' : 'origens somam'} ${reais(total)}${quando}. Entraram na conta sem os dados do ganho.`
        : `${lista.length} ${lista.length === 1 ? 'lugar soma' : 'lugares somam'} ${reais(total)}${quando}. Vieram da fatura ou do extrato sem os dados da compra. A categoria escolhida na lista vale para o passado e para as próximas faturas; em Completar, você informa o resto.`),
    prontas.length > 0 && h('button', { class: 'forte', onclick: (ev) => tentar(() => salvar(prontas.map((l) => ({ texto: l.texto, categoria: l.sugestao }))), ev.target) }, `Aceitar ${prontas.length} ${prontas.length === 1 ? 'sugestão' : 'sugestões'} de categoria`),
    lista.length > 0 && h('ul', { class: 'lista' }, visiveis.map(linha)),
    h('div', { class: 'acoes' }, lista.length > limite && h('button', { onclick: () => { E[quantos] = limite + 30; desenhar(); } }, `Mostrar mais (${lista.length - limite})`), !E.categorizarTudo && h('button', { class: 'link', onclick: () => { E.categorizarTudo = true; desenhar(); } }, 'Incluir anos anteriores')));
}

export function secaoCategorias(E, pecas) {
  const { tentar, recarregar } = pecas;
  return [secaoIncompletos(E, pecas, 'gasto'), secaoIncompletos(E, pecas, 'ganho'),
  secaoSubcategorias(E, pecas),
  E.duvidas.length > 0 && h('details', { class: 'painel categorizar' }, h('summary', {}, `Retirados por dúvida (${E.duvidas.length})`), h('p', { class: 'fraco' }, 'Continuam na soma, sem detalhe.'), h('ul', { class: 'lista' }, E.duvidas.map((t) => h('li', {}, h('span', { class: 'meio' }, t.descricao, h('small', {}, h('span', {}, dataBR(t.data)), h('span', {}, `${reais(t.valor)}${t.tipo === 'ganho' ? ' recebidos' : ''}`))),
    h('button', { 'aria-label': `Voltar ${t.descricao}`, onclick: (ev) => tentar(async () => { await voltar(t.id); await recarregar(); }, ev.target) }, 'Voltar'))))),
  E.regras_categoria.length > 0 && h('details', { class: 'painel dividas' }, h('summary', {}, `Regras salvas (${E.regras_categoria.length})`), h('ul', { class: 'lista' }, [...E.regras_categoria].sort((a, b) => a.texto.localeCompare(b.texto)).map((r) => h('li', {}, h('span', { class: 'meio' }, r.texto, h('small', {}, r.categoria)), botaoIcone('fechar', `Apagar regra ${r.texto}`, (ev) => tentar(async () => { await db.apagarOnde('regras_categoria', { controle_id: E.atual.id, texto: r.texto }); await recarregar(); }, ev.currentTarget))))))].filter(Boolean);
}
