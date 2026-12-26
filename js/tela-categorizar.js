// Dentro de Conferir: completa o que só existe na fatura ou no extrato. As tags escolhidas para um lugar viram uma regra.
import * as db from './dados.js';
import { h, botaoIcone } from './ui.js';
import { dataBR, reais, hojeISO, semAcento } from './regras.js';
import { categorias } from './categorias.js';
import { camposTags, comLigadas, tagsDe } from './tags.js';
import { faltando, semDetalhe } from './regras-categoria.js';
import { DUVIDA, ficha, frase, retirar, voltar } from './completar.js';

export const classificacao = (g) => [...tagsDe(g), `custo ${g.tipo_custo.toLowerCase()}`].filter(Boolean).join(' · ');
const vezes = (n) => `${n} ${n === 1 ? 'vez' : 'vezes'}`;

// A mesma lista serve a gastos e a ganhos. Regra de tags só existe para gasto.
function secaoIncompletos(E, pecas, natureza) {
  const ganho = natureza === 'ganho', aberto = ganho ? 'completandoGanho' : 'completando', quantos = ganho ? 'limiteGanhos' : 'limiteCategorias';
  const { tentar, recarregar, avisar, desenhar } = pecas, hoje = hojeISO(), desde = E.categorizarTudo ? '0000' : `${Number(hoje.slice(0, 4)) - 1}${hoje.slice(4)}`;
  const fora = new Set([...E.duvidas.map((t) => t.id), ...E.sugestoes.map((s) => (ganho ? s.transferencia_id : s.compra_id))]), lista = semDetalhe(E.movs, ganho ? E.ganhos : E.gastos, hoje, ganho ? {} : E.nomes, desde, fora, natureza), ops = categorias([...E.gastos, ...E.regras_categoria]);
  const limite = E[quantos] || 15, visiveis = lista.slice(0, limite), prontas = ganho ? [] : lista.filter((l) => l.sugestao), total = lista.reduce((s, l) => s + l.total, 0);
  const gravarRegras = (linhas) => db.gravar('regras_categoria', linhas.map((l) => ({ controle_id: E.atual.id, texto: l.texto, ...camposTags(l.tags, true) })), 'controle_id,texto');
  const salvar = async (linhas) => { await gravarRegras(linhas); await recarregar(); avisar(linhas.length === 1 ? `Tags salvas: ${linhas[0].tags.join(', ')}.` : `${linhas.length} lugares com tags.`); };
  const seletor = (l) => { const s = h('select', { 'aria-label': `Tag de ${l.nome}`, onchange: () => s.value && tentar(() => salvar([{ texto: l.texto, tags: comLigadas([s.value]) }]), s) }, h('option', { value: '' }, 'Escolha'), (l.tags.length && !ops.includes(l.tags[0]) ? [l.tags[0], ...ops] : ops).map((c) => h('option', { value: c }, c))); s.value = l.tags[0] || ''; return s; };

  // Aberto, mostra cada lançamento do lugar e todos os campos. A pessoa diz se vale para um ou para todos.
  const abertura = (l) => {
    const f = ficha(E, l.movs[0], `${natureza}|${l.texto}`), varios = l.movs.length > 1;
    // Caixas de marcar: todos, os de mesmo valor ou os que a pessoa quiser.
    const caixas = varios ? l.movs.map((m) => ({ m, c: h('input', { type: 'checkbox', onchange: () => mudou() }) })) : [], todos = h('input', { type: 'checkbox', onchange: () => { for (const x of caixas) x.c.checked = todos.checked; mudou(); } });
    const marcados = () => caixas.filter((x) => x.c.checked).map((x) => x.m), conta = h('p', { class: 'fraco', role: 'status' });
    const mudou = () => { const ms = marcados(); todos.checked = ms.length === l.movs.length; todos.indeterminate = ms.length > 0 && !todos.checked; conta.textContent = ms.length ? `${ms.length} de ${l.movs.length} marcados, ${reais(ms.reduce((s, m) => s + Number(m.valor), 0))}` : 'Nenhum marcado'; f.para(ms.length ? ms : l.movs); };
    const iguais = [...new Set(l.movs.map((m) => Number(m.valor)))].map((x) => [x, l.movs.filter((m) => Number(m.valor) === x).length]).filter(([, n]) => n > 1 && n < l.movs.length);
    const vale = varios && h('fieldset', { class: 'vale' }, h('legend', {}, 'Vale para'), h('label', { class: 'marcar' }, todos, `Todos os ${l.movs.length} lançamentos${ganho ? '' : ' e as tags das próximas faturas'}`),
      iguais.length > 0 && h('div', { class: 'acoes' }, iguais.map(([x, n]) => h('button', { type: 'button', onclick: () => { for (const y of caixas) y.c.checked = Number(y.m.valor) === x; mudou(); } }, `Só os ${n} de ${reais(x)}`))),
      h('div', { class: 'escolhas' }, caixas.map(({ m, c }) => h('label', { class: 'marcar' }, c, `${dataBR(m.data)}, ${reais(m.valor)}`))), conta);
    const escolhidos = () => { if (!varios) return l.movs; const ms = marcados(); if (!ms.length) throw new Error('Marque para quais lançamentos vale.'); return ms; };
    mudou();
    return h('div', { class: 'aberta' }, h('p', { class: 'fraco' }, `No banco: ${l.movs[0].local}${varios ? '' : `, ${dataBR(l.movs[0].data)}`}`), vale, f.el,
      h('div', { class: 'acoes' }, h('button', { class: 'forte', onclick: (ev) => tentar(async () => {
        const pedidos = escolhidos(), movs = await f.salvar(pedidos), fora = pedidos.length - movs.length;
        if (!ganho && varios && pedidos.length === l.movs.length) await gravarRegras([{ texto: l.texto, tags: f.dados.tags }]);
        E[aberto] = null; await recarregar(); avisar(`${movs.length === 1 ? 'Lançamento completo.' : `${movs.length} lançamentos completos.`}${fora ? ` ${fora === 1 ? 'Um não fechou com os itens e continua' : `${fora} não fecharam com os itens e continuam`} na lista.` : ''}`);
      }, ev.target) }, 'Salvar'), h('button', { onclick: (ev) => tentar(async () => { await retirar(escolhidos()); E[aberto] = null; await recarregar(); avisar('Retirado da conferência. O valor continua na soma.'); }, ev.target) }, DUVIDA)));
  };
  const linha = (l) => {
    const aberta = E[aberto] === l.texto;
    return h('li', {}, h('span', { class: 'meio' }, l.nome, h('small', {}, h('span', {}, vezes(l.vezes)), h('span', {}, reais(l.total)), !ganho && semAcento(l.nome) !== l.texto && h('span', {}, `no banco: ${l.texto}`)),
      !aberta && h('small', { class: 'falta' }, frase(faltando({ local: l.nome, tags: l.tags }, ganho))),
      !ganho && !aberta && l.sugestao && h('button', { class: 'link', 'aria-label': `Usar ${l.sugestao.join(', ')} em ${l.nome}`, onclick: (ev) => tentar(() => salvar([{ texto: l.texto, tags: l.sugestao }]), ev.target) }, `Usar ${l.sugestao.join(', ')}`)),
    !ganho && !aberta && seletor(l), h('button', { 'data-foco': `completar-${l.movs[0].id}`, 'aria-expanded': String(aberta), 'aria-label': `${aberta ? 'Fechar' : 'Completar'} ${l.nome}`, onclick: () => { E[aberto] = aberta ? null : l.texto; desenhar(); } }, aberta ? 'Fechar' : 'Completar'), aberta && abertura(l));
  };
  const quando = E.categorizarTudo ? '' : ' nos últimos 12 meses';
  return h('section', { class: 'painel categorizar' }, h('h2', {}, ganho ? 'Ganhos incompletos' : 'Gastos incompletos'),
    h('p', { class: 'fraco' }, !lista.length ? (ganho ? `Tudo que entrou na conta${quando} já está completo.` : `Tudo que veio da fatura ou do extrato${quando} já está completo.`)
      : ganho ? `${lista.length} ${lista.length === 1 ? 'origem soma' : 'origens somam'} ${reais(total)}${quando}. Entraram na conta sem os dados do ganho.`
        : `${lista.length} ${lista.length === 1 ? 'lugar soma' : 'lugares somam'} ${reais(total)}${quando}. Vieram da fatura ou do extrato sem os dados da compra. A tag escolhida na lista vale para o passado e para as próximas faturas; em Completar, você informa o resto e coloca quantas tags quiser.`),
    prontas.length > 0 && h('button', { class: 'forte', onclick: (ev) => tentar(() => salvar(prontas.map((l) => ({ texto: l.texto, tags: l.sugestao }))), ev.target) }, `Aceitar ${prontas.length} ${prontas.length === 1 ? 'sugestão' : 'sugestões'} de tags`),
    lista.length > 0 && h('ul', { class: 'lista' }, visiveis.map(linha)),
    h('div', { class: 'acoes' }, lista.length > limite && h('button', { onclick: () => { E[quantos] = limite + 30; desenhar(); } }, `Mostrar mais (${lista.length - limite})`), !E.categorizarTudo && h('button', { class: 'link', onclick: () => { E.categorizarTudo = true; desenhar(); } }, 'Incluir anos anteriores')));
}

export function secaoCategorias(E, pecas) {
  const { tentar, recarregar } = pecas;
  return [secaoIncompletos(E, pecas, 'gasto'), secaoIncompletos(E, pecas, 'ganho'),
  E.duvidas.length > 0 && h('details', { class: 'painel categorizar' }, h('summary', {}, `Retirados por dúvida (${E.duvidas.length})`), h('p', { class: 'fraco' }, 'Continuam na soma, sem detalhe.'), h('ul', { class: 'lista' }, E.duvidas.map((t) => h('li', {}, h('span', { class: 'meio' }, t.descricao, h('small', {}, h('span', {}, dataBR(t.data)), h('span', {}, `${reais(t.valor)}${t.tipo === 'ganho' ? ' recebidos' : ''}`))),
    h('button', { 'aria-label': `Voltar ${t.descricao}`, onclick: (ev) => tentar(async () => { await voltar(t.id); await recarregar(); }, ev.target) }, 'Voltar'))))),
  E.regras_categoria.length > 0 && h('details', { class: 'painel dividas' }, h('summary', {}, `Regras salvas (${E.regras_categoria.length})`), h('ul', { class: 'lista' }, [...E.regras_categoria].sort((a, b) => a.texto.localeCompare(b.texto)).map((r) => h('li', {}, h('span', { class: 'meio' }, r.texto, h('small', {}, tagsDe(r).join(', '))), botaoIcone('fechar', `Apagar regra ${r.texto}`, (ev) => tentar(async () => { await db.apagarOnde('regras_categoria', { controle_id: E.atual.id, texto: r.texto }); await recarregar(); }, ev.currentTarget))))))].filter(Boolean);
}
