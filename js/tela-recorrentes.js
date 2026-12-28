// Aba Recorrentes: assinaturas, contas e rendas descobertas nos lançamentos.
import * as db from './dados.js';
import { h, icone } from './ui.js';
import { reais, dataBR, hojeISO, podeEditar, diasAte } from './regras.js';
import { recorrentes } from './recorrentes.js';

let guardado = {};
// Calculado uma vez por carga, também para os avisos.
export function recorrentesDe(E, hoje) {
  if (guardado.movs !== E.movs || guardado.hoje !== hoje) guardado = { movs: E.movs, hoje, lista: [...recorrentes(E.movs, hoje, E.nomes), ...recorrentes(E.movs, hoje, E.nomes, 'ganho')] };
  return guardado.lista;
}
export function telaRecorrentes(E, { cabecalho, irPara, tentar, recarregar }) {
  const hoje = hojeISO(), manda = podeEditar(E.papel);
  recorrentesDe(E, hoje);
  const ocultos = new Set(E.recorrentes_ocultos.map((o) => o.chave)), vivos = guardado.lista.filter((r) => !ocultos.has(r.chave)), escondidos = guardado.lista.filter((r) => ocultos.has(r.chave)), soma = (ls, c = 'porMes') => ls.reduce((s, r) => s + r[c], 0);
  const saidas = vivos.filter((r) => r.tipo !== 'renda'), assinaturas = saidas.filter((r) => r.tipo === 'assinatura'), contas = saidas.filter((r) => r.tipo === 'conta'), rendas = vivos.filter((r) => r.tipo === 'renda'), logo = saidas.filter((r) => { const d = diasAte(r.proxima, hoje); return d >= 0 && d <= 30; });
  const topo = cabecalho('Recorrentes');
  if (!guardado.lista.length) return [topo, h('div', { class: 'vazio' }, h('h2', {}, 'Nada se repete ainda'), h('p', {}, 'Com três meses de lançamentos ou de fatura importada, as assinaturas e contas aparecem aqui sozinhas.'))];
  const trocar = (r, some) => (ev) => tentar(async () => { const l = { controle_id: E.atual.id, chave: r.chave }; if (some) await db.gravar('recorrentes_ocultos', l, 'controle_id,chave'); else await db.apagarOnde('recorrentes_ocultos', l); await recarregar(); }, ev.currentTarget);
  const avisos = (r) => [r.subiu && `Subiu de ${reais(r.subiu)} para ${reais(r.valor)}`, r.dobrada && `Cobrada duas vezes: ${reais(r.dobrada)}`, r.sumiu && 'Não apareceu no último mês'].filter(Boolean);
  const linha = (r, some = true) => h('li', {}, h('div', { class: 'meio' }, h('span', {}, r.nome), h('small', {}, h('span', {}, r.proxima >= hoje ? `próxima em ${dataBR(r.proxima)}` : `esperada em ${dataBR(r.proxima)}`), r.ritmo === 'ano' && h('span', {}, 'por ano'), !r.estavel && h('span', {}, 'valor varia, média das últimas 3'), r.categoria && h('span', {}, r.categoria)),
    avisos(r).map((a) => h('span', { class: 'estado perto' }, icone('alerta'), a)),
    h('div', { class: 'acoes-linha' }, r.link && h('a', { href: r.link, target: '_blank', rel: 'noopener noreferrer' }, 'Gerenciar ou cancelar', icone('externo')), manda && h('button', { type: 'button', class: 'link', 'aria-label': `${some ? 'Ocultar' : 'Mostrar'} ${r.nome}`, onclick: trocar(r, some) }, some ? 'Ocultar' : 'Mostrar de novo'))), h('span', { class: 'valor' }, reais(r.valor)));
  const bloco = (titulo, ls) => ls.length > 0 && h('section', { class: 'painel dividas' }, h('h2', {}, h('span', {}, titulo), h('span', {}, `${reais(soma(ls))} por mês`)), h('ul', { class: 'lista recorrentes' }, ls.map((r) => linha(r))));
  return [topo, h('section', { class: 'painel' }, h('div', { class: 'numeros' }, h('div', {}, 'Compromissos por mês', h('b', {}, reais(soma(saidas))), h('small', {}, `${reais(soma(saidas) * 12)} em um ano`)), h('div', {}, 'Só assinaturas', h('b', {}, reais(soma(assinaturas))), h('small', {}, `${assinaturas.length} ativas`)), h('div', {}, 'Próximos 30 dias', h('b', {}, reais(soma(logo, 'valor'))), h('small', {}, `${logo.length} cobranças esperadas`)))),
    bloco('Assinaturas', assinaturas), bloco('Contas', contas), bloco('Renda que se repete', rendas),
    escondidos.length > 0 && h('details', { class: 'painel dividas' }, h('summary', {}, `Ocultos (${escondidos.length})`), h('ul', { class: 'lista recorrentes' }, escondidos.map((r) => linha(r, false)))),
    h('p', { class: 'fraco nota' }, 'A lista é uma estimativa feita com o que se repete nos lançamentos. Contas já lançadas a pagar continuam no Resumo.', ' ', h('button', { class: 'link', onclick: () => irPara('resumo') }, 'Abrir o Resumo'))].filter(Boolean);
}
