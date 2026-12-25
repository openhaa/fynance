// Aba Dívidas: protestos, negativações e o que se deve a alguém, separados dos gastos para nada contar em dobro.
import * as db from './dados.js';
import { h, icone, botaoIcone } from './ui.js';
import { emParcelas } from './negociar.js';
import { fimDivida } from './tela-plano.js';
import { reais, dataBR, hojeISO, numero, contasDe, contasAPagar, podeLancar, podeEditar, podeNegociar, resumoDividas } from './regras.js';

const TIPOS = { protesto: 'Protesto em cartório', negativacao: 'Negativação', outra: 'Outra dívida' };
const SITUACOES = { aberta: 'Em aberto', acordo: 'Em acordo', contestada: 'Contestada', paga: 'Paga' };
const quantas = (n) => `${n} ${n === 1 ? 'registro' : 'registros'}`;

export function telaDividas(E, { cabecalho, abrirDivida, negociar }) {
  const hoje = hojeISO(), r = resumoDividas(E.dividas, E.gastos, hoje, E.negociacoes), lancar = podeLancar(E.papel);
  const botao = () => lancar && h('button', { class: 'forte', onclick: () => abrirDivida() }, icone('mais'), 'Lançar dívida');
  if (!E.dividas.length && !r.contas.length) return [cabecalho('Dívidas'), h('div', { class: 'vazio' }, h('h2', {}, 'Nenhuma dívida registrada'), h('p', {}, 'Reúna aqui protestos, negativações e o que você deve a alguém. Nada daqui soma nos gastos do mês.'), botao())];
  const nome = (d) => d.credor || 'Credor não informado', contas = new Map(E.gastos.map((g) => [g.id, g.descricao]));
  const proposta = (d) => { const n = !d.acordo && !d.incluida && d.situacao !== 'paga' && E.negociacoes.filter((x) => x.situacao === 'proposta' && (x.divida_id === d.id || x.cobre?.includes(d.id))).sort((a, b) => b.data.localeCompare(a.data))[0]; return n && `proposta de ${reais(Number(n.valor))}${n.cobre?.length ? ` por ${n.cobre.length + 1} dívidas` : ''} em ${dataBR(n.data)}`; };
  const acao = (d) => {
    const texto = d.situacao === 'paga' ? null : d.situacao === 'contestada' ? 'Por que não negociar' : d.acordo || d.incluida ? 'Ver acordo' : podeNegociar(d, hoje) ? 'Como negociar' : podeEditar(E.papel) && 'Registrar negociação';
    return texto && h('button', { type: 'button', class: 'link', 'aria-label': `${texto}: ${nome(d)}`, onclick: () => negociar(d.id) }, texto);
  };
  const linha = (d) => h('li', {}, h('span', { class: 'meio' }, nome(d), d.situacao !== 'aberta' && d.situacao !== 'paga' && h('span', { class: 'etiqueta' }, SITUACOES[d.situacao]), d.somar === false && d.situacao !== 'paga' && h('span', { class: 'etiqueta' }, 'Fora do total'),
    h('small', {}, [contas.get(d.gasto_id), TIPOS[d.tipo], d.cartorio, d.em_nome_de && `em nome de ${d.em_nome_de}`, d.situacao === 'paga' ? d.paga_em && `paga em ${dataBR(d.paga_em)}` : d.vencimento ? `venceu em ${dataBR(d.vencimento)}` : d.registrado_em && `registrada em ${dataBR(d.registrado_em)}`, d.acordo && `acordo ${emParcelas(d.acordo)}, era ${reais(Number(d.valor_original))}`, d.incluida && d.situacao !== 'paga' && `incluída no acordo de ${reais(Number(d.incluida.valor))}, era ${reais(Number(d.valor_original))}`, proposta(d)].filter(Boolean).map((t) => h('span', {}, t))), acao(d)),
    h('span', { class: 'valor' }, reais(Number(d.valor))), podeEditar(E.papel) && botaoIcone('editar', `Editar ${nome(d)}`, () => abrirDivida(E.dividas.find((x) => x.id === d.id))));
  const numeros = (titulo, valor, texto) => h('div', {}, titulo, h('b', {}, valor), h('small', {}, texto));
  return [cabecalho('Dívidas', botao()),
    h('section', { class: 'painel', 'aria-label': 'Total das dívidas' }, h('div', { class: 'numeros' },
      numeros('Total em aberto', reais(r.total), r.fora > 0 ? `${reais(r.fora)} ficaram fora do total` : 'Protestos, negativações e contas em atraso'),
      numeros('Protestos', reais(r.protestos.total), quantas(r.protestos.n)), numeros('Negativações', reais(r.negativacoes.total), quantas(r.negativacoes.n)))),
    ...r.pessoas.map((p) => h('section', { class: 'painel dividas' }, h('h2', {}, h('span', {}, p.pessoa), h('span', {}, reais(p.total))), h('ul', { class: 'lista' }, p.lista.map(linha)))),
    r.contas.length > 0 && h('section', { class: 'painel dividas' }, h('h2', {}, h('span', {}, 'Contas em atraso'), h('span', {}, reais(r.totalContas))), h('p', { class: 'fraco' }, 'Já estão em Gastos. Para dar como paga, use Contas a pagar, no Resumo.'),
      h('ul', { class: 'lista' }, r.contas.map((c) => h('li', {}, h('span', { class: 'meio' }, c.ids.length > 1 ? c.local : c.descricao, h('small', {}, h('span', {}, `venceu em ${dataBR(c.data)}`), h('span', {}, c.local))), h('span', { class: 'valor' }, reais(c.total)))))),
    r.pagas.length > 0 && h('details', { class: 'painel dividas' }, h('summary', {}, `Dívidas pagas (${r.pagas.length})`), h('ul', { class: 'lista' }, r.pagas.map(linha)))].filter(Boolean);
}

export function janelaDivida(E, d, { abrirJanela, fechar, formulario, campo, escolha, sugestoes, enviarBtn, avisar, tentar, recarregar }) {
  const v = d || {}, texto = (t) => t?.trim() || null, presas = new Set(E.dividas.filter((x) => x.id !== v.id).map((x) => x.gasto_id));
  // Só conta de um item: a dívida aponta para um gasto.
  const contas = contasAPagar(E.gastos).filter((c) => c.ids.length === 1 && !presas.has(c.ids[0])).map((c) => [c.ids[0], `${c.descricao}, ${dataBR(c.data)}, ${reais(c.total)}`]);
  if (v.gasto_id && !contas.some(([id]) => id === v.gasto_id)) { const g = E.gastos.find((x) => x.id === v.gasto_id); contas.unshift([v.gasto_id, g ? `${g.descricao}, ${dataBR(g.data)}, ${reais(Number(g.valor_total))}` : 'Conta ligada']); }
  const empresa = h('input', { type: 'checkbox', name: 'credor_empresa', checked: v.credor_empresa !== false });
  const somar = h('input', { type: 'checkbox', name: 'somar', checked: v.somar !== false });
  const faixa = (t, nome, a, b) => { if (!t?.trim()) return null; const n = numero(t); if (n === null || n < a || n > b) throw new Error(`Confira o campo ${nome}.`); return n; }, br = (n) => (n == null ? '' : String(Number(n)).replace('.', ','));
  const f = formulario(async (x) => {
    const valor = numero(x.valor); if (valor === null || valor < 0) throw new Error('Confira o campo Valor.');
    const paga = x.situacao === 'paga'; if (paga && x.paga_em > hojeISO()) throw new Error('A data do pagamento não pode ser no futuro.');
    const linha = { pessoa: x.pessoa.trim(), em_nome_de: texto(x.em_nome_de), tipo: x.tipo, credor: texto(x.credor), cartorio: x.tipo === 'protesto' ? texto(x.cartorio) : null, contrato: texto(x.contrato), vencimento: x.vencimento || null, registrado_em: x.registrado_em || null, valor, situacao: x.situacao, paga_em: paga ? x.paga_em || null : null, juros_mes: faixa(x.juros_mes, 'Juros por mês', 0, 100), parcela_mes: faixa(x.parcela_mes, 'Quanto paga por mês', 0.01, 1e9), somar: somar.checked, credor_empresa: empresa.checked, gasto_id: x.gasto_id || null, observacao: texto(x.observacao) };
    if (d) await db.alterar('dividas', d.id, linha); else await db.inserir('dividas', { ...linha, controle_id: E.atual.id });
    fechar(); avisar('Dívida salva.'); await recarregar();
  },
  h('div', { class: 'dupla' }, campo('Quem deve', 'pessoa', { required: true, maxlength: 60, list: 'd-devedor', value: v.pessoa || '' }), campo('Em nome de outra pessoa ou empresa', 'em_nome_de', { maxlength: 120, placeholder: 'Opcional', value: v.em_nome_de || '' })),
  h('div', { class: 'dupla' }, escolha('Tipo', 'tipo', Object.entries(TIPOS), v.tipo || 'negativacao', { onchange: () => mostrar() }), campo('Valor (R$)', 'valor', { required: true, inputmode: 'decimal', value: v.valor == null ? '' : Number(v.valor).toFixed(2).replace('.', ',') })),
  campo('Credor', 'credor', { maxlength: 120, list: 'd-credor', placeholder: 'Deixe vazio se não souber', value: v.credor || '' }), h('label', { class: 'marcar' }, empresa, h('span', {}, 'O credor é uma empresa')), campo('Cartório', 'cartorio', { maxlength: 120, value: v.cartorio || '' }),
  h('div', { class: 'dupla' }, campo('Vencimento', 'vencimento', { type: 'date', value: v.vencimento || '' }), campo('Data do registro', 'registrado_em', { type: 'date', value: v.registrado_em || '' }),
    escolha('Situação', 'situacao', Object.entries(SITUACOES), v.situacao || 'aberta', { onchange: () => mostrar() }), campo('Paga em', 'paga_em', { type: 'date', max: hojeISO(), value: v.paga_em || '' }), campo('Contrato', 'contrato', { maxlength: 60, value: v.contrato || '' })),
  h('div', { class: 'dupla' }, campo('Juros por mês (%)', 'juros_mes', { inputmode: 'decimal', placeholder: 'Opcional', value: br(v.juros_mes) }), campo('Quanto paga por mês (R$)', 'parcela_mes', { inputmode: 'decimal', placeholder: 'Opcional', value: br(v.parcela_mes) })),
  escolha('Conta já lançada em Gastos', 'gasto_id', [['', 'Nenhuma'], ...contas], v.gasto_id || ''),
  h('label', { class: 'marcar' }, somar, h('span', {}, 'Somar no total. Desmarque se for a mesma dívida de outro registro.')),
  campo('Observação', 'observacao', { maxlength: 500, value: v.observacao || '' }),
  h('div', { class: 'rodape' }, d && h('button', { type: 'button', class: 'perigo', onclick: (ev) => {
    if (ev.target.dataset.certeza) return tentar(async () => { await db.apagar('dividas', d.id); fechar(); avisar('Apagada.'); await recarregar(); }, ev.target);
    ev.target.dataset.certeza = 1; ev.target.textContent = 'Apagar de vez?';
  } }, 'Apagar'), enviarBtn('Salvar')),
  sugestoes('d-devedor', [...new Set([...contasDe(E.contas, E.movs).keys(), ...E.dividas.map((x) => x.pessoa)])]), sugestoes('d-credor', [...new Set(E.dividas.map((x) => x.credor).filter(Boolean))]));
  const mostrar = () => { f.elements.cartorio.closest('label').hidden = f.elements.tipo.value !== 'protesto'; f.elements.paga_em.closest('label').hidden = f.elements.situacao.value !== 'paga'; };
  mostrar(); abrirJanela(d ? 'Editar dívida' : 'Lançar dívida', f);
}
