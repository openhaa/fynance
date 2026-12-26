// Aba Resumo: saldo do mês, doze meses de ganhos e gastos, tags e últimos lançamentos.
import { h, icone, barra, nomeMes, somaMes } from './ui.js';
import { simples } from './preferencias.js';
import { reais, dataBR, hojeISO, resumo, porMes, podeLancar, podeEditar, contasAPagar, diasAte, prazo, atrasos } from './regras.js';

let memo = {}, fimGrafico = null;
const meses = (movs, hoje) => { if (memo.movs !== movs) memo = { movs, r: porMes(movs, hoje) }; return memo.r; };
const curto = (n) => n.toLocaleString('pt-BR', { notation: 'compact', maximumFractionDigits: 1 });

export function telaResumo(E, { cabecalho, seletorMes, editar, irPara, mudarMes, pagar, primeiros }) {
  const hoje = hojeISO(), mes = E.mes || hoje.slice(0, 7), lancar = podeLancar(E.papel);
  if (!E.movs.length && primeiros) return [cabecalho('Resumo'), primeiros];
  if (!E.movs.length) return [cabecalho('Resumo'), h('div', { class: 'vazio' }, h('h2', {}, 'Este controle ainda está vazio'),
    h('p', {}, podeEditar(E.papel) ? 'Importe o extrato do banco ou comece lançando uma compra.' : 'Os lançamentos aparecem aqui assim que alguém registrar o primeiro.'),
    h('div', { class: 'acoes' }, podeEditar(E.papel) && h('button', { class: 'forte', onclick: () => irPara('importar') }, icone('importar'), 'Importar arquivo'), lancar && h('button', { onclick: () => editar('gastos') }, icone('mais'), 'Lançar gasto')))];

  const r = resumo(E.movs, mes, hoje), saldo = r.ganhos - r.gastos, antes = somaMes(mes, -1);
  // Mês em andamento é comparado com o anterior até o mesmo dia.
  const parcial = hoje.startsWith(mes), corte = parcial ? `${antes}-${hoje.slice(8)}` : hoje;
  const anterior = resumo(E.movs, antes, corte).gastos, dif = r.gastos - anterior;
  const cats = Object.entries(r.categorias).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]), topo = cats[0]?.[1] || 1, visiveis = E.todasCategorias ? cats : cats.slice(0, 8);
  const contas = contasAPagar(E.gastos).filter((c) => diasAte(c.data, hoje) <= 30), contasVer = E.todasContas ? contas : contas.slice(0, 5), atraso = atrasos(E.gastos, hoje);
  const ultimos = E.movs.filter((m) => !m.a_pagar && m.data.startsWith(mes) && m.data <= hoje).sort((a, b) => b.data.localeCompare(a.data)).slice(0, 7);

  return [
    cabecalho('Resumo', seletorMes(mes), lancar && h('button', { class: 'forte so-largo', onclick: () => editar('gastos') }, icone('mais'), 'Lançar gasto')), primeiros,
    h('section', { class: `painel mes${simples() ? ' so-saldo' : ''}`, 'aria-label': `Resumo de ${nomeMes(mes)}` },
      h('div', { class: 'conta' },
        h('p', { class: 'saldo' }, 'Saldo do mês', h('b', { class: saldo < 0 ? 'alerta' : null }, reais(saldo))),
        h('dl', {},
          h('div', {}, h('dt', { class: 'chave ganhos' }, 'Ganhos'), h('dd', {}, reais(r.ganhos))),
          h('div', {}, h('dt', { class: 'chave gastos' }, 'Gastos'), h('dd', {}, reais(r.gastos))),
          h('div', {}, h('dt', {}, 'A pagar no mês'), h('dd', {}, reais(r.aPagar)))),
        anterior > 0 && r.gastos > 0 && h('p', { class: 'fraco' }, `Gastos: ${reais(Math.abs(dif))} ${dif >= 0 ? 'a mais' : 'a menos'} que ${parcial ? `até ${Number(hoje.slice(8))} de` : 'em'} ${nomeMes(antes, { month: 'long' })}`)),
      !simples() && grafico(meses(E.movs, hoje), mes, hoje, mudarMes)),
    E.transacoes.length > 0 && h('button', { class: 'aviso-conferir', onclick: () => irPara('conferir') }, icone('conferir'), h('span', {}, `${E.transacoes.length} ${E.transacoes.length === 1 ? 'lançamento pode' : 'lançamentos podem'} estar contando em dobro`), h('span', { class: 'ir' }, 'Conferir', icone('depois'))),
    contas.length > 0 && h('section', { class: 'painel contas' }, h('h2', {}, 'Contas a pagar'),
      atraso.abertas.length > 0 && h('p', { class: 'alerta' }, `Em atraso: ${reais(atraso.totalAberto)} em ${atraso.abertas.length} ${atraso.abertas.length === 1 ? 'conta' : 'contas'}`),
      h('ul', { class: 'lista' }, contasVer.map((c) => h('li', {}, h('span', { class: 'meio' }, c.ids.length > 1 ? c.local : c.descricao, h('small', {}, h('span', { class: c.data <= hoje ? 'alerta' : null }, prazo(c.data, hoje)), h('span', {}, dataBR(c.data)), h('span', {}, c.ids.length > 1 ? `${c.ids.length} itens` : c.local))),
        h('span', { class: 'valor' }, reais(c.total)), podeEditar(E.papel) && h('button', { 'aria-label': `Pagar ${c.ids.length > 1 ? c.local : c.descricao}`, onclick: () => pagar(c) }, 'Pagar')))),
      contas.length > 5 && h('button', { class: 'link', onclick: () => { E.todasContas = !E.todasContas; mudarMes(mes); } }, E.todasContas ? 'Mostrar menos' : `Mostrar todas as ${contas.length}`)),
    h('div', { class: 'duas' },
      h('section', { class: 'painel' }, h('h2', {}, 'Gastos por tag principal'), cats.length
        ? h('ul', { class: 'ranking' }, visiveis.map(([c, v]) => h('li', {}, h('button', { onclick: () => irPara('gastos', '', { tags: [c], principal: true }), title: `Ver gastos de ${c}` },
          h('span', { class: 'nome' }, c), h('span', { class: 'parte' }, `${Math.round((v / r.gastos) * 100)}%`), h('span', { class: 'valor' }, reais(v)), barra(v / topo)))))
        : h('p', { class: 'fraco' }, 'Nenhum gasto neste mês.'),
      cats.length > 8 && h('button', { class: 'link', onclick: () => { E.todasCategorias = !E.todasCategorias; mudarMes(mes); } }, E.todasCategorias ? 'Mostrar menos' : `Mostrar todas as ${cats.length}`),
      r.genericos > 0 && h('p', { class: 'fraco nota' }, `${reais(r.genericos)} dos gastos ainda vêm só da fatura ou do extrato, sem os itens.`)),
      h('section', { class: 'painel' }, h('h2', {}, 'Últimos lançamentos'), ultimos.length
        ? h('ul', { class: 'lista' }, ultimos.map((m) => h('li', {}, h('span', { class: 'meio' }, m.descricao, h('small', {}, dataBR(m.data).slice(0, 5), m.detalhado && h('span', {}, m.parcela ? `${m.local} · parcela ${m.parcela}` : m.local))),
          h('span', { class: `valor${m.natureza === 'ganho' ? ' verde' : ''}` }, `${m.natureza === 'ganho' ? '+ ' : ''}${reais(m.valor)}`))))
        : h('p', { class: 'fraco' }, 'Nada lançado neste mês.'),
      ultimos.length > 0 && h('button', { class: 'link', onclick: () => irPara('gastos') }, 'Ver todos os gastos')))].filter(Boolean);
}

// Doze meses, um par de barras por mês, com o topo inclinado das barras do logo. Tocar em um mês abre esse mês.
function grafico(dados, mes, hoje, mudarMes) {
  const atual = hoje.slice(0, 7);
  if (!fimGrafico || mes > fimGrafico || mes < somaMes(fimGrafico, -11)) fimGrafico = mes > somaMes(atual, -12) && mes <= atual ? atual : mes > atual ? mes : somaMes(mes, 11);
  const lista = Array.from({ length: 12 }, (_, i) => { const m = somaMes(fimGrafico, i - 11); return { m, ganhos: 0, gastos: 0, ...dados[m] }; });
  const maior = Math.max(1, ...lista.flatMap((l) => [l.ganhos, l.gastos])), pot = 10 ** Math.floor(Math.log10(maior)), topo = [1, 1.5, 2, 3, 4, 5, 6, 8, 10].find((x) => x * pot >= maior) * pot;
  const leitura = h('p', { class: 'leitura', role: 'status' });
  const ler = (l) => leitura.replaceChildren(h('b', {}, nomeMes(l.m)), h('span', { class: 'chave ganhos' }, `Ganhos ${reais(l.ganhos)}`), h('span', { class: 'chave gastos' }, `Gastos ${reais(l.gastos)}`));
  const escolhido = lista.find((l) => l.m === mes); ler(escolhido);
  const coluna = (tipo, v) => { const b = h('i', { class: tipo }); b.style.height = `${v > 0 ? Math.max(2, (v / topo) * 100) : 0}%`; return b; };
  return h('div', { class: 'grafico-meses' }, leitura,
    h('div', { class: 'plano' }, [1, 0.5, 0].map((p) => { const g = h('span', { class: 'nivel', 'aria-hidden': 'true' }, curto(topo * p)); g.style.bottom = `${p * 100}%`; return g; }),
      h('div', { class: 'meses', onpointerleave: () => ler(escolhido) }, lista.map((l) => h('button', { type: 'button', 'data-foco': `mes-${l.m}`, 'aria-pressed': String(l.m === mes), 'aria-label': `${nomeMes(l.m)}: ganhos ${reais(l.ganhos)}, gastos ${reais(l.gastos)}`,
        onpointerenter: () => ler(l), onfocus: () => ler(l), onblur: () => ler(escolhido), onclick: () => mudarMes(l.m) },
      h('span', { class: 'par' }, coluna('ganhos', l.ganhos), coluna('gastos', l.gastos)), h('span', { class: 'rotulo' }, nomeMes(l.m, { month: 'short' }).slice(0, 3)))))));
}
