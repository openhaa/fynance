// De onde saiu o pagamento: quem pagou e por qual instituição. A segunda lista mostra só as contas da primeira pessoa.
import { h, botaoIcone } from './ui.js';
import { campoLista } from './campo-categoria.js';
import { contasDe, BANCOS, FORMAS_PAGAMENTO, numero, reais } from './regras.js';

export function campoPagador(E, pagador, instituicao, aoMudar = () => {}) {
  const contas = contasDe(E.contas, [...E.movs, ...E.pagamentos]), avisar = () => aoMudar(quem.valor() || null, onde.valor() || null);
  const opcoes = (p) => { const ops = p ? contas.get(p) || [] : [...new Set([...contas.values()].flat())].sort((a, b) => a.localeCompare(b, 'pt-BR')); return ops.length ? ops : BANCOS; };
  const quem = campoLista('Quem pagou', 'pagador', false, () => { const ops = opcoes(quem.valor()); onde.pintar(ops, ops.includes(onde.valor()) ? onde.valor() : ''); avisar(); }, 'Não informado');
  const onde = campoLista('Por qual instituição', 'instituicao', false, avisar, 'Não informada');
  quem.pintar([...contas.keys()], pagador); onde.pintar(opcoes(pagador), instituicao);
  return { campos: [quem.casa, onde.casa], instituicao: onde.casa, valor: () => ({ pagador: quem.valor() || null, instituicao: onde.valor() || null }) };
}

// Um pagamento só ou vários. total() devolve o valor da compra; a última parte recebe o que falta até a pessoa mexer nela.
export function campoPagamento(E, inicial, total, aoMudar = () => {}) {
  const el = h('div', { class: 'pagamento' }), estado = h('p', { class: 'fraco', role: 'status' });
  const br = (n) => n.toFixed(2).replace('.', ','), cents = (n) => Math.round((n || 0) * 100);
  let um = campoPagador(E, inicial.pagador, inicial.instituicao, () => aoMudar()), linhas = null;
  const soma = () => linhas.reduce((s, l) => s + cents(numero(l.valor.value)), 0);
  const conferir = () => {
    if (!linhas) return;
    const livre = linhas.at(-1); if (!livre.mexeu) { livre.valor.value = ''; const resto = cents(total()) - soma(); livre.valor.value = resto > 0 ? br(resto / 100) : ''; }
    const falta = cents(total()) - soma();
    estado.textContent = falta === 0 ? `As partes fecham com o total: ${reais(total())}` : falta > 0 ? `Faltam ${reais(falta / 100)} para fechar ${reais(total())}` : `As partes passam ${reais(-falta / 100)} do total de ${reais(total())}`;
    estado.className = falta === 0 ? 'verde' : 'alerta';
  };
  const parte = (p) => {
    const l = { mexeu: Boolean(p.valor) };
    l.forma = h('select', { onchange: () => { mostrar(); aoMudar(); } }, FORMAS_PAGAMENTO.map((f) => h('option', { value: f }, f))); l.forma.value = p.forma || 'Crédito';
    l.valor = h('input', { inputmode: 'decimal', value: p.valor ? br(Number(p.valor)) : '', oninput: () => { l.mexeu = true; conferir(); aoMudar(); } });
    l.parcelas = h('input', { inputmode: 'numeric', value: String(p.parcelas || 1), oninput: () => aoMudar() });
    const casaParcelas = h('label', {}, 'Parcelas (1 = à vista)', l.parcelas);
    l.pagou = campoPagador(E, p.pagador, p.instituicao, () => aoMudar());
    const mostrar = () => { casaParcelas.hidden = l.forma.value !== 'Crédito'; l.pagou.instituicao.hidden = l.forma.value === 'Dinheiro'; };
    l.el = h('fieldset', { class: 'parte' }, h('legend', {}, ''), h('div', { class: 'dupla' }, h('label', {}, 'Forma', l.forma), h('label', {}, 'Valor (R$)', l.valor), l.pagou.campos, casaParcelas));
    mostrar(); return l;
  };
  const pintar = () => {
    if (!linhas) { el.replaceChildren(h('div', { class: 'dupla' }, um.campos), h('button', { type: 'button', onclick: () => { linhas = [parte({ ...um.valor() }), parte({ pagador: um.valor().pagador })]; linhas[0].mexeu = true; pintar(); aoMudar(); } }, 'Dividir pagamento')); return; }
    linhas.forEach((l, i) => l.el.querySelector('legend').replaceChildren(`Pagamento ${i + 1}`, linhas.length > 2 ? botaoIcone('fechar', `Tirar o pagamento ${i + 1}`, () => { linhas.splice(i, 1); pintar(); aoMudar(); }) : ''));
    el.replaceChildren(...linhas.map((l) => l.el), estado, h('div', { class: 'acoes' },
      linhas.length < 10 && h('button', { type: 'button', onclick: () => { linhas.at(-1).mexeu = true; linhas.push(parte({ pagador: linhas[0].pagou.valor().pagador })); pintar(); aoMudar(); } }, 'Outro pagamento') || '',
      h('button', { type: 'button', class: 'link', onclick: () => { const { pagador, instituicao } = linhas[0].pagou.valor(); um = campoPagador(E, pagador, instituicao, () => aoMudar()); linhas = null; pintar(); aoMudar(); } }, 'Foi um pagamento só')));
    conferir();
  };
  if (inicial.partes?.length) linhas = inicial.partes.map(parte);
  pintar();
  return {
    el, conferir, dividido: () => Boolean(linhas),
    valor: () => (linhas ? { pagador: null, instituicao: null } : um.valor()),
    // Partes prontas para gravar, ou null quando foi um pagamento só. Reclama se a conta não fecha.
    partes() {
      if (!linhas) return null;
      const ps = linhas.map((l, i) => {
        const forma = l.forma.value, valor = numero(l.valor.value), parcelas = forma === 'Crédito' ? numero(l.parcelas.value) : 1;
        if (!(valor > 0)) throw new Error(`Confira o valor do pagamento ${i + 1}.`);
        if (!Number.isInteger(parcelas) || parcelas < 1 || parcelas > 120) throw new Error(`Confira as parcelas do pagamento ${i + 1}.`);
        const { pagador, instituicao } = l.pagou.valor();
        return { forma, pagador, instituicao: forma === 'Dinheiro' ? null : instituicao, valor: cents(valor) / 100, parcelas };
      });
      if (soma() !== cents(total())) throw new Error(`Os pagamentos somam ${reais(soma() / 100)}, e a compra é de ${reais(total())}.`);
      return ps;
    },
  };
}
