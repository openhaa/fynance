// Aba Painel: todos os gráficos seguem o período escolhido no alto.
import { h, icone, barra, nomeMes } from './ui.js';
import { reais, dataBR, hojeISO, podeEditar, contasAPagar } from './regras.js';
import { PERIODOS_PAINEL, calorMeses, fimDoMes, janelaPainel, painel, revisaoSemana, ritmo } from './painel.js';
import { iconeTag } from './icones-tag.js';
import { logoDe } from './logos.js';
import { doBanco, ORIGENS } from './faturas.js';
import { dosCartoes, naVisao, VISOES } from './tela-cartoes.js';
import { barras, calor, colunas, diferenca, emTabela, legenda, linhas, partes } from './graficos.js';

export const SERIES = [{ nome: 'Ganhos', classe: 'ganhos' }, { nome: 'Gastos', classe: 'gastos' }], DIAS = ['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'], DIAS_TODOS = ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo'];
const mesCurto = (m, ano) => nomeMes(m, { month: 'short', ...(ano ? { year: '2-digit' } : {}) }).replace('.', '').replace(' de ', '/'), diaMes = (d) => `${d.slice(8)}/${d.slice(5, 7)}`;
const quadroPainel = (titulo, sub, ...c) => h('section', { class: 'painel cartao' }, h('h2', {}, titulo), sub && h('p', { class: 'fraco' }, sub), ...c);
// Como chamar cada passo do gráfico: dia, semana, mês ou ano.
export function nomesDosPassos({ tipo, linhas: ls }) {
  const comAno = ls.length > 0 && ls[0].de.slice(0, 4) !== ls.at(-1).de.slice(0, 4);
  return { cadaPasso: { dia: 'por dia', semana: 'por semana', mes: 'por mês', ano: 'por ano' }[tipo],
    nomePasso: (l) => (tipo === 'dia' || tipo === 'semana' ? diaMes(l.de) : tipo === 'mes' ? mesCurto(l.de.slice(0, 7), comAno && l.de.slice(5, 7) === '01') : l.de.slice(0, 4)),
    tituloPasso: (l) => (tipo === 'dia' ? dataBR(l.de) : tipo === 'semana' ? `${diaMes(l.de)} a ${diaMes(l.ate)}` : tipo === 'mes' ? nomeMes(l.de.slice(0, 7)) : l.de.slice(0, 4)) };
}
let guardado = {};

// Um cartão por tag: ícone, valor, compras, parte do total e quanto mudou desde o período anterior.
const cartoesTag = (lista, total, abrir) => { const maior = Math.max(1, ...lista.map((c) => c.total)); return h('ul', { class: 'cartoes-tag' }, lista.map((c) => h('li', {}, h('button', { type: 'button', onclick: () => abrir(c), title: `Ver ${c.nome}` },
  iconeTag(c.nome), h('span', { class: 'nome' }, c.nome), h('b', {}, reais(c.total)), h('span', { class: 'fraco' }, `${c.compras} ${c.compras === 1 ? 'compra' : 'compras'} · ${total ? Math.round((c.total / total) * 100) : 0}%`), diferenca(c.total, c.antes), barra(c.total / maior))))); };

export function telaPainel(E, { cabecalho, desenhar, irPara, perguntar, escolha }) {
  const hoje = hojeISO(), P = E.painel ||= { periodo: localStorage.getItem('fynance-periodo') || '12m', de: `${hoje.slice(0, 7)}-01`, ate: hoje };
  if (!PERIODOS_PAINEL.some(([p]) => p === P.periodo)) P.periodo = '12m';
  const mudar = (x) => { Object.assign(P, x); if (x.periodo && x.periodo !== 'datas') localStorage.setItem('fynance-periodo', x.periodo); desenhar(); };
  const topo = cabecalho('Painel', podeEditar(E.papel) && h('button', { onclick: perguntar }, icone('perguntar'), 'Perguntar à IA'));
  const filtros = h('div', { class: 'filtros periodo' }, h('div', { class: 'segmentos rolagem', role: 'group', 'aria-label': 'Período' }, PERIODOS_PAINEL.map(([p, nome]) => h('button', { type: 'button', 'data-foco': `per-${p}`, 'aria-pressed': String(p === P.periodo), onclick: () => mudar({ periodo: p }) }, nome))),
    P.periodo === 'datas' && h('div', { class: 'datas' }, ['de', 'ate'].map((k) => h('label', {}, k === 'de' ? 'De' : 'Até', h('input', { type: 'date', value: P[k], max: hoje, 'data-foco': `data-${k}`, onchange: (ev) => ev.target.value && mudar({ [k]: ev.target.value }) })))));
  requestAnimationFrame(() => { const b = filtros.querySelector('[aria-pressed=true]'), r = b?.parentElement; if (r) r.scrollLeft = b.offsetLeft - r.offsetLeft - (r.clientWidth - b.offsetWidth) / 2; });
  if (!E.movs.length) return [topo, h('div', { class: 'vazio' }, h('h2', {}, 'Ainda não há o que mostrar'), h('p', {}, 'Os gráficos aparecem com os primeiros lançamentos.'))];
  // Banco escolhido e o jeito de contar o cartão valem para todos os gráficos desta tela.
  const bancos = [...new Set(E.movs.flatMap((m) => (m.partes?.length ? m.partes.map((x) => x.instituicao) : m.natureza === 'gasto' ? [m.instituicao] : [])).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR')); if (P.banco && !bancos.includes(P.banco)) P.banco = '';
  const comData = dosCartoes(E, hoje).cartoes.filter((c) => c.vencimento), semData = dosCartoes(E, hoje).cartoes.filter((c) => !c.vencimento); if (!comData.length) E.porFatura = false;
  const vista = guardado.origem === E.movs && guardado.v === `${P.banco || ''}|${Boolean(E.porFatura)}` ? guardado.movs : doBanco(naVisao(E, E.movs), P.banco);
  if (bancos.length || comData.length) filtros.append(h('div', { class: 'dupla visao' }, bancos.length > 0 && escolha('Banco', 'p-banco', [['', 'Todos'], ...bancos.map((b) => [b, b])], P.banco || '', { onchange: (ev) => mudar({ banco: ev.target.value }), 'data-foco': 'p-banco' }),
    comData.length > 0 && escolha('Contar as compras do cartão', 'p-visao', VISOES, E.porFatura ? 'fatura' : '', { onchange: (ev) => { E.porFatura = Boolean(ev.target.value); desenhar(); }, 'data-foco': 'p-visao' })));
  const j = janelaPainel(P.periodo, hoje, vista, P), todas = Boolean(E.painelTags), k = `${j.de}|${j.ate}|${hoje}|${todas}`;
  if (guardado.movs !== vista || guardado.k !== k) guardado = { movs: vista, origem: E.movs, v: `${P.banco || ''}|${Boolean(E.porFatura)}`, k, p: painel(vista, j, hoje, E.nomes), mapa: calorMeses(vista, j.ate, 12, hoje, todas ? 12 : 8, todas), r: ritmo(vista, j.ate.slice(0, 7), hoje), s: revisaoSemana(vista, hoje) };
  const { p, mapa, r, s } = guardado, ver = (tag, de = j.de, ate = j.ate) => irPara('gastos', '', { tags: [tag], principal: !todas, de, ate, ...(P.banco ? { conta: P.banco } : {}) }), periodo = `${dataBR(j.de)} a ${dataBR(j.ate)}`;
  const semDado = !p.quantos;
  const numero = (nome, valor, dif, nota, classe) => h('div', { class: 'numero painel' }, h('span', { class: 'fraco' }, nome), h('b', { class: classe }, valor), dif, nota && h('small', {}, nota));
  const { cadaPasso, nomePasso, tituloPasso } = nomesDosPassos(p.fluxo);
  const listaTags = todas ? p.tags : p.categorias, cats = E.painelTodas ? listaTags : listaTags.slice(0, 12), atraso = contasAPagar(E.gastos).filter((c) => c.data < hoje);
  const trocaTags = () => h('div', { class: 'segmentos', role: 'group', 'aria-label': 'Contar por' }, [[false, 'Tag principal'], [true, 'Todas as tags']].map(([v, t]) => h('button', { type: 'button', 'data-foco': `tags-${v}`, 'aria-pressed': String(v === todas), onclick: () => { E.painelTags = v; E.painelTodas = false; desenhar(); } }, t)));
  const diasRitmo = Array.from({ length: Math.max(r.atual.length, r.anterior.length) }, (_, i) => String(i + 1)), mesR = nomeMes(r.mes, { month: 'long' }), mesA = nomeMes(r.antes, { month: 'long' });

  return [topo, filtros, h('p', { class: 'fraco periodo-lido' }, periodo, j.antesDe && p.antes && `, comparado com ${dataBR(j.antesDe)} a ${dataBR(j.antesAte)}`, E.porFatura && `. As compras no cartão contam no mês em que a fatura vence${semData.length ? `, menos as de ${semData.map((c) => c.instituicao).join(' e ')}, sem dia de vencimento informado` : ''}.`),
    h('div', { class: 'cartoes-numero' },
      numero('Ganhos', reais(p.ganhos), p.antes && diferenca(p.ganhos, p.antes.ganhos, { subirEBom: true }), P.banco && 'só os que têm banco informado'),
      numero('Gastos', reais(p.gastos), p.antes && diferenca(p.gastos, p.antes.gastos)),
      numero(p.sobra < 0 ? 'Faltou' : 'Sobrou', reais(Math.abs(p.sobra)), p.ganhos > 0 && p.sobra > 0 ? h('span', { class: 'dif' }, `${Math.round((p.sobra / p.ganhos) * 100)}% do que entrou`) : null, null, p.sobra < 0 ? 'alerta' : null),
      numero('Gasto por dia', reais(p.porDia), p.antes && h('span', { class: 'dif' }, 'média do período'))),
    semDado ? h('div', { class: 'vazio' }, h('h2', {}, 'Nada lançado neste período'), h('p', {}, 'Escolha outro período.')) : [
      quadroPainel('Ganhos e gastos', `Total ${cadaPasso}`, legenda(SERIES), colunas({ rotulo: `Ganhos e gastos ${cadaPasso}`, series: SERIES, dados: p.fluxo.linhas.map((l) => ({ rotulo: nomePasso(l), titulo: tituloPasso(l), valores: [l.ganhos, l.gastos] })) }),
        emTabela(['Período', 'Ganhos', 'Gastos', 'Sobra'], p.fluxo.linhas.map((l) => [tituloPasso(l), reais(l.ganhos), reais(l.gastos), reais(l.ganhos - l.gastos)]))),
      quadroPainel('Para onde foi o dinheiro', `${todas ? 'Um gasto entra em cada uma das suas tags, então a soma passa de 100%.' : 'Cada gasto conta uma vez, na primeira tag.'}${p.antes ? ` A porcentagem compara com ${E.porFatura ? 'as faturas do período anterior' : 'o período anterior'}.` : ''} Toque para ver os gastos.`, trocaTags(), cartoesTag(cats, p.gastos, (c) => ver(c.nome)),
          listaTags.length > 12 && h('button', { class: 'link', onclick: () => { E.painelTodas = !E.painelTodas; desenhar(); } }, E.painelTodas ? 'Mostrar menos' : `Mostrar todas as ${listaTags.length}`),
          p.tipos.sem > 0 && podeEditar(E.papel) && h('button', { class: 'link', onclick: () => irPara('conferir') }, 'Dar tags ao que está sem detalhe')),
      h('div', { class: 'duas iguais' },
        h('div', { class: 'pilha' },
          quadroPainel(`Ritmo de ${mesR}`, r.atual.length ? `${reais(r.atual.at(-1))} até o dia ${r.atual.length}. No mesmo dia de ${mesA}: ${reais(r.anterior[Math.min(r.atual.length, r.anterior.length) - 1])}` : null, legenda([{ nome: mesR, classe: 'fina gastos' }, { nome: mesA, classe: 'fina neutro' }]),
            linhas({ rotulo: `Gasto acumulado em ${mesR} e ${mesA}`, nomes: diasRitmo, titulos: diasRitmo.map((d) => `Até o dia ${d}`), altura: 200, series: [{ nome: mesR, classe: 'gastos', valores: r.atual }, { nome: mesA, classe: 'neutro', valores: r.anterior }] }),
            emTabela(['Até o dia', mesR, mesA], diasRitmo.map((d, i) => [d, r.atual[i] == null ? '' : reais(r.atual[i]), r.anterior[i] == null ? '' : reais(r.anterior[i])]))),
          quadroPainel('Contas e dia a dia', null, partes([{ nome: 'Contas e compromissos', nota: 'moradia, impostos, juros, assinaturas', valor: p.tipos.contas, classe: 'gastos' }, { nome: 'Dia a dia', nota: 'mercado, transporte, lazer', valor: p.tipos.dia, classe: 'claro-roxo' }, { nome: 'Sem detalhe', nota: 'só na fatura ou no extrato', valor: p.tipos.sem, classe: 'neutro' }]))),
        quadroPainel('Cartão ou conta', 'Por onde o dinheiro saiu', partes([{ nome: ORIGENS.fatura, valor: p.meios.fatura, classe: 'gastos' }, { nome: ORIGENS.extrato, valor: p.meios.extrato, classe: 'ganhos' }, { nome: 'Outros ou não informado', nota: 'dinheiro, vale e notas sem banco', valor: p.meios.sem, classe: 'neutro' }]),
            !P.banco && p.meios.bancos.length > 0 && h('ul', { class: 'lista por-banco' }, p.meios.bancos.slice(0, 6).map((b) => h('li', {}, logoDe(b.nome), h('span', { class: 'meio' }, h('button', { type: 'button', class: 'link', onclick: () => mudar({ banco: b.nome }), 'aria-label': `Ver só ${b.nome}` }, b.nome), h('small', {}, b.fatura > 0 && h('span', {}, `cartão ${reais(b.fatura)}`), b.extrato > 0 && h('span', {}, `conta ${reais(b.extrato)}`), b.sem > 0 && h('span', {}, `não informado ${reais(b.sem)}`))), h('span', { class: 'valor' }, reais(b.total))))))),
      quadroPainel(todas ? 'Todas as tags mês a mês' : 'Tags principais mês a mês', 'Doze meses até o fim do período. Quanto mais forte a cor, maior o gasto. Toque para abrir.', calor(mapa, (m) => mesCurto(m, m.endsWith('-01')), (c, m) => ver(c, `${m}-01`, fimDoMes(m)))),
      h('div', { class: 'duas iguais' },
        quadroPainel('Onde mais gastou', null, barras(p.lugares.slice(0, 8).map((l) => ({ ...l, nota: `${l.vezes} ${l.vezes === 1 ? 'lançamento' : 'lançamentos'}` })), { total: p.gastos })),
        h('div', { class: 'pilha' }, quadroPainel('De onde veio o dinheiro', null, p.fontes.length ? barras(p.fontes.slice(0, 5), { total: p.ganhos, classe: 'ganhos' }) : h('p', { class: 'fraco' }, 'Nenhum ganho no período.')),
          quadroPainel('Quem pagou', null, barras(p.pagadores.slice(0, 5).map((l) => ({ ...l, neutro: l.nome === 'Não informado' })), { total: p.gastos })))),
      h('div', { class: 'duas iguais' },
        quadroPainel('Gasto por dia da semana', 'Média de cada dia, sem as contas fixas', colunas({ rotulo: 'Gasto médio por dia da semana', altura: 200, series: [{ nome: 'Média', classe: 'gastos' }], dados: p.semana.map((v, i) => ({ rotulo: DIAS[i], titulo: DIAS_TODOS[i], valores: [v] })) }), emTabela(['Dia', 'Média'], p.semana.map((v, i) => [DIAS_TODOS[i], reais(v)]))),
        quadroPainel('Maiores gastos', null, h('ul', { class: 'lista' }, p.maiores.slice(0, 5).map((m) => h('li', {}, h('span', { class: 'meio' }, m.nome, h('small', {}, h('span', {}, dataBR(m.data)), h('span', {}, m.local), h('span', {}, m.categoria))), h('span', { class: 'valor' }, reais(m.valor)))))))],
    quadroPainel('Revisão da semana', `Últimos 7 dias, desde ${diaMes(s.de)}`, h('div', { class: 'numeros' },
      h('div', {}, 'Gasto na semana', h('b', {}, reais(s.total)), diferenca(s.total, s.media, { contra: 'vs média' })), h('div', {}, 'Média das 4 anteriores', h('b', {}, reais(s.media))), h('div', {}, 'Vence em 7 dias', h('b', {}, reais(s.vence.total)), h('small', {}, `${s.vence.n} ${s.vence.n === 1 ? 'conta' : 'contas'}`))),
      s.altas.length > 0 && h('ul', { class: 'lista' }, s.altas.map((a) => h('li', {}, h('span', { class: 'meio' }, a.nome, h('small', {}, `costuma ser ${reais(a.media)} por semana`)), h('span', { class: 'valor' }, reais(a.valor))))),
      atraso.length > 0 && h('button', { class: 'link', onclick: () => irPara('resumo') }, `${atraso.length} ${atraso.length === 1 ? 'conta vencida' : 'contas vencidas'} para pagar`))].flat();
}
