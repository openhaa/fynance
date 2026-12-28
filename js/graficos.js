// Gráficos em SVG, desenhados na largura real da tela. Cada um tem dica ao passar o dedo, setas do teclado e tabela.
import { h } from './ui.js';
import { curto, reais } from './regras.js';

const NS = 'http://www.w3.org/2000/svg';
const s = (tag, at = {}, ...f) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(at)) if (v != null) e.setAttribute(k, v); e.append(...f.filter((x) => x != null)); return e; };
export { curto };
const redondo = (n) => { if (!(n > 0)) return 1; const p = 10 ** Math.floor(Math.log10(n)); return [1, 1.5, 2, 3, 4, 5, 6, 8, 10].find((x) => x * p >= n - 1e-9) * p; };
export const legenda = (series) => h('ul', { class: 'legenda' }, series.map((x) => h('li', { class: `amostra ${x.classe}` }, x.nome)));
export const emTabela = (cab, linhas) => h('details', { class: 'em-tabela' }, h('summary', {}, 'Ver em tabela'), h('div', { class: 'rolar' }, h('table', {}, h('thead', {}, h('tr', {}, cab.map((c) => h('th', { scope: 'col' }, c)))), h('tbody', {}, linhas.map((l) => h('tr', {}, l.map((c, i) => (i ? h('td', {}, c) : h('th', { scope: 'row' }, c)))))))));

// Base comum: redesenha quando a largura muda e cuida da dica e do teclado.
function quadro({ altura, rotulo, n, desenhar, dica, aoTocar, inicio = n - 1 }) {
  const caixa = h('div', { class: 'quadro', tabindex: '0', role: 'group', 'aria-label': `${rotulo}. Use as setas para ler cada ponto.` }), aviso = h('div', { class: 'dica', role: 'status', hidden: true });
  let largura = 0, atual = null, g = null;
  caixa.style.height = `${altura}px`;
  const mostrar = (i) => {
    if (i == null || !g) { atual = null; aviso.hidden = true; g?.marcar(null); return; }
    atual = Math.max(0, Math.min(n - 1, i)); g.marcar(atual); aviso.replaceChildren(...dica(atual)); aviso.hidden = false;
    const x = g.x(atual), w = aviso.offsetWidth; aviso.style.left = `${Math.max(0, Math.min(largura - w, x > largura / 2 ? x - w - 12 : x + 12))}px`;
  };
  const pintar = () => { if (!largura || !n) return; g = desenhar(largura, altura); caixa.replaceChildren(g.svg, aviso); if (atual != null) mostrar(atual); };
  new ResizeObserver(([e]) => { const w = Math.round(e.contentRect.width); if (w && w !== largura) { largura = w; pintar(); } }).observe(caixa);
  const perto = (ev) => g?.indice(ev.clientX - caixa.getBoundingClientRect().left);
  caixa.addEventListener('pointermove', (ev) => mostrar(perto(ev))); caixa.addEventListener('pointerdown', (ev) => mostrar(perto(ev)));
  caixa.addEventListener('pointerleave', (ev) => { if (ev.pointerType === 'mouse') mostrar(null); }); caixa.addEventListener('blur', () => mostrar(null));
  if (aoTocar) caixa.addEventListener('click', (ev) => { if (ev.detail) aoTocar(perto(ev)); });
  caixa.addEventListener('keydown', (ev) => {
    const passo = { ArrowLeft: -1, ArrowRight: 1 }[ev.key];
    if (passo) { ev.preventDefault(); mostrar(atual == null ? inicio : atual + passo); } else if (ev.key === 'Escape') mostrar(null); else if (ev.key === 'Enter' && aoTocar && atual != null) aoTocar(atual);
  });
  return caixa;
}
const linhaDica = (classe, nome, valor) => h('span', { class: 'par-dica' }, h('span', { class: `amostra ${classe}` }, nome), h('b', {}, valor));
const M = { e: 46, d: 6, c: 10, b: 24 };
function grade(svg, W, H, topo, base = 0) {
  const y = (v) => H - M.b - ((v - base) / (topo - base)) * (H - M.c - M.b);
  const niveis = base < 0 ? [topo, 0, base] : [topo, topo / 2, 0];
  for (const v of niveis) svg.append(s('line', { x1: M.e, x2: W - M.d, y1: y(v), y2: y(v), class: v === 0 ? 'eixo' : 'fio' }), s('text', { x: M.e - 8, y: y(v) + 4, 'text-anchor': 'end' }, curto(v)));
  return y;
}
function rotulos(svg, textos, x, W, H) {
  const cabe = Math.max(1, Math.ceil(textos.length / Math.max(1, Math.floor((W - M.e) / 44))));
  textos.forEach((t, i) => { if ((textos.length - 1 - i) % cabe === 0) svg.append(s('text', { x: x(i), y: H - 6, 'text-anchor': 'middle' }, t)); });
}

// Colunas lado a lado, com a ponta inclinada das barras do logo.
export function colunas({ rotulo, dados, series, altura = 240, aoTocar, formato = reais }) {
  const topo = redondo(Math.max(0, ...dados.flatMap((d) => d.valores)));
  return quadro({ altura, rotulo, n: dados.length, aoTocar, dica: (i) => [h('strong', {}, dados[i].titulo), ...series.map((x, k) => linhaDica(x.classe, x.nome, formato(dados[i].valores[k])))],
    desenhar: (W, H) => {
      const svg = s('svg', { width: W, height: H, 'aria-hidden': 'true' }), y = grade(svg, W, H, topo), passo = (W - M.e - M.d) / dados.length, x = (i) => M.e + passo * (i + 0.5);
      const larg = Math.max(2, Math.min(24, (passo * 0.72 - 2 * (series.length - 1)) / series.length)), faixa = s('rect', { class: 'faixa', y: M.c, width: passo, height: H - M.c - M.b, rx: 6, visibility: 'hidden' }), barras = [];
      svg.append(faixa);
      dados.forEach((d, i) => { const g = s('g'); d.valores.forEach((v, k) => { if (!(v > 0)) return; const x0 = x(i) - (series.length * larg + (series.length - 1) * 2) / 2 + k * (larg + 2), t = Math.min(y(v), y(0) - 2), q = Math.min(4, larg / 3, y(0) - t - 1); g.append(s('path', { class: `cheio ${series[k].classe}`, d: `M${x0} ${y(0)}V${t + q}L${x0 + larg} ${t}V${y(0)}Z` })); }); barras.push(g); svg.append(g); });
      rotulos(svg, dados.map((d) => d.rotulo), x, W, H);
      return { svg, x, indice: (px) => Math.max(0, Math.min(dados.length - 1, Math.floor((px - M.e) / passo))), marcar: (i) => { faixa.setAttribute('visibility', i == null ? 'hidden' : 'visible'); if (i != null) faixa.setAttribute('x', M.e + passo * i); } };
    } });
}

// Linhas de 2px. A primeira série é a principal; o nome de cada uma fica na legenda.
export function linhas({ rotulo, nomes, titulos = nomes, series, altura = 240, area = false }) {
  const todos = series.flatMap((x) => x.valores).filter((v) => v != null), menor = Math.min(0, ...todos), topo = redondo(Math.max(0, ...todos)), base = menor < 0 ? -redondo(-menor) : 0, n = nomes.length;
  return quadro({ altura, rotulo, n, inicio: series[0].valores.length - 1, dica: (i) => [h('strong', {}, titulos[i]), ...series.filter((x) => x.valores[i] != null).map((x) => linhaDica(`fina ${x.classe}`, x.nome, reais(x.valores[i])))],
    desenhar: (W, H) => {
      const svg = s('svg', { width: W, height: H, 'aria-hidden': 'true' }), y = grade(svg, W, H, topo, base), x = (i) => (n < 2 ? (M.e + W - M.d) / 2 : M.e + 6 + ((W - M.e - M.d - 12) * i) / (n - 1)), mira = s('line', { class: 'mira', y1: M.c, y2: H - M.b, visibility: 'hidden' }), pontos = s('g');
      svg.append(mira);
      for (const l of [...series].reverse()) { const p = l.valores.map((v, i) => `${x(i)} ${y(v)}`); if (area && l === series[0] && p.length > 1) svg.append(s('path', { class: `area ${l.classe}`, d: `M${x(0)} ${y(0)}L${p.join('L')}L${x(p.length - 1)} ${y(0)}Z` })); if (p.length > 1) svg.append(s('path', { class: `linha ${l.classe}`, d: `M${p.join('L')}` })); if (p.length) svg.append(s('circle', { class: `cheio aro ${l.classe}`, cx: x(p.length - 1), cy: y(l.valores.at(-1)), r: 4 })); }
      svg.append(pontos); rotulos(svg, nomes, x, W, H);
      return { svg, x, indice: (px) => Math.round(((px - M.e - 6) / (W - M.e - M.d - 12)) * (n - 1)), marcar: (i) => { mira.setAttribute('visibility', i == null ? 'hidden' : 'visible'); pontos.replaceChildren(...(i == null ? [] : series.filter((l) => l.valores[i] != null).map((l) => s('circle', { class: `cheio aro ${l.classe}`, cx: x(i), cy: y(l.valores[i]), r: 5 })))); if (i != null) { mira.setAttribute('x1', x(i)); mira.setAttribute('x2', x(i)); } } };
    } });
}

// Ranking em barras de uma cor. O traço marca o período anterior.
export function barras(lista, { classe = 'gastos', total, abrir, comparar = false } = {}) {
  const maior = Math.max(1, ...lista.flatMap((l) => [l.total, comparar ? l.antes || 0 : 0]));
  return h('ul', { class: `ranking barras ${classe}` }, lista.map((l) => {
    const b = h('span', { class: 'barra-valor' }), t = h('span', { class: `trilho${l.neutro ? ' neutro' : ''}`, 'aria-hidden': 'true' }, b); b.style.width = `${Math.max(0.8, (l.total / maior) * 100)}%`;
    if (comparar && l.antes > 0) { const a = h('i', { class: 'antes' }); a.style.left = `${(l.antes / maior) * 100}%`; t.append(a); }
    const dentro = [h('span', { class: 'nome' }, l.figura, l.nome), h('span', { class: 'parte' }, total ? `${Math.round((l.total / total) * 100)}%` : ''), h('span', { class: 'valor' }, reais(l.total)), t, l.nota && h('small', {}, l.nota)];
    return h('li', {}, abrir ? h('button', { onclick: () => abrir(l), title: `Ver ${l.nome}` }, dentro) : h('div', {}, dentro));
  }));
}

// Uma barra inteira dividida em partes, com os valores na legenda.
export function partes(lista) {
  const total = lista.reduce((a, l) => a + l.valor, 0) || 1, visiveis = lista.filter((l) => l.valor > 0);
  return h('div', { class: 'partes' }, h('div', { class: 'faixa-partes', 'aria-hidden': 'true' }, visiveis.map((l) => { const i = h('i', { class: l.classe }); i.style.flexGrow = String(Math.max(l.valor / total, 0.01)); return i; })),
    h('ul', { class: 'lista' }, visiveis.map((l) => h('li', {}, h('span', { class: `meio amostra ${l.classe}` }, l.nome, l.nota && h('small', {}, l.nota)), h('span', { class: 'fraco' }, `${Math.round((l.valor / total) * 100)}%`), h('span', { class: 'valor' }, reais(l.valor))))));
}

// Tabela em que a cor cresce com o valor. O número fica em cada célula, então a cor nunca é a única pista.
export function calor({ meses, linhas: ls, maior }, nomeCurto, abrir) {
  return h('div', { class: 'rolar', tabindex: '0', role: 'group', 'aria-label': 'Tags por mês' }, h('table', { class: 'calor' }, h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Tag'), meses.map((m) => h('th', { scope: 'col' }, nomeCurto(m))))),
    h('tbody', {}, ls.map((l) => h('tr', {}, h('th', { scope: 'row' }, l.nome), l.valores.map((v, i) => { const p = maior ? Math.sqrt(v / maior) : 0, b = h('button', { type: 'button', title: `${l.nome}, ${nomeCurto(meses[i])}: ${reais(v)}`, 'aria-label': `${l.nome}, ${nomeCurto(meses[i])}: ${reais(v)}`, class: p > 0.62 ? 'cheia' : null, disabled: !v, onclick: () => abrir(l.nome, meses[i]) }, v ? curto(Math.round(v)) : '·'); b.style.setProperty('--p', `${Math.round(p * 100)}%`); return h('td', {}, b); }))))));
}

// Medidor de limite. O traço mostra quanto do mês já passou.
export function medidor(parte, estado = 'dentro', marca = null) {
  const b = h('i', { class: estado }), t = h('span', { class: 'medidor', 'aria-hidden': 'true' }, b); b.style.width = `${Math.min(100, Math.max(parte > 0 ? 1 : 0, parte * 100))}%`;
  if (marca != null && marca > 0 && marca < 1) { const m = h('i', { class: 'agora' }); m.style.left = `${marca * 100}%`; t.append(m); }
  return t;
}
// Diferença em palavras, com seta. A cor diz se é bom ou ruim, nunca sozinha.
// Porcentagem contra o anterior: seta para cima ou para baixo, vermelho quando piora e verde quando melhora ou fica igual.
export function diferenca(agora, antes, { subirEBom = false, contra = 'vs anterior' } = {}) {
  if (antes == null || (antes <= 0 && agora <= 0)) return null;
  if (antes <= 0) return h('span', { class: `dif ${subirEBom ? 'boa' : 'ruim'}` }, 'novo');
  const pct = Math.round((Math.abs(agora - antes) / antes) * 100), sobe = agora > antes && pct > 0;
  return h('span', { class: `dif ${!pct || sobe === subirEBom ? 'boa' : 'ruim'}` }, h('span', { 'aria-hidden': 'true' }, sobe ? '▲' : '▼'), h('span', { class: 'so-leitor' }, pct ? (sobe ? 'subiu' : 'caiu') : 'igual,'), ` ${pct > 999 ? 'mais de 999' : pct}% ${contra}`);
}
