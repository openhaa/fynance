// Jeito de usar o Fynance, por pessoa: modo simples ou completo, telas liberadas e explicações já vistas.
// Fica no aparelho e na conta, para valer também em outro celular. Não guarda nada sobre dinheiro.
import * as db from './dados.js';
import { ocultarValores } from './regras.js';

const PADRAO = { modo: null, extras: [], vistos: [], semGuia: false, dispensou: false, em: 0 };
let P = { ...PADRAO }, dono = null, relogio;
const chave = () => `fynance-preferencias-${dono}`;
const local = () => { try { return JSON.parse(localStorage.getItem(chave())) || {}; } catch { return {}; } };

export function carregarPreferencias(usuario) {
  dono = usuario.id; const daqui = local(), daConta = usuario.user_metadata?.fynance || {};
  P = { ...PADRAO, ...((daqui.em || 0) >= (daConta.em || 0) ? daqui : daConta) };
}
export const preferencias = () => P;
export function mudarPreferencias(mudancas) {
  P = { ...P, ...mudancas, em: Date.now() };
  try { localStorage.setItem(chave(), JSON.stringify(P)); } catch { /* sem armazenamento, vale só nesta visita */ }
  // Várias mudanças seguidas viram um envio só. Sem conexão, fica valendo a cópia do aparelho.
  clearTimeout(relogio); relogio = setTimeout(() => db.guardarPreferencias(P).catch(() => {}), 800);
}
export const simples = () => P.modo === 'simples';

// Letras maiores valem para o aparelho, como a aparência clara ou escura.
const LETRA = 'fynance-letra';
export const letraGrande = () => { try { return localStorage.getItem(LETRA) === 'grande'; } catch { return false; } };
const aplicar = (sim) => { document.documentElement.classList.toggle('letra-grande', sim); };
export const mudarLetra = (sim) => { try { localStorage.setItem(LETRA, sim ? 'grande' : 'normal'); } catch { /* vale só nesta visita */ } aplicar(sim); };
aplicar(letraGrande());

// Olho fechado esconde os valores. Fica neste aparelho até a pessoa abrir de novo.
const OLHO = 'fynance-oculto';
try { ocultarValores(localStorage.getItem(OLHO) === 'sim'); } catch { /* começa visível */ }
export const mudarOlho = (sim) => { try { localStorage.setItem(OLHO, sim ? 'sim' : 'nao'); } catch { /* vale só nesta visita */ } ocultarValores(sim); };
