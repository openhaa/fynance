// Aba Métricas: rankings do período e histórico de preço de cada item.
import { h, icone, botaoIcone, barra } from './ui.js';
import { reais, valoresOcultos, dataBR, hojeISO, semAcento, atrasos, emDias } from './regras.js';
import { PERIODOS, intervalo, vizinho, compras, metricas, historico, catalogo, apelidos, chaveItem, multasEImpostos } from './metricas.js';
import { SEM_DETALHE, analisarTags, tagsUsadas } from './tags.js';
import { campoTags } from './campo-tags.js';
import { fluxo } from './painel.js';
import { barras as barrasTag, colunas, emTabela, legenda } from './graficos.js';
import { SERIES, nomesDosPassos } from './tela-painel.js';

const V = { tags: null,  tipo: 'ano', ref: hojeISO(), contas: false, busca: '' };
let memo = {};
function base(E) {
  if (memo.gastos !== E.gastos) memo = { gastos: E.gastos, compras: compras(E.gastos.filter((g) => !g.a_pagar)), nomes: apelidos(E.gastos) };
  return memo;
}
const num = (n) => Number(n).toLocaleString('pt-BR', { maximumFractionDigits: 2 });
const vezes = (n) => `${n} ${n === 1 ? 'vez' : 'vezes'}`;
const porMedida = (m) => (/^un$/i.test(m) ? '' : ` por ${m}`);
function rotulo(tipo, ref) {
  const [ini, fim] = intervalo(tipo, ref);
  if (tipo === 'tudo') return 'Todo o histórico';
  if (tipo === 'ano') return ini.slice(0, 4);
  if (tipo === 'mes') return new Date(`${ini}T12:00:00`).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
  return `${dataBR(ini)} a ${dataBR(fim)}`;
}

export function telaMetricas(E, { cabecalho, desenhar, abrirJanela, irPara }) {
  const hoje = hojeISO(), { compras: todas, nomes } = base(E), [ini, fim] = intervalo(V.tipo, V.ref);
  const m = metricas(todas, E.movs, { ini, fim, hoje, contas: V.contas, nomes });
  const abrirItem = (chave) => { const r = historico(todas, chave, hoje); if (r) abrirJanela(r.nome, detalhe(r)); };
  const vazio = (t) => h('p', { class: 'fraco' }, t);
  const barras = (linhas, valor, texto, abrir) => {
    const topo = Math.max(...linhas.map(valor));
    return h('ol', { class: 'ranking' }, linhas.map((l) => {
      const [nome, detalheTxt, v] = texto(l), miolo = [h('span', { class: 'nome' }, nome), h('span', { class: 'valor' }, v), h('small', {}, detalheTxt.map((d) => h('span', {}, d))), barra(valor(l) / topo)];
      return h('li', {}, abrir ? h('button', { onclick: () => abrir(l) }, ...miolo) : h('div', {}, ...miolo));
    }));
  };

  const achados = h('div');
  const cat = catalogo(todas, hoje);
  const pintar = () => {
    const q = semAcento(V.busca).trim().split(/\s+/).filter(Boolean);
    const lista = cat.filter((i) => (V.contas || !i.conta || q.length) && q.every((p) => semAcento(i.nome).includes(p)));
    achados.replaceChildren(lista.length ? h('ul', { class: 'lista' }, lista.slice(0, q.length ? 40 : 8).map((i) => h('li', {}, h('span', { class: 'meio' }, i.nome, h('small', {}, h('span', {}, vezes(i.vezes)), h('span', {}, i.min === i.max ? `${reais(i.min)}${porMedida(i.medida)}` : `de ${reais(i.min)} a ${reais(i.max)}${porMedida(i.medida)}`))),
      h('button', { 'aria-label': `Ver preços de ${i.nome}`, onclick: () => abrirItem(i.chave) }, 'Ver preços')))) : vazio('Nenhum item com esse nome.'));
  };
  pintar();

  return [
    cabecalho('Métricas', h('div', { class: 'segmentos', role: 'group', 'aria-label': 'Período' }, PERIODOS.map(([v, t]) => h('button', { 'data-foco': `per-${v}`, 'aria-pressed': String(v === V.tipo), onclick: () => { V.tipo = v; V.ref = hoje; desenhar(); } }, t)))),
    h('div', { class: 'filtros' },
      h('div', { class: 'passo' },
        V.tipo !== 'tudo' && botaoIcone('antes', 'Período anterior', () => { V.ref = vizinho(V.tipo, V.ref, -1); desenhar(); }, { 'data-foco': 'per-antes' }),
        h('span', { class: 'qual', 'aria-live': 'polite' }, rotulo(V.tipo, V.ref)),
        V.tipo !== 'tudo' && botaoIcone('depois', 'Próximo período', () => { V.ref = vizinho(V.tipo, V.ref, 1); desenhar(); }, { 'data-foco': 'per-depois', disabled: fim >= hoje })),
      h('label', { class: 'marcar' }, h('input', { type: 'checkbox', checked: V.contas, 'data-foco': 'per-contas', onchange: (ev) => { V.contas = ev.target.checked; desenhar(); } }), 'Incluir contas e assinaturas')),
    painelTags(E, hoje, ini, fim, { desenhar, irPara }), painelAtrasos(E, hoje, ini, fim), painelMultas(E, hoje, ini, fim),
    h('div', { class: 'duas metricas' }, h('div', { class: 'pilha' },
      h('section', { class: 'painel' }, h('h2', {}, 'Itens mais comprados'), m.comprados.length
        ? barras(m.comprados, (i) => i.vezes, (i) => [i.nome, [`${num(i.qtd)} ${i.medida}`, reais(i.total)], vezes(i.vezes)], (i) => abrirItem(i.chave))
        : vazio('Nenhum item detalhado neste período.')),
      h('section', { class: 'painel' }, h('h2', {}, 'Preço de cada item'), h('p', { class: 'fraco' }, 'Em todo o histórico, seja qual for o período acima.'),
        h('label', { class: 'busca' }, h('span', { class: 'so-leitor' }, 'Buscar item'), icone('buscar'), h('input', { type: 'search', value: V.busca, placeholder: 'Pão, arroz, leite…', oninput: (ev) => { V.busca = ev.target.value; pintar(); } })), achados)),
      h('div', { class: 'pilha' },
      h('section', { class: 'painel' }, h('h2', {}, 'Itens mais caros'), m.caros.length
        ? barras(m.caros, (i) => i.preco, (i) => [i.descricao, [i.local, dataBR(i.data), ...(i.parcelas > 1 ? [`${i.parcelas} parcelas`] : [])], reais(i.preco)], (i) => abrirItem(chaveItem(i)))
        : vazio('Nenhum item detalhado neste período.')),
      h('section', { class: 'painel' }, h('h2', {}, 'Locais mais frequentes'), m.locais.length
        ? barras(m.locais, (l) => l.vezes, (l) => [l.nome, [reais(l.total)], `${l.vezes} ${l.vezes === 1 ? 'dia' : 'dias'}`])
        : vazio('Nenhuma compra neste período.'), h('p', { class: 'fraco nota' }, 'Inclui a fatura e o extrato, mesmo sem os itens.'))))];
}

// Tudo que tem as tags escolhidas, de qualquer assunto: Imposto reúne IPTU, INSS e IR. Não depende de "Incluir contas".
function painelTags(E, hoje, ini, fim, { desenhar, irPara }) {
  const usadas = tagsUsadas(E.movs); if (!usadas.length) return null;
  V.tags = (V.tags || (usadas.includes('Imposto') ? ['Imposto'] : [])).filter((t) => usadas.includes(t));
  const trocar = (tags) => { V.tags = tags; V.todas = false; desenhar(); }, a = analisarTags(E.movs, V.tags, ini, fim, hoje), vezesDe = (n) => `${n} ${n === 1 ? 'lançamento' : 'lançamentos'}`;
  const seletor = campoTags(E.movs, V.tags, trocar, { filtro: true, rotulo: 'Tags', foco: 'metrica-tags', opcoes: usadas });
  const topo = [h('h2', {}, 'Por tag'), h('p', { class: 'fraco' }, V.tags.length > 1 ? 'Só o que tem todas as tags escolhidas.' : 'Escolha uma tag, ou junte várias para ver só o que tem todas.'), seletor.el];
  const soGanhos = !a.gastos && a.ganhos > 0, lista = (soGanhos ? a.juntoGanhos : V.tags.length ? a.juntoGastos : a.juntoGastos.filter((t) => t.nome !== SEM_DETALHE)), visiveis = V.todas ? lista : lista.slice(0, 8);
  const junto = lista.length > 0 && [h('h3', {}, V.tags.length ? 'Outras tags nestes lançamentos' : 'Tags com mais gastos'), h('p', { class: 'fraco' }, 'Um lançamento entra em cada uma das suas tags. Toque para escolher.'),
    barrasTag(visiveis.map((t) => ({ ...t, nota: vezesDe(t.vezes) })), { classe: soGanhos ? 'ganhos' : 'gastos', abrir: (t) => trocar([...V.tags, t.nome]) }),
    lista.length > 8 && h('button', { type: 'button', class: 'link', onclick: () => { V.todas = !V.todas; desenhar(); } }, V.todas ? 'Mostrar menos' : `Mostrar todas as ${lista.length}`)];
  if (!V.tags.length) return h('section', { class: 'painel cartao por-tag' }, topo, junto || h('p', { class: 'fraco' }, 'Nenhum gasto com tag neste período.'));
  if (!a.pagos.length) return h('section', { class: 'painel cartao por-tag' }, topo, h('p', { class: 'fraco' }, a.aPagar > 0 ? `Nada pago neste período. A pagar: ${reais(a.aPagar)}.` : 'Nada com estas tags neste período.'));
  const tudo = V.tipo === 'tudo', de = tudo ? a.de : ini, ate = tudo ? a.ate : fim < hoje ? fim : hoje, f = fluxo(a.pagos, de, ate), { cadaPasso, nomePasso, tituloPasso } = nomesDosPassos(f);
  const usa = SERIES.map((s, i) => [s, i ? 'gastos' : 'ganhos']).filter(([, k]) => a[k] > 0), quais = V.tags.join(' e ');
  const ver = (aba) => irPara(aba, '', { tags: V.tags, de, ate });
  return h('section', { class: 'painel cartao por-tag' }, topo,
    h('div', { class: 'numeros' }, a.nGastos > 0 && h('div', {}, 'Gastos', h('b', {}, reais(a.gastos)), h('small', {}, vezesDe(a.nGastos), a.aPagar > 0 && `, mais ${reais(a.aPagar)} a pagar`)), a.nGanhos > 0 && h('div', {}, 'Ganhos', h('b', {}, reais(a.ganhos)), h('small', {}, vezesDe(a.nGanhos)))),
    usa.length > 0 && f.linhas.length > 1 && [usa.length > 1 && legenda(usa.map(([s]) => s)), colunas({ rotulo: `${quais} ${cadaPasso}`, altura: 200, series: usa.map(([s]) => s), dados: f.linhas.map((l) => ({ rotulo: nomePasso(l), titulo: tituloPasso(l), valores: usa.map(([, k]) => l[k]) })) }),
      emTabela(['Período', ...usa.map(([s]) => s.nome)], f.linhas.map((l) => [tituloPasso(l), ...usa.map(([, k]) => reais(l[k]))]))],
    h('div', { class: 'acoes-linha' }, a.nGastos > 0 && h('button', { type: 'button', class: 'link', onclick: () => ver('gastos') }, 'Ver os gastos'), a.nGanhos > 0 && h('button', { type: 'button', class: 'link', onclick: () => ver('ganhos') }, 'Ver os ganhos')),
    junto);
}

// O que está vencido vale para hoje; o que foi pago com atraso segue o período escolhido, pelo vencimento.
function painelAtrasos(E, hoje, ini, fim) {
  const a = atrasos(E.gastos, hoje, ini, fim); if (!a.abertas.length && !a.pagas.length) return null;
  const quantas = (n) => `${n} ${n === 1 ? 'conta' : 'contas'}`;
  const lista = (cs, texto) => h('ul', { class: 'lista' }, cs.map((c) => h('li', {}, h('span', { class: 'meio' }, c.ids.length > 1 ? c.local : c.descricao, h('small', {}, h('span', {}, c.local), h('span', {}, `venceu em ${dataBR(c.vencimento || c.data)}`), h('span', {}, texto(c)))), h('span', { class: 'valor' }, reais(c.total)))));
  return h('section', { class: 'painel atrasos' }, h('h2', {}, 'Contas em atraso'),
    h('div', { class: 'numeros' }, h('div', {}, 'Em atraso hoje', h('b', { class: a.abertas.length ? 'alerta' : null }, reais(a.totalAberto)), h('small', {}, quantas(a.abertas.length))),
      h('div', {}, 'Pagas com atraso', h('b', {}, reais(a.totalPago)), h('small', {}, quantas(a.pagas.length))), h('div', {}, 'Atraso médio', h('b', {}, a.pagas.length ? emDias(a.media) : '-'), h('small', {}, 'das contas pagas'))),
    a.abertas.length > 0 && h('details', {}, h('summary', {}, 'Ver as que estão em atraso'), lista(a.abertas, (c) => `há ${emDias(c.dias)}`)),
    a.pagas.length > 0 && h('details', {}, h('summary', {}, 'Ver as pagas com atraso'), lista(a.pagas, (c) => `paga ${emDias(c.dias)} depois`)));
}

// Quanto foi só de multa e de IPTU, mesmo quando vieram no mesmo pagamento do aluguel. Não depende de "Incluir contas".
function painelMultas(E, hoje, ini, fim) {
  const nunca = !multasEImpostos(E.gastos, '0000', '9999', hoje).some((a) => a.total || a.aPagar); if (nunca) return null;
  const as = multasEImpostos(E.gastos, ini, fim, hoje);
  return h('section', { class: 'painel atrasos multas' }, h('h2', {}, 'Multas e IPTU'),
    h('div', { class: 'numeros' }, as.map((a) => h('div', {}, a.nome, h('b', {}, reais(a.total)), h('small', {}, vezes(a.pagos.length), a.aPagar > 0 && `, mais ${reais(a.aPagar)} a pagar`)))),
    as.filter((a) => a.pagos.length).map((a) => h('details', {}, h('summary', {}, `Ver ${a.nome === 'IPTU' ? a.nome : a.nome.toLowerCase()}`), h('ul', { class: 'lista' }, a.pagos.map((g) => h('li', {}, h('span', { class: 'meio' }, g.descricao, h('small', {}, h('span', {}, g.local), h('span', {}, dataBR(g.data)))), h('span', { class: 'valor' }, reais(g.valor_total))))))));
}

function detalhe(r) {
  const med = porMedida(r.medida), var0 = r.pontos[0].preco, dif = ((r.ultimo.preco - var0) / var0) * 100;
  const onde = (p) => h('small', {}, `${p.local}, ${dataBR(p.data)}`);
  return [
    h('div', { class: 'numeros' }, h('div', {}, `Menor preço${med}`, h('b', { class: 'verde' }, reais(r.menor.preco)), onde(r.menor)),
      h('div', {}, `Maior preço${med}`, h('b', {}, reais(r.maior.preco)), onde(r.maior)), h('div', {}, `Preço médio${med}`, h('b', {}, reais(r.medio)), h('small', {}, vezes(r.pontos.length)))),
    r.pontos.length > 1 && h('section', {}, h('h3', {}, 'Evolução do preço'), h('p', { class: 'fraco' }, `Da primeira à última compra: ${dif > 0 ? '+' : ''}${num(Math.round(dif * 10) / 10)}%`), linha(r)),
    r.mercados.length > 1 && h('section', {}, h('h3', {}, 'Comparação entre mercados'), h('p', { class: 'fraco' }, 'Do menor para o maior preço médio. Compras de épocas diferentes incluem a inflação.'),
      h('div', { class: 'rolar' }, h('table', {}, h('thead', {}, h('tr', {}, ['Local', 'Médio', 'Último', 'Data'].map((t) => h('th', { scope: 'col' }, t)))),
        h('tbody', {}, r.mercados.map((m) => h('tr', {}, h('th', { scope: 'row' }, m.nome, h('small', {}, ` ${m.vezes}x`)), h('td', {}, reais(m.medio)), h('td', {}, reais(m.ultimo)), h('td', {}, dataBR(m.data)))))))),
    h('details', {}, h('summary', {}, `Todas as compras (${r.pontos.length})`), h('ul', { class: 'lista' }, [...r.pontos].reverse().map((p) => h('li', {}, h('span', { class: 'meio' }, p.local, h('small', {}, h('span', {}, dataBR(p.data)), h('span', {}, `${num(p.qtd)} ${p.medida}`))), h('span', { class: 'valor' }, reais(p.preco))))))];
}

// Linha do preço no tempo, com leitura do ponto mais próximo por toque, mouse ou setas.
function linha(r) {
  const NS = 'http://www.w3.org/2000/svg', L = 340, A = 190, m = { e: 48, d: 14, c: 12, b: 26 };
  const s = (tag, at, texto) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(at)) e.setAttribute(k, v); if (texto) e.textContent = texto; return e; };
  const t = r.pontos.map((p) => Date.parse(p.data)), t0 = t[0], dt = t.at(-1) - t0 || 1;
  const bruto = (r.maior.preco * 1.05) / 4, pot = 10 ** Math.floor(Math.log10(bruto)), passo = [1, 2, 2.5, 5, 10].find((x) => x * pot >= bruto) * pot, topo = passo * 4;
  const x = (i) => m.e + ((t[i] - t0) / dt) * (L - m.e - m.d), y = (v) => A - m.b - (v / topo) * (A - m.c - m.b);
  const svg = s('svg', { viewBox: `0 0 ${L} ${A}`, class: 'grafico', role: 'img', tabindex: 0, 'aria-label': `Preço de ${r.nome}: ${r.pontos.length} compras, de ${reais(r.pontos[0].preco)} a ${reais(r.ultimo.preco)}. A lista completa está abaixo.` });
  for (let i = 0; i <= 4; i++) svg.append(s('line', { x1: m.e, x2: L - m.d, y1: y(i * passo), y2: y(i * passo), class: 'grade' }), s('text', { x: m.e - 8, y: y(i * passo) + 4, 'text-anchor': 'end' }, valoresOcultos() ? '•••' : (i * passo).toLocaleString('pt-BR', { minimumFractionDigits: passo < 1 || passo % 1 ? 2 : 0 })));
  svg.append(s('text', { x: m.e, y: A - 6 }, dataBR(r.pontos[0].data)), s('text', { x: L - m.d, y: A - 6, 'text-anchor': 'end' }, dataBR(r.ultimo.data)),
    s('path', { d: r.pontos.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.preco).toFixed(1)}`).join(''), class: 'traco' }));
  r.pontos.forEach((p, i) => svg.append(s('circle', { cx: x(i), cy: y(p.preco), r: r.pontos.length > 40 ? 2 : 4, class: r.pontos.length > 40 ? 'ponto miudo' : 'ponto' })));
  const mira = s('line', { y1: m.c, y2: A - m.b, class: 'mira', visibility: 'hidden' }), foco = s('circle', { r: 6, class: 'ponto foco', visibility: 'hidden' });
  svg.append(mira, foco);
  const leitura = h('p', { class: 'leitura', role: 'status' }); let atual = r.pontos.length - 1;
  const mostrar = (i, visivel = true) => {
    atual = i; const p = r.pontos[i];
    mira.setAttribute('x1', x(i)); mira.setAttribute('x2', x(i)); foco.setAttribute('cx', x(i)); foco.setAttribute('cy', y(p.preco));
    for (const e of [mira, foco]) e.setAttribute('visibility', visivel ? 'visible' : 'hidden');
    leitura.replaceChildren(h('b', {}, reais(p.preco)), ` ${p.local}, ${dataBR(p.data)}`);
  };
  const perto = (ev) => { const c = svg.getBoundingClientRect(), px = ((ev.clientX - c.left) / c.width) * L; let b = 0; for (let i = 1; i < t.length; i++) if (Math.abs(x(i) - px) <= Math.abs(x(b) - px)) b = i; mostrar(b); };
  svg.addEventListener('pointermove', perto); svg.addEventListener('pointerdown', perto); svg.addEventListener('focus', () => mostrar(atual));
  svg.addEventListener('keydown', (ev) => { const d = { ArrowLeft: -1, ArrowRight: 1 }[ev.key]; if (d) { ev.preventDefault(); mostrar(Math.min(t.length - 1, Math.max(0, atual + d))); } });
  mostrar(atual, false);
  return h('div', {}, svg, leitura);
}
