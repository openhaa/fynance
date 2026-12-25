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

// Lugares sem categoria, do que mais pesa para o que menos pesa. A sugestão vem do que a pessoa já lançou no mesmo lugar.
export function semCategoria(movs, gastos, hoje, nomes = {}, desde = '0000') {
  const votos = {}, r = new Map();
  for (const g of gastos) { const v = votos[semAcento(g.local)] ||= {}; v[g.categoria] = (v[g.categoria] || 0) + Number(g.valor_total); }
  for (const m of movs) {
    if (m.detalhado || m.natureza !== 'gasto' || m.categoria !== 'Sem detalhe' || m.data > hoje || m.data < desde) continue;
    const texto = textoRegra(m.local); if (texto.length < 3) continue;
    const g = r.get(texto) || { texto, nome: lugar(m, nomes), vezes: 0, total: 0, ultima: '' }; g.vezes++; g.total += Number(m.valor); if (m.data > g.ultima) g.ultima = m.data; r.set(texto, g);
  }
  return [...r.values()].map((g) => { const v = Object.entries(votos[semAcento(g.nome)] || {}).sort((a, b) => b[1] - a[1]), t = v.reduce((s, [, n]) => s + n, 0); return { ...g, total: Math.round(g.total * 100) / 100, sugestao: v.length && v[0][1] >= t * 0.6 ? v[0][0] : null }; }).sort((a, b) => b.total - a.total);
}
