// Leitura do QR Code e da página pública da NFC-e de São Paulo. Sem rede: testado em tests/notas.test.mjs.
const CONSULTA = 'https://www.nfce.fazenda.sp.gov.br/NFCeConsultaPublica/Paginas/ConsultaQRCode.aspx?p=';

const digitoCerto = (c) => { const s = [...c.slice(0, 43)].reverse().reduce((x, n, i) => x + n * (2 + (i % 8)), 0), d = 11 - (s % 11); return Number(c[43]) === (d > 9 ? 0 : d); };

// O endereço é sempre montado aqui: do QR Code só entram a chave e os parâmetros, nunca o site.
export function enderecoDaNota(qr) {
  const p = /(?:[?&]p=|^)(\d{44}(?:\|[A-Za-z0-9+/=.\-]*){2,8})$/.exec(decodificar(String(qr || '').trim()))?.[1];
  if (!p || p.length > 700) return null;
  const chave = p.slice(0, 44);
  return chave.startsWith('35') && chave.slice(20, 22) === '65' && digitoCerto(chave) ? { chave, url: CONSULTA + p.split('|').map(encodeURIComponent).join('|') } : null;
}
function decodificar(t) { try { return decodeURIComponent(t); } catch { return t; } }

const NOMES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const limpar = (t) => String(t ?? '').replace(/<[^>]*>/g, ' ').replace(/&(?:#(\d+)|#x([0-9a-f]+)|(\w+));/gi, (m, d, x, n) => d || x ? String.fromCodePoint(Math.min(0x10ffff, d ? Number(d) : parseInt(x, 16))) : NOMES[n.toLowerCase()] ?? m).replace(/\s+/g, ' ').trim();
// "1.234,56" vira 1234.56.
const numero = (t) => { const n = limpar(t).replace(/^.*:/, '').replace(/\s/g, ''); return /^-?[\d.]*\d(,\d+)?$/.test(n) ? Number(n.replace(/\./g, '').replace(',', '.')) : null; };
const classe = (html, nome) => new RegExp(`class="${nome}"[^>]*>([\\s\\S]*?)</span>`).exec(html)?.[1];

function pagamento(formas) {
  const tipos = new Set(formas.map((f) => (/cr[eé]dito/i.test(f) ? 'Crédito' : /d[eé]bito/i.test(f) ? 'Débito' : /pix|instant[aâ]neo/i.test(f) ? 'Pix' : /dinheiro/i.test(f) ? 'Dinheiro' : /vale/i.test(f) ? 'Vale' : /boleto/i.test(f) ? 'Boleto' : null)));
  return tipos.size > 1 ? 'Misto' : [...tipos][0] ?? null;
}

// Devolve a nota no mesmo formato da função ler-nota, ou null se a página não trouxer a nota.
// CPF e nome do consumidor aparecem na página e ficam de fora.
export function lerPagina(html, chave) {
  const tabela = /id="tabResult"[^>]*>([\s\S]*?)<\/table>/.exec(html)?.[1];
  if (!tabela || !limpar(html).replace(/\s/g, '').includes(chave)) return null;
  const itens = [...tabela.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map(([, l]) => ({ texto: limpar(classe(l, 'txtTit')), quantidade: numero(classe(l, 'Rqtd')), medida: limpar(classe(l, 'RUN')).replace(/^UN:\s*/i, '').toUpperCase() || 'UN', valor_unitario: numero(classe(l, 'RvlUnit')), valor: numero(classe(l, 'valor')), desconto: 0 })).filter((i) => i.texto);
  if (!itens.length) return null;
  const linhas = [...html.matchAll(/<label([^>]*)>([\s\S]*?)<\/label>\s*<span[^>]*>([\s\S]*?)<\/span>/g)].map(([, a, rotulo, v]) => ({ forma: /class="tx"/.test(a), rotulo: limpar(rotulo), valor: numero(v) }));
  const total = (r) => linhas.find((l) => r.test(l.rotulo))?.valor ?? null;
  const [, dia, mes, ano] = /Emiss[^<]*<\/strong>\s*(\d{2})\/(\d{2})\/(\d{4})/.exec(html) || [];
  const forma = pagamento(linhas.filter((l) => l.forma && !/^troco/i.test(l.rotulo) && l.valor).map((l) => l.rotulo));
  return { tipo: 'compra', local: limpar(/id="u20"[^>]*>([\s\S]*?)<\/div>/.exec(html)?.[1]) || null, cnpj: chave.slice(6, 20), data: ano ? `${ano}-${mes}-${dia}` : null, vencimento: null, total: total(/^Valor a pagar/i), desconto_geral: total(/^Descontos/i) ?? 0,
    pagamento: forma, parcelas: null, pago: true, chave, alerta: forma === 'Crédito' ? 'Se parcelou, preencha as parcelas: a Fazenda não informa.' : null, linha_digitavel: null, pix: null, itens };
}
