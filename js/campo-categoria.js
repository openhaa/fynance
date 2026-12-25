// Categoria e subcategoria: a segunda lista mostra só o que faz sentido para a primeira.
import { h } from './ui.js';
import { categorias, subcategorias } from './categorias.js';

export function campoLista(rotulo, nome, obrigatorio, mudou, vazio = 'Nenhuma') {
  const casa = h('label', {}, rotulo); let el, valor = '';
  const trocar = (novo) => { el?.remove(); el = novo; casa.append(el); };
  const digitar = () => { trocar(h('input', { name: nome, 'aria-label': rotulo, required: obrigatorio, value: valor, placeholder: 'Digite o nome', oninput: () => { valor = el.value.trim(); mudou(); } })); };
  const pintar = (ops, v) => {
    valor = v || ''; const todas = valor && !ops.includes(valor) ? [valor, ...ops] : ops;
    trocar(h('select', { name: nome, 'aria-label': rotulo, required: obrigatorio, onchange: () => {
      if (el.value !== '+') { valor = el.value; mudou(); return; }
      valor = ''; digitar(); el.focus(); mudou();
    } }, h('option', { value: '' }, obrigatorio ? 'Escolha' : vazio), todas.map((o) => h('option', { value: o }, o)), h('option', { value: '+' }, vazio === 'Nenhuma' ? 'Outra…' : 'Outro nome…')));
    el.value = valor;
  };
  return { casa, pintar, valor: () => valor };
}

export function campoCategoria(gastos, categoria, subcategoria, aoMudar = () => {}) {
  const cats = categorias(gastos), avisar = () => aoMudar(cat.valor(), sub.valor());
  const cat = campoLista('Categoria', 'categoria', true, () => { sub.pintar(subcategorias(cat.valor(), gastos), ''); avisar(); });
  const sub = campoLista('Subcategoria', 'subcategoria', false, avisar);
  const definir = (c, s) => { cat.pintar(cats, c); sub.pintar(subcategorias(c, gastos), s); };
  definir(categoria, subcategoria);
  return { campos: [cat.casa, sub.casa], definir };
}
