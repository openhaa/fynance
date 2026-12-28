// Avisos e dicas do sininho. Regras puras, testadas em tests/avisos.test.mjs.
import { contasAPagar, dataBR, diasAte, reais, semAcento } from './regras.js';
import { fimDoMes, lugar, realizado, somar } from './painel.js';
import { ehConta } from './metricas.js';
import { temTag } from './tags.js';
import { orcamento } from './planejar.js';
import { situacaoDoBanco } from './bancos.js';

const mesMais = (mes, n) => { const [a, m] = mes.split('-').map(Number), t = a * 12 + m - 1 + n; return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`; };
const diaMes = (d) => dataBR(d).slice(0, 5), plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
export const NIVEIS = ['ruim', 'atencao', 'bom', 'info', 'dica'];
export const pedemAtencao = (avisos) => avisos.filter((a) => a.nivel === 'ruim' || a.nivel === 'atencao');

// Cobranças como saíram no banco: as que ainda estão genéricas e as já ligadas a uma compra detalhada.
function cobrancas(gastos, movs) {
  const r = new Map();
  for (const m of movs) if (m.natureza === 'gasto' && !m.detalhado) r.set(m.id, { data: m.data, texto: m.local, valor: Number(m.valor), instituicao: m.instituicao, busca: m.local, m });
  for (const g of gastos) if (g.transacao_id && g.transacoes?.valor != null && !r.has(g.transacao_id)) r.set(g.transacao_id, { data: g.transacoes.data, texto: g.transacoes.descricao, valor: Number(g.transacoes.valor), instituicao: g.instituicao, busca: g.local, m: g });
  return [...r.values()];
}
// Pedágio, estacionamento e passagem se repetem no mesmo dia sem ser engano.
const NORMAL = /pedagio|nutag|sem parar|conectcar|veloe|estaciona|zona azul|onibus|metro|recarga/;
const JUROS = /\bjuros?\b|\bmulta\b|encargo|anuidade|tarifa|rotativo|cheque especial|\bmora\b/;
export const ehJuros = (m) => ['Juros e tarifas', 'Multa por atraso', 'Juros e multas'].some((t) => temTag(m, t)) || (!m.detalhado && JUROS.test(semAcento(m.local)));

// Compras do período: os itens da mesma nota contam como uma.
function compras(ls) {
  const r = new Map();
  for (const m of ls) { const k = m.detalhado ? `${m.data}|${semAcento(m.local)}` : m.id; r.set(k, (r.get(k) || 0) + Number(m.valor)); }
  return [...r.values()];
}

export function avisos({ movs, gastos, orcamentos = [], ligacoes = [], recorrentes = [], proximas = [], nomes = {}, hoje, agora = Date.now() }) {
  const r = [], mes = hoje.slice(0, 7), dia = hoje.slice(8), passados = [1, 2, 3].map((n) => mesMais(mes, -n)), por = (nivel, id, titulo, texto, ir) => r.push({ nivel, id, titulo, texto, ir });
  const noMes = { de: `${mes}-01`, ate: hoje }, soma = (ls) => somar(ls.map((m) => m.valor));

  // Bancos
  for (const l of ligacoes.filter((x) => x.ativa !== false)) {
    const s = situacaoDoBanco(l, agora); if (s) por(s.nivel, `banco|${l.id}|${s.tipo}|${mes}`, s.titulo, s.texto, { aba: 'importar' });
  }
  // Contas a pagar
  const contas = contasAPagar(gastos), vencidas = contas.filter((c) => c.data < hoje), logo = contas.filter((c) => c.data >= hoje && diasAte(c.data, hoje) <= 3);
  if (vencidas.length) por('ruim', `vencidas|${vencidas.map((c) => c.ids[0]).join()}`, plural(vencidas.length, 'conta vencida', 'contas vencidas'), `${vencidas.slice(0, 3).map((c) => c.local).join(', ')}${vencidas.length > 3 ? ' e outras' : ''}: ${reais(somar(vencidas.map((c) => c.total)))} para pagar.`, { aba: 'resumo' });
  if (logo.length) por('atencao', `vence|${logo.map((c) => c.ids[0]).join()}`, `${plural(logo.length, 'conta vence', 'contas vencem')} em até 3 dias`, logo.slice(0, 3).map((c) => `${c.local}, ${reais(c.total)}, em ${diaMes(c.data)}`).join('. ') + '.', { aba: 'resumo' });

  // Cobrança repetida nos últimos 45 dias
  const iguais = new Map();
  for (const c of cobrancas(gastos, movs)) {
    const t = semAcento(c.texto); if (c.data > hoje || diasAte(hoje, c.data) > 45 || c.valor < 5 || NORMAL.test(t)) continue;
    const k = `${c.data}|${t}|${c.valor}|${c.instituicao || ''}`; iguais.set(k, [...(iguais.get(k) || []), c]);
  }
  for (const [k, cs] of [...iguais].filter(([, x]) => x.length > 1).sort((a, b) => b[1][0].valor - a[1][0].valor).slice(0, 3)) {
    const c = cs[0]; por('atencao', `repetida|${k}`, 'Possível cobrança repetida', `${lugar({ local: c.texto }, nomes)} cobrou ${reais(c.valor)} ${cs.length} vezes em ${diaMes(c.data)}${c.instituicao ? `, no ${c.instituicao}` : ''}. Se foram compras diferentes, ignore.`, { aba: 'gastos', busca: cs.every((x) => x.busca === c.busca) ? c.busca : '', filtros: { de: c.data, ate: c.data } });
  }

  const feitos = movs.filter((m) => m.natureza === 'gasto' && realizado(m, hoje)), deste = feitos.filter((m) => m.data.startsWith(mes));
  // Juros, multas e tarifas dos últimos 30 dias
  const inicio = new Date(Date.parse(hoje) - 29 * 864e5).toISOString().slice(0, 10), juros = feitos.filter((m) => m.data >= inicio && ehJuros(m));
  if (soma(juros) >= 1) por('ruim', `juros|${mes}`, `${reais(soma(juros))} em juros e tarifas`, `${plural(juros.length, 'cobrança', 'cobranças')} nos últimos 30 dias. A maior foi ${reais(Math.max(...juros.map((m) => Number(m.valor))))}. Vale conferir se dá para evitar.`, { aba: 'gastos', filtros: juros.some((m) => temTag(m, 'Juros e tarifas')) ? { tags: ['Juros e tarifas'], de: inicio, ate: hoje } : { de: inicio, ate: hoje } });

  // Orçamento
  if (orcamentos.length) for (const l of orcamento(orcamentos, movs, mes, hoje).linhas) {
    if (l.estado === 'passou') por('ruim', `limite|${l.nome}|${mes}`, `${l.nome} passou do limite`, `${reais(l.gasto)} de ${reais(l.limite)} neste mês.`, { aba: 'orcamento' });
    if (l.estado === 'perto') por('atencao', `perto|${l.nome}|${mes}`, `${l.nome} está perto do limite`, `${reais(l.gasto)} de ${reais(l.limite)} neste mês.`, { aba: 'orcamento' });
  }

  // Mês e tags contra a média dos três meses anteriores, até o mesmo dia. Só compara meses que têm gastos.
  const ate = (m) => { const f = fimDoMes(m), d = `${m}-${dia}`; return hoje === fimDoMes(mes) || d > f ? f : d; };
  const base = passados.map((m) => feitos.filter((x) => x.data.startsWith(m) && x.data <= ate(m))).filter((ls) => ls.length);
  if (base.length >= 2 && Number(dia) >= 5) {
    const media = somar(base.map(soma)) / base.length, total = soma(deste);
    if (total > media * 1.15 && total - media >= 100) por('atencao', `mes|${mes}`, 'Mês acima da sua média', `Você gastou ${reais(total)} até o dia ${Number(dia)}. Nos meses anteriores, até o mesmo dia, a média foi ${reais(media)}.`, { aba: 'painel' });
    else if (total < media * 0.85 && Number(dia) >= 10) por('bom', `mes|${mes}`, 'Mês abaixo da sua média', `Você gastou ${reais(total)} até o dia ${Number(dia)}, contra ${reais(media)} de média.`, { aba: 'painel' });
    const somas = (ls) => { const x = new Map(); for (const m of ls) if (m.categoria !== 'Sem detalhe') x.set(m.categoria, (x.get(m.categoria) || 0) + Number(m.valor)); return x; };
    const a = somas(deste), antes = base.map(somas), tags = [...new Set([...a.keys(), ...antes.flatMap((x) => [...x.keys()])])].map((nome) => ({ nome, valor: a.get(nome) || 0, media: antes.reduce((s, x) => s + (x.get(nome) || 0), 0) / antes.length }));
    for (const t of tags.filter((x) => x.valor - x.media > Math.max(80, x.media * 0.3)).sort((x, y) => y.valor - y.media - (x.valor - x.media)).slice(0, 3)) {
      const maior = deste.filter((m) => m.categoria === t.nome).sort((x, y) => y.valor - x.valor)[0];
      por('atencao', `subiu|${t.nome}|${mes}`, `${t.nome} subiu ${reais(t.valor - t.media)}`, `Foram ${reais(t.valor)} neste mês, contra ${reais(t.media)} de média até o mesmo dia. O maior gasto: ${maior.detalhado ? maior.descricao : lugar(maior, nomes)}, ${reais(maior.valor)}.`, { aba: 'gastos', filtros: { tags: [t.nome], principal: true, ...noMes } });
    }
    if (Number(dia) >= 10) for (const t of tags.filter((x) => x.media - x.valor > Math.max(80, x.media * 0.3)).sort((x, y) => y.media - y.valor - (x.media - x.valor)).slice(0, 2)) por('bom', `caiu|${t.nome}|${mes}`, `${t.nome} caiu ${reais(t.media - t.valor)}`, `Foram ${reais(t.valor)} neste mês, contra ${reais(t.media)} de média até o mesmo dia.`, { aba: 'gastos', filtros: { tags: [t.nome], principal: true, ...noMes } });
  }

  // Recorrentes
  for (const x of recorrentes.filter((y) => y.subiu && !y.sumiu).slice(0, 3)) por('atencao', `aumentou|${x.chave}|${x.valor}`, `${x.nome} ficou mais caro`, `Passou de ${reais(x.subiu)} para ${reais(x.valor)}.`, { aba: 'recorrentes' });
  const assinaturas = recorrentes.filter((x) => x.tipo === 'assinatura' && !x.sumiu);
  if (assinaturas.length > 1) por('info', `assinaturas|${mes}`, `${assinaturas.length} assinaturas somam ${reais(somar(assinaturas.map((x) => x.porMes)))} por mês`, 'Veja se ainda usa todas.', { aba: 'recorrentes' });
  if (proximas.length) por('info', `parcelas|${mes}`, `${reais(proximas[0].total)} já comprometidos na próxima fatura`, `${plural(proximas[0].itens.length, 'parcela', 'parcelas')} de compras que você já fez.`, { aba: 'cartoes' });

  // Compras pequenas, sem as contas
  const pequenas = compras(deste.filter((m) => !ehConta(m) && !ehJuros(m))).filter((v) => v > 0 && v < 40);
  if (pequenas.length >= 10) por('dica', `pequenas|${mes}`, `${pequenas.length} compras pequenas somam ${reais(somar(pequenas))}`, 'São as de menos de R$ 40 neste mês. Sozinhas passam despercebidas.', { aba: 'gastos', filtros: { ...noMes } });
  const fora = soma(deste.filter((m) => m.categoria === 'Restaurante')), total = soma(deste);
  if (total > 0 && fora / total > 0.1 && fora >= 100) por('dica', `fora|${mes}`, `Comer fora levou ${Math.round((fora / total) * 100)}% do mês`, `${reais(fora)} em restaurantes e lanches.`, { aba: 'gastos', filtros: { tags: ['Restaurante'], principal: true, ...noMes } });
  const sem = soma(deste.filter((m) => m.categoria === 'Sem detalhe'));
  if (total > 0 && sem / total > 0.05) por('dica', `sem|${mes}`, `${reais(sem)} do mês estão sem tag`, 'Com as tags, os avisos ficam mais certos.', { aba: 'conferir' });
  return r.sort((x, y) => NIVEIS.indexOf(x.nivel) - NIVEIS.indexOf(y.nivel));
}
