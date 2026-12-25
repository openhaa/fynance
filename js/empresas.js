// Nome oficial da empresa pelo CNPJ, em bases públicas da Receita Federal. Só o CNPJ é enviado.
import { semAcento } from './regras.js';

export function cnpjValido(t) {
  const c = String(t || '').replace(/\D/g, '');
  if (c.length !== 14 || /^(\d)\1+$/.test(c)) return null;
  const digito = (n) => { let p = n - 7, s = 0; for (let i = 0; i < n; i++) { s += c[i] * p; p = p === 2 ? 9 : p - 1; } return s % 11 < 2 ? 0 : 11 - (s % 11); };
  return digito(12) === Number(c[12]) && digito(13) === Number(c[13]) ? c : null;
}
export const formatarCnpj = (c) => c.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');

// "RAIA DROGASIL S/A" vira "Raia Drogasil". A razão social de MEI termina com o CPF do dono, que não é guardado.
const MIUDAS = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'em', 'para', 'com']);
export const bonito = (t) => String(t || '').replace(/[\s-]*\d{3}\.?\d{3}\.?\d{3}-?\d{2}\s*$/, '').replace(/^\d{2}\.\d{3}\.\d{3}\s+/, '').replace(/[\s,.-]+(ltda|s\/?a|s\.a|eireli|epp|me)\b\.?(?=[\s.-]*(?:$|(?:ltda|s\/?a|eireli|epp|me)\b))/gi, '')
  .replace(/\s+/g, ' ').trim().toLowerCase().replace(/[^\s/&.-]+/g, (p, i) => (i && MIUDAS.has(p) ? p : p[0].toUpperCase() + p.slice(1)));

export function lerEmpresa(cnpj, r) {
  const razao = bonito(r?.razao_social).slice(0, 200), fantasia = bonito(r?.nome_fantasia).slice(0, 200);
  if (!razao) return null;
  return { cnpj, razao_social: razao, nome_fantasia: fantasia || null, nome: fantasia || razao };
}
const BASES = [(c) => `https://brasilapi.com.br/api/cnpj/v1/${c}`, (c) => `https://api.opencnpj.org/${c}?datasets=receita`];
export async function consultar(cnpj) {
  for (const base of BASES) {
    try {
      const r = await fetch(base(cnpj), { signal: AbortSignal.timeout(8000), credentials: 'omit', referrerPolicy: 'no-referrer' });
      const e = r.ok && lerEmpresa(cnpj, await r.json());
      if (e) return e;
    } catch { /* tenta a próxima base */ }
  }
  return null;
}

// Nomes para a pessoa escolher, sem repetir.
export function opcoesNome(empresa, ...outros) {
  const vistos = new Set();
  return [...outros, empresa?.nome_fantasia, empresa?.razao_social].filter((n) => n && !vistos.has(semAcento(n)) && vistos.add(semAcento(n)));
}
