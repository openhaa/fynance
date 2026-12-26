// Orçamento, reserva, metas, patrimônio e fim das dívidas. Regras puras, testadas em tests/painel.test.mjs.
import { semAcento } from './regras.js';
import { tagsDe } from './tags.js';
import { fimDoMes, mediana, mesesCheios, realizado, somar } from './painel.js';

const ate10 = (n) => Math.ceil(n / 10) * 10;
// Mediana dos três últimos meses completos, arredondada para cima. Um mês fora do comum não muda a sugestão.
export function sugerirOrcamento(movs, hoje) {
  const meses = mesesCheios(movs, hoje, 3).map((m) => m.mes), r = {};
  for (const m of movs) if (m.natureza === 'gasto' && realizado(m, hoje) && m.categoria !== 'Sem detalhe') { const i = meses.indexOf(m.data.slice(0, 7)); if (i >= 0) (r[m.categoria] ||= meses.map(() => 0))[i] += Number(m.valor); }
  return Object.fromEntries(Object.entries(r).map(([c, vs]) => [c, ate10(mediana(vs))]).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]));
}
export function orcamento(limites, movs, mes, hoje) {
  const dias = Number(fimDoMes(mes).slice(8)), atual = hoje.slice(0, 7), dia = mes < atual ? dias : mes > atual ? 0 : Number(hoje.slice(8)), restam = dias - dia, gasto = {}, noAno = {}, ano = mes.slice(0, 4), com = new Set(limites.map((l) => semAcento(l.categoria)));
  // Um gasto com duas tags com limite entra nos dois limites, mas uma vez só no total.
  let doMes = 0, doAno = 0, fora = 0;
  for (const m of movs) {
    if (m.natureza !== 'gasto' || !realizado(m, hoje) || !m.data.startsWith(ano) || m.data.slice(0, 7) > mes) continue;
    const ks = tagsDe(m).map(semAcento), v = Number(m.valor), agora = m.data.startsWith(mes), dentro = ks.some((k) => com.has(k));
    for (const k of ks) { noAno[k] = (noAno[k] || 0) + v; if (agora) gasto[k] = (gasto[k] || 0) + v; }
    if (dentro) { doAno += v; if (agora) doMes += v; } else if (agora && !ks.includes('sem detalhe')) fora += v;
  }
  const estado = (g, l) => (g > l ? 'passou' : g >= l * 0.85 ? 'perto' : 'dentro'), meses = Number(mes.slice(5));
  const linha = (nome, limite, g, a) => ({ nome, limite, gasto: g, parte: g / limite, estado: estado(g, limite), falta: Math.round((limite - g) * 100) / 100, porDia: restam > 0 && g < limite ? (limite - g) / restam : 0, ano: { gasto: a, limite: limite * meses } });
  const linhas = limites.map((l) => linha(l.categoria, Number(l.valor), somar([gasto[semAcento(l.categoria)] || 0]), somar([noAno[semAcento(l.categoria)] || 0]))).sort((a, b) => b.parte - a.parte);
  return { linhas, total: linhas.length ? linha('Total', somar(linhas.map((l) => l.limite)), somar([doMes]), somar([doAno])) : null, passoMes: dia / dias, restam, fora: somar([fora]), semDetalhe: somar([gasto['sem detalhe'] || 0]) };
}

// Meses até quitar, com juros compostos por mês. Nulo quando a parcela não cobre os juros.
export function quitacao(valor, jurosMes, parcela) {
  let saldo = Number(valor), meses = 0, juros = 0; const j = Number(jurosMes || 0) / 100, p = Number(parcela); if (!(p > 0) || !(saldo > 0)) return null;
  if (saldo * j >= p) return { nunca: true, jurosMes: somar([saldo * j]) };
  while (saldo > 0.005 && meses < 1200) { const x = saldo * j; juros += x; saldo = saldo + x - p; meses++; }
  return { meses, juros: somar([juros]), total: somar([Number(valor), juros]) };
}

// Valor de cada bem hoje e o patrimônio no fim de cada mês, sempre com o último saldo conhecido.
export function patrimonio(bens, saldos, hoje, dividas = 0, n = 12) {
  const por = new Map(bens.map((b) => [b.id, []])); for (const s of [...saldos].sort((a, b) => a.data.localeCompare(b.data))) por.get(s.bem_id)?.push(s);
  const em = (id, data) => por.get(id).findLast((s) => s.data <= data), lista = bens.map((b) => { const s = em(b.id, hoje); return { ...b, valor: s ? Number(s.valor) : 0, data: s?.data || null }; });
  const soma = (f) => somar(lista.filter(f).map((b) => b.valor)), tem = soma((b) => b.tipo !== 'financiamento'), financia = soma((b) => b.tipo === 'financiamento');
  const [a, m] = hoje.split('-').map(Number), linha = [];
  for (let i = n - 1; i >= 0; i--) {
    const t = a * 12 + m - 1 - i, mes = `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`, fim = i ? fimDoMes(mes) : hoje, vs = bens.map((b) => [b, em(b.id, fim)]).filter(([, s]) => s);
    if (vs.length) linha.push({ mes, valor: somar(vs.map(([b, s]) => (b.tipo === 'financiamento' ? -1 : 1) * Number(s.valor))) });
  }
  return { lista, tem, financia, dividas, liquido: somar([tem, -financia, -dividas]), reserva: soma((b) => b.reserva), linha };
}

export function meta(m, hoje) {
  const falta = Math.max(0, Number(m.valor) - Number(m.guardado)), [a, b] = hoje.split('-').map(Number), meses = m.prazo ? Math.max(0, Number(m.prazo.slice(0, 4)) * 12 + Number(m.prazo.slice(5, 7)) - a * 12 - b) : null;
  return { ...m, falta: somar([falta]), parte: Math.min(1, Number(m.guardado) / Number(m.valor)), meses, porMes: falta && meses != null ? somar([falta / Math.max(1, meses)]) : null, vencida: Boolean(m.prazo && m.prazo < hoje && falta) };
}

// Ordem para usar o dinheiro que sobra: parar de gastar mais do que ganha, contas em atraso, um mês guardado, dívidas, três meses guardados e metas.
export function plano({ movs, hoje, atraso, dividas, reserva, metas }) {
  const meses = mesesCheios(movs, hoje, 6), ganha = somar([mediana(meses.map((m) => m.ganhos))]), gasta = somar([mediana(meses.map((m) => m.gastos))]), sobra = somar([ganha, -gasta]);
  const faltaMetas = somar(metas.map((m) => Math.max(0, Number(m.valor) - Number(m.guardado))));
  const p = [
    { id: 'sobra', titulo: 'Gastar menos do que ganha', feito: meses.length > 0 && sobra > 0, falta: Math.max(0, -sobra) },
    { id: 'atraso', titulo: 'Colocar as contas em dia', feito: atraso <= 0, falta: atraso },
    { id: 'inicio', titulo: 'Guardar um mês de gastos', feito: gasta > 0 && reserva >= gasta, falta: Math.max(0, gasta - reserva), parte: gasta ? Math.min(1, reserva / gasta) : 0 },
    { id: 'dividas', titulo: 'Quitar as dívidas', feito: dividas <= 0, falta: dividas },
    { id: 'reserva', titulo: 'Guardar três meses de gastos', feito: gasta > 0 && reserva >= gasta * 3, falta: Math.max(0, gasta * 3 - Math.max(reserva, gasta)), parte: gasta ? Math.min(1, reserva / (gasta * 3)) : 0 },
    { id: 'metas', titulo: 'Juntar para as metas', feito: metas.length > 0 && faltaMetas <= 0, falta: faltaMetas },
  ];
  const agora = p.findIndex((x) => !x.feito);
  return { ganha, gasta, sobra, meses: meses.length, passos: p.map((x, i) => ({ ...x, falta: somar([x.falta]), estado: x.feito ? 'feito' : i === agora ? 'agora' : 'depois', emMeses: i === agora && x.id !== 'sobra' && sobra > 0 && x.falta > 0 ? Math.ceil(x.falta / sobra) : null })) };
}
