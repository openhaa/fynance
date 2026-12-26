// Completa o que só existe na fatura ou no extrato: mostra tudo o que falta e grava o gasto ou o ganho detalhado, já ligado ao lançamento do banco.
import * as db from './dados.js';
import { h, botaoIcone } from './ui.js';
import { semAcento, numero, reais, dataBR } from './regras.js';
import { categoriasGanhos, subcategorias } from './categorias.js';
import { campoCategoria, campoLista } from './campo-categoria.js';
import { classificacaoDoLocal, faltando, jaAnotados, repartirPagamento } from './regras-categoria.js';
import { lugar } from './painel.js';

// Itens que costumam vir no mesmo pagamento. IPTU fica em Moradia, junto do custo da casa; a multa fica à parte.
const PRONTOS = [
  ['Separar multa', { descricao: 'Multa por atraso', categoria: 'Juros e tarifas', subcategoria: 'Multa por atraso', tipo: 'Variável' }],
  ['Separar IPTU', { descricao: 'IPTU', categoria: 'Moradia', subcategoria: 'IPTU', tipo: 'Fixo' }],
  ['Separar outro item', { descricao: '', categoria: '', subcategoria: '', tipo: '' }],
];
const TIPOS = [['', 'Escolha'], ['Variável', 'Variável'], ['Fixo', 'Fixo']];
const br = (n) => n.toFixed(2).replace('.', ',');

// Marca de quem saiu da conferência por dúvida. O valor continua na soma, sem detalhe.
export const DUVIDA = 'Não sei o que é';
export const retirar = (movs) => db.alterarVarios('transacoes', movs.map((m) => m.id), { motivo: DUVIDA });
export const voltar = (id) => db.alterar('transacoes', id, { motivo: null });

export const frase = (faltas) => (faltas.length ? `Falta informar: ${faltas.join(', ').replace(/, ([^,]*)$/, ' e $1')}` : 'Tudo informado');
const temSub = (E, categoria) => subcategorias(categoria, E.gastos).length > 0;
export const faltas = (E, v, ganho = false) => faltando(v, !v.categoria || temSub(E, v.categoria), ganho);

// O que foi digitado continua aqui quando a tela é redesenhada por outra confirmação.
const rascunhos = new Map();

export function ficha(E, mov, chave = mov.id) {
  const ganho = mov.natureza === 'ganho', lancados = ganho ? E.ganhos : E.gastos, doTipo = (g) => (ganho ? g.tipo_ganho : g.tipo_custo), nomeTipo = ganho ? 'Tipo de ganho' : 'Tipo de custo';
  const v = rascunhos.get(chave) || { local: lugar(mov, ganho ? {} : E.nomes), descricao: '', categoria: mov.regra ? mov.categoria : '', subcategoria: '', tipo: '', valor: '', itens: [] };
  const estado = h('p', { class: 'falta', role: 'status' });
  const mudou = () => { rascunhos.set(chave, v); const f = faltas(E, v, ganho); estado.textContent = frase(f); estado.classList.toggle('completo', !f.length); divisao?.pintar(); };
  let divisao = null;
  const texto = (rotulo, nome, extra) => h('label', {}, rotulo, h('input', { value: v[nome], maxlength: 200, ...extra, oninput: (ev) => { v[nome] = ev.target.value; mudou(); } }));
  const cat = ganho ? campoSo(categoriasGanhos(E.ganhos), v.categoria, (c) => { v.categoria = c; mudou(); }) : campoCategoria(E.gastos, v.categoria, v.subcategoria, (c, s) => { v.categoria = c; v.subcategoria = s; mudou(); });
  const tipo = h('select', { onchange: () => { v.tipo = tipo.value; mudou(); } }, TIPOS.map(([x, t]) => h('option', { value: x }, t))); tipo.value = v.tipo;
  const usar = (g) => { Object.assign(v, { categoria: g.categoria, subcategoria: g.subcategoria || '', tipo: doTipo(g) }); cat.definir(v.categoria, v.subcategoria); tipo.value = v.tipo; mudou(); };
  // Item já comprado traz a última classificação, como em Lançar gasto.
  const item = texto('O que foi', 'descricao', { list: ganho ? 'd-ganho-conferir' : 'd-item-conferir', placeholder: ganho ? 'Ex.: Ajuda nas contas' : 'Ex.: Corte de cabelo', onchange: () => { const g = !v.categoria && v.descricao.trim() && lancados.find((x) => semAcento(x.descricao) === semAcento(v.descricao.trim())); if (g) usar(g); } });
  const feitos = new Set(); // se um passo seguinte falhar e a pessoa repetir, o que já foi gravado não entra de novo
  const antes = classificacaoDoLocal(v.local, lancados);
  if (!ganho) divisao = campoDivisao(E, v, [mov], () => mudou(), antes);
  mudou(); if (!v.itens.length && !v.descricao && !v.tipo && !v.subcategoria) rascunhos.delete(chave);
  return {
    el: h('div', { class: 'ficha' }, estado, h('div', { class: 'campos-ficha' }, texto(ganho ? 'De quem veio' : 'Local', 'local'), item, cat.campos, h('label', {}, nomeTipo, tipo)),
      antes && h('button', { type: 'button', class: 'link', onclick: () => usar(antes) }, `Usar ${[antes.categoria, antes.subcategoria].filter(Boolean).join(', ')}, ${ganho ? 'ganho' : 'custo'} ${doTipo(antes).toLowerCase()}, como da última vez`),
      divisao?.el),
    // Os lançamentos escolhidos, para mostrar como cada valor se divide.
    para: (movs) => divisao?.para(movs),
    // Só o local, que já vem sugerido, não conta como preenchido.
    vazia: () => !v.itens.length && !v.descricao.trim() && !v.tipo && (!v.categoria || Boolean(mov.regra)),
    async salvar(movs) {
      const precisa = faltas(E, v, ganho).filter((f) => f !== 'subcategoria'); if (precisa.length) throw new Error(`${frase(precisa)}.`);
      const dados = { local: v.local.trim(), descricao: v.descricao.trim(), categoria: v.categoria.trim(), ...(ganho ? { tipo_ganho: v.tipo } : { subcategoria: v.subcategoria.trim() || null, tipo_custo: v.tipo }) };
      const plano = v.itens.length ? divisao.plano(movs, dados) : movs.map((m) => ({ mov: m, itens: [{ valor: m.valor, dados }] }));
      await detalhar(E, plano.filter((x) => !feitos.has(x.mov.id)), feitos, ganho ? 'ganhos' : 'gastos');
      rascunhos.delete(chave);
      return plano.map((x) => x.mov); // os que não fecham com os itens ficam de fora
    },
    dados: v,
  };
}

// Uma lista só, para o ganho, que não tem subcategoria.
function campoSo(ops, valor, mudou) {
  const c = campoLista('Categoria', 'categoria', true, () => mudou(c.valor())); c.pintar(ops, valor);
  return { campos: [c.casa], definir: (x) => c.pintar(ops, x) };
}

// Separa um pagamento em itens (aluguel, IPTU, multa). Com vários pagamentos, cada um usa só os itens que fecham o seu valor.
function campoDivisao(E, v, movs, mudou, antes) {
  const el = h('div', { class: 'pagamento' }), previa = h('ul', { class: 'previa', role: 'status' });
  const principal = h('input', { inputmode: 'decimal', value: v.valor, oninput: () => { v.valor = principal.value; v.mexeu = true; mudou(); } });
  const valores = () => [...new Set(movs.map((m) => Number(m.valor)))], n = (x) => numero(x) || 0;
  // Com um valor só, o item principal fica com o que sobra, até a pessoa digitar.
  const sobra = () => {
    if (v.mexeu) return;
    const vs = valores(), resto = vs[0] - v.itens.reduce((s, i) => s + n(i.valor), 0), ultimo = Number(antes?.valor_total);
    v.valor = vs.length === 1 ? (resto > 0 ? br(resto) : '') : ultimo > 0 && ultimo <= Math.min(...vs) ? br(ultimo) : ''; principal.value = v.valor;
  };
  const dividir = (m) => repartirPagamento(m.valor, n(v.valor), v.itens.map((i) => n(i.valor)));
  const anotados = (ms) => jaAnotados(ms, E.gastos, v.local, n(v.valor));
  const pintar = () => {
    if (!v.itens.length) return;
    sobra(); const completos = n(v.valor) > 0 && v.itens.every((i) => n(i.valor) > 0);
    if (!completos) { previa.replaceChildren(h('li', { class: 'fraco' }, 'Informe o valor de cada item para ver como cada pagamento se divide.')); return; }
    const ja = anotados(movs.filter(dividir));
    previa.replaceChildren(...valores().sort((a, b) => b - a).map((x) => {
      const ms = movs.filter((m) => Number(m.valor) === x), usa = dividir(ms[0]), quem = `${ms.length > 1 ? `${ms.length} pagamentos` : `Pagamento de ${dataBR(ms[0].data)}`}, ${reais(x)}`;
      return h('li', { class: usa ? null : 'alerta' }, h('b', {}, quem), usa ? [[v.descricao || 'Item principal', v.valor], ...usa.map((i) => [v.itens[i].descricao || 'Outro item', v.itens[i].valor])].map(([d, y]) => `${d} ${reais(n(y))}`).join(' + ') : 'Não fecha com estes itens. Fica na lista para você separar depois.');
    }), ...(ja.size ? [h('li', { class: 'fraco' }, `${ja.size === 1 ? 'Um item principal já estava anotado e será ligado' : `${ja.size} itens principais já estavam anotados e serão ligados`} ao pagamento, sem somar de novo: ${[...ja.values()].map((g) => dataBR(g.data)).join(', ')}.`)] : []));
  };
  const parte = (i, k) => {
    const c = (rotulo, nome, extra) => h('label', {}, rotulo, h('input', { value: i[nome], maxlength: 200, ...extra, oninput: (ev) => { i[nome] = ev.target.value; mudou(); } }));
    const cat = campoCategoria(E.gastos, i.categoria, i.subcategoria, (a, b) => { i.categoria = a; i.subcategoria = b; mudou(); });
    const tipo = h('select', { onchange: () => { i.tipo = tipo.value; mudou(); } }, TIPOS.map(([x, t]) => h('option', { value: x }, t))); tipo.value = i.tipo;
    return h('fieldset', { class: 'parte' }, h('legend', {}, `Item ${k + 2}`, botaoIcone('fechar', `Tirar o item ${k + 2}`, () => { v.itens.splice(k, 1); montar(); mudou(); })),
      h('div', { class: 'campos-ficha' }, c('O que foi', 'descricao', { list: 'd-item-conferir' }), c('Valor (R$)', 'valor', { inputmode: 'decimal' }), cat.campos, h('label', {}, 'Tipo de custo', tipo)));
  };
  const montar = () => {
    if (!v.itens.length) { v.valor = ''; v.mexeu = false; }
    el.replaceChildren(...[v.itens.length > 0 && h('label', {}, 'Valor do item principal (R$)', principal), ...v.itens.map(parte), v.itens.length > 0 && previa,
      v.itens.length < 8 && h('div', { class: 'acoes' }, PRONTOS.map(([t, base]) => h('button', { type: 'button', onclick: () => { v.itens.push({ ...base, valor: '' }); montar(); mudou(); [...el.querySelectorAll('.parte')].at(-1).querySelectorAll('input')[base.descricao ? 1 : 0].focus(); } }, t)))].filter(Boolean));
  };
  montar();
  return {
    el, pintar, para: (ms) => { movs = ms; pintar(); },
    plano(ms, dados) {
      v.itens.forEach((i, k) => { const f = [...(n(i.valor) > 0 ? [] : ['valor']), ...faltas(E, { ...i, local: v.local }).filter((x) => x !== 'subcategoria')]; if (f.length) throw new Error(`Item ${k + 2}. ${frase(f)}.`); });
      if (!(n(v.valor) > 0)) throw new Error('Informe o valor do item principal.');
      const usos = ms.map((mov) => ({ mov, usa: dividir(mov) })).filter((x) => x.usa); if (!usos.length) throw new Error('Os itens não fecham com o valor do pagamento.');
      const sobrou = v.itens.findIndex((_, k) => !usos.some((x) => x.usa.includes(k))); if (sobrou >= 0) throw new Error(`O item ${sobrou + 2} não entra em nenhum pagamento. Confira o valor.`);
      const ja = anotados(usos.map((x) => x.mov));
      return usos.map(({ mov, usa }) => ({ mov, itens: [{ valor: n(v.valor), dados, anotado: ja.get(mov.id) }, ...usa.map((k) => { const i = v.itens[k]; return { valor: n(i.valor), dados: { local: dados.local, descricao: i.descricao.trim(), categoria: i.categoria.trim(), subcategoria: i.subcategoria.trim() || null, tipo_custo: i.tipo } }; })] }));
    },
  };
}

// O banco só aceita ligar ao lançamento depois de criar. Se uma ligação falhar, tudo daquele pagamento volta atrás, para não somar duas vezes.
async function detalhar(E, plano, feitos, tabela) {
  const linha = (mov, valor) => (tabela === 'ganhos' ? { valor } : { quantidade: 1, medida: 'UN', valor_unitario: valor, desconto_total: 0, parcelas: 1, pagador: mov.pagador || null, instituicao: mov.instituicao || null });
  for (let i = 0; i < plano.length; i += 10) {
    const lote = plano.slice(i, i + 10).flatMap(({ mov, itens }) => itens.map((x) => ({ ...x, mov, id: x.anotado?.id || crypto.randomUUID() }))), novos = lote.filter((x) => !x.anotado);
    if (novos.length) await db.inserir(tabela, novos.map(({ id, mov, valor, dados }) => ({ id, controle_id: E.atual.id, data: mov.data, ...linha(mov, valor), ...dados })));
    const r = await Promise.allSettled(lote.map(({ id, mov, anotado: a }) => db.alterar(tabela, id, { transacao_id: mov.id, ...(a && { pagador: a.pagador || mov.pagador || null, instituicao: a.instituicao || mov.instituicao || null }) })));
    const falhou = new Set(lote.filter((_, n) => r[n].status === 'rejected').map((x) => x.mov.id));
    lote.forEach(({ mov }) => { if (!falhou.has(mov.id)) feitos.add(mov.id); });
    if (falhou.size) {
      await Promise.allSettled(lote.filter((x) => falhou.has(x.mov.id)).map(({ id, anotado: a }) => (a ? db.alterar(tabela, id, { transacao_id: null, pagador: a.pagador || null, instituicao: a.instituicao || null }) : db.apagar(tabela, id))));
      throw new Error(`Não consegui salvar ${falhou.size === 1 ? 'um lançamento' : `${falhou.size} lançamentos`}. Tente de novo.`);
    }
  }
}
