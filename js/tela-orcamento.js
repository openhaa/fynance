// Aba Orçamento: um limite por mês para cada tag.
import * as db from './dados.js';
import { h, icone, botaoIcone, nomeMes } from './ui.js';
import { reais, hojeISO, numero, podeEditar, semAcento } from './regras.js';
import { todasTags } from './tags.js';
import { orcamento, sugerirOrcamento } from './planejar.js';
import { medidor } from './graficos.js';
import { fimDoMes } from './painel.js';

const ESTADO = { passou: ['alerta', 'Passou do limite'], perto: ['alerta', 'Perto do limite'], dentro: ['certo', 'Dentro do limite'] };
export function telaOrcamento(E, f) {
  const { cabecalho, seletorMes, irPara } = f, hoje = hojeISO(), mes = E.mes || hoje.slice(0, 7), manda = podeEditar(E.papel), o = orcamento(E.orcamentos, E.movs, mes, hoje);
  const sugerir = () => janelaSugestoes(E, f), novo = () => janelaLimite(E, null, f);
  const topo = cabecalho('Orçamento', seletorMes(mes), manda && E.orcamentos.length > 0 && h('button', { onclick: sugerir }, 'Sugestões'), manda && h('button', { class: 'forte', onclick: novo }, icone('mais'), 'Novo limite'));
  if (!E.orcamentos.length) return [topo, h('div', { class: 'vazio' }, h('h2', {}, 'Nenhum limite definido'), h('p', {}, 'Comece pelas sugestões, feitas com a mediana dos seus três últimos meses completos.'), manda && h('button', { onclick: sugerir }, 'Ver sugestões'))];
  const frase = (l) => (l.falta < 0 ? `${reais(-l.falta)} acima` : l.porDia > 0 ? `Restam ${reais(l.falta)}, ou ${reais(l.porDia)} por dia` : `Restam ${reais(l.falta)}`);
  const linha = (l, inteiro) => h('li', { class: 'limite' }, h('div', { class: 'cabeca' }, inteiro ? h('b', {}, l.nome) : h('button', { class: 'link', onclick: () => irPara('gastos', '', { tags: [l.nome], de: `${mes}-01`, ate: fimDoMes(mes) }) }, l.nome), h('span', { class: `estado ${l.estado}` }, icone(ESTADO[l.estado][0]), ESTADO[l.estado][1]),
    manda && !inteiro && botaoIcone('editar', `Editar limite de ${l.nome}`, () => janelaLimite(E, l, f))), medidor(l.parte, l.estado, mes === hoje.slice(0, 7) ? o.passoMes : null),
    h('div', { class: 'pe-limite' }, h('span', {}, `${reais(l.gasto)} de ${reais(l.limite)}`), h('span', {}, frase(l))), h('small', {}, `No ano: ${reais(l.ano.gasto)} de ${reais(l.ano.limite)}`));
  return [topo, h('section', { class: 'painel' }, h('ul', { class: 'limites' }, linha(o.total, true)), mes === hoje.slice(0, 7) && h('p', { class: 'fraco nota' }, `O traço em cada barra mostra quanto de ${nomeMes(mes, { month: 'long' })} já passou.`)),
    h('section', { class: 'painel contas' }, h('h2', {}, 'Por tag'), o.linhas.length > 1 && h('p', { class: 'fraco' }, 'Um gasto com duas destas tags entra nas duas, e uma vez só no total.'), h('ul', { class: 'limites' }, o.linhas.map((l) => linha(l)))),
    (o.fora > 0 || o.semDetalhe > 0) && h('section', { class: 'painel contas' }, h('h2', {}, 'Fora do orçamento'), h('ul', { class: 'lista' }, o.fora > 0 && h('li', {}, h('span', { class: 'meio' }, 'Tags sem limite'), h('span', { class: 'valor' }, reais(o.fora))),
      o.semDetalhe > 0 && h('li', {}, h('span', { class: 'meio' }, 'Sem tags', h('small', {}, 'Pode esconder gastos das tags acima')), h('span', { class: 'valor' }, reais(o.semDetalhe)), manda && h('button', { onclick: () => irPara('conferir') }, 'Dar tags'))))];
}
const lerValor = (t, nome) => { const n = numero(t); if (n === null || n <= 0) throw new Error(`Confira o valor de ${nome}.`); return Math.round(n * 100) / 100; };

function janelaLimite(E, l, { abrirJanela, fechar, formulario, campo, escolha, enviarBtn, avisar, tentar, recarregar }) {
  const usadas = new Set(E.orcamentos.map((o) => semAcento(o.categoria))), ops = todasTags(E.gastos).filter((c) => !usadas.has(semAcento(c)));
  abrirJanela(l ? `Limite de ${l.nome}` : 'Novo limite', formulario(async (d) => {
    await db.gravar('orcamentos', { controle_id: E.atual.id, categoria: l?.nome || d.categoria, valor: lerValor(d.valor, l?.nome || d.categoria) }, 'controle_id,categoria'); fechar(); avisar('Limite salvo.'); await recarregar();
  }, !l && escolha('Tag', 'categoria', ops.map((c) => [c, c])), campo('Limite por mês (R$)', 'valor', { required: true, inputmode: 'decimal', value: l ? String(l.limite).replace('.', ',') : '' }),
  h('div', { class: 'rodape' }, l && h('button', { type: 'button', class: 'perigo', onclick: (ev) => tentar(async () => { await db.apagarOnde('orcamentos', { controle_id: E.atual.id, categoria: l.nome }); fechar(); await recarregar(); }, ev.target) }, 'Tirar limite'), enviarBtn('Salvar'))));
}
function janelaSugestoes(E, { abrirJanela, fechar, formulario, enviarBtn, avisar, recarregar }) {
  const usadas = new Set(E.orcamentos.map((o) => semAcento(o.categoria))), s = Object.entries(sugerirOrcamento(E.movs, hojeISO())).filter(([c]) => !usadas.has(semAcento(c)));
  if (!s.length) return abrirJanela('Sugestões', h('p', {}, usadas.size ? 'Todas as tags com gastos recentes já têm limite.' : 'Ainda faltam meses completos para sugerir limites.'));
  const marcas = s.map(([c, v]) => ({ c, usar: h('input', { type: 'checkbox', checked: true, 'aria-label': `Usar ${c}` }), valor: h('input', { inputmode: 'decimal', value: String(v), 'aria-label': `Limite de ${c}` }) }));
  abrirJanela('Sugestões de limite', h('p', { class: 'fraco' }, 'Mediana dos três últimos meses completos, arredondada para cima. Ajuste o que quiser.'), formulario(async () => {
    const linhas = marcas.filter((m) => m.usar.checked).map((m) => ({ controle_id: E.atual.id, categoria: m.c, valor: lerValor(m.valor.value, m.c) })); if (!linhas.length) throw new Error('Marque ao menos uma tag.');
    await db.gravar('orcamentos', linhas, 'controle_id,categoria'); fechar(); avisar('Orçamento criado.'); await recarregar();
  }, h('ul', { class: 'lista sugestoes' }, marcas.map((m) => h('li', {}, h('label', { class: 'marcar meio' }, m.usar, h('span', {}, m.c)), m.valor))), h('div', { class: 'rodape' }, enviarBtn('Usar estes limites'))));
}
