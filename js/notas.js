// Regras da leitura de notas, testadas em tests/notas.test.mjs. A leitura da foto fica em supabase/functions/ler-nota.
import { reais, dataBR, hojeISO, semAcento, contasAPagar, diasAte } from './regras.js';
import { caminhos } from './categorias.js';
import { cnpjValido } from './empresas.js';
import { lerBoleto, lerPix } from './pagamento.js';

export const centavos = (n) => Math.round((Number(n) + Number.EPSILON) * 100 + 1e-7) / 100;
export const valorItem = (i) => centavos(centavos(i.quantidade * i.valor_unitario) - i.desconto);
export const soma = (itens) => centavos(itens.reduce((s, i) => s + valorItem(i), 0));
const perto = (a, b, folga = 0.011) => Math.abs(a - b) < folga;
const dataValida = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || '') && !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().startsWith(d);

// Chave da NFC-e: 44 números, com o último calculado dos outros 43. Protege contra número mal lido.
export function chaveValida(t) {
  const c = String(t || '').replace(/\D/g, '');
  if (c.length !== 44) return null;
  const s = [...c.slice(0, 43)].reverse().reduce((x, n, i) => x + n * (2 + (i % 8)), 0), d = 11 - (s % 11);
  return Number(c[43]) === (d > 9 ? 0 : d) ? c : null;
}

// O QR Code da NFC-e traz a chave. Só São Paulo (35) e o modelo 65 têm a consulta que a função ler-qr faz.
export function notaDoQR(texto) {
  const chave = chaveValida(/(?:^|[?&]p=|chNFe=|CFe)(\d{44})(?!\d)/.exec(String(texto || '').trim())?.[1]);
  if (!chave) return { aviso: lerPix(texto) ? 'Este é o QR Code do Pix. Procure o da nota fiscal.' : 'Este QR Code não é de nota fiscal.' };
  if (chave.slice(20, 22) === '59') return { aviso: 'Este é um cupom SAT antigo. Use a foto.' };
  if (!chave.startsWith('35') || chave.slice(20, 22) !== '65') return { aviso: 'Só consigo buscar cupons de São Paulo. Para esta nota, use a foto.' };
  return { chave };
}

// Nomes da pessoa que podem ser o item abreviado: "CERV IMP ZERO" lembra "Cerveja Império Zero 350ml".
const pedacos = (t) => semAcento(t).split(/[^a-z0-9]+/).filter((p) => p.length > 2);
const abrevia = (curto, longo) => { if (curto[0] !== longo[0]) return false; let i = 0; for (const c of longo) if (c === curto[i]) i++; return i === curto.length; };
export function parecidos(texto, nomes, max = 5) {
  const ps = pedacos(texto); if (!ps.length) return [];
  return nomes.map((nome) => {
    const ns = pedacos(nome), iguais = ps.filter((p) => ns.some((n) => (/\d/.test(p + n) ? p === n : abrevia(p, n) || abrevia(n, p))));
    return { nome, pontos: iguais.some((p) => !/\d/.test(p)) ? iguais.length / Math.max(ps.length, ns.length) : 0 };
  }).filter((x) => x.pontos >= 0.3).sort((a, b) => b.pontos - a.pontos).slice(0, max).map((x) => x.nome);
}
// Textos que nenhuma nota salva ensinou ainda. Só eles precisam de sugestão de nome.
export function semNome(doc, sabe, gastos) {
  const nomes = [...new Set(gastos.filter((g) => g.medida !== 'PARCELA' && g.fonte !== 'dryver').map((g) => g.descricao).filter(Boolean))], vistos = new Set();
  return doc.itens.filter((i) => { const t = semAcento(i.texto); if (sabe.textos.has(t) || vistos.has(t)) return false; vistos.add(t); return true; })
    .map((i) => ({ texto: i.texto, medida: i.medida, parecidos: parecidos(i.texto, nomes) }));
}
export function darNomes(doc, pedidos, itens) {
  const por = new Map((itens || []).filter((i) => pedidos[i.n]).map((i) => [semAcento(pedidos[i.n].texto), i]));
  return { ...doc, itens: doc.itens.map((i) => { const s = por.get(semAcento(i.texto)); return s ? { ...i, nome: s.nome, categoria: s.categoria, subcategoria: s.subcategoria } : i; }) };
}

// O que as notas já salvas ensinam: o nome que a pessoa deu a cada texto e a cada loja (o CNPJ está na chave).
export function aprender(gastos, empresas = []) {
  const itens = new Map(), textos = new Map(), lojas = new Map(), locais = new Map();
  for (const g of [...gastos].sort((a, b) => b.data.localeCompare(a.data))) {
    const nome = semAcento(g.descricao); if (!itens.has(nome)) itens.set(nome, g);
    locais.set(g.local, (locais.get(g.local) || 0) + 1);
    if (g.fonte !== 'nota' || !g.id_externo) continue;
    const [chave, , ...resto] = g.id_externo.split('|'), texto = semAcento(resto.join('|'));
    if (texto && !textos.has(texto)) textos.set(texto, g.descricao);
    if (chaveValida(chave) && !lojas.has(chave.slice(6, 20))) lojas.set(chave.slice(6, 20), g.local);
  }
  for (const e of empresas) lojas.set(e.cnpj, e.nome);
  return { itens, textos, lojas, locais };
}

// "Eletro Sol Comércio de Peças" é o "Eletrosol" que a pessoa já usa. O resto do nome precisa ser só razão social:
// "Atacadão de Embalagens" pode ser outra loja, e não o "Atacadão".
const junto = (t) => semAcento(t).replace(/[^a-z0-9]/g, '');
export function localConhecido(lido, locais) {
  const nome = junto(lido); if (!nome) return lido;
  const usados = [...locais].sort((a, b) => b[1] - a[1]).map(([l]) => l);
  return usados.find((l) => l === lido) || usados.find((l) => junto(l) === nome)
    || usados.find((l) => { const c = junto(l); return c.length >= 6 && nome.startsWith(c) && /^(comercio|industria|ltda|eireli|epp$|me$|sa$)/.test(nome.slice(c.length)); }) || lido;
}

// Listas enviadas para a leitura, das mais usadas para as menos usadas.
export function vocabulario(gastos) {
  const contar = (f, max) => {
    const n = new Map(); for (const g of gastos) { const v = f(g); if (v) n.set(v, (n.get(v) || 0) + 1); }
    return [...n].sort((a, b) => b[1] - a[1]).slice(0, max).map(([v]) => v);
  };
  return { nomes: contar((g) => g.medida !== 'PARCELA' && g.fonte !== 'dryver' && g.descricao, 800), locais: contar((g) => g.local, 150),
    categorias: caminhos(gastos).slice(0, 300) };
}

export function classificarItem(item, sabe) {
  const a = sabe.itens.get(semAcento(item.nome));
  return a ? { ...item, categoria: a.categoria, subcategoria: a.subcategoria || '', tipo_custo: a.tipo_custo } : item;
}

function lerItem(i, sabe) {
  const quantidade = i.quantidade > 0 ? i.quantidade : 1;
  let unitario = i.valor_unitario ?? (i.valor ?? 0) / quantidade;
  // Quando os dois não batem, vale o valor cobrado na linha.
  if (i.valor != null && !perto(centavos(quantidade * unitario), i.valor, 0.001)) unitario = Number((i.valor / quantidade).toFixed(6));
  unitario = Math.max(0, unitario);
  return classificarItem({ texto: String(i.texto || '').replace(/\s+/g, ' ').trim(), nome: sabe.textos.get(semAcento(i.texto || '').replace(/\s+/g, ' ').trim()) || i.nome || i.texto || 'Item', quantidade, medida: i.medida || 'UN', valor_unitario: unitario,
    desconto: Math.min(Math.max(0, i.desconto || 0), centavos(quantidade * unitario)), categoria: i.categoria || '', subcategoria: i.subcategoria || '', tipo_custo: 'Variável', falta: i.valor == null && i.valor_unitario == null }, sabe);
}

// Reparte o desconto do total entre os itens, sem perder centavos.
export function repartir(itens, desconto) {
  const total = soma(itens); if (!(total > 0) || desconto <= 0 || desconto > total) return itens;
  let resta = desconto;
  const novos = itens.map((i) => { const d = Math.min(centavos(desconto * valorItem(i) / total), valorItem(i), centavos(resta)); resta = centavos(resta - d); return { ...i, desconto: centavos(i.desconto + d) }; });
  for (const i of novos) { if (resta <= 0) break; const d = Math.min(resta, valorItem(i)); i.desconto = centavos(i.desconto + d); resta = centavos(resta - d); }
  return novos;
}

// Prepara um documento lido para a tela de conferência.
export function preparar(doc, sabe, hoje = hojeISO()) {
  const chave = chaveValida(doc.chave), avisos = [];
  let itens = (doc.itens || []).map((i) => lerItem(i, sabe)), usar = itens.length > 0;
  if (doc.desconto_geral > 0 && doc.total != null && perto(soma(itens) - doc.total, doc.desconto_geral, 0.03)) itens = repartir(itens, centavos(soma(itens) - doc.total));
  const lida = (doc.tipo === 'conta' || doc.pago !== true) && dataValida(doc.vencimento) ? doc.vencimento : doc.data, data = dataValida(lida) ? lida : hoje;
  if (doc.tipo === 'orcamento') { avisos.push('É um pedido ou orçamento, sem prova de pagamento.'); usar = false; }
  else if (doc.tipo === 'outro') { avisos.push('Parece não ser um gasto seu.'); usar = false; }
  // Conta ou boleto sem prova de pagamento fica pendente, no dia do vencimento.
  const a_pagar = usar && doc.pago !== true && (doc.tipo === 'conta' || dataValida(doc.vencimento));
  if (!a_pagar && usar && doc.pago === false) avisos.push('Sem prova de pagamento.');
  if (!dataValida(lida)) avisos.push('Não consegui ler a data. Coloquei a de hoje.');
  else if (data > hoje && doc.tipo !== 'conta' && !a_pagar) avisos.push('A data está no futuro.');
  if (doc.alerta) avisos.push(doc.alerta);
  const cnpj = cnpjValido(chave ? chave.slice(6, 20) : doc.cnpj), lido = doc.local || '';
  const local = (cnpj && sabe.lojas.get(cnpj)) || localConhecido(lido, sabe.locais), conhecido = Boolean(cnpj && sabe.lojas.has(cnpj)) || sabe.locais.has(local);
  return { chave: chave || [String(doc.cnpj || '').replace(/\D/g, '') || semAcento(local), data, doc.total ?? soma(itens)].join('_').replace(/\|/g, ' '), local, lido, conhecido, cnpj, tipo: doc.tipo, a_pagar, vencimento: dataValida(doc.vencimento) ? doc.vencimento : null, quitacoes: [], quita: null, data, total: doc.total, pagamento: doc.pagamento || '', parcelas: doc.parcelas > 1 && doc.parcelas <= 120 ? Math.round(doc.parcelas) : 1, avisos, itens, usar,
    boleto: lerBoleto(doc.linha_digitavel)?.linha || null, pix: lerPix(doc.pix)?.codigo || null };
}

// O nome oficial entra quando a loja é nova. Quem já tem nome na lista da pessoa continua com ele.
export function comEmpresa(nota, empresa, sabe) {
  if (!empresa) return nota;
  return { ...nota, empresa, local: nota.conhecido ? nota.local : localConhecido(empresa.nome, sabe.locais) };
}

// Contas pendentes que um comprovante de mesmo valor pode estar pagando.
export function quitacoes(nota, contas) {
  const total = nota.total ?? soma(nota.itens);
  if (nota.a_pagar || !(total > 0)) return [];
  return contas.filter((c) => perto(c.total, total) && Math.abs(diasAte(c.data, nota.data)) <= 60);
}

// Procura a mesma compra entre os gastos detalhados e entre as outras notas do envio.
export function marcarRepetidas(notas, gastos, podeQuitar = true) {
  const contas = podeQuitar ? contasAPagar(gastos) : [];
  const chaves = new Set(gastos.filter((g) => g.fonte === 'nota' && g.id_externo).map((g) => g.id_externo.split('|')[0])), compras = new Map();
  for (const g of gastos) { const k = `${g.data}|${g.local}`; compras.set(k, (compras.get(k) || 0) + Number(g.valor_total)); }
  const vistas = new Set();
  return notas.map((lida) => {
    const pagas = quitacoes(lida, contas), n = { ...lida, quitacoes: pagas, quita: pagas.length === 1 && ['recibo', 'conta'].includes(lida.tipo) ? pagas[0] : null };
    const total = n.total ?? soma(n.itens); let aviso;
    if (n.quita) aviso = undefined;
    else if (chaves.has(n.chave)) aviso = 'Esta nota já foi lançada.';
    else if (vistas.has(n.chave)) aviso = 'Está repetida neste envio.';
    else if (total > 0) {
      const inteira = [...compras].find(([k, v]) => k.startsWith(n.data) && perto(v, total));
      const uma = gastos.find((g) => g.data === n.data && perto(Number(g.valor_total), total));
      if (inteira || uma) aviso = `Já existe um gasto de ${reais(total)} em ${dataBR(n.data)}, em ${inteira ? inteira[0].slice(11) : uma.local}.`;
    }
    vistas.add(n.chave);
    return aviso ? { ...n, usar: false, avisos: [aviso, ...n.avisos] } : n;
  });
}

// O texto impresso fica no identificador: é ele que ensina o nome na próxima nota.
export const linhas = (nota, controle) => nota.itens.map((i, n) => ({ controle_id: controle, fonte: 'nota', id_externo: `${nota.chave}|${n + 1}|${i.texto.slice(0, 160)}`, data: nota.data, local: nota.local.trim(), descricao: i.nome.trim(),
  quantidade: i.quantidade, medida: i.medida.trim() || 'UN', valor_unitario: i.valor_unitario, desconto_total: i.desconto, tipo_custo: i.tipo_custo, categoria: i.categoria.trim(), subcategoria: i.subcategoria.trim() || null, pagamento: nota.pagamento || null, pagador: (!nota.a_pagar && nota.pagador) || null, instituicao: (!nota.a_pagar && nota.instituicao) || null, parcelas: nota.a_pagar ? 1 : nota.parcelas, a_pagar: nota.a_pagar, vencimento: nota.a_pagar ? nota.data : nota.vencimento, codigo_barras: (nota.a_pagar && nota.boleto) || null, pix: (nota.a_pagar && nota.pix) || null }));
// O QR Code achado na foto é da conta de mesmo valor. Sem valor no código, só quando há uma conta só.
export function comPix(notas, codigo) {
  const pix = lerPix(codigo), contas = notas.filter((n) => n.a_pagar && !n.pix); if (!pix) return;
  const n = pix.valor ? contas.find((c) => perto(c.total ?? soma(c.itens), pix.valor)) : contas.length === 1 && contas[0]; if (n) n.pix = pix.codigo;
}
// Itens da mesma nota: as parcelas valem para a compra inteira.
export const daMesmaNota = (g, gastos) => { const chave = g.fonte === 'nota' && g.id_externo?.split('|')[0]; return chave ? gastos.filter((x) => x.fonte === 'nota' && x.id_externo?.startsWith(`${chave}|`)) : [g]; };

export function conferir(nota) {
  if (!nota.local.trim()) return 'Preencha o local.';
  if (!dataValida(nota.data)) return 'Preencha a data.';
  if (nota.quita) return null;
  if (!(Number.isInteger(nota.parcelas) && nota.parcelas >= 1 && nota.parcelas <= 120)) return 'Confira o número de parcelas.';
  for (const i of nota.itens) {
    const nome = i.nome.trim() || i.texto || 'sem nome';
    if (!i.nome.trim()) return `Preencha o nome do item ${nome}.`;
    if (!i.categoria.trim()) return `Escolha a categoria de ${nome}.`;
    if (!(i.quantidade > 0)) return `Confira a quantidade de ${nome}.`;
    if (!(i.valor_unitario >= 0) || i.falta) return `Preencha o valor de ${nome}.`;
    if (!(i.desconto >= 0) || i.desconto > centavos(i.quantidade * i.valor_unitario)) return `Confira o desconto de ${nome}.`;
  }
  return null;
}
