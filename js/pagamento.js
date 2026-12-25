// Códigos para pagar uma conta: linha digitável do boleto e Pix copia e cola.
// Os dois têm dígitos de conferência, então um número mal lido é recusado em vez de guardado.
const mod10 = (t) => { let s = 0, p = 2; for (const c of [...t].reverse()) { const n = Number(c) * p; s += n > 9 ? n - 9 : n; p = 3 - p; } return (10 - (s % 10)) % 10; };
const resto11 = (t) => [...t].reverse().reduce((s, c, i) => s + Number(c) * (2 + (i % 8)), 0) % 11;
const dvBanco = (t) => { const d = 11 - resto11(t); return d > 9 || d === 0 ? 1 : d; };
const dvConvenio = (t) => { const d = 11 - resto11(t); return d > 9 ? 0 : d; };

// Aceita a linha digitável (47 ou 48 números) ou o próprio código de barras (44) e devolve a linha digitável.
export function lerBoleto(texto) {
  const t = String(texto || '').replace(/[\s.\-]/g, '');
  if (!/^\d+$/.test(t)) return null;
  if (t[0] === '8') { // água, luz, telefone, tributos e multas
    const dv = '67'.includes(t[2]) ? mod10 : '89'.includes(t[2]) ? dvConvenio : null; if (!dv) return null;
    const blocos = t.length === 48 ? [0, 12, 24, 36].map((i) => t.slice(i, i + 12)) : t.length === 44 ? [0, 11, 22, 33].map((i) => t.slice(i, i + 11) + dv(t.slice(i, i + 11))) : [];
    if (!blocos.length || blocos.some((b) => dv(b.slice(0, 11)) !== Number(b[11]))) return null;
    const barras = blocos.map((b) => b.slice(0, 11)).join('');
    if (dv(barras.slice(0, 3) + barras.slice(4)) !== Number(barras[3])) return null;
    return { linha: blocos.join(''), valor: '68'.includes(t[2]) ? Number(barras.slice(4, 15)) / 100 || null : null };
  }
  let barras = t;
  if (t.length === 47) {
    const campos = [t.slice(0, 10), t.slice(10, 21), t.slice(21, 32)];
    if (campos.some((c) => mod10(c.slice(0, -1)) !== Number(c.at(-1)))) return null;
    barras = t.slice(0, 4) + t.slice(32) + t.slice(4, 9) + t.slice(10, 20) + t.slice(21, 31);
  }
  if (barras.length !== 44 || dvBanco(barras.slice(0, 4) + barras.slice(5)) !== Number(barras[4])) return null;
  const c = [barras.slice(0, 4) + barras.slice(19, 24), barras.slice(24, 34), barras.slice(34, 44)];
  return { linha: c.map((x) => x + mod10(x)).join('') + barras.slice(4, 19), valor: Number(barras.slice(9, 19)) / 100 || null };
}
export const formatarLinha = (l) => (l.length === 48 ? l.replace(/(\d{11})(\d)(?=\d|$)/g, '$1-$2 ').trim()
  : l.replace(/^(\d{5})(\d{5})(\d{5})(\d{6})(\d{5})(\d{6})(\d)(\d{14})$/, '$1.$2 $3.$4 $5.$6 $7 $8'));

export function crc16(texto) {
  let r = 0xffff;
  for (const b of new TextEncoder().encode(texto)) { r ^= b << 8; for (let i = 0; i < 8; i++) r = (r & 0x8000 ? (r << 1) ^ 0x1021 : r << 1) & 0xffff; }
  return r.toString(16).toUpperCase().padStart(4, '0');
}
export function lerPix(texto) {
  const codigo = String(texto || '').replace(/[\r\n\t]/g, '').trim();
  if (!/^000201/.test(codigo) || !/br\.gov\.bcb\.pix/i.test(codigo) || codigo.length > 600 || !/6304[0-9A-F]{4}$/i.test(codigo) || crc16(codigo.slice(0, -4)) !== codigo.slice(-4).toUpperCase()) return null;
  const c = {}; for (let i = 0; i < codigo.length;) { const n = Number(codigo.slice(i + 2, i + 4)); if (!Number.isInteger(n)) return null; c[codigo.slice(i, i + 2)] = codigo.slice(i + 4, i + 4 + n); i += 4 + n; }
  return { codigo, nome: c['59'] || '', valor: Number(c['54']) || null };
}
