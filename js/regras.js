// Regras puras, testadas em tests/regras.test.mjs.
export const reais = (n) => Number(n || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
export const dataBR = (iso) => iso.split('-').reverse().join('/');
export const hojeISO = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const semAcento = (t) => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// Aceita "1.234,56", "1234,56" e "1234.56".
export function numero(t) {
  let s = String(t ?? '').replace(/[R$\s]/g, '');
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^-?\d{1,3}(\.\d{3}){2,}$/.test(s)) s = s.replace(/\./g, '');
  return s && Number.isFinite(Number(s)) ? Number(s) : null;
}

export const PAPEIS = {
  admin: ['Administrador', 'vê, lança, edita, apaga e convida'],
  lancador: ['Só lançamento', 'vê e lança, mas não edita nem apaga'],
  leitor: ['Só leitura', 'apenas vê'],
  dono: ['Dono', 'criou o controle'],
};
export const podeLancar = (p) => ['dono', 'admin', 'lancador'].includes(p);
export const podeEditar = (p) => ['dono', 'admin'].includes(p);

export function lerCSV(texto) {
  const linhas = []; let campo = '', linha = [], aspas = false;
  const sep = texto.slice(0, texto.indexOf('\n')).includes(';') ? ';' : ',';
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (aspas) { if (c === '"') { if (texto[i + 1] === '"') { campo += '"'; i++; } else aspas = false; } else campo += c; }
    else if (c === '"') aspas = true;
    else if (c === sep) { linha.push(campo); campo = ''; }
    else if (c === '\n') { linha.push(campo); linhas.push(linha); linha = []; campo = ''; }
    else if (c !== '\r') campo += c;
  }
  if (campo || linha.length) { linha.push(campo); linhas.push(linha); }
  return linhas.map((l) => l.map((c) => c.trim())).filter((l) => l.some(Boolean));
}

// Pagamento de fatura, dinheiro entre contas da própria pessoa e devolução não são gasto nem ganho.
export function classificar(descricao, valor, nomeTitular = '') {
  const d = semAcento(descricao), nome = semAcento(nomeTitular).trim();
  if (/pagamento da? fatura|pagamento recebido/.test(d)) return ['ignorar', 'Pagamento de fatura'];
  if (/^parcelamento de fatura/.test(d)) return ['ignorar', 'Fatura parcelada, compras já contadas'];
  if (/devolvid|estorno|reembolso/.test(d)) return ['ignorar', 'Devolução ou estorno'];
  if (/aplicacao rdb|resgate rdb|resgate de? |aplicacao /.test(d)) return ['ignorar', 'Aplicação ou resgate'];
  if (nome.length > 5 && /transfer|pix/.test(d) && d.includes(nome)) return ['ignorar', 'Entre contas próprias'];
  return [valor < 0 ? 'gasto' : 'ganho', null];
}

// Nubank: extrato (Data,Valor,Identificador,Descrição) e fatura (date,title,amount).
export function lerNubank(texto, titular) {
  const [cab, ...linhas] = lerCSV(texto.replace(/^\uFEFF/, ''));
  const nomes = (cab || []).map(semAcento);
  const extrato = ['data', 'valor', 'identificador', 'descricao'].map((n) => nomes.indexOf(n));
  const fatura = ['date', 'title', 'amount'].map((n) => nomes.indexOf(n));
  if (extrato.every((i) => i >= 0)) {
    const [d, v, id, t] = extrato;
    const saida = linhas.map((l) => {
      const valor = numero(l[v]); const iso = l[d].split('/').reverse().join('-');
      if (valor === null || !/^\d{4}-\d{2}-\d{2}$/.test(iso) || !l[id]) throw new Error(`Linha que não entendi: ${l.join(', ').slice(0, 80)}`);
      const [tipo, motivo] = classificar(l[t], valor, titular);
      return { origem: 'extrato', id_externo: l[id], data: iso, descricao: l[t], valor: Math.abs(valor), tipo, motivo };
    });
    // Boleto ou transferência devolvida anula a saída original de mesmo valor.
    for (const dev of saida.filter((x) => /devolvid/.test(semAcento(x.descricao)))) {
      const alvo = saida.filter((x) => x.tipo === 'gasto' && x.valor === dev.valor && x.data <= dev.data && Date.parse(dev.data) - Date.parse(x.data) <= 5 * 864e5).pop();
      if (alvo) { alvo.tipo = 'ignorar'; alvo.motivo = 'Pagamento devolvido'; }
    }
    return saida;
  }
  if (fatura.every((i) => i >= 0)) {
    const [d, t, v] = fatura; const vistos = {};
    const saida = linhas.map((l) => {
      const valor = numero(l[v]);
      if (valor === null || !/^\d{4}-\d{2}-\d{2}$/.test(l[d])) throw new Error(`Linha que não entendi: ${l.join(', ').slice(0, 80)}`);
      const base = `${l[d]}|${l[t]}|${valor}`; vistos[base] = (vistos[base] || 0) + 1;
      const [tipo, motivo] = valor < 0 ? ['ignorar', 'Pagamento ou estorno'] : classificar(l[t], -valor, titular);
      return { origem: 'fatura', id_externo: `${base}|${vistos[base]}`, data: l[d], descricao: l[t], valor: Math.abs(valor), tipo, motivo };
    });
    // Estorno anula a compra original, quando o nome e o valor batem.
    for (const est of saida.filter((x) => x.motivo === 'Pagamento ou estorno' && /^(estorno de|credito de) /.test(semAcento(x.descricao)))) {
      const nome = semAcento(est.descricao).replace(/^(estorno|credito) de /, '').replace(/"/g, '').trim();
      const alvo = nome && saida.filter((x) => x.tipo === 'gasto' && x.valor === est.valor && x.data <= est.data && semAcento(x.descricao).includes(nome)).pop();
      if (alvo) { alvo.tipo = 'ignorar'; alvo.motivo = 'Compra estornada'; }
    }
    return saida;
  }
  throw new Error('Não reconheci o arquivo. Use o CSV do extrato ou da fatura do Nubank.');
}

const CAMPOS = {
  gastos: ['data', 'local', 'descricao', 'quantidade', 'medida', 'valor_unitario', 'desconto_total', 'tipo_custo', 'categoria', 'subcategoria', 'fonte', 'id_externo'],
  ganhos: ['data', 'local', 'descricao', 'categoria', 'tipo_ganho', 'valor', 'fonte', 'id_externo'],
  transacoes: ['origem', 'id_externo', 'data', 'descricao', 'valor', 'tipo', 'motivo', 'categoria'],
};
export function lerPacote(texto) {
  const p = JSON.parse(texto);
  if (p.formato !== 'fynance-1') throw new Error('Este arquivo não é uma importação do Fynance.');
  return Object.fromEntries(Object.entries(CAMPOS).map(([t, cs]) => [t, (p[t] || []).map((r) => {
    if (!r.id_externo) throw new Error('Há um registro sem identificador no arquivo.');
    return Object.fromEntries(cs.filter((c) => r[c] !== undefined).map((c) => [c, r[c]]));
  })]));
}

export function resumo(movs, mes, hoje) {
  const r = { gastos: 0, ganhos: 0, aPagar: 0, genericos: 0, conferir: 0, categorias: {} };
  for (const m of movs) {
    if (m.conferir) r.conferir++;
    if (!m.data.startsWith(mes)) continue;
    const v = Number(m.valor);
    if (m.data > hoje) { if (m.natureza === 'gasto') r.aPagar += v; continue; }
    if (m.natureza === 'ganho') { r.ganhos += v; continue; }
    r.gastos += v; if (!m.detalhado) r.genericos += v;
    r.categorias[m.categoria] = (r.categorias[m.categoria] || 0) + v;
  }
  return r;
}
