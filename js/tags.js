// Tags dos lançamentos, sem tela. Testadas em tests/tags.test.mjs.
// A primeira tag é a principal: cada lançamento tem uma só, então os gráficos por tag principal somam o total exato.
// As outras servem para cruzar assuntos: o IPTU é Moradia e também Imposto. Por isso as somas por tag podem se repetir.
import { semAcento } from './regras.js';
import { CATEGORIAS, categoriasGanhos } from './categorias.js';

export const SEM_DETALHE = 'Sem detalhe', MAX_TAGS = 20;
const chave = (t) => semAcento(t || '').trim();
// Uma tag que sempre traz outra junto. A pessoa pode tirar a que não quiser. O banco usa a mesma lista (banco/022).
const LIGADAS = new Map([...['IPTU', 'IPVA e licenciamento', 'INSS', 'Imposto de Renda', 'IOF', 'MEI', 'Taxas do governo', 'Contribuição sindical'].map((t) => [chave(t), 'Imposto']), [chave('Multa por atraso'), 'Multa']]);

// Tira espaços, vazias e repetidas, sem mudar a ordem.
export function limparTags(tags, max = MAX_TAGS) {
  const r = new Map(); for (const t of tags) { const s = String(t || '').replace(/\s+/g, ' ').trim().slice(0, 60).trim(); if (s && !r.has(chave(s))) r.set(chave(s), s); }
  return [...r.values()].slice(0, max);
}
export const comLigadas = (tags) => limparTags([...tags, ...tags.map((t) => LIGADAS.get(chave(t)))]);
// Registro antigo, da leitura de notas ou da importação ainda chega com categoria e subcategoria.
export const tagsDe = (l) => (l.tags?.length ? l.tags : comLigadas([l.categoria, l.subcategoria, l.etiqueta]));
export const comTags = (l) => { const tags = tagsDe(l); return { ...l, tags, categoria: tags[0] || l.categoria }; };
export const temTag = (l, tag) => { const k = chave(tag); return tagsDe(l).some((t) => chave(t) === k); };
export const temTodas = (l, tags) => tags.every((t) => temTag(l, t));
// Campos gravados. categoria e subcategoria continuam no banco como cópia das duas primeiras tags.
export const camposTags = (tags, ganho = false) => ({ tags, categoria: tags[0], ...(ganho ? {} : { subcategoria: tags[1] || null, etiqueta: null }) });

const memo = new WeakMap();
// Todas as tags já usadas, das mais usadas para as menos usadas, com as que costumam vir junto.
function usos(lista) {
  if (memo.has(lista)) return memo.get(lista);
  const r = new Map();
  for (const l of lista) { const ts = tagsDe(l); for (const t of ts) { if (t === SEM_DETALHE) continue; const k = chave(t), u = r.get(k) || { nome: t, n: 0, principal: 0, junto: new Map() }; u.n++; if (t === ts[0]) u.principal++; for (const o of ts) if (o !== t) u.junto.set(chave(o), (u.junto.get(chave(o)) || 0) + 1); r.set(k, u); } }
  memo.set(lista, r); return r;
}
const alfabetica = (a, b) => a.localeCompare(b, 'pt-BR');
export const todasTags = (lista, ganho = false) => limparTags([...[...usos(lista).values()].map((u) => u.nome), ...(ganho ? categoriasGanhos(lista) : Object.entries(CATEGORIAS).flat(2))], Infinity).sort(alfabetica);
export const tagsUsadas = (lista) => [...usos(lista).values()].map((u) => u.nome).sort(alfabetica);
// O nome já usado vale mais do que uma grafia nova: "imposto" vira "Imposto".
export const nomeTag = (texto, opcoes) => { const [t] = limparTags([texto]); return t && (opcoes.find((o) => chave(o) === chave(t)) || t); };

// Sugestões para o que já foi escolhido: sem nada, as principais mais usadas; depois, as que costumam vir junto.
export function sugerirTags(escolhidas, lista, ganho = false, max = 6) {
  const u = usos(lista), tem = new Set(escolhidas.map(chave)), pontos = new Map();
  const somar = (nome, n) => { const k = chave(nome); if (k && !tem.has(k)) pontos.set(k, { nome: u.get(k)?.nome || nome, n: (pontos.get(k)?.n || 0) + n }); };
  if (!escolhidas.length) { for (const x of u.values()) if (x.principal) somar(x.nome, x.principal); for (const c of ganho ? categoriasGanhos(lista) : Object.keys(CATEGORIAS)) somar(c, 0.1); }
  for (const e of escolhidas) {
    for (const [k, n] of u.get(chave(e))?.junto || []) somar(u.get(k)?.nome || k, n);
    if (!ganho) for (const s of Object.entries(CATEGORIAS).find(([c]) => chave(c) === chave(e))?.[1] || []) somar(s, 0.1);
  }
  return [...pontos.values()].sort((a, b) => b.n - a.n).slice(0, max).map((x) => x.nome);
}

const centavos = (n) => Math.round(n * 100) / 100;
// Itens da mesma nota são uma compra só.
export const notaDe = (m) => (m.detalhado ? `${m.data}|${semAcento(m.local)}` : m.id);
// Soma de cada tag. Um lançamento com três tags entra nas três.
export function porTag(movs, menos = []) {
  const r = new Map(), fora = new Set(menos.map(chave));
  for (const m of movs) for (const t of tagsDe(m)) { const k = chave(t); if (fora.has(k)) continue; const g = r.get(k) || { nome: t, total: 0, vezes: 0, notas: new Set() }; g.total += Number(m.valor); g.vezes++; g.notas.add(notaDe(m)); r.set(k, g); }
  return [...r.values()].map(({ notas, ...g }) => ({ ...g, compras: notas.size, total: centavos(g.total) })).filter((g) => g.total > 0).sort((a, b) => b.total - a.total);
}
// Tudo que tem todas as tags escolhidas no período. O que ainda não foi pago aparece à parte.
export function analisarTags(movs, tags, ini, fim, hoje) {
  const todos = movs.filter((m) => m.data >= ini && m.data <= fim && temTodas(m, tags)), pagos = todos.filter((m) => !m.a_pagar && m.data <= hoje), soma = (ls) => centavos(ls.reduce((s, m) => s + Number(m.valor), 0));
  const gastos = pagos.filter((m) => m.natureza === 'gasto'), ganhos = pagos.filter((m) => m.natureza === 'ganho'), datas = pagos.map((m) => m.data).sort();
  return { pagos, gastos: soma(gastos), ganhos: soma(ganhos), nGastos: gastos.length, nGanhos: ganhos.length, aPagar: soma(todos.filter((m) => m.natureza === 'gasto' && !pagos.includes(m))), de: datas[0], ate: datas.at(-1), juntoGastos: porTag(gastos, tags), juntoGanhos: porTag(ganhos, tags) };
}
