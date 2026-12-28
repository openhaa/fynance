// Contas do Painel, sem tela. Testadas em tests/painel.test.mjs.
import { semAcento } from './regras.js';
import { porMeio } from './faturas.js';
import { ehConta, nomeLocal } from './metricas.js';
import { notaDe, porTag, tagsDe } from './tags.js';

const iso = (d) => d.toISOString().slice(0, 10);
const somaDias = (s, n) => { const d = new Date(`${s}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
const diasEntre = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
const mesMais = (mes, n) => { const [a, m] = mes.split('-').map(Number), t = a * 12 + m - 1 + n; return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`; };
export const fimDoMes = (mes) => somaDias(`${mesMais(mes, 1)}-01`, -1);
const centavos = (n) => Math.round(n * 100) / 100;
export const somar = (lista) => centavos(lista.reduce((s, n) => s + Number(n), 0));
export function mediana(ns) {
  if (!ns.length) return 0;
  const o = [...ns].sort((a, b) => a - b), m = o.length >> 1;
  return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2;
}

export const PERIODOS_PAINEL = [['mes', 'Este mês'], ['3m', '3 meses'], ['6m', '6 meses'], ['12m', '12 meses'], ['ano', 'Este ano'], ['tudo', 'Tudo'], ['datas', 'Escolher datas']];
// Intervalo do período e o trecho anterior de mesmo tamanho, para comparar. O mês em andamento é comparado até o mesmo dia.
export function janelaPainel(tipo, hoje, movs, datas = {}) {
  const mes = hoje.slice(0, 7), n = { '3m': 3, '6m': 6, '12m': 12 }[tipo];
  if (tipo === 'datas' && datas.de && datas.ate && datas.de <= datas.ate) {
    const ate = datas.ate < hoje ? datas.ate : hoje, de = datas.de < ate ? datas.de : ate, dias = diasEntre(de, ate) + 1;
    return { de, ate, antesDe: somaDias(de, -dias), antesAte: somaDias(de, -1) };
  }
  if (n) return { de: `${mesMais(mes, 1 - n)}-01`, ate: hoje, antesDe: `${mesMais(mes, 1 - 2 * n)}-01`, antesAte: mesmoDia(mesMais(mes, -n), hoje) };
  if (tipo === 'ano') { const a = Number(hoje.slice(0, 4)); return { de: `${a}-01-01`, ate: hoje, antesDe: `${a - 1}-01-01`, antesAte: mesmoDia(`${a - 1}-${hoje.slice(5, 7)}`, hoje) }; }
  if (tipo === 'tudo') { let de = hoje; for (const m of movs) if (m.data < de) de = m.data; return { de, ate: hoje, antesDe: null, antesAte: null }; }
  return { de: `${mes}-01`, ate: hoje, antesDe: `${mesMais(mes, -1)}-01`, antesAte: mesmoDia(mesMais(mes, -1), hoje) };
}
function mesmoDia(mes, hoje) { const fim = fimDoMes(mes), d = `${mes}-${hoje.slice(8)}`; return d < fim ? d : fim; }

export const realizado = (m, hoje) => !m.a_pagar && m.data <= hoje;
export const doPeriodo = (movs, de, ate, hoje) => (de ? movs.filter((m) => realizado(m, hoje) && m.data >= de && m.data <= ate) : []);
const totais = (ls) => { const r = { gastos: 0, ganhos: 0 }; for (const m of ls) r[m.natureza === 'ganho' ? 'ganhos' : 'gastos'] += Number(m.valor); return { gastos: centavos(r.gastos), ganhos: centavos(r.ganhos) }; };

// Um passo do gráfico por dia, semana, mês ou ano, conforme o tamanho do período.
export function passos(de, ate) {
  const dias = diasEntre(de, ate) + 1, tipo = dias <= 31 ? 'dia' : dias <= 70 ? 'semana' : dias <= 1100 ? 'mes' : 'ano', lista = [];
  if (tipo === 'dia') for (let d = de; d <= ate; d = somaDias(d, 1)) lista.push({ de: d, ate: d });
  if (tipo === 'semana') for (let d = de; d <= ate; d = somaDias(d, 7)) { const f = somaDias(d, 6); lista.push({ de: d, ate: f < ate ? f : ate }); }
  if (tipo === 'mes') for (let m = de.slice(0, 7); m <= ate.slice(0, 7); m = mesMais(m, 1)) lista.push({ de: `${m}-01`, ate: fimDoMes(m) });
  if (tipo === 'ano') for (let a = Number(de.slice(0, 4)); a <= Number(ate.slice(0, 4)); a++) lista.push({ de: `${a}-01-01`, ate: `${a}-12-31` });
  return { tipo, lista };
}
export function fluxo(ls, de, ate) {
  const { tipo, lista } = passos(de, ate);
  const linhas = lista.map((p) => ({ ...p, ganhos: 0, gastos: 0 }));
  for (const m of ls) { const l = linhas.find((p) => m.data >= p.de && m.data <= p.ate); if (l) l[m.natureza === 'ganho' ? 'ganhos' : 'gastos'] += Number(m.valor); }
  return { tipo, linhas: linhas.map((l) => ({ ...l, ganhos: centavos(l.ganhos), gastos: centavos(l.gastos) })) };
}

// Gasto somado dia a dia no mês e no mês anterior. O mês em andamento para em hoje.
export function ritmo(movs, mes, hoje) {
  const um = (m) => {
    const dias = Number(fimDoMes(m).slice(8)), por = Array(dias).fill(0); let s = 0;
    for (const x of movs) if (x.natureza === 'gasto' && realizado(x, hoje) && x.data.startsWith(m)) por[Number(x.data.slice(8)) - 1] += Number(x.valor);
    return por.map((v) => centavos(s += v)).slice(0, m === hoje.slice(0, 7) ? Number(hoje.slice(8)) : dias);
  };
  return { mes, antes: mesMais(mes, -1), atual: um(mes), anterior: um(mesMais(mes, -1)) };
}

const agrupar = (ls, nome) => { const r = new Map(); for (const m of ls) { const n = nome(m); if (!n) continue; const k = semAcento(n), g = r.get(k) || { nome: n, total: 0, vezes: 0 }; g.total += Number(m.valor); g.vezes++; (g.notas ||= new Set()).add(notaDe(m)); r.set(k, g); } return r; };
const ordenar = (m) => [...m.values()].map(({ notas, ...g }) => ({ ...g, compras: notas.size, total: centavos(g.total) })).filter((g) => g.total > 0).sort((a, b) => b.total - a.total);
// Quem recebeu ou mandou o dinheiro. O genérico usa o nome limpo do banco e o apelido aprendido.
export const lugar = (m, nomes = {}) => { if (m.detalhado) return m.local; const n = nomeLocal(m.local).replace(/^transfer[eê?]ncia recebida[^-]* - ([^-]+).*$/i, '$1').trim(); return nomes[semAcento(n)] || arrumar(n); };
// Tira o prefixo do meio de pagamento, o número do CNPJ e as letras todas maiúsculas.
const arrumar = (n) => { const s = n.replace(/^(paypal|ebw|ebn|dl|mp|pag|pg|iz|ec|htm|asa)\s*\*\s*/i, '').replace(/^(\d{8,}|\d{2}\.\d{3}\.\d{3})\s+/, '') || n; return s === s.toUpperCase() && /[A-Z]{4}/.test(s) ? s.toLowerCase().replace(/(^|[\s*.-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase()).replace(/ (D[aeo]s?|E|Em) /g, (x) => x.toLowerCase()) : s; };

// No modo "mês da fatura", a fatura do mês atual já conta inteira. A do mês comparado também, mesmo que vença depois do mesmo dia.
const faturaInteira = (movs, j) => (j.antesAte ? movs.filter((m) => m.comprada && m.data > j.antesAte && m.data.slice(0, 7) === j.antesAte.slice(0, 7) && m.data < j.de) : []);
export function painel(movs, j, hoje, nomes = {}) {
  const ls = doPeriodo(movs, j.de, j.ate, hoje), antes = doPeriodo(movs, j.antesDe, j.antesAte, hoje).concat(faturaInteira(movs, j)), gastos = ls.filter((m) => m.natureza === 'gasto'), t = totais(ls), a = totais(antes);
  // Só compara quando os lançamentos já existiam no começo do período anterior.
  const primeira = movs.reduce((d, m) => (m.data < d ? m.data : d), '9999'), temAntes = antes.length > 0 && primeira <= somaDias(j.antesDe, 7), catsAntes = agrupar(antes.filter((m) => m.natureza === 'gasto'), (m) => m.categoria);
  const categorias = ordenar(agrupar(gastos, (m) => m.categoria)).map((c) => ({ ...c, antes: temAntes ? centavos(catsAntes.get(semAcento(c.nome))?.total || 0) : null }));
  // Todas as tags: o mesmo gasto entra em cada uma das suas, e a soma passa do total.
  const somaAntes = temAntes ? new Map(porTag(antes.filter((m) => m.natureza === 'gasto')).map((t) => [semAcento(t.nome), t.total])) : null, tags = porTag(gastos).map((t) => ({ ...t, antes: somaAntes ? somaAntes.get(semAcento(t.nome)) || 0 : null }));
  // Dia a dia é o que muda com a escolha da pessoa. Contas são aluguel, luz, juros e parecidos.
  const tipos = { contas: 0, dia: 0, sem: 0 };
  for (const m of gastos) tipos[m.categoria === 'Sem detalhe' ? 'sem' : ehConta(m) ? 'contas' : 'dia'] += Number(m.valor);
  const semana = Array.from({ length: 7 }, () => 0), dias = Array(7).fill(0);
  for (const m of gastos) if (m.categoria === 'Sem detalhe' || !ehConta(m)) semana[(new Date(`${m.data}T00:00:00Z`).getUTCDay() + 6) % 7] += Number(m.valor);
  if (gastos.length) for (let d = j.de; d <= j.ate; d = somaDias(d, 1)) dias[(new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7]++;
  return {
    ...t, sobra: centavos(t.ganhos - t.gastos), antes: temAntes ? { ...a, sobra: centavos(a.ganhos - a.gastos) } : null, porDia: centavos(t.gastos / (diasEntre(j.de, j.ate) + 1)),
    fluxo: fluxo(ls, j.de, j.ate), categorias, tags, tipos: { contas: centavos(tipos.contas), dia: centavos(tipos.dia), sem: centavos(tipos.sem) },
    semana: semana.map((v, i) => (dias[i] ? centavos(v / dias[i]) : 0)),
    lugares: ordenar(agrupar(gastos, (m) => lugar(m, nomes))), fontes: ordenar(agrupar(ls.filter((m) => m.natureza === 'ganho'), (m) => (m.detalhado && m.categoria ? m.categoria : lugar(m)))),
    meios: porMeio(gastos), pagadores: ordenar(agrupar(gastos, (m) => m.dinheiro_de || m.pagador || 'Não informado')), quantos: ls.length,
    maiores: [...gastos].sort((x, y) => y.valor - x.valor).slice(0, 8).map((m) => ({ data: m.data, nome: m.detalhado ? m.descricao : lugar(m, nomes), local: m.detalhado ? m.local : 'Fatura ou extrato', categoria: m.categoria, valor: Number(m.valor) })),
  };
}

// Tags nas linhas e meses nas colunas, até doze meses. Só a principal ou, com "todas", cada tag do lançamento.
export function calorMeses(movs, ate, n, hoje, quantas = 8, todas = false) {
  const fim = ate.slice(0, 7), meses = Array.from({ length: n }, (_, i) => mesMais(fim, i - n + 1)), pos = new Map(meses.map((m, i) => [m, i])), r = new Map();
  for (const m of movs) {
    const i = pos.get(m.data.slice(0, 7)); if (i == null || m.natureza !== 'gasto' || !realizado(m, hoje)) continue;
    for (const t of todas ? tagsDe(m) : [m.categoria]) { if (!r.has(t)) r.set(t, Array(n).fill(0)); r.get(t)[i] += Number(m.valor); }
  }
  const linhas = [...r].map(([nome, vs]) => ({ nome, valores: vs.map(centavos), total: somar(vs) })).filter((l) => l.total > 0).sort((a, b) => b.total - a.total).slice(0, quantas);
  return { meses, linhas, maior: Math.max(0, ...linhas.flatMap((l) => l.valores)) };
}

// Meses completos antes deste, do mais novo para o mais antigo.
export function mesesCheios(movs, hoje, n) {
  const r = {}, meses = Array.from({ length: n }, (_, i) => mesMais(hoje.slice(0, 7), -1 - i));
  for (const m of meses) r[m] = { mes: m, ganhos: 0, gastos: 0, n: 0 };
  for (const m of movs) { const l = r[m.data.slice(0, 7)]; if (l && realizado(m, hoje)) { l[m.natureza === 'ganho' ? 'ganhos' : 'gastos'] += Number(m.valor); l.n++; } }
  return Object.values(r).filter((l) => l.n);
}

// Últimos sete dias contra a média das quatro semanas anteriores, o que subiu e o que vence na próxima semana.
export function revisaoSemana(movs, hoje) {
  const de = somaDias(hoje, -6), antesAte = somaDias(de, -1), antesDe = somaDias(de, -28);
  const soma = (ls) => { const r = {}; for (const m of ls) if (m.natureza === 'gasto') r[m.categoria] = (r[m.categoria] || 0) + Number(m.valor); return r; };
  const agora = soma(doPeriodo(movs, de, hoje, hoje)), antes = soma(doPeriodo(movs, antesDe, antesAte, hoje)), total = somar(Object.values(agora)), media = centavos(somar(Object.values(antes)) / 4);
  const altas = Object.entries(agora).map(([nome, v]) => ({ nome, valor: centavos(v), media: centavos((antes[nome] || 0) / 4) })).filter((c) => c.nome !== 'Sem detalhe' && c.valor - c.media >= 20 && c.valor > c.media * 1.3).sort((a, b) => b.valor - b.media - (a.valor - a.media)).slice(0, 3);
  const limite = somaDias(hoje, 7), vence = movs.filter((m) => m.natureza === 'gasto' && m.data > hoje && m.data <= limite || m.a_pagar && m.data === hoje);
  return { de, ate: hoje, total, media, altas, vence: { n: vence.length, total: somar(vence.map((m) => m.valor)) } };
}
