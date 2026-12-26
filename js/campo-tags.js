// Campo de tags: digite e aperte Enter, escolha na lista ou toque em uma sugestão. A primeira é a principal.
import { h, icone } from './ui.js';
import { MAX_TAGS, comLigadas, limparTags, nomeTag, sugerirTags, todasTags } from './tags.js';

let numero = 0;
// filtro: só escolhe entre as tags que existem, sem principal e sem trazer outras junto.
export function campoTags(lista, iniciais, aoMudar = () => {}, { ganho = false, filtro = false, rotulo = 'Tags', opcoes = todasTags(lista, ganho), foco } = {}) {
  let tags = limparTags(iniciais || []); const id = `tags-${++numero}`;
  const chips = h('ul', { class: 'chips' }), sugestoes = h('div', { class: 'sugestoes-tags', role: 'group', 'aria-label': `Sugestões de ${rotulo.toLowerCase()}` });
  const entrada = h('input', { name: 'tags', 'aria-label': rotulo, list: id, autocomplete: 'off', maxlength: 200, placeholder: filtro ? 'Escolha uma tag' : 'Digite e aperte Enter', 'data-foco': foco, onkeydown: (ev) => {
    if (ev.key === 'Enter' && entrada.value.trim()) { ev.preventDefault(); entrar(); } else if (ev.key === 'Backspace' && !entrada.value && tags.length) { ev.preventDefault(); mudar(tags.slice(0, -1)); }
  }, oninput: (ev) => {
    // Escolher na lista do navegador não passa pelo Enter.
    const daLista = (!ev.inputType || ev.inputType === 'insertReplacementText') && opcoes.includes(entrada.value); if (daLista || /[,;]/.test(entrada.value)) entrar(); else if (!filtro) aoMudar(valor());
  } });
  const lidas = () => entrada.value.split(/[,;]/).map((t) => nomeTag(t, opcoes)).filter((t) => t && (!filtro || opcoes.includes(t)));
  // O que foi digitado sem Enter também vale.
  const valor = () => { const novas = lidas(); return novas.length ? juntar(novas) : tags; };
  const juntar = (novas) => (filtro ? limparTags([...tags, ...novas]) : limparTags([...tags, ...comLigadas(novas)]));
  const mudar = (novas) => { tags = novas; entrada.value = ''; pintar(); aoMudar(tags); };
  const entrar = () => { mudar(juntar(lidas())); entrada.focus(); };
  const pintar = () => {
    chips.replaceChildren(...tags.map((t, i) => h('li', { class: i === 0 && !filtro ? 'principal' : null },
      filtro || i === 0 ? h('span', {}, t) : h('button', { type: 'button', 'aria-label': `Usar ${t} como principal`, title: 'Usar como principal', onclick: () => mudar([t, ...tags.filter((x) => x !== t)]) }, t),
      h('button', { type: 'button', class: 'tirar', 'aria-label': `Tirar a tag ${t}`, onclick: () => { mudar(tags.filter((x) => x !== t)); entrada.focus(); } }, icone('fechar')))));
    chips.hidden = !tags.length; entrada.disabled = tags.length >= MAX_TAGS;
    sugestoes.replaceChildren(...(filtro ? [] : sugerirTags(tags, lista, ganho)).map((t) => h('button', { type: 'button', 'aria-label': `Adicionar a tag ${t}`, onclick: () => mudar(juntar([t])) }, icone('mais'), t))); sugestoes.hidden = !sugestoes.children.length;
  };
  pintar();
  return {
    el: h('div', { class: 'campo-tags' }, h('label', {}, rotulo, entrada), chips, !filtro && h('small', {}, 'A primeira é a principal. Toque em outra para trocar.'), sugestoes, h('datalist', { id }, opcoes.map((o) => h('option', { value: o })))),
    valor, definir: (novas) => { tags = limparTags(novas); entrada.value = ''; pintar(); },
  };
}
