// Janela de negociação: o que fazer, por qual canal oficial e o que já foi proposto ou fechado. O Fynance não negocia nem paga nada.
import * as db from './dados.js';
import { h, botaoIcone } from './ui.js';
import { reais, dataBR, hojeISO, numero, podeEditar, canalDe, podeNegociar } from './regras.js';

const FASES = { proposta: 'Proposta', aceita: 'Acordo fechado', recusada: 'Recusada' };
const externo = (url, texto, classe) => h('a', { href: url, target: '_blank', rel: 'noopener noreferrer', class: classe }, texto);
export const emParcelas = (n) => (n.parcelas > 1 ? `${n.parcelas}x de ${reais(Number(n.valor) / n.parcelas)}` : 'à vista');

function orientacao(E, d) {
  if (d.tipo === 'protesto' && !d.credor) return [h('p', {}, 'O registro não diz quem é o credor. Consulte de graça no site oficial dos cartórios e depois preencha o credor aqui. Pagar a dívida não tira o protesto sozinho: peça ao credor a carta de anuência ou o cancelamento.'),
    externo('https://www.pesquisaprotesto.com.br/', 'Consultar nos cartórios', 'botao')];
  const c = canalDe(E.canais, d.credor);
  return [c ? h('p', {}, c.orientacao) : h('p', {}, 'Ainda não há um canal conferido para este credor. Peça o contrato e a origem da dívida antes de negociar.'),
    c?.link && externo(c.link, `Abrir o site: ${new URL(c.link).hostname.replace(/^www\./, '')}`, 'botao'),
    c && h('p', { class: 'fraco' }, `Canal conferido em ${dataBR(c.conferido_em)}.`),
    h('p', {}, 'Outros caminhos: ', externo('https://www.serasa.com.br/limpa-nome-online/', 'Serasa Limpa Nome'), ', para ver ofertas, e ', externo('https://www.consumidor.gov.br/', 'consumidor.gov.br'), ', para reclamar se a empresa não resolver.')];
}

export function janelaNegociar(E, d, { abrirJanela, formulario, campo, escolha, enviarBtn, avisar, tentar, recarregar, reabrir }) {
  const manda = podeEditar(E.papel), lista = E.negociacoes.filter((n) => n.divida_id === d.id || n.cobre?.includes(d.id)).sort((a, b) => b.data.localeCompare(a.data)), fechado = lista.find((n) => n.situacao === 'aceita');
  const depois = async (msg) => { await recarregar(); avisar(msg); reabrir(d.id); };
  const livre = (situacao) => { if (situacao === 'aceita' && fechado) throw new Error('Esta dívida já tem um acordo fechado. Apague o anterior antes.'); };
  // Outras dívidas em aberto com o mesmo credor podem entrar na mesma proposta.
  const conta = (x) => E.gastos.find((g) => g.id === x.gasto_id)?.descricao, irmas = E.dividas.filter((x) => x.id !== d.id && d.credor && x.credor === d.credor && x.pessoa === d.pessoa && x.situacao === 'aberta' && !E.negociacoes.some((n) => n.situacao === 'aceita' && (n.divida_id === x.id || n.cobre?.includes(x.id))));
  const marcas = irmas.map((x) => [x.id, h('input', { type: 'checkbox' }), `${conta(x) || (x.vencimento ? `Vencida em ${dataBR(x.vencimento)}` : x.contrato || 'Outra dívida')}, ${reais(Number(x.valor))}`]);
  const linha = (n) => h('li', {}, h('span', { class: 'meio' }, FASES[n.situacao], h('small', {}, [dataBR(n.data), emParcelas(n), n.cobre?.length > 0 && `inclui ${n.cobre.length + 1} dívidas`, n.primeiro_vencimento && `1º vencimento em ${dataBR(n.primeiro_vencimento)}`, n.observacao].filter(Boolean).map((t) => h('span', {}, t)))),
    h('span', { class: 'valor' }, reais(Number(n.valor))),
    manda && n.situacao === 'proposta' && h('button', { type: 'button', onclick: (ev) => tentar(async () => { livre('aceita'); await db.alterar('negociacoes', n.id, { situacao: 'aceita' }); await depois('Acordo registrado.'); }, ev.target) }, 'Fechei'),
    manda && botaoIcone('fechar', `Apagar ${FASES[n.situacao].toLowerCase()} de ${dataBR(n.data)}`, (ev) => { const b = ev.currentTarget; if (!b.dataset.certeza) { b.dataset.certeza = 1; b.replaceChildren('Apagar?'); return; } tentar(async () => { await db.apagar('negociacoes', n.id); await depois('Apagada.'); }, b); }));
  const contestada = d.situacao === 'contestada', canal = canalDe(E.canais, d.credor);
  const registrar = manda && !contestada && formulario(async (x) => {
    const valor = numero(x.valor), parcelas = numero(x.parcelas); if (valor === null || valor < 0) throw new Error('Confira o campo Valor total negociado.');
    if (!Number.isInteger(parcelas) || parcelas < 1 || parcelas > 120) throw new Error('Confira o campo Parcelas.');
    livre(x.situacao);
    await db.inserir('negociacoes', { controle_id: E.atual.id, divida_id: d.id, cobre: marcas.filter(([, m]) => m.checked).map(([id]) => id), data: x.data, situacao: x.situacao, valor, parcelas, primeiro_vencimento: x.primeiro_vencimento || null, observacao: x.observacao.trim() || null });
    await depois(x.situacao === 'aceita' ? 'Acordo registrado.' : 'Negociação registrada.');
  }, h('h3', {}, 'Registrar negociação'), h('div', { class: 'dupla' }, escolha('Resultado', 'situacao', [['proposta', 'Recebi uma proposta'], ['aceita', 'Fechei o acordo'], ['recusada', 'Recusei ou não deu certo']], 'proposta'), campo('Data', 'data', { type: 'date', required: true, max: hojeISO(), value: hojeISO() }),
    campo('Valor total negociado (R$)', 'valor', { required: true, inputmode: 'decimal' }), campo('Parcelas (1 = à vista)', 'parcelas', { required: true, inputmode: 'numeric', value: '1' }), campo('Primeiro vencimento', 'primeiro_vencimento', { type: 'date' }), campo('Observação', 'observacao', { maxlength: 500, placeholder: 'Protocolo, canal, quem atendeu' })), marcas.length > 0 && h('fieldset', { class: 'parte' }, h('legend', {}, 'A proposta inclui também'), marcas.map(([, m, t]) => h('label', { class: 'marcar' }, m, h('span', {}, t)))), enviarBtn('Registrar'));
  const editarCanal = manda && !contestada && d.credor && h('details', {}, h('summary', {}, canal ? 'Corrigir o canal deste credor' : 'Guardar o canal deste credor'), formulario(async (x) => {
    const link = x.link.trim() || null; if (link && !(/^https:\/\/\S+$/.test(link) && URL.canParse(link))) throw new Error('O link precisa começar com https://.');
    await db.gravarCanal({ controle_id: E.atual.id, credor: canal?.credor || d.credor.trim(), link, orientacao: x.orientacao.trim(), conferido_em: hojeISO() }); await depois('Canal salvo.');
  }, campo('Site oficial', 'link', { type: 'url', maxlength: 300, placeholder: 'https://', value: canal?.link || '' }), campo('O que fazer', 'orientacao', { required: true, maxlength: 600, value: canal?.orientacao || '' }), enviarBtn('Salvar canal')));
  abrirJanela('Negociar dívida', h('p', {}, h('b', {}, d.credor || 'Credor não informado'), `, ${reais(Number(d.valor))}`, d.contrato ? `, contrato ${d.contrato}` : ''),
    contestada ? h('p', { class: 'alerta' }, 'Dívida contestada. Não negocie nem pague enquanto a cobrança estiver em disputa: um acordo pode valer como reconhecimento da dívida.')
      : podeNegociar(d, hojeISO()) && h('section', { class: 'negociar' }, h('h3', {}, 'O que fazer'), orientacao(E, d).filter(Boolean), h('p', { class: 'alerta' }, 'Digite o endereço ou use o link daqui, nunca o de mensagens. Antes de pagar, confira se o boleto ou o Pix está em nome do credor ou da gestora da dívida.')),
    lista.length > 0 && h('section', {}, h('h3', {}, 'Negociações'), h('ul', { class: 'lista' }, lista.map(linha))), registrar, editarCanal);
}
