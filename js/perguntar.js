// Pergunta em português sobre as finanças. Vão só somas por mês, tag e lugar, nunca o extrato linha a linha.
import * as db from './dados.js';
import { h } from './ui.js';
import { hojeISO, resumoDividas, semAcento } from './regras.js';
import { calorMeses, janelaPainel, mesesCheios, painel } from './painel.js';
import { recorrentes } from './recorrentes.js';
import { CATEGORIAS } from './categorias.js';
import { meta, orcamento, patrimonio } from './planejar.js';

const r = (n) => Math.round(Number(n)), IDEIAS = ['Onde consigo economizar mais?', 'O que mudou nos últimos três meses?', 'Consigo guardar R$ 500 por mês?'];
// Só as tags do vocabulário do site vão: as que a pessoa cria podem ter nome de gente ou assunto de saúde.
const publicas = new Set(Object.entries(CATEGORIAS).flat(2).map(semAcento));
export function resumoParaIA(E, hoje) {
  const p = painel(E.movs, janelaPainel('12m', hoje, E.movs), hoje, E.nomes), mapa = calorMeses(E.movs, hoje, 12, hoje, 15), d = resumoDividas(E.dividas, E.gastos, hoje, E.negociacoes), o = orcamento(E.orcamentos, E.movs, hoje.slice(0, 7), hoje), pat = patrimonio(E.bens, E.saldos, hoje, d.total);
  // O que só existe no banco e parece nome de pessoa não vai: quem recebeu Pix não ajuda na resposta.
  const nome = (l) => (l.detalhe === false && /^(\p{L}+\s+){1,5}\p{L}+$/u.test(l.nome) ? 'Outro lugar ou pessoa' : l.nome), conhecidos = new Set(E.gastos.map((g) => g.local));
  const lugares = p.lugares.slice(0, 15).map((l) => ({ lugar: nome({ ...l, detalhe: conhecidos.has(l.nome) }), total: r(l.total), vezes: l.vezes }));
  return { hoje, moeda: 'BRL', meses_completos: mesesCheios(E.movs, hoje, 12).map((m) => ({ mes: m.mes, ganhos: r(m.ganhos), gastos: r(m.gastos) })), ultimos_12_meses: { ganhos: r(p.ganhos), gastos: r(p.gastos), contas: r(p.tipos.contas), dia_a_dia: r(p.tipos.dia), sem_categoria: r(p.tipos.sem) },
    categorias_por_mes: { meses: mapa.meses, linhas: mapa.linhas.map((l) => ({ categoria: l.nome, valores: l.valores.map(r) })) }, por_tag: { nota: 'Um gasto com várias tags entra em cada uma. As somas se repetem entre tags.', linhas: p.tags.filter((t) => publicas.has(semAcento(t.nome))).slice(0, 40).map((t) => ({ tag: t.nome, total: r(t.total) })) }, lugares, recorrentes: recorrentes(E.movs, hoje, E.nomes).filter((x) => x.tipo === 'assinatura').slice(0, 20).map((x) => ({ nome: nome({ nome: x.nome, detalhe: Boolean(x.categoria || x.link) }), por_mes: x.porMes })),
    orcamento_do_mes: o.linhas.map((l) => ({ categoria: l.nome, gasto: r(l.gasto), limite: r(l.limite) })), dividas: { total: r(d.total), contas_em_atraso: r(d.totalContas) }, reserva: r(pat.reserva), patrimonio: E.bens.length ? r(pat.liquido) : null, metas: E.metas.map((m) => { const x = meta(m, hoje); return { valor: r(x.valor), guardado: r(x.guardado), prazo: x.prazo }; }) };
}
export function janelaPerguntar(E, { abrirJanela, formulario, enviarBtn }) {
  const conversa = h('div', { class: 'conversa', 'aria-live': 'polite' }), feitas = E.conversa ||= [], controle = E.atual.id;
  if (E.conversaDe !== controle) { feitas.length = 0; E.conversaDe = controle; }
  const pintar = (esperando) => conversa.replaceChildren(...feitas.flatMap((c) => [h('p', { class: 'pergunta' }, c.pergunta), ...c.resposta.split(/\n{2,}|\n(?=[-•])/).filter((t) => t.trim()).map((t) => h('p', { class: 'resposta' }, t.trim()))]), esperando ? h('p', { class: 'fraco' }, 'Lendo os números…') : '');
  const caixa = h('textarea', { name: 'pergunta', rows: '3', maxlength: '500', required: true, 'aria-label': 'Sua pergunta', placeholder: 'Ex.: onde consigo economizar mais?' });
  const f = formulario(async (d) => {
    pintar(true);
    try { const { resposta } = await db.perguntar({ controle, pergunta: d.pergunta.trim(), anteriores: feitas.slice(-3), dados: resumoParaIA(E, hojeISO()) }); feitas.push({ pergunta: d.pergunta.trim(), resposta }); caixa.value = ''; } finally { pintar(); }
  }, caixa, h('div', { class: 'acoes' }, enviarBtn('Perguntar')));
  pintar();
  abrirJanela('Perguntar à IA', h('p', { class: 'fraco' }, 'Só somas por mês, tag e lugar são enviadas à Anthropic, sem o extrato. Os lugares que você lançou vão com o nome que você deu. Cada pergunta tem um pequeno custo na conta da API. A resposta pode errar: confira antes de decidir.'), !feitas.length && h('div', { class: 'acoes ideias' }, IDEIAS.map((i) => h('button', { type: 'button', onclick: () => { caixa.value = i; caixa.focus(); } }, i))), conversa, f);
}
