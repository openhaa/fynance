// Lista de escolha que também aceita um nome novo.
import { h } from './ui.js';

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
