// Métricas puras sobre os itens detalhados, testadas em tests/metricas.test.mjs.
import { semAcento } from './regras.js';
import { tagsDe, temTag } from './tags.js';

const iso = (d) => d.toISOString().slice(0, 10);
const dia = (s) => new Date(`${s}T00:00:00Z`);
const somaDias = (s, n) => { const d = dia(s); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
export const PERIODOS = [['semana', 'Semana'], ['mes', 'Mês'], ['ano', 'Ano'], ['tudo', 'Vida toda']];

// Semana de segunda a domingo. "tudo" não tem limites.
export function intervalo(tipo, ref) {
  if (tipo === 'semana') { const ini = somaDias(ref, -((dia(ref).getUTCDay() + 6) % 7)); return [ini, somaDias(ini, 6)]; }
  if (tipo === 'mes') { const d = dia(`${ref.slice(0, 7)}-01`); d.setUTCMonth(d.getUTCMonth() + 1); return [`${ref.slice(0, 7)}-01`, somaDias(iso(d), -1)]; }
  if (tipo === 'ano') return [`${ref.slice(0, 4)}-01-01`, `${ref.slice(0, 4)}-12-31`];
  return ['0000-01-01', '9999-12-31'];
}
export function vizinho(tipo, ref, passo) {
  const [ini, fim] = intervalo(tipo, ref);
  return passo < 0 ? somaDias(ini, -1) : somaDias(fim, 1);
}

export const chaveItem = (g) => `${semAcento(g.descricao).trim().replace(/\s+/g, ' ')}|${semAcento(g.medida || 'UN')}`;
const CONTAS = new Set(['juros', 'imposto', 'emprestimo', 'consorcio', 'servicos', 'juros e tarifas', 'emprestimo e consorcio', 'moradia', 'comunicacao', 'assinaturas', 'doacoes', 'investimento']);
export const ehConta = (g) => g.tipo_custo === 'Fixo' || tagsDe(g).some((t) => CONTAS.has(semAcento(t))) || /^(pagamento|aluguel)\b/.test(semAcento(g.descricao));

// Uma linha por compra. Parcelas seguidas do mesmo item e local viram uma compra só, com o preço cheio.
export function compras(gastos) {
  const saida = [], abertas = {};
  for (const g of [...gastos].sort((a, b) => a.data.localeCompare(b.data))) {
    const total = Number(g.valor_total), qtd = Number(g.quantidade) || 1;
    if (semAcento(g.medida || '') !== 'parcela') { saida.push({ ...g, total, qtd, preco: total / qtd, parcelas: 0 }); continue; }
    const k = `${chaveItem(g)}|${semAcento(g.local)}`, a = abertas[k];
    if (a && g.data <= somaDias(a.ultima, 45) && g.data > a.ultima) { a.total += total; a.preco = a.total; a.parcelas++; a.ultima = g.data; } else saida.push(abertas[k] = { ...g, medida: 'UN', total, qtd: 1, preco: total, parcelas: 1, ultima: g.data });
  }
  return saida;
}

// "Transferência enviada pelo Pix - Fulano - CPF" e "Loja - 2/10" ficam só com o nome.
export function nomeLocal(d) {
  const s = d.replace(/^antecipada - /i, '').replace(/ - (parcela )?\d+\/\d+$/i, '');
  const m = s.match(/^(?:transfer[eê?]ncia enviada[^-]*|pagamento de boleto efetuado|compra no d[eé?]bito[^-]*|pagamento efetuado) - ([^-]+)/i);
  const n = (m ? m[1] : s).trim(), c = CONHECIDOS.find(([re]) => re.test(n));
  return c ? c[1] : n;
}
const CONHECIDOS = [[/^uber/i, 'Uber'], [/ifood/i, 'iFood'], [/^merc(ado|pago?).?\*?\s*mercado?l/i, 'Mercado Livre'], [/^mercadoli/i, 'Mercado Livre'], [/^apple\.com/i, 'Apple'], [/^amazon/i, 'Amazon'], [/nutag/i, 'Pedágio e estacionamento (NuTag)']];

// Aprende o nome que a pessoa usa: compra ligada à fatura diz que "Sup Sao Vicente" é "Supermercado São Vicente".
export function apelidos(gastos) {
  const votos = {};
  for (const g of gastos) {
    if (!g.transacoes?.descricao) continue;
    if (CONHECIDOS.some(([, c]) => c === nomeLocal(g.transacoes.descricao))) continue;
    const v = votos[semAcento(nomeLocal(g.transacoes.descricao))] ||= {}; v[g.local] = (v[g.local] || 0) + 1;
  }
  return Object.fromEntries(Object.entries(votos).map(([k, v]) => {
    const [[nome, n]] = Object.entries(v).sort((a, b) => b[1] - a[1]), soma = Object.values(v).reduce((a, b) => a + b, 0);
    // Um voto só vale com nome parecido: valores pequenos coincidem por acaso.
    return [k, n / soma > 0.5 && (n > 1 || k.slice(0, 4) === semAcento(nome).slice(0, 4)) ? nome : null];
  }).filter(([, n]) => n));
}
const vaga = (c) => /^compras? diversas?$/.test(semAcento(c.descricao).trim());

export function metricas(todas, movs, { ini, fim, hoje, contas = false, nomes = {} }) {
  const ate = fim < hoje ? fim : hoje, dentro = (x) => x.data >= ini && x.data <= ate;
  const linhas = todas.filter((c) => dentro(c) && c.total > 0 && (contas || !ehConta(c))), itens = linhas.filter((c) => !vaga(c));
  const caros = [], vistos = new Set();
  for (const c of [...itens].sort((a, b) => b.preco - a.preco)) {
    const k = chaveItem(c); if (vistos.has(k)) continue;
    vistos.add(k); caros.push(c); if (caros.length === 5) break;
  }
  const porItem = {};
  for (const c of itens) {
    const i = porItem[chaveItem(c)] ||= { chave: chaveItem(c), nome: c.descricao, medida: c.medida, vezes: 0, qtd: 0, total: 0 };
    i.vezes++; i.qtd += c.qtd; i.total += c.total;
  }
  const comprados = Object.values(porItem).sort((a, b) => b.vezes - a.vezes || b.total - a.total).slice(0, 10);
  // Uma visita por dia e local. O que só existe na fatura ou no extrato entra pelo nome do banco.
  const porLocal = {};
  const visita = (nome, data, valor) => {
    const l = porLocal[semAcento(nome)] ||= { nome, dias: new Set(), total: 0 };
    l.dias.add(data); l.total += valor;
  };
  for (const c of linhas) visita(c.local, c.data, c.total);
  for (const m of movs) if (!m.detalhado && m.natureza === 'gasto' && !m.conferir && (m.categoria === 'Sem detalhe' || m.regra) && dentro(m)) { const n = nomeLocal(m.local); visita(nomes[semAcento(n)] || n, m.data, Number(m.valor)); }
  const locais = Object.values(porLocal).map((l) => ({ nome: l.nome, vezes: l.dias.size, total: l.total })).sort((a, b) => b.vezes - a.vezes || b.total - a.total).slice(0, 10);
  return { caros, comprados, locais, itens: itens.length };
}

// Multas por atraso, IPTU e multas de trânsito no período. O que ainda não foi pago aparece à parte.
const ASSUNTOS = [
  ['Multas por atraso', (g, d) => temTag(g, 'Multa por atraso') || (temTag(g, 'Juros e tarifas') && /^multa\b/.test(d))],
  ['IPTU', (g, d) => temTag(g, 'IPTU') || ((temTag(g, 'Moradia') || temTag(g, 'Imposto')) && /\biptu\b/.test(d))],
  ['Multas de trânsito', (g) => temTag(g, 'Transporte') && temTag(g, 'Multa')],
];
export function multasEImpostos(gastos, ini, fim, hoje) {
  const soma = (l) => Math.round(l.reduce((s, g) => s + Number(g.valor_total), 0) * 100) / 100;
  return ASSUNTOS.map(([nome, eh]) => {
    const itens = gastos.filter((g) => g.data >= ini && g.data <= fim && Number(g.valor_total) > 0 && eh(g, semAcento(g.descricao || ''))).sort((a, b) => b.data.localeCompare(a.data));
    const pagos = itens.filter((g) => !g.a_pagar && g.data <= hoje);
    return { nome, pagos, total: soma(pagos), aPagar: soma(itens.filter((g) => g.a_pagar)) };
  });
}

// Preço de um item ao longo do tempo e em cada mercado.
export function historico(todas, chave, hoje) {
  const pontos = todas.filter((c) => chaveItem(c) === chave && c.data <= hoje && c.preco > 0);
  if (!pontos.length) return null;
  const menor = pontos.reduce((a, b) => (b.preco <= a.preco ? b : a)), maior = pontos.reduce((a, b) => (b.preco >= a.preco ? b : a));
  const m = {};
  for (const p of pontos) { const l = m[semAcento(p.local)] ||= { nome: p.local, vezes: 0, soma: 0, qtd: 0 }; l.vezes++; l.soma += p.total; l.qtd += p.qtd; l.ultimo = p; }
  const mercados = Object.values(m).map((l) => ({ nome: l.nome, vezes: l.vezes, medio: l.soma / l.qtd, ultimo: l.ultimo.preco, data: l.ultimo.data })).sort((a, b) => a.medio - b.medio);
  const total = pontos.reduce((s, p) => s + p.total, 0), qtd = pontos.reduce((s, p) => s + p.qtd, 0);
  return { nome: pontos.at(-1).descricao, medida: pontos.at(-1).medida, pontos, menor, maior, medio: total / qtd, ultimo: pontos.at(-1), mercados };
}

// Todos os itens com preço, para a busca. Os mais comprados vêm primeiro.
export function catalogo(todas, hoje) {
  const r = {};
  for (const c of todas) {
    if (c.data > hoje || !(c.preco > 0) || vaga(c)) continue;
    const i = r[chaveItem(c)] ||= { chave: chaveItem(c), nome: c.descricao, medida: c.medida, vezes: 0, min: Infinity, max: 0, conta: ehConta(c) };
    i.vezes++; i.min = Math.min(i.min, c.preco); i.max = Math.max(i.max, c.preco);
  }
  return Object.values(r).sort((a, b) => b.vezes - a.vezes || a.nome.localeCompare(b.nome, 'pt-BR'));
}
