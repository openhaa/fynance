// Logos em assets/logos, tirados dos ícones atuais dos aplicativos (dezembro de 2026). O nome é digitado pela pessoa, então a busca é por palavra.
import { h } from './ui.js';
import { semAcento } from './regras.js';

const LOGOS = [
  [/\bdryver\b/, 'dryver'], [/\b(nubank|nu pagamentos)\b/, 'nubank'], [/\bitau\b/, 'itau'], [/\bc6\b/, 'c6'], [/\bmercado ?pago\b/, 'mercado-pago'], [/\buber\b/, 'uber'],
  [/\b(banco do brasil|bb)\b/, 'bb'], [/^(banco )?inter\b/, 'inter'], [/^(banco )?pan\b/, 'pan'], [/^caixa\b/, 'caixa'], [/\b(pagbank|pagseguro)\b/, 'pagbank'],
  [/\bpicpay\b/, 'picpay'], [/\brecarga ?pay\b/, 'recargapay'], [/\bsantander\b/, 'santander'], [/\bbradesco\b/, 'bradesco'], [/\bsicoob\b/, 'sicoob'], [/\bsicredi\b/, 'sicredi'],
];
export const arquivoLogo = (nome) => LOGOS.find(([re]) => re.test(semAcento(nome || '').trim()))?.[1] || null;
// Decorativos: o nome sempre aparece ao lado.
export const logo = (arquivo) => h('img', { class: 'logo', src: `assets/logos/${arquivo}.webp`, alt: '', width: 40, height: 40 });
// Instituição sem logo conhecido mostra a inicial, para a lista continuar alinhada.
export const logoDe = (nome) => { const a = arquivoLogo(nome); return a ? logo(a) : h('span', { class: 'logo', 'aria-hidden': 'true' }, (nome || '?').trim().charAt(0).toUpperCase()); };
