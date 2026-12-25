// De onde saiu o pagamento: quem pagou e por qual instituição. A segunda lista mostra só as contas da primeira pessoa.
import { campoLista } from './campo-categoria.js';
import { contasDe, BANCOS } from './regras.js';

export function campoPagador(E, pagador, instituicao, aoMudar = () => {}) {
  const contas = contasDe(E.contas, E.movs), avisar = () => aoMudar(quem.valor() || null, onde.valor() || null);
  const opcoes = (p) => { const ops = p ? contas.get(p) || [] : [...new Set([...contas.values()].flat())].sort((a, b) => a.localeCompare(b, 'pt-BR')); return ops.length ? ops : BANCOS; };
  const quem = campoLista('Quem pagou', 'pagador', false, () => { const ops = opcoes(quem.valor()); onde.pintar(ops, ops.includes(onde.valor()) ? onde.valor() : ''); avisar(); }, 'Não informado');
  const onde = campoLista('Por qual instituição', 'instituicao', false, avisar, 'Não informada');
  quem.pintar([...contas.keys()], pagador); onde.pintar(opcoes(pagador), instituicao);
  return { campos: [quem.casa, onde.casa], valor: () => ({ pagador: quem.valor() || null, instituicao: onde.valor() || null }) };
}
