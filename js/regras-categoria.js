// Categoria para o que só existe na fatura ou no extrato. A regra é aplicada na leitura, sem mudar o que veio do banco.
import { semAcento } from './regras.js';
import { nomeLocal } from './metricas.js';
import { lugar } from './painel.js';

// A regra mais específica vence.
export function aplicarRegras(movs, regras) {
  if (!regras.length) return movs;
  const ordem = [...regras].sort((a, b) => b.texto.length - a.texto.length), memo = new Map();
  const achar = (local) => { if (!memo.has(local)) { const n = semAcento(nomeLocal(local)), t = semAcento(local); memo.set(local, ordem.find((r) => n.includes(r.texto) || t.includes(r.texto))?.categoria || null); } return memo.get(local); };
  return movs.map((m) => { if (m.detalhado || m.natureza !== 'gasto' || m.categoria !== 'Sem detalhe') return m; const c = achar(m.local); return c ? { ...m, categoria: c, regra: true } : m; });
}
// O texto da regra é o nome limpo do banco, para valer nas próximas faturas.
export const textoRegra = (local) => semAcento(nomeLocal(local)).trim().slice(0, 120);

const vazios = (campos) => campos.filter(([x]) => !String(x || '').trim()).map(([, nome]) => nome);
// O que falta em uma compra ou em um ganho, na ordem em que os campos aparecem.
export const faltando = (v, temSubcategoria = true, ganho = false) => ganho ? vazios([[v.local, 'de quem veio'], [v.descricao, 'o que foi'], [v.categoria, 'categoria'], [v.tipo, 'tipo de ganho']]) : vazios([[v.local, 'local'], [v.descricao, 'o que foi'], [v.categoria, 'categoria'], [v.subcategoria || !temSubcategoria, 'subcategoria'], [v.tipo, 'tipo de custo']]);

// Como a pessoa costuma classificar um lugar: a categoria com pelo menos 60% do valor, no lançamento mais recente dela.
export function classificacaoDoLocal(local, gastos) {
  const quanto = (g) => Number(g.valor_total ?? g.valor);
  const n = semAcento(local).trim(), daqui = gastos.filter((g) => semAcento(g.local).trim() === n), votos = {}; let total = 0;
  for (const g of daqui) { votos[g.categoria] = (votos[g.categoria] || 0) + quanto(g); total += quanto(g); }
  const [melhor] = Object.entries(votos).sort((a, b) => b[1] - a[1]);
  if (!melhor || melhor[1] < total * 0.6) return null;
  return daqui.filter((g) => g.categoria === melhor[0]).reduce((a, g) => (g.data > a.data ? g : a));
}

// Lugares que só existem na fatura ou no extrato, do que mais pesa para o que menos pesa. "fora" são os lançamentos tratados em outra parte da tela.
export function semDetalhe(movs, gastos, hoje, nomes = {}, desde = '0000', fora = new Set(), natureza = 'gasto') {
  const r = new Map(), ganho = natureza === 'ganho';
  for (const m of movs) {
    if (m.detalhado || m.natureza !== natureza || m.conferir || m.data > hoje || m.data < desde || fora.has(m.id)) continue;
    const nome = lugar(m, nomes), texto = ganho ? semAcento(nome) : textoRegra(m.local); if (texto.length < 3) continue; // no ganho, o texto do banco traz conta e documento de quem mandou
    const g = r.get(texto) || { texto, nome, categoria: m.regra || m.categoria !== 'Sem detalhe' ? m.categoria : null, total: 0, movs: [] }; g.total += Number(m.valor); g.movs.push(m); r.set(texto, g);
  }
  const memo = new Map(), porLocal = gastos.reduce((t, g) => { const k = semAcento(g.local).trim(); if (t.has(k)) t.get(k).push(g); else t.set(k, [g]); return t; }, new Map());
  const sugerir = (nome) => { const k = semAcento(nome).trim(); if (!memo.has(k)) memo.set(k, classificacaoDoLocal(nome, porLocal.get(k) || [])?.categoria || null); return memo.get(k); };
  return [...r.values()].map((g) => ({ ...g, vezes: g.movs.length, movs: g.movs.sort((a, b) => b.data.localeCompare(a.data)), total: Math.round(g.total * 100) / 100, sugestao: g.categoria ? null : sugerir(g.nome) })).sort((a, b) => b.total - a.total);
}

const cents = (n) => Math.round(Number(n || 0) * 100);
// Quais itens separados entram em um pagamento: o principal entra sempre, e dos outros, só os que fazem a conta fechar no centavo.
// Devolve as posições, ou null quando não fecha ou quando há mais de um jeito de fechar.
export function repartirPagamento(valor, principal, outros) {
  const falta = cents(valor) - cents(principal), jeitos = [];
  if (!(cents(principal) > 0) || falta < 0) return null;
  for (let b = 0; b < 2 ** outros.length; b++) { const usados = outros.map((_, i) => i).filter((i) => b & (1 << i)); if (usados.reduce((s, i) => s + cents(outros[i]), 0) === falta) jeitos.push(usados); }
  return jeitos.length === 1 ? jeitos[0] : null;
}

// O item principal que já estava anotado, de um pagamento ainda sem ligação: é ligado em vez de criado, para não somar duas vezes.
// Vale o mesmo lugar e valor, até 40 dias antes ou 5 depois do pagamento, uma vez cada.
export function jaAnotados(movs, gastos, local, valor) {
  const r = new Map(), usados = new Set(), dias = (a, b) => (Date.parse(a) - Date.parse(b)) / 864e5, combina = (a, b) => !a || !b || a === b;
  const livres = gastos.filter((g) => !g.transacao_id && !g.a_pagar && !g.compra && !['desconto', 'dryver'].includes(g.fonte) && semAcento(g.local).trim() === semAcento(local).trim() && cents(g.valor_total) === cents(valor));
  for (const m of [...movs].sort((a, b) => a.data.localeCompare(b.data) || b.valor - a.valor)) {
    const [g] = livres.filter((x) => { const d = dias(m.data, x.data); return !usados.has(x.id) && d >= -5 && d <= 40 && combina(x.pagador, m.pagador) && combina(x.instituicao, m.instituicao); }).sort((a, b) => Math.abs(dias(m.data, a.data)) - Math.abs(dias(m.data, b.data)));
    if (g) { usados.add(g.id); r.set(m.id, g); }
  }
  return r;
}
