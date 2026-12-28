// Cartões, faturas e parcelas que ainda vêm. Regras puras, testadas em tests/faturas.test.mjs.
import { semAcento } from './regras.js';

const centavos = (n) => Math.round(n * 100) / 100;
const mesMais = (mes, n) => { const [a, m] = mes.split('-').map(Number), t = a * 12 + m - 1 + n; return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`; };
const mesesEntre = (a, b) => (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5, 7)) - Number(a.slice(5, 7));
// Dia 31 em mês curto vira o último dia do mês.
const noMes = (mes, dia) => { const [a, m] = mes.split('-').map(Number); return `${mes}-${String(Math.min(dia, new Date(Date.UTC(a, m, 0)).getUTCDate())).padStart(2, '0')}`; };
const vespera = (data) => new Date(Date.parse(data) - 864e5).toISOString().slice(0, 10);

// ---------- por onde o dinheiro saiu ----------
export const ORIGENS = { fatura: 'Cartão de crédito', extrato: 'Conta, Pix e débito' };
const daForma = (f) => (/credito/.test(semAcento(f || '')) ? 'fatura' : /pix|debito|boleto/.test(semAcento(f || '')) ? 'extrato' : null);
export const origemDe = (l) => l.origem || l.transacoes?.origem || daForma(l.pagamento);
// Compra paga em partes vira uma fatia por parte, com a conta de cada uma. As fatias somam o valor exato.
export function fatias(m) {
  if (!m.partes?.length) return [{ ...m, valor: Number(m.valor), origem: origemDe(m) }];
  const total = m.partes.reduce((s, p) => s + Number(p.valor), 0) || 1; let resta = Number(m.valor);
  return m.partes.map((p, i) => { const valor = i === m.partes.length - 1 ? centavos(resta) : centavos(Number(m.valor) * Number(p.valor) / total); resta -= valor; return { ...m, partes: null, valor, origem: daForma(p.forma), pagador: p.pagador || m.pagador, instituicao: p.instituicao || null }; });
}
// Quanto saiu pelo cartão e pela conta, no total e em cada banco.
export function porMeio(movs) {
  const r = { fatura: 0, extrato: 0, sem: 0 }, bancos = new Map();
  for (const m of movs) if (m.natureza === 'gasto') for (const f of fatias(m)) {
    const k = f.origem || 'sem'; r[k] += f.valor;
    if (!f.instituicao) continue;
    const b = bancos.get(f.instituicao) || { nome: f.instituicao, total: 0, fatura: 0, extrato: 0, sem: 0 }; b.total += f.valor; b[k] += f.valor; bancos.set(f.instituicao, b);
  }
  const arredondar = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'number' ? centavos(v) : v]));
  return { ...arredondar(r), bancos: [...bancos.values()].map(arredondar).filter((b) => b.total > 0).sort((a, b) => b.total - a.total) };
}
export const doBanco = (movs, banco) => (banco ? movs.flatMap((m) => fatias(m).filter((f) => f.instituicao === banco)) : movs);

// ---------- dias da fatura ----------
// Sem o dia de fechamento, vale o costume dos bancos: sete dias antes do vencimento.
const diasDe = (c) => ({ vencimento: Number(c.vencimento), fechamento: Number(c.fechamento) || (c.vencimento > 7 ? c.vencimento - 7 : Number(c.vencimento) + 23) });
// Vencimento da fatura em que a compra entra. No dia do fechamento ela já vai para a próxima.
export function faturaDe(data, cartao) {
  const { vencimento: v, fechamento: f } = diasDe(cartao), mes = data.slice(0, 7), fecha = data >= noMes(mes, f) ? mesMais(mes, 1) : mes;
  return noMes(v > f ? fecha : mesMais(fecha, 1), v);
}
// Primeiro e último dia de compra de uma fatura, e o dia em que ela fecha.
export function periodoDaFatura(vence, cartao) {
  const { vencimento: v, fechamento: f } = diasDe(cartao), mes = v > f ? vence.slice(0, 7) : mesMais(vence.slice(0, 7), -1), fecha = noMes(mes, f);
  return { de: noMes(mesMais(mes, -1), f), ate: vespera(fecha), fecha };
}

// Dia de vencimento mais comum nas faturas que o banco informou: o fim de semana empurra alguns.
export function diaDoBanco(faturas) {
  const n = new Map(); for (const f of faturas || []) { const d = Number(f.vence.slice(8)); n.set(d, (n.get(d) || 0) + 1); }
  return [...n].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0] || null;
}

// ---------- cartões ----------
const chave = (pessoa, instituicao) => `${semAcento(pessoa || '')}|${semAcento(instituicao || '')}`;
// Cartões com compra nos últimos doze meses e os que têm vencimento informado.
export function cartoesDe(contas, movs, hoje) {
  const r = new Map(), desde = `${mesMais(hoje.slice(0, 7), -12)}-01`, donos = new Map();
  for (const c of contas) { const k = semAcento(c.instituicao); donos.set(k, [...(donos.get(k) || []), c.pessoa]); }
  const cadastro = new Map(contas.map((c) => [chave(c.pessoa, c.instituicao), c]));
  const junta = (pessoa, instituicao) => { const k = chave(pessoa, instituicao); if (!r.has(k)) r.set(k, { pessoa: '', vencimento: null, fechamento: null, ...cadastro.get(k), ...(cadastro.has(k) ? {} : { pessoa, instituicao }) }); };
  for (const c of contas) if (c.vencimento) junta(c.pessoa, c.instituicao);
  for (const m of movs) if (m.natureza === 'gasto' && m.data >= desde && m.data <= hoje) for (const f of fatias(m)) if (f.origem === 'fatura' && f.instituicao) { const ds = donos.get(semAcento(f.instituicao)); junta(f.pagador || (ds?.length === 1 ? ds[0] : ''), f.instituicao); }
  return [...r.values()];
}
const achar = (cartoes) => {
  const por = new Map(cartoes.map((c) => [chave(c.pessoa, c.instituicao), c]));
  return (f) => (f.origem !== 'fatura' || !f.instituicao ? null : por.get(chave(f.pagador, f.instituicao)) || (f.pagador ? null : cartoes.find((c) => semAcento(c.instituicao) === semAcento(f.instituicao)) || null));
};

// Modo "mês da fatura": a compra no cartão conta quando a fatura vence. Só muda a data usada para somar; nada é gravado.
// A fatura que vence ainda neste mês já conta no mês. Na compra dividida, vale a parte maior.
export function noMesDaFatura(linhas, cartoes, hoje) {
  const doCartao = achar(cartoes.filter((c) => c.vencimento));
  return linhas.map((m) => {
    if (m.natureza === 'ganho' || m.a_pagar) return m;
    const maior = m.partes?.length ? fatias({ ...m, valor: m.valor_total ?? m.valor }).sort((a, b) => b.valor - a.valor)[0] : { ...m, origem: origemDe(m) }, c = doCartao(maior); if (!c) return m;
    const vence = faturaDe(m.data, c);
    return { ...m, comprada: m.data, data: vence > hoje && vence.startsWith(hoje.slice(0, 7)) ? hoje : vence };
  });
}

// ---------- parcelas que ainda vêm ----------
const PARCELA = /^(.*?)(?:\s*-\s*Parcela)?\s+(\d{1,3})\/(\d{1,3})$/i;
// A compra detalhada já tem todas as parcelas. A que só existe na fatura mostra uma por mês: o resto é calculado da última que apareceu.
export function parcelasFuturas(movs, cartoes, hoje, nome = (m) => m.local) {
  const doCartao = achar(cartoes), mesDe = (data, c) => (c?.vencimento ? faturaDe(data, c) : data).slice(0, 7), atual = (c) => mesDe(hoje, c), saida = [], grupos = new Map();
  for (const m of movs) {
    if (m.natureza !== 'gasto' || m.a_pagar) continue;
    if (m.detalhado) {
      if (!m.parcela || m.data <= hoje) continue;
      for (const f of fatias(m)) if (f.origem === 'fatura' && f.valor > 0) { const c = doCartao(f); saida.push({ nome: m.descricao, local: m.local, parcela: m.parcela, valor: f.valor, mes: mesDe(m.data, c), cartao: c, instituicao: f.instituicao, compra: `${m.id}`, detalhada: true }); }
      continue;
    }
    const p = origemDe(m) === 'fatura' && m.data <= hoje && m.local.match(PARCELA); if (!p) continue;
    const i = Number(p[2]), n = Number(p[3]); if (i < 1 || n < 2 || i > n) continue;
    const c = doCartao({ ...m, origem: 'fatura' }), mes = mesDe(m.data, c), k = [semAcento(p[1]), n, mesMais(mes, 1 - i), chave(m.pagador, m.instituicao)].join('|'), g = grupos.get(k);
    const x = { i, n, mes, c, m, base: p[1] }; if (!g || i > g[0].i) grupos.set(k, [x]); else if (i === g[0].i) g.push(x);
  }
  const prontas = saida.slice();
  // Se a última parcela é antiga, a compra foi antecipada ou cancelada.
  for (const g of grupos.values()) for (const { i, n, mes, c, m } of g) if (mesesEntre(mes, atual(c)) <= 1) for (let k = i + 1; k <= n; k++) {
    const x = { nome: nome(m), local: m.local, parcela: `${k}/${n}`, valor: Number(m.valor), mes: mesMais(mes, k - i), cartao: c, instituicao: m.instituicao, compra: `${m.id}`, detalhada: false };
    // A mesma compra anotada à parte não soma de novo.
    const j = prontas.findIndex((d) => d.parcela === x.parcela && Math.abs(d.valor - x.valor) < 0.06 && Math.abs(mesesEntre(d.mes, x.mes)) <= 1 && (!d.instituicao || d.instituicao === x.instituicao));
    if (j >= 0) prontas.splice(j, 1); else if (x.mes >= atual(c)) saida.push(x);
  }
  return saida;
}
// Meses de vencimento depois da fatura atual de cada cartão, com cada parcela já assumida.
export function proximasFaturas(futuras, hoje) {
  const r = new Map();
  for (const p of futuras) {
    const atual = (p.cartao?.vencimento ? faturaDe(hoje, p.cartao) : hoje).slice(0, 7); if (p.mes <= atual) continue;
    const g = r.get(p.mes) || { mes: p.mes, total: 0, itens: [] }; g.total += p.valor; g.itens.push(p); r.set(p.mes, g);
  }
  return [...r.values()].map((g) => ({ ...g, total: centavos(g.total), itens: g.itens.sort((a, b) => b.valor - a.valor) })).sort((a, b) => a.mes.localeCompare(b.mes));
}

// Fatura que está valendo em cada cartão: a fechada, até vencer; depois, a aberta. "doBanco" são as faturas que o banco informou.
export function faturasAtuais(cartoes, movs, futuras, hoje, doBanco = () => []) {
  const doCartao = achar(cartoes), por = new Map(cartoes.map((c) => [c, []]));
  for (const m of movs) if (m.natureza === 'gasto' && !m.a_pagar) for (const f of fatias(m)) { const c = doCartao(f); if (c) por.get(c).push(f); }
  return cartoes.map((c) => {
    const ls = por.get(c), soma = (ok) => centavos(ls.filter(ok).reduce((s, f) => s + f.valor, 0));
    if (!c.vencimento) { const mes = hoje.slice(0, 7); return { ...c, situacao: 'sem-data', total: soma((f) => f.data.startsWith(mes) && f.data <= hoje), de: `${mes}-01`, ate: hoje }; }
    const conta = (vence) => { const p = periodoDaFatura(vence, c), vem = futuras.filter((x) => !x.detalhada && x.cartao === c && x.mes === vence.slice(0, 7)); return centavos(soma((f) => f.data >= p.de && f.data <= p.ate) + vem.reduce((s, x) => s + x.valor, 0)); };
    const aberta = faturaDe(hoje, c), passada = noMes(mesMais(aberta.slice(0, 7), -1), Number(c.vencimento)), info = doBanco(c).find((b) => b.vence.slice(0, 7) === passada.slice(0, 7)), venceBanco = info?.vence || passada;
    // A fatura anterior, para comparar: a do banco, quando ele informa um total que faz sentido.
    const antesDe = (vence) => { const v = noMes(mesMais(vence.slice(0, 7), -1), Number(c.vencimento)), s = conta(v), b = doBanco(c).find((x) => x.vence.slice(0, 7) === v.slice(0, 7))?.total; return (b != null && (!s || (b < s * 10 && b > s / 10)) ? b : s) || null; };
    const umaAberta = { vence: aberta, total: conta(aberta), ...periodoDaFatura(aberta, c) };
    if (venceBanco < hoje) return { ...c, situacao: 'aberta', ...umaAberta, anterior: antesDe(aberta) };
    // Total do banco muito longe da soma das compras é sinal de leitura errada: vale a soma.
    const somado = conta(passada), vale = info?.total != null && (!somado || (info.total < somado * 10 && info.total > somado / 10));
    return { ...c, situacao: 'fechada', ...periodoDaFatura(passada, c), vence: venceBanco, total: vale ? info.total : somado, informada: vale, aberta: umaAberta, anterior: antesDe(passada) };
  }).sort((a, b) => b.total - a.total);
}
// O que compõe a fatura atual de um cartão, da compra mais nova para a mais antiga, com as parcelas que ainda vão cair nela.
export function comprasDaFatura(c, cartoes, movs, futuras) {
  const doCartao = achar(cartoes), eu = chave(c.pessoa, c.instituicao), meu = (x) => x && chave(x.pessoa, x.instituicao) === eu, r = [];
  for (const m of movs) if (m.natureza === 'gasto' && !m.a_pagar && m.data >= c.de && m.data <= c.ate) for (const f of fatias(m)) if (meu(doCartao(f))) r.push({ mov: m, data: m.data, valor: f.valor, tag: m.tags?.[0] || 'Sem detalhe', prevista: false });
  r.sort((a, b) => b.data.localeCompare(a.data));
  if (c.vence) for (const x of futuras) if (!x.detalhada && meu(x.cartao) && x.mes === c.vence.slice(0, 7)) r.push({ nome: x.nome, parcela: x.parcela, valor: x.valor, tag: 'Sem detalhe', prevista: true });
  return r;
}
