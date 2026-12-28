// Sininho com os avisos e o olho que esconde os valores. Os dois ficam no alto de todas as telas.
import { h, icone, botaoIcone } from './ui.js';
import { hojeISO, podeEditar, valoresOcultos } from './regras.js';
import { mudarOlho } from './preferencias.js';
import { avisos, pedemAtencao } from './avisos.js';
import { recorrentesDe } from './tela-recorrentes.js';
import { dosCartoes } from './tela-cartoes.js';

const ICONE = { ruim: 'alerta', atencao: 'alerta', bom: 'certo', info: 'info', dica: 'dica' }, NOMES = { ruim: 'Precisa de atenção', atencao: 'Vale conferir', bom: 'Boa notícia', info: 'Para saber', dica: 'Dica' };
let memo = {};
function lista(E) {
  const hoje = hojeISO(), o = valoresOcultos();
  if (memo.movs !== E.movs || memo.hoje !== hoje || memo.o !== o) {
    const ocultos = new Set(E.recorrentes_ocultos.map((x) => x.chave));
    memo = { movs: E.movs, hoje, o, r: avisos({ movs: E.movs, gastos: E.gastos, orcamentos: E.orcamentos, ligacoes: E.ligacoes, nomes: E.nomes, hoje, recorrentes: recorrentesDe(E, hoje).filter((x) => x.tipo !== 'renda' && !ocultos.has(x.chave)), proximas: dosCartoes(E, hoje).proximas }).filter((a) => podeEditar(E.papel) || !['importar', 'conferir'].includes(a.ir?.aba)) };
  }
  return memo.r;
}
// Aviso já visto não volta a contar no sino. Fica só neste aparelho.
const chave = (E) => `fynance-avisos-${E.atual.id}`;
const lidos = (E) => { try { return new Set(JSON.parse(localStorage.getItem(chave(E))) || []); } catch { return new Set(); } };
const marcar = (E, ids) => { try { localStorage.setItem(chave(E), JSON.stringify(ids)); } catch { /* vale só nesta visita */ } };

export function botoesDoTopo(E, { abrirJanela, fechar, irPara, desenhar }) {
  const oculto = valoresOcultos(), olho = botaoIcone(oculto ? 'olho-fechado' : 'olho', oculto ? 'Mostrar os valores' : 'Esconder os valores', () => { mudarOlho(!oculto); desenhar(); }, { 'data-foco': 'olho', 'aria-pressed': String(oculto) });
  const conta = h('span', { class: 'bolinha', hidden: true }), sino = botaoIcone('sino', 'Avisos e dicas', () => { janelaAvisos(E, { abrirJanela, fechar, irPara }); contar(); }, { 'data-foco': 'sino', class: 'so-icone sino' }); sino.append(conta);
  const contar = () => { const vistos = lidos(E), n = pedemAtencao(lista(E)).filter((a) => !vistos.has(a.id)).length; conta.hidden = !n; conta.textContent = n > 9 ? '9+' : String(n); const nome = n ? `Avisos e dicas, ${n} ${n === 1 ? 'novo' : 'novos'}` : 'Avisos e dicas'; sino.setAttribute('aria-label', nome); };
  // A tela aparece antes; a conta dos avisos vem logo depois.
  if (memo.movs === E.movs) contar(); else setTimeout(() => { if (sino.isConnected) contar(); });
  return h('div', { class: 'botoes-topo' }, olho, sino);
}
function janelaAvisos(E, { abrirJanela, fechar, irPara }) {
  const todos = lista(E), vistos = lidos(E); marcar(E, todos.map((a) => a.id));
  const ir = (a) => { fechar(); E.porFatura = false; irPara(a.ir.aba, a.ir.busca || '', a.ir.filtros || {}); };
  abrirJanela('Avisos e dicas', todos.length ? h('ul', { class: 'avisos' }, todos.map((a) => h('li', { class: `aviso-${a.nivel}` }, h('button', { type: 'button', onclick: () => ir(a) }, h('span', { class: 'marca-aviso' }, icone(ICONE[a.nivel]), h('span', { class: 'so-leitor' }, NOMES[a.nivel])),
    h('span', { class: 'meio' }, h('b', {}, a.titulo, !vistos.has(a.id) && pedemAtencao([a]).length > 0 && h('span', { class: 'etiqueta' }, 'Novo')), h('span', {}, a.texto)), icone('depois')))))
    : h('p', { class: 'fraco' }, 'Nada para avisar agora. Os avisos aparecem quando algo foge do comum nos seus gastos.'));
}
