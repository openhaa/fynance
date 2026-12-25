// Aba Plano: o que fazer com o dinheiro que sobra, metas e patrimônio.
import * as db from './dados.js';
import { h, icone, botaoIcone, nomeMes } from './ui.js';
import { reais, dataBR, hojeISO, numero, podeEditar, resumoDividas } from './regras.js';
import { meta, patrimonio, plano, quitacao } from './planejar.js';
import { emTabela, linhas, medidor } from './graficos.js';

const TIPOS = { conta: 'Conta ou dinheiro', investimento: 'Investimento', bem: 'Bem (casa, carro)', financiamento: 'Financiamento ou empréstimo' };
const COMO = { sobra: ['orcamento', 'Abrir o Orçamento'], atraso: ['resumo', 'Ver contas a pagar'], dividas: ['dividas', 'Ver dívidas'] };
const emMeses = (n) => `${n} ${n === 1 ? 'mês' : 'meses'}`, br = (n) => (n == null ? '' : String(Number(n)).replace('.', ','));
export const fimDivida = (d) => { const p = d.acordo?.parcelas > 1 ? d.acordo.valor / d.acordo.parcelas : d.parcela_mes, q = quitacao(d.valor, d.acordo ? 0 : d.juros_mes, p); return q && (q.nunca ? `A parcela não cobre os juros de ${reais(q.jurosMes)} por mês` : `Acaba em ${emMeses(q.meses)}${q.juros > 0 ? `, com ${reais(q.juros)} de juros` : ''}`); };

export function telaPlano(E, f) {
  const { cabecalho, irPara } = f, hoje = hojeISO(), manda = podeEditar(E.papel), div = resumoDividas(E.dividas, E.gastos, hoje, E.negociacoes), soDividas = Math.max(0, div.total - div.totalContas);
  const pat = patrimonio(E.bens, E.saldos, hoje, div.total), metas = E.metas.map((m) => meta(m, hoje)).sort((a, b) => (a.prazo || '9').localeCompare(b.prazo || '9')), pl = plano({ movs: E.movs, hoje, atraso: div.totalContas, dividas: soDividas, reserva: pat.reserva, metas: E.metas });
  const passo = (p, i) => h('li', { class: p.estado }, h('span', { class: 'sinal', 'aria-hidden': 'true' }, p.feito ? icone('certo') : String(i + 1)), h('div', { class: 'meio' }, h('b', {}, p.titulo), h('small', {}, p.feito ? 'Feito' : p.id === 'metas' && !E.metas.length ? 'Nenhuma meta criada' : p.id === 'sobra' ? (pl.meses ? `Faltam ${reais(p.falta)} por mês para empatar` : 'Faltam meses completos para calcular') : p.id === 'inicio' && !pl.gasta ? 'Faltam meses completos para calcular' : `Faltam ${reais(p.falta)}`, p.estado === 'agora' && p.emMeses && h('span', {}, `cerca de ${emMeses(p.emMeses)} com o que sobra hoje`)),
    p.parte != null && !p.feito && medidor(p.parte), p.estado === 'agora' && COMO[p.id] && h('button', { class: 'link', onclick: () => irPara(COMO[p.id][0]) }, COMO[p.id][1])), h('span', { class: 'so-leitor' }, { feito: 'feito', agora: 'próximo passo', depois: 'depois' }[p.estado]), p.estado === 'agora' && h('span', { class: 'etiqueta' }, 'Agora'));
  const nomeLinha = pat.linha.map((l) => nomeMes(l.mes, { month: 'short' }).replace('.', ''));
  const comFim = div.pessoas.flatMap((p) => p.lista).map((d) => [d, fimDivida(d)]).filter(([, t]) => t);
  return [cabecalho('Plano'),
    h('section', { class: 'painel' }, h('div', { class: 'numeros' }, h('div', {}, 'Entra num mês comum', h('b', {}, reais(pl.ganha))), h('div', {}, 'Sai num mês comum', h('b', {}, reais(pl.gasta))), h('div', {}, pl.sobra < 0 ? 'Falta por mês' : 'Sobra por mês', h('b', { class: pl.sobra < 0 ? 'alerta' : null }, reais(Math.abs(pl.sobra))))), h('p', { class: 'fraco nota' }, 'Mediana dos últimos seis meses completos. Um mês fora do comum não muda o plano.')),
    h('div', { class: 'duas iguais' }, h('section', { class: 'painel' }, h('h2', {}, 'Próximos passos'), h('ol', { class: 'passos-plano' }, pl.passos.map(passo))),
      h('section', { class: 'painel' }, h('h2', {}, 'Metas'), metas.length ? h('ul', { class: 'limites' }, metas.map((m) => h('li', { class: 'limite' }, h('div', { class: 'cabeca' }, h('b', {}, m.nome), h('span', { class: 'fraco' }, `${Math.floor(m.parte * 100)}%`), manda && botaoIcone('editar', `Editar meta ${m.nome}`, () => janelaMeta(E, m, f))), medidor(m.parte), h('div', { class: 'pe-limite' }, h('span', {}, `${reais(m.guardado)} de ${reais(m.valor)}`), h('span', {}, !m.falta ? 'Completa' : m.vencida ? `O prazo passou em ${dataBR(m.prazo)}` : m.porMes ? `${reais(m.porMes)} por mês até ${dataBR(m.prazo)}` : `Faltam ${reais(m.falta)}`))))) : h('p', { class: 'fraco' }, 'Uma viagem, um curso, a troca do carro: crie uma meta e veja quanto guardar por mês.'),
        manda && h('button', { class: 'abaixo', onclick: () => janelaMeta(E, null, f) }, icone('mais'), 'Nova meta'))),
    h('section', { class: 'painel contas' }, h('h2', {}, 'Patrimônio'), h('div', { class: 'numeros' }, h('div', {}, 'Patrimônio líquido', h('b', { class: pat.liquido < 0 ? 'alerta' : null }, reais(pat.liquido))), h('div', {}, 'O que tem', h('b', {}, reais(pat.tem))), h('div', {}, 'O que deve', h('b', {}, reais(pat.financia + pat.dividas)), h('small', {}, `${reais(pat.dividas)} vem da tela Dívidas`))),
      pat.linha.length > 1 && h('div', { class: 'abaixo' }, h('h3', {}, 'Evolução, sem contar a tela Dívidas'), linhas({ rotulo: 'Evolução do patrimônio', nomes: nomeLinha, titulos: pat.linha.map((l) => nomeMes(l.mes)), altura: 200, area: true, series: [{ nome: 'Patrimônio', classe: 'gastos', valores: pat.linha.map((l) => l.valor) }] }), emTabela(['Mês', 'Patrimônio'], pat.linha.map((l) => [nomeMes(l.mes), reais(l.valor)]))),
      pat.lista.length > 0 && h('ul', { class: 'lista' }, pat.lista.map((b) => h('li', {}, h('span', { class: 'meio' }, b.nome, b.reserva && h('span', { class: 'etiqueta calma' }, 'Reserva'), h('small', {}, h('span', {}, TIPOS[b.tipo]), b.data && h('span', {}, `atualizado em ${dataBR(b.data)}`))), h('span', { class: 'valor' }, `${b.tipo === 'financiamento' ? '− ' : ''}${reais(b.valor)}`), manda && botaoIcone('editar', `Atualizar ${b.nome}`, () => janelaBem(E, b, f))))),
      !pat.lista.length && h('p', { class: 'fraco nota' }, 'Informe o saldo das contas, investimentos e bens. O valor que você atualizar fica no histórico.'), manda && h('button', { class: 'abaixo', onclick: () => janelaBem(E, null, f) }, icone('mais'), 'Adicionar conta ou bem')),
    comFim.length > 0 && h('section', { class: 'painel contas' }, h('h2', {}, 'Quando as dívidas acabam'), h('ul', { class: 'lista' }, comFim.map(([d, t]) => h('li', {}, h('span', { class: 'meio' }, d.credor || 'Credor não informado', h('small', {}, t)), h('span', { class: 'valor' }, reais(d.valor))))))].filter(Boolean);
}
const dinheiro = (t, nome, minimo = 0) => { const n = numero(t); if (n === null || n < minimo) throw new Error(`Confira o campo ${nome}.`); return Math.round(n * 100) / 100; };
const botaoApagar = (tentar, apagar) => h('button', { type: 'button', class: 'perigo', onclick: (ev) => { if (ev.target.dataset.certeza) return tentar(apagar, ev.target); ev.target.dataset.certeza = 1; ev.target.textContent = 'Apagar de vez?'; } }, 'Apagar');

function janelaMeta(E, m, { abrirJanela, fechar, formulario, campo, enviarBtn, avisar, tentar, recarregar }) {
  abrirJanela(m ? 'Editar meta' : 'Nova meta', formulario(async (d) => {
    const linha = { nome: d.nome.trim(), valor: dinheiro(d.valor, 'Quanto precisa', 0.01), guardado: dinheiro(d.guardado || '0', 'Já guardado'), prazo: d.prazo || null };
    if (m) await db.alterar('metas', m.id, linha); else await db.inserir('metas', { ...linha, controle_id: E.atual.id }); fechar(); avisar('Meta salva.'); await recarregar();
  }, campo('Nome', 'nome', { required: true, maxlength: 80, value: m?.nome || '' }), h('div', { class: 'dupla' }, campo('Quanto precisa (R$)', 'valor', { required: true, inputmode: 'decimal', value: br(m?.valor) }), campo('Já guardado (R$)', 'guardado', { inputmode: 'decimal', value: br(m?.guardado ?? 0) })), campo('Prazo (opcional)', 'prazo', { type: 'date', value: m?.prazo || '' }),
  h('div', { class: 'rodape' }, m && botaoApagar(tentar, async () => { await db.apagar('metas', m.id); fechar(); await recarregar(); }), enviarBtn('Salvar'))));
}
function janelaBem(E, b, { abrirJanela, fechar, formulario, campo, escolha, enviarBtn, avisar, tentar, recarregar }) {
  const reserva = h('input', { type: 'checkbox', checked: Boolean(b?.reserva) }), casa = h('label', { class: 'marcar' }, reserva, h('span', {}, 'Faz parte da reserva de emergência'));
  const f = formulario(async (d) => {
    const valor = numero(d.valor); if (valor === null || (valor < 0 && d.tipo !== 'conta')) throw new Error('Confira o campo Valor.'); if (d.data > hojeISO()) throw new Error('A data do valor não pode ser no futuro.');
    const linha = { nome: d.nome.trim(), tipo: d.tipo, reserva: reserva.checked && ['conta', 'investimento'].includes(d.tipo) }, id = b?.id || crypto.randomUUID();
    if (b) await db.alterar('bens', id, linha); else await db.inserir('bens', { ...linha, id, controle_id: E.atual.id });
    await db.gravar('saldos', { bem_id: id, controle_id: E.atual.id, data: d.data, valor: Math.round(valor * 100) / 100 }, 'bem_id,data'); fechar(); avisar('Salvo.'); await recarregar();
  }, campo('Nome', 'nome', { required: true, maxlength: 80, placeholder: 'Ex.: Conta do Inter', value: b?.nome || '' }), escolha('Tipo', 'tipo', Object.entries(TIPOS), b?.tipo || 'conta', { onchange: () => ver() }), h('div', { class: 'dupla' }, campo('Valor (R$)', 'valor', { required: true, inputmode: 'decimal', value: br(b?.valor) }), campo('Valor em', 'data', { type: 'date', required: true, max: hojeISO(), value: hojeISO() })), casa,
  h('div', { class: 'rodape' }, b && botaoApagar(tentar, async () => { await db.apagar('bens', b.id); fechar(); await recarregar(); }), enviarBtn('Salvar')));
  const ver = () => { casa.hidden = !['conta', 'investimento'].includes(f.elements.tipo.value); }; ver(); abrirJanela(b ? 'Atualizar valor' : 'Adicionar conta ou bem', f);
}
