// Extrato e fatura de qualquer banco, em OFX ou CSV. Regras puras, testadas em tests/painel.test.mjs.
import { classificar, lerCSV, numero, semAcento } from './regras.js';

const data = (t) => {
  const s = String(t || '').trim(); let m = s.match(/^(\d{4})-?(\d{2})-?(\d{2})/); if (m) return valida(`${m[1]}-${m[2]}-${m[3]}`);
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})\b/); return m ? valida(`${m[3].length === 2 ? `20${m[3]}` : m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`) : null;
};
const valida = (iso) => { const d = new Date(`${iso}T00:00:00Z`); return !Number.isNaN(+d) && d.toISOString().startsWith(iso) ? iso : null; };
const linha = (origem, id, dia, descricao, valor, titular) => {
  const d = semAcento(descricao), paga = valor < 0 && /\bpa?ga?(to|amento)?\.? (d[ae] )?(fatura|cartao)/.test(d);
  const [tipo, motivo] = origem === 'fatura' && valor > 0 ? ['ignorar', 'Pagamento ou estorno'] : paga ? ['ignorar', 'Pagamento de fatura'] : classificar(descricao, valor, titular);
  return { origem, id_externo: id, data: dia, descricao, valor: Math.round(Math.abs(valor) * 100) / 100, tipo, motivo };
};
const limpar = (t) => t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
// Lê o arquivo na codificação certa: muitos bancos ainda usam Windows-1252.
export function decodificar(bytes) { try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return new TextDecoder('windows-1252').decode(bytes); } }

export function lerOFX(texto, titular = '') {
  if (!/<OFX>/i.test(texto)) throw new Error('Este arquivo não é um OFX.');
  const origem = /<CREDITCARDMSGSRSV1>|<CCSTMTRS>/i.test(texto) ? 'fatura' : 'extrato', conta = campoOFX(texto, 'ACCTID') || '', vistos = {}, saida = [];
  for (const bloco of texto.split(/<STMTTRN>/i).slice(1)) {
    const b = bloco.split(/<\/STMTTRN>|<\/BANKTRANLIST>/i)[0], bruto = campoOFX(b, 'TRNAMT') || '', valor = numero(bruto.replace(/^\+/, '')), dia = data(campoOFX(b, 'DTPOSTED')), nome = campoOFX(b, 'NAME'), memo = campoOFX(b, 'MEMO');
    const descricao = acentos([nome, memo && memo !== nome ? memo : null].filter(Boolean).join(' - ')) || 'Sem descrição'; if (valor === null || !dia) throw new Error(`Lançamento que não entendi: ${descricao.slice(0, 80)}`);
    if (!valor) continue;
    // O número da conta não é gravado: só um resumo dele, para contas diferentes não se misturarem.
    const id = `ofx|${resumir(conta)}|${campoOFX(b, 'FITID') || `${dia}|${descricao}`}|${dia}|${valor}`; vistos[id] = (vistos[id] || 0) + 1;
    saida.push(linha(origem, `${id}|${vistos[id]}`, dia, descricao, valor, titular));
  }
  if (!saida.length) throw new Error('O OFX não tem lançamentos.');
  // Pagamento cancelado no mesmo dia: o dinheiro volta, e nem a saída nem a volta contam.
  for (const volta of saida.filter((x) => x.tipo === 'ganho' && /pagamento( de contas)? cancelado/.test(semAcento(x.descricao)))) {
    const alvo = saida.find((x) => x.tipo === 'gasto' && x.valor === volta.valor && x.data === volta.data);
    if (alvo) for (const x of [alvo, volta]) { x.tipo = 'ignorar'; x.motivo = 'Pagamento devolvido'; }
  }
  return saida;
}
// Alguns bancos gravam o acento codificado duas vezes ("AndrÃ©"). Desfaz só os pares que formam uma letra válida.
const CP1252 = '\u20ac\u0081\u201a\u0192\u201e\u2026\u2020\u2021\u02c6\u2030\u0160\u2039\u0152\u008d\u017d\u008f\u0090\u2018\u2019\u201c\u201d\u2022\u2013\u2014\u02dc\u2122\u0161\u203a\u0153\u009d\u017e\u0178';
const acentos = (t) => t.replace(/[\u00c2\u00c3]([\u0080-\u00bf]|[\u0152-\u2122])/g, (par, c) => {
  const i = CP1252.indexOf(c), byte = i >= 0 ? 0x80 + i : c.charCodeAt(0);
  return byte > 0xbf ? par : String.fromCharCode(((par.charCodeAt(0) & 0x1f) << 6) | (byte & 0x3f));
});
const campoOFX = (b, nome) => { const m = b.match(new RegExp(`<${nome}>([^<\\r\\n]*)`, 'i')); return m ? limpar(m[1]) || null : null; };
const resumir = (t) => { let h = 5381; for (const c of t) h = ((h * 33) ^ c.charCodeAt(0)) >>> 0; return h.toString(36); };

const achar = (nomes, res) => { for (const re of res) { const i = nomes.findIndex((n) => re.test(n)); if (i >= 0) return i; } return -1; };
// CSV com data, descrição e valor, ou com entrada e saída em colunas separadas. Linhas antes do cabeçalho são puladas.
export function lerCSVBanco(texto, titular = '', fatura = false) {
  const limpo = texto.replace(/^\uFEFF/, ''), todasLinhas = limpo.split(/\r?\n/), ini = todasLinhas.findIndex((l) => { const s = semAcento(l); return /\bdat[ae]\b/.test(s) && /[;,\t]/.test(l) && /valor|amount|credito|debito|entrada|saida/.test(s); });
  if (ini < 0) throw new Error('Não achei as colunas de data e valor neste CSV.');
  const [cab, ...linhas] = lerCSV(todasLinhas.slice(ini).join('\n').replace(/\t/g, ';')), nomes = cab.map(semAcento);
  const d = achar(nomes, [/^data( d[aeo] )?(lancamento|compra|movimento|transacao)?/, /\bdat[ae]\b/]), v = achar(nomes, [/^valor( \(?r\$\)?)?$/, /^amount$/, /^valor/]), cre = achar(nomes, [/credito|entrada/]), deb = achar(nomes, [/debito|saida/]);
  const ds = nomes.map((n, i) => (/descri|historico|lancamento|title|estabelecimento|detalhe|memo/.test(n) && i !== d ? i : -1)).filter((i) => i >= 0), vistos = {}, saida = [];
  if (d < 0 || !ds.length || (v < 0 && (cre < 0 || deb < 0))) throw new Error('Não achei as colunas de data, descrição e valor neste CSV.');
  for (const l of linhas) {
    const dia = data(l[d]), descricao = ds.map((i) => l[i]).filter(Boolean).join(' - ').replace(/\s+/g, ' '); if (!dia || !descricao || /^saldo\b/.test(semAcento(descricao))) continue;
    let valor = v >= 0 && l[v] ? numero(l[v].replace(/^\+/, '')) : (numero(l[cre] || '0') || 0) - Math.abs(numero(l[deb] || '0') || 0);
    if (valor === null) throw new Error(`Linha que não entendi: ${l.join(', ').slice(0, 80)}`); if (!valor) continue;
    // Na fatura, compra vem positiva e pagamento vem negativo.
    if (fatura) valor = -valor;
    const id = `csv|${dia}|${descricao}|${valor}`.slice(0, 300); vistos[id] = (vistos[id] || 0) + 1; saida.push(linha(fatura ? 'fatura' : 'extrato', `${id}|${vistos[id]}`, dia, descricao, valor, titular));
  }
  if (!saida.length) throw new Error('O CSV não tem lançamentos com data e valor.');
  return saida;
}

// O mesmo lançamento pode já ter entrado por outro tipo de arquivo, com outro identificador. Conta os iguais e tira só essa quantidade.
const formato = (id) => /^(ofx|csv|pluggy)\|/.exec(id)?.[1] || 'outro';
// A coleta direta do banco pode datar a compra um ou dois dias antes ou depois do arquivo.
export const FOLGA = 2;
const distancia = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) / 86400000;
export function semRepetidos(novas, existentes) {
  const chave = (t) => `${t.origem}|${Number(t.valor).toFixed(2)}|${t.pagador || ''}|${t.instituicao || ''}`, tem = new Map();
  for (const t of existentes) { const k = chave(t), l = tem.get(k) || []; l.push({ data: t.data, formato: formato(t.id_externo) }); tem.set(k, l); }
  const repetida = (t, folga) => {
    const l = tem.get(chave(t)) || [], f = formato(t.id_externo); let melhor = -1;
    l.forEach((x, i) => { const d = distancia(x.data, t.data); if (x.formato !== f && d <= (x.formato === 'pluggy' ? folga : 0) && (melhor < 0 || d < distancia(l[melhor].data, t.data))) melhor = i; });
    if (melhor < 0) return false; l.splice(melhor, 1); return true;
  };
  // Primeiro os do mesmo dia, para um vizinho não tomar o lugar deles.
  return novas.filter((t) => !repetida(t, 0)).filter((t) => !repetida(t, FOLGA));
}
