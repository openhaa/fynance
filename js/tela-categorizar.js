// Dentro de Conferir: dá categoria ao que só existe na fatura ou no extrato. Cada escolha vira uma regra.
import * as db from './dados.js';
import { h, botaoIcone } from './ui.js';
import { reais, hojeISO, semAcento } from './regras.js';
import { categorias } from './categorias.js';
import { semCategoria } from './regras-categoria.js';

export function secaoCategorias(E, { tentar, recarregar, avisar, desenhar }) {
  const hoje = hojeISO(), desde = E.categorizarTudo ? '0000' : `${Number(hoje.slice(0, 4)) - 1}${hoje.slice(4)}`, lista = semCategoria(E.movs, E.gastos, hoje, E.nomes, desde), ops = categorias([...E.gastos, ...E.regras_categoria]);
  const limite = E.limiteCategorias || 15, visiveis = lista.slice(0, limite), prontas = lista.filter((l) => l.sugestao), total = lista.reduce((s, l) => s + l.total, 0);
  const salvar = async (linhas) => { await db.gravar('regras_categoria', linhas.map((l) => ({ controle_id: E.atual.id, ...l })), 'controle_id,texto'); await recarregar(); avisar(linhas.length === 1 ? `Categoria salva: ${linhas[0].categoria}.` : `${linhas.length} lugares com categoria.`); };
  const seletor = (l) => { const s = h('select', { 'aria-label': `Categoria de ${l.nome}`, onchange: () => s.value && tentar(() => salvar([{ texto: l.texto, categoria: s.value }]), s) }, h('option', { value: '' }, 'Escolha'), ops.map((c) => h('option', { value: c }, c))); return s; };
  return [h('section', { class: 'painel categorizar' }, h('h2', {}, 'Lugares sem categoria'),
    h('p', { class: 'fraco' }, lista.length ? `${lista.length} lugares somam ${reais(total)}${E.categorizarTudo ? '' : ' nos últimos 12 meses'}. A categoria escolhida vale para o passado e para as próximas faturas.` : 'Tudo que veio da fatura ou do extrato já tem categoria.'),
    prontas.length > 0 && h('button', { class: 'forte', onclick: (ev) => tentar(() => salvar(prontas.map((l) => ({ texto: l.texto, categoria: l.sugestao }))), ev.target) }, `Aceitar ${prontas.length} ${prontas.length === 1 ? 'sugestão' : 'sugestões'}`),
    lista.length > 0 && h('ul', { class: 'lista' }, visiveis.map((l) => h('li', {}, h('span', { class: 'meio' }, l.nome, h('small', {}, h('span', {}, `${l.vezes} ${l.vezes === 1 ? 'vez' : 'vezes'}`), h('span', {}, reais(l.total)), semAcento(l.nome) !== l.texto && h('span', {}, `no banco: ${l.texto}`)), l.sugestao && h('button', { class: 'link', 'aria-label': `Usar ${l.sugestao} em ${l.nome}`, onclick: (ev) => tentar(() => salvar([{ texto: l.texto, categoria: l.sugestao }]), ev.target) }, `Usar ${l.sugestao}`)), seletor(l)))),
    h('div', { class: 'acoes' }, lista.length > limite && h('button', { onclick: () => { E.limiteCategorias = limite + 30; desenhar(); } }, `Mostrar mais (${lista.length - limite})`), !E.categorizarTudo && h('button', { class: 'link', onclick: () => { E.categorizarTudo = true; desenhar(); } }, 'Incluir anos anteriores'))),
  E.regras_categoria.length > 0 && h('details', { class: 'painel dividas' }, h('summary', {}, `Regras salvas (${E.regras_categoria.length})`), h('ul', { class: 'lista' }, [...E.regras_categoria].sort((a, b) => a.texto.localeCompare(b.texto)).map((r) => h('li', {}, h('span', { class: 'meio' }, r.texto, h('small', {}, r.categoria)), botaoIcone('fechar', `Apagar regra ${r.texto}`, (ev) => tentar(async () => { await db.apagarOnde('regras_categoria', { controle_id: E.atual.id, texto: r.texto }); await recarregar(); }, ev.currentTarget))))))].filter(Boolean);
}
