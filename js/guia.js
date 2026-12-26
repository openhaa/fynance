// Explicação animada dentro da própria tela: destaca uma parte, escurece o resto e mostra um balão.
// Cada passo aparece sozinho uma vez. O que já foi explicado em uma tela não se repete nas outras.
import { h, icone } from './ui.js';
import { preferencias, mudarPreferencias } from './preferencias.js';
import { PASSOS } from './guia-textos.js';

const FOLGA = 8, BORDA = 12;
let aberto = null;
const janela = () => document.querySelector('#janela');
const raizDe = (nome) => (PASSOS[nome].janela ? janela() : document.querySelector('#app'));
const aparece = (el) => el.getClientRects().length > 0 && (!el.checkVisibility || el.checkVisibility({ contentVisibilityAuto: false, visibilityProperty: true }));
function achar(raiz, alvo) {
  for (const s of [].concat(alvo)) { const el = [...raiz.querySelectorAll(s)].find(aparece); if (el) return el; }
  return null;
}
const prontos = (nome) => { const raiz = raizDe(nome); return PASSOS[nome].passos.filter((p) => achar(raiz, p.alvo)); };

// Chamada depois de cada desenho. Só abre se houver algo novo para explicar.
export function talvezGuiar(nome) {
  if (!PASSOS[nome]) return;
  requestAnimationFrame(() => {
    const P = preferencias(); if (aberto || !P.modo || P.semGuia) return;
    if (PASSOS[nome].janela ? !janela().open : document.querySelector('dialog[open]')) return;
    const vistos = new Set(P.vistos), novos = prontos(nome).filter((p) => !vistos.has(p.id));
    if (novos.length) iniciar(nome, novos);
  });
}
export const temGuia = (nome) => Boolean(PASSOS[nome]);
export const rever = (nome) => { if (!aberto && PASSOS[nome]) { const ps = prontos(nome); if (ps.length) iniciar(nome, ps); } };

function iniciar(nome, passos) {
  const raiz = raizDe(nome); let i = 0, alvo = null, ultimo = '';
  const veu = h('div', { class: 'guia-veu' }), aro = h('div', { class: 'guia-aro', 'aria-hidden': 'true' }), exemplos = h('div', { 'aria-hidden': 'true' });
  const conta = h('span', { class: 'fraco' }), titulo = h('h2', { id: 'guia-titulo' }), texto = h('p', { id: 'guia-texto' }), seta = h('i', { class: 'guia-seta', 'aria-hidden': 'true' });
  const voltar = h('button', { type: 'button', onclick: () => ir(i - 1) }, 'Voltar'), seguir = h('button', { type: 'button', class: 'forte', onclick: () => ir(i + 1) });
  const balao = h('div', { class: 'guia-balao' }, seta, h('div', { class: 'guia-topo' }, conta, h('button', { type: 'button', class: 'link', onclick: () => fechar(true) }, 'Pular explicação')),
    h('div', { 'aria-live': 'polite' }, titulo, texto), h('div', { class: 'guia-botoes' }, voltar, seguir));
  const quadro = h('dialog', { class: 'guia', 'aria-labelledby': 'guia-titulo', 'aria-describedby': 'guia-texto', oncancel: (ev) => { ev.preventDefault(); fechar(true); },
    onkeydown: (ev) => { if (ev.key === 'ArrowRight') ir(i + 1); if (ev.key === 'ArrowLeft') ir(i - 1); } }, veu, aro, exemplos, balao);
  const vigia = setInterval(() => posicionar(), 200), mexeu = () => posicionar();
  aberto = quadro; document.body.append(quadro); quadro.showModal();
  addEventListener('resize', mexeu);

  // Pular vale para todos os passos desta tela, inclusive os que ainda não tinham o que mostrar.
  function fechar(pulou) {
    clearInterval(vigia); removeEventListener('resize', mexeu);
    const vistos = pulou ? PASSOS[nome].passos : passos;
    mudarPreferencias({ vistos: [...new Set([...preferencias().vistos, ...vistos.map((p) => p.id)])] });
    quadro.close(); quadro.remove(); aberto = null;
  }
  function ir(n) {
    if (n < 0) return; if (n >= passos.length) return fechar(false);
    i = n; ultimo = ''; const p = passos[i]; alvo = achar(raiz, p.alvo);
    if (!alvo) return n + 1 >= passos.length ? fechar(false) : ir(n + 1);
    conta.textContent = passos.length > 1 ? `${i + 1} de ${passos.length}` : ''; titulo.textContent = p.titulo; texto.textContent = p.texto;
    voltar.hidden = i === 0; seguir.textContent = i === passos.length - 1 ? 'Entendi' : 'Próximo';
    const alto = alvo.getBoundingClientRect().height > innerHeight * 0.45;
    if (!alvo.closest('nav')) alvo.scrollIntoView({ block: alto || p.campos ? 'start' : 'center' });
    balao.classList.remove('entra'); void balao.offsetWidth; balao.classList.add('entra');
    posicionar(); seguir.focus({ preventScroll: true });
  }
  const caixa = (el) => { const r = el.getBoundingClientRect(); return { e: r.left, t: r.top, d: r.right, b: r.bottom }; };
  function posicionar() {
    if (!quadro.open) return;
    // A tela pode ser redesenhada por trás, por exemplo quando chega algo do banco.
    if (!alvo?.isConnected) { alvo = achar(raiz, passos[i].alvo); if (!alvo) return ir(i + 1); }
    const L = innerWidth, A = innerHeight, campos = (passos[i].campos || []).map(([s, exemplo]) => [achar(raiz, s), exemplo]).filter(([el]) => el);
    const cs = campos.length ? campos.map(([el]) => caixa(el.closest('label') || el)) : [caixa(alvo)];
    const assinatura = JSON.stringify([L, A, cs, balao.offsetHeight]); if (assinatura === ultimo) return; ultimo = assinatura;
    const largura = Math.min(360, L - 2 * BORDA); balao.style.width = `${largura}px`; const altura = balao.offsetHeight;
    const r = { e: Math.max(4, Math.min(...cs.map((c) => c.e)) - FOLGA), t: Math.max(4, Math.min(...cs.map((c) => c.t)) - FOLGA), d: Math.min(L - 4, Math.max(...cs.map((c) => c.d)) + FOLGA), b: Math.min(A - 4, Math.max(...cs.map((c) => c.b)) + FOLGA) };
    const cabeDoLado = r.d + largura + 28 < L; let lado;
    // Parte maior que a tela: o destaque encolhe para o balão caber embaixo.
    if (!cabeDoLado && r.t < altura + 28 && A - r.b < altura + 28) r.b = Math.max(r.t + 64, A - altura - 28);
    if (A - r.b >= altura + 24) lado = 'baixo'; else if (r.t >= altura + 24) lado = 'cima'; else lado = cabeDoLado ? 'direita' : 'baixo';
    const meio = (r.e + r.d) / 2, x = lado === 'direita' ? r.d + 16 : Math.min(L - largura - BORDA, Math.max(BORDA, meio - largura / 2));
    const y = lado === 'baixo' ? Math.min(r.b + 16, A - altura - BORDA) : lado === 'cima' ? r.t - altura - 16 : Math.min(A - altura - BORDA, Math.max(BORDA, (r.t + r.b) / 2 - altura / 2));
    const a = 14, arco = (x, y) => `A${a} ${a} 0 0 1 ${x} ${y}`; // o recorte tem os cantos do destaque
    veu.style.clipPath = `path(evenodd,"M0 0H${L}V${A}H0Z M${r.e + a} ${r.t}H${r.d - a}${arco(r.d, r.t + a)}V${r.b - a}${arco(r.d - a, r.b)}H${r.e + a}${arco(r.e, r.b - a)}V${r.t + a}${arco(r.e + a, r.t)}Z")`;
    Object.assign(aro.style, { left: `${r.e}px`, top: `${r.t}px`, width: `${r.d - r.e}px`, height: `${r.b - r.t}px` });
    Object.assign(balao.style, { left: `${x}px`, top: `${y}px` }); balao.dataset.lado = lado;
    seta.style.setProperty('--x', `${Math.min(largura - 28, Math.max(16, meio - x - 7))}px`);
    // Mostra, por cima dos campos, o que será preenchido. O formulário de verdade não muda.
    exemplos.replaceChildren(...campos.map(([el, exemplo], n) => { const c = caixa(el), cartao = h('span', { class: 'guia-exemplo' }, h('span', {}, exemplo), icone('certo'));
      Object.assign(cartao.style, { left: `${c.e}px`, top: `${c.t}px`, width: `${c.d - c.e}px`, height: `${c.b - c.t}px`, animationDelay: `${0.35 + n * 0.3}s` }); cartao.hidden = c.b > r.b; return cartao; }));
  }
  ir(0);
}
