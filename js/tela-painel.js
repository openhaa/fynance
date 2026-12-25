// Aba Painel: todos os gráficos seguem o período escolhido no alto.
import { h, icone, nomeMes } from './ui.js';
import { reais, dataBR, hojeISO, podeEditar, contasAPagar } from './regras.js';
import { PERIODOS_PAINEL, calorMeses, fimDoMes, janelaPainel, painel, revisaoSemana, ritmo } from './painel.js';
import { barras, calor, colunas, diferenca, emTabela, legenda, linhas, partes } from './graficos.js';

const SERIES = [{ nome: 'Ganhos', classe: 'ganhos' }, { nome: 'Gastos', classe: 'gastos' }], DIAS = ['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'], DIAS_TODOS = ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo'];
const mesCurto = (m, ano) => nomeMes(m, { month: 'short', ...(ano ? { year: '2-digit' } : {}) }).replace('.', '').replace(' de ', '/'), diaMes = (d) => `${d.slice(8)}/${d.slice(5, 7)}`;
const quadroPainel = (titulo, sub, ...c) => h('section', { class: 'painel cartao' }, h('h2', {}, titulo), sub && h('p', { class: 'fraco' }, sub), ...c);
let guardado = {};

export function telaPainel(E, { cabecalho, desenhar, irPara, perguntar }) {
  const hoje = hojeISO(), P = E.painel ||= { periodo: localStorage.getItem('fynance-periodo') || '12m', de: `${hoje.slice(0, 7)}-01`, ate: hoje };
  if (!PERIODOS_PAINEL.some(([p]) => p === P.periodo)) P.periodo = '12m';
  const mudar = (x) => { Object.assign(P, x); if (x.periodo && x.periodo !== 'datas') localStorage.setItem('fynance-periodo', x.periodo); desenhar(); };
  const topo = cabecalho('Painel', podeEditar(E.papel) && h('button', { onclick: perguntar }, icone('perguntar'), 'Perguntar à IA'));
  const filtros = h('div', { class: 'filtros periodo' }, h('div', { class: 'segmentos rolagem', role: 'group', 'aria-label': 'Período' }, PERIODOS_PAINEL.map(([p, nome]) => h('button', { type: 'button', 'data-foco': `per-${p}`, 'aria-pressed': String(p === P.periodo), onclick: () => mudar({ periodo: p }) }, nome))),
    P.periodo === 'datas' && h('div', { class: 'datas' }, ['de', 'ate'].map((k) => h('label', {}, k === 'de' ? 'De' : 'Até', h('input', { type: 'date', value: P[k], max: hoje, 'data-foco': `data-${k}`, onchange: (ev) => ev.target.value && mudar({ [k]: ev.target.value }) })))));
  requestAnimationFrame(() => { const b = filtros.querySelector('[aria-pressed=true]'), r = b?.parentElement; if (r) r.scrollLeft = b.offsetLeft - r.offsetLeft - (r.clientWidth - b.offsetWidth) / 2; });
  if (!E.movs.length) return [topo, h('div', { class: 'vazio' }, h('h2', {}, 'Ainda não há o que mostrar'), h('p', {}, 'Os gráficos aparecem com os primeiros lançamentos.'))];
  const j = janelaPainel(P.periodo, hoje, E.movs, P), k = `${j.de}|${j.ate}|${hoje}`;
  if (guardado.movs !== E.movs || guardado.k !== k) guardado = { movs: E.movs, k, p: painel(E.movs, j, hoje, E.nomes), mapa: calorMeses(E.movs, j.ate, 12, hoje), r: ritmo(E.movs, j.ate.slice(0, 7), hoje), s: revisaoSemana(E.movs, hoje) };
  const { p, mapa, r, s } = guardado, ver = (categoria, de = j.de, ate = j.ate) => irPara('gastos', '', { categoria, de, ate }), periodo = `${dataBR(j.de)} a ${dataBR(j.ate)}`;
  const semDado = !p.quantos, comAno = p.fluxo.linhas.length > 0 && p.fluxo.linhas[0].de.slice(0, 4) !== p.fluxo.linhas.at(-1).de.slice(0, 4);
  const numero = (nome, valor, dif, nota, classe) => h('div', { class: 'numero painel' }, h('span', { class: 'fraco' }, nome), h('b', { class: classe }, valor), dif, nota && h('small', {}, nota));
  const cadaPasso = { dia: 'por dia', semana: 'por semana', mes: 'por mês', ano: 'por ano' }[p.fluxo.tipo];
  const nomePasso = (l) => (p.fluxo.tipo === 'dia' ? diaMes(l.de) : p.fluxo.tipo === 'semana' ? diaMes(l.de) : p.fluxo.tipo === 'mes' ? mesCurto(l.de.slice(0, 7), comAno && l.de.slice(5, 7) === '01') : l.de.slice(0, 4));
  const tituloPasso = (l) => (p.fluxo.tipo === 'dia' ? dataBR(l.de) : p.fluxo.tipo === 'semana' ? `${diaMes(l.de)} a ${diaMes(l.ate)}` : p.fluxo.tipo === 'mes' ? nomeMes(l.de.slice(0, 7)) : l.de.slice(0, 4));
  const cats = E.painelTodas ? p.categorias : p.categorias.slice(0, 10), atraso = contasAPagar(E.gastos).filter((c) => c.data < hoje);
  const diasRitmo = Array.from({ length: Math.max(r.atual.length, r.anterior.length) }, (_, i) => String(i + 1)), mesR = nomeMes(r.mes, { month: 'long' }), mesA = nomeMes(r.antes, { month: 'long' });

  return [topo, filtros, h('p', { class: 'fraco periodo-lido' }, periodo, j.antesDe && p.antes && `, comparado com ${dataBR(j.antesDe)} a ${dataBR(j.antesAte)}`),
    h('div', { class: 'cartoes-numero' },
      numero('Ganhos', reais(p.ganhos), p.antes && diferenca(p.ganhos, p.antes.ganhos, true)),
      numero('Gastos', reais(p.gastos), p.antes && diferenca(p.gastos, p.antes.gastos)),
      numero(p.sobra < 0 ? 'Faltou' : 'Sobrou', reais(Math.abs(p.sobra)), p.ganhos > 0 && p.sobra > 0 ? h('span', { class: 'dif' }, `${Math.round((p.sobra / p.ganhos) * 100)}% do que entrou`) : null, null, p.sobra < 0 ? 'alerta' : null),
      numero('Gasto por dia', reais(p.porDia), p.antes && h('span', { class: 'dif' }, 'média do período'))),
    semDado ? h('div', { class: 'vazio' }, h('h2', {}, 'Nada lançado neste período'), h('p', {}, 'Escolha outro período.')) : [
      quadroPainel('Ganhos e gastos', `Total ${cadaPasso}`, legenda(SERIES), colunas({ rotulo: `Ganhos e gastos ${cadaPasso}`, series: SERIES, dados: p.fluxo.linhas.map((l) => ({ rotulo: nomePasso(l), titulo: tituloPasso(l), valores: [l.ganhos, l.gastos] })) }),
        emTabela(['Período', 'Ganhos', 'Gastos', 'Sobra'], p.fluxo.linhas.map((l) => [tituloPasso(l), reais(l.ganhos), reais(l.gastos), reais(l.ganhos - l.gastos)]))),
      h('div', { class: 'duas iguais' },
        quadroPainel('Para onde foi o dinheiro', p.antes ? 'O traço marca o período anterior. Toque para ver os gastos.' : 'Toque para ver os gastos.', barras(cats.map((c) => ({ ...c, neutro: c.nome === 'Sem detalhe' })), { total: p.gastos, comparar: true, abrir: (c) => ver(c.nome) }),
          p.categorias.length > 10 && h('button', { class: 'link', onclick: () => { E.painelTodas = !E.painelTodas; desenhar(); } }, E.painelTodas ? 'Mostrar menos' : `Mostrar todas as ${p.categorias.length}`),
          p.tipos.sem > 0 && podeEditar(E.papel) && h('button', { class: 'link', onclick: () => irPara('conferir') }, 'Dar categoria ao que está sem detalhe')),
        h('div', { class: 'pilha' },
          quadroPainel(`Ritmo de ${mesR}`, r.atual.length ? `${reais(r.atual.at(-1))} até o dia ${r.atual.length}. No mesmo dia de ${mesA}: ${reais(r.anterior[Math.min(r.atual.length, r.anterior.length) - 1])}` : null, legenda([{ nome: mesR, classe: 'fina gastos' }, { nome: mesA, classe: 'fina neutro' }]),
            linhas({ rotulo: `Gasto acumulado em ${mesR} e ${mesA}`, nomes: diasRitmo, titulos: diasRitmo.map((d) => `Até o dia ${d}`), altura: 200, series: [{ nome: mesR, classe: 'gastos', valores: r.atual }, { nome: mesA, classe: 'neutro', valores: r.anterior }] }),
            emTabela(['Até o dia', mesR, mesA], diasRitmo.map((d, i) => [d, r.atual[i] == null ? '' : reais(r.atual[i]), r.anterior[i] == null ? '' : reais(r.anterior[i])]))),
          quadroPainel('Contas e dia a dia', null, partes([{ nome: 'Contas e compromissos', nota: 'moradia, impostos, juros, assinaturas', valor: p.tipos.contas, classe: 'gastos' }, { nome: 'Dia a dia', nota: 'mercado, transporte, lazer', valor: p.tipos.dia, classe: 'claro-roxo' }, { nome: 'Sem detalhe', nota: 'só na fatura ou no extrato', valor: p.tipos.sem, classe: 'neutro' }])))),
      quadroPainel('Categorias mês a mês', 'Doze meses até o fim do período. Quanto mais forte a cor, maior o gasto. Toque para abrir.', calor(mapa, (m) => mesCurto(m, m.endsWith('-01')), (c, m) => ver(c, `${m}-01`, fimDoMes(m)))),
      h('div', { class: 'duas iguais' },
        quadroPainel('Onde mais gastou', null, barras(p.lugares.slice(0, 8).map((l) => ({ ...l, nota: `${l.vezes} ${l.vezes === 1 ? 'lançamento' : 'lançamentos'}` })), { total: p.gastos })),
        h('div', { class: 'pilha' }, quadroPainel('De onde veio o dinheiro', null, p.fontes.length ? barras(p.fontes.slice(0, 5), { total: p.ganhos, classe: 'ganhos' }) : h('p', { class: 'fraco' }, 'Nenhum ganho no período.')),
          quadroPainel('Quem pagou', null, barras(p.pagadores.slice(0, 5).map((l) => ({ ...l, neutro: l.nome === 'Não informado' })), { total: p.gastos })))),
      h('div', { class: 'duas iguais' },
        quadroPainel('Gasto por dia da semana', 'Média de cada dia, sem as contas fixas', colunas({ rotulo: 'Gasto médio por dia da semana', altura: 200, series: [{ nome: 'Média', classe: 'gastos' }], dados: p.semana.map((v, i) => ({ rotulo: DIAS[i], titulo: DIAS_TODOS[i], valores: [v] })) }), emTabela(['Dia', 'Média'], p.semana.map((v, i) => [DIAS_TODOS[i], reais(v)]))),
        quadroPainel('Maiores gastos', null, h('ul', { class: 'lista' }, p.maiores.slice(0, 5).map((m) => h('li', {}, h('span', { class: 'meio' }, m.nome, h('small', {}, h('span', {}, dataBR(m.data)), h('span', {}, m.local), h('span', {}, m.categoria))), h('span', { class: 'valor' }, reais(m.valor)))))))],
    quadroPainel('Revisão da semana', `Últimos 7 dias, desde ${diaMes(s.de)}`, h('div', { class: 'numeros' },
      h('div', {}, 'Gasto na semana', h('b', {}, reais(s.total)), diferenca(s.total, s.media)), h('div', {}, 'Média das 4 anteriores', h('b', {}, reais(s.media))), h('div', {}, 'Vence em 7 dias', h('b', {}, reais(s.vence.total)), h('small', {}, `${s.vence.n} ${s.vence.n === 1 ? 'conta' : 'contas'}`))),
      s.altas.length > 0 && h('ul', { class: 'lista' }, s.altas.map((a) => h('li', {}, h('span', { class: 'meio' }, a.nome, h('small', {}, `costuma ser ${reais(a.media)} por semana`)), h('span', { class: 'valor' }, reais(a.valor))))),
      atraso.length > 0 && h('button', { class: 'link', onclick: () => irPara('resumo') }, `${atraso.length} ${atraso.length === 1 ? 'conta vencida' : 'contas vencidas'} para pagar`))].flat();
}
