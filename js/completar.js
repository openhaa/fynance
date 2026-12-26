// Completa o que só existe na fatura ou no extrato: mostra tudo o que falta e grava o gasto ou o ganho detalhado, já ligado ao lançamento do banco.
import * as db from './dados.js';
import { h } from './ui.js';
import { semAcento } from './regras.js';
import { categoriasGanhos, subcategorias } from './categorias.js';
import { campoCategoria, campoLista } from './campo-categoria.js';
import { classificacaoDoLocal, faltando } from './regras-categoria.js';
import { lugar } from './painel.js';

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
  const v = rascunhos.get(chave) || { local: lugar(mov, ganho ? {} : E.nomes), descricao: '', categoria: mov.regra ? mov.categoria : '', subcategoria: '', tipo: '' };
  const estado = h('p', { class: 'falta', role: 'status' });
  const mudou = () => { rascunhos.set(chave, v); const f = faltas(E, v, ganho); estado.textContent = frase(f); estado.classList.toggle('completo', !f.length); };
  const texto = (rotulo, nome, extra) => h('label', {}, rotulo, h('input', { value: v[nome], maxlength: 200, ...extra, oninput: (ev) => { v[nome] = ev.target.value; mudou(); } }));
  const cat = ganho ? campoSo(categoriasGanhos(E.ganhos), v.categoria, (c) => { v.categoria = c; mudou(); }) : campoCategoria(E.gastos, v.categoria, v.subcategoria, (c, s) => { v.categoria = c; v.subcategoria = s; mudou(); });
  const tipo = h('select', { onchange: () => { v.tipo = tipo.value; mudou(); } }, [['', 'Escolha'], ['Variável', 'Variável'], ['Fixo', 'Fixo']].map(([x, t]) => h('option', { value: x }, t))); tipo.value = v.tipo;
  const usar = (g) => { Object.assign(v, { categoria: g.categoria, subcategoria: g.subcategoria || '', tipo: doTipo(g) }); cat.definir(v.categoria, v.subcategoria); tipo.value = v.tipo; mudou(); };
  // Item já comprado traz a última classificação, como em Lançar gasto.
  const item = texto('O que foi', 'descricao', { list: ganho ? 'd-ganho-conferir' : 'd-item-conferir', placeholder: ganho ? 'Ex.: Ajuda nas contas' : 'Ex.: Corte de cabelo', onchange: () => { const g = !v.categoria && v.descricao.trim() && lancados.find((x) => semAcento(x.descricao) === semAcento(v.descricao.trim())); if (g) usar(g); } });
  const feitos = new Set(); // se um passo seguinte falhar e a pessoa repetir, o que já foi gravado não entra de novo
  const antes = classificacaoDoLocal(v.local, lancados);
  mudou(); if (!v.descricao && !v.tipo && !v.subcategoria) rascunhos.delete(chave);
  return {
    el: h('div', { class: 'ficha' }, estado, h('div', { class: 'campos-ficha' }, texto(ganho ? 'De quem veio' : 'Local', 'local'), item, cat.campos, h('label', {}, nomeTipo, tipo)),
      antes && h('button', { type: 'button', class: 'link', onclick: () => usar(antes) }, `Usar ${[antes.categoria, antes.subcategoria].filter(Boolean).join(', ')}, ${ganho ? 'ganho' : 'custo'} ${doTipo(antes).toLowerCase()}, como da última vez`)),
    // Só o local, que já vem sugerido, não conta como preenchido.
    vazia: () => !v.descricao.trim() && !v.tipo && (!v.categoria || Boolean(mov.regra)),
    async salvar(movs) {
      const precisa = faltas(E, v, ganho).filter((f) => f !== 'subcategoria'); if (precisa.length) throw new Error(`${frase(precisa)}.`);
      await detalhar(E, movs.filter((m) => !feitos.has(m.id)), feitos, ganho ? 'ganhos' : 'gastos', { local: v.local.trim(), descricao: v.descricao.trim(), categoria: v.categoria.trim(), ...(ganho ? { tipo_ganho: v.tipo } : { subcategoria: v.subcategoria.trim() || null, tipo_custo: v.tipo }) });
      rascunhos.delete(chave);
    },
    dados: v,
  };
}

// Uma lista só, para o ganho, que não tem subcategoria.
function campoSo(ops, valor, mudou) {
  const c = campoLista('Categoria', 'categoria', true, () => mudou(c.valor())); c.pintar(ops, valor);
  return { campos: [c.casa], definir: (x) => c.pintar(ops, x) };
}

// O banco só aceita ligar ao lançamento depois de criar. Se a ligação falhar, o que foi criado sai, para não somar duas vezes.
async function detalhar(E, movs, feitos, tabela, dados) {
  const linha = (mov) => (tabela === 'ganhos' ? { valor: mov.valor } : { quantidade: 1, medida: 'UN', valor_unitario: mov.valor, desconto_total: 0, parcelas: 1, pagador: mov.pagador || null, instituicao: mov.instituicao || null });
  for (let i = 0; i < movs.length; i += 10) {
    const lote = movs.slice(i, i + 10).map((m) => ({ id: crypto.randomUUID(), mov: m }));
    await db.inserir(tabela, lote.map(({ id, mov }) => ({ id, controle_id: E.atual.id, data: mov.data, ...linha(mov), ...dados })));
    const r = await Promise.allSettled(lote.map(({ id, mov }) => db.alterar(tabela, id, { transacao_id: mov.id }))), soltos = lote.filter((_, n) => r[n].status === 'rejected');
    lote.forEach(({ mov }, n) => { if (r[n].status === 'fulfilled') feitos.add(mov.id); });
    if (soltos.length) {
      await Promise.allSettled(soltos.map(({ id }) => db.apagar(tabela, id)));
      throw new Error(`Não consegui salvar ${soltos.length === 1 ? 'um lançamento' : `${soltos.length} lançamentos`}. Tente de novo.`);
    }
  }
}
