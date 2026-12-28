// Regras puras, testadas em tests/regras.test.mjs.
// Com o olho fechado, todo valor escrito na tela vira pontinhos, também para o leitor de tela. Campos de formulário continuam normais.
let oculto = false;
export const valoresOcultos = () => oculto;
export const ocultarValores = (sim) => { oculto = Boolean(sim); };
export const curto = (n) => (oculto ? '•••' : n.toLocaleString('pt-BR', { notation: 'compact', maximumFractionDigits: 1 }));
export const reais = (n) => (oculto ? 'R$ ••••' : reaisDe(n));
const reaisDe = (n) => Number(n || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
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
// O titular pode ter mais de um nome, separado por ponto e vírgula: a pessoa e a empresa dela.
// O banco às vezes troca letras acentuadas por "?".
const temNome = (d, nome) => new RegExp([...nome].map((c) => (/[a-z]/.test(c) ? `[${c}?]` : /\s/.test(c) ? '\\s+' : '.')).join('')).test(d);
export function classificar(descricao, valor, nomeTitular = '') {
  const d = semAcento(descricao), nomes = semAcento(nomeTitular).split(';').map((n) => n.trim()).filter((n) => n.length > 5);
  if (/pagamento (minimo )?d[ae] fatura|pagamento recebido/.test(d)) return ['ignorar', 'Pagamento de fatura'];
  if (/^parcelamento de fatura/.test(d)) return ['ignorar', 'Fatura parcelada, compras já contadas'];
  if (/^(saldo em atraso|credito de atraso|valor pendente do mes anterior)/.test(d)) return ['ignorar', 'Saldo de fatura anterior'];
  if (/^(renegociacao de pendencias|efetivacao de acordo)/.test(d)) return ['ignorar', 'Dívida renegociada, compras já contadas'];
  if (/^(resgate|pagamento) de emprestimo/.test(d)) return ['ignorar', 'Pagamento de empréstimo'];
  if (/devolvid|estorno|reembolso/.test(d)) return ['ignorar', 'Devolução ou estorno'];
  if (/adicionado para pix no credito/.test(d)) return ['ignorar', 'Pix no crédito, contado na fatura'];
  if (/deposito de emprestimo|emprestimo pessoal creditado/.test(d)) return ['ignorar', 'Empréstimo recebido'];
  if (/aplicacao rdb|resgate rdb|resgate de? |aplicacao |dinheiro guardado|reserva de ipo|venda de cripto|saldo nuinvest/.test(d)) return ['ignorar', 'Aplicação ou resgate'];
  if (/transfer|pix/.test(d) && nomes.some((n) => temNome(d, n))) return ['ignorar', 'Entre contas próprias'];
  return [valor < 0 ? 'gasto' : 'ganho', null];
}

export const ehNubank = (texto) => { const c = semAcento(texto.replace(/^\uFEFF/, '').split(/\r?\n/)[0]).replace(/"/g, '').split(',').map((x) => x.trim()); return ['data', 'valor', 'identificador', 'descricao'].every((n) => c.includes(n)) || ['date', 'title', 'amount'].every((n) => c.includes(n)); };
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
    // O estorno repete o identificador da saída original: anula as duas e separa os registros.
    const porId = {};
    for (const x of saida) (porId[x.id_externo] ||= []).push(x);
    for (const grupo of Object.values(porId).filter((g) => g.length > 1)) {
      const anula = grupo.some((x) => /^(estorno|debito em conta)/.test(semAcento(x.descricao)));
      grupo.forEach((x, i) => {
        if (anula && x.tipo !== 'ignorar') { x.tipo = 'ignorar'; x.motivo = 'Estornado'; }
        if (i) x.id_externo += `|${i + 1}`;
      });
    }
    // Pix no crédito: o dinheiro entra e sai da conta, e a despesa aparece na fatura.
    for (const pix of saida.filter((x) => /^Pix no crédito/.test(x.motivo || ''))) {
      const alvo = saida.find((x) => x.tipo === 'gasto' && x.valor === pix.valor && x.data === pix.data && /pix/.test(semAcento(x.descricao)));
      if (alvo) { alvo.tipo = 'ignorar'; alvo.motivo = pix.motivo; }
    }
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
  gastos: ['data', 'local', 'descricao', 'quantidade', 'medida', 'valor_unitario', 'desconto_total', 'tipo_custo', 'categoria', 'subcategoria', 'tags', 'fonte', 'id_externo'],
  ganhos: ['data', 'local', 'descricao', 'categoria', 'tags', 'tipo_ganho', 'valor', 'fonte', 'id_externo'],
  transacoes: ['origem', 'id_externo', 'data', 'descricao', 'valor', 'tipo', 'motivo', 'categoria'],
};
export function lerPacote(texto) {
  const p = JSON.parse(texto);
  if (p.formato !== 'fynance-1') throw new Error('Este arquivo não é uma importação do Fynance.');
  return Object.fromEntries(Object.entries(CAMPOS).map(([t, cs]) => [t, (p[t] || []).map((r) => {
    if (!r.id_externo) throw new Error('Há um registro sem identificador no arquivo.');
    return { ...Object.fromEntries(cs.filter((c) => r[c] !== undefined).map((c) => [c, r[c]])), ...(t === 'gastos' && r.data > hojeISO() ? { a_pagar: true, vencimento: r.data } : {}) };
  })]));
}

// Compra paga em partes: cada mês leva a fração do que se paga nele. Compra parcelada vira uma linha por mês. A conta acumulada faz as parcelas somarem o total exato, sem sobrar centavos.
export function parcelar(gastos) {
  const andamento = {};
  return gastos.flatMap((g) => {
    const n = g.partes ? Math.max(...g.partes.map((p) => p.parcelas)) : Number(g.parcelas) || 1; if (n < 2) return [g];
    // Fração da compra já paga até a parcela k.
    const pago = g.partes ? g.partes.reduce((s, p) => s + Number(p.valor), 0) : 1, fracao = (k) => (g.partes ? g.partes.reduce((s, p) => s + (Number(p.valor) * Math.min(k, p.parcelas)) / p.parcelas, 0) / pago : k / n);
    const compra = g.compra || `${g.data}|${g.local}|${n}`, antes = andamento[compra] || 0, depois = andamento[compra] = antes + Math.round(Number(g.valor_total) * 100);
    const ate = (cents, k) => Math.round(g.partes ? cents * fracao(k) : (cents * k) / n), [ano, mes, dia] = g.data.split('-').map(Number);
    return Array.from({ length: n }, (_, i) => {
      const ultimo = new Date(Date.UTC(ano, mes + i, 0)).getUTCDate(), quando = new Date(Date.UTC(ano, mes - 1 + i, Math.min(dia, ultimo)));
      return { ...g, data: quando.toISOString().slice(0, 10), valor_total: (ate(depois, i + 1) - ate(depois, i) - ate(antes, i + 1) + ate(antes, i)) / 100, parcela: `${i + 1}/${n}` };
    });
  });
}

export function resumo(movs, mes, hoje) {
  const r = { gastos: 0, ganhos: 0, aPagar: 0, genericos: 0, conferir: 0, categorias: {} };
  for (const m of movs) {
    if (m.conferir) r.conferir++;
    if (!m.data.startsWith(mes)) continue;
    const v = Number(m.valor);
    if (m.a_pagar || m.data > hoje) { if (m.natureza === 'gasto') r.aPagar += v; continue; }
    if (m.natureza === 'ganho') { r.ganhos += v; continue; }
    r.gastos += v; if (!m.detalhado) r.genericos += v;
    r.categorias[m.categoria] = (r.categorias[m.categoria] || 0) + v;
  }
  return r;
}

// Compras detalhadas que podem ser o lançamento genérico: valor igual em até 3 dias,
// ou compra inteira com até 10% de diferença em até 10 dias. As mais próximas vêm primeiro.
export function candidatos(t, linhas) {
  const alvo = Number(t.valor), dias = (g) => Math.abs(Date.parse(g.data) - Date.parse(t.data)) / 864e5;
  const valor = (g) => Number(g.valor_total ?? g.valor), saida = [], compras = {};
  for (const g of linhas) {
    if (g.transacao_id || dias(g) > 10) continue;
    (compras[`${g.data}|${g.local}`] ||= []).push(g);
  }
  for (const gs of Object.values(compras)) {
    const total = Math.round(gs.reduce((s, g) => s + valor(g), 0) * 100) / 100, um = gs[0];
    const base = { data: um.data, local: um.local, dias: dias(um) };
    if (Math.abs(total - alvo) <= alvo * 0.1) saida.push({ ...base, descricao: um.descricao, total, ids: gs.map((g) => g.id) });
    if (gs.length > 1 && base.dias <= 3) for (const g of gs) if (Math.abs(valor(g) - alvo) < 0.005) saida.push({ ...base, descricao: g.descricao, total: valor(g), ids: [g.id] });
  }
  return saida.sort((a, b) => Math.abs(a.total - alvo) - Math.abs(b.total - alvo) || a.dias - b.dias).slice(0, 12);
}

// Ganhos e gastos já realizados de cada mês, para o gráfico do Resumo.
export function porMes(movs, hoje) {
  const r = {};
  for (const m of movs) {
    if (m.a_pagar || m.data > hoje) continue;
    const l = r[m.data.slice(0, 7)] ||= { ganhos: 0, gastos: 0 };
    l[m.natureza === 'ganho' ? 'ganhos' : 'gastos'] += Number(m.valor);
  }
  return r;
}

// Instituições oferecidas a quem ainda não cadastrou as suas.
export const BANCOS = ['Banco do Brasil', 'Banco Inter', 'Banco Pan', 'Bradesco', 'C6 Bank', 'Caixa', 'Dinheiro', 'Itaú', 'Mercado Pago', 'Nubank', 'PagBank', 'PicPay', 'RecargaPay', 'Santander', 'Sicoob', 'Sicredi'];
export const FORMAS_PAGAMENTO = ['Dinheiro', 'Pix', 'Crédito', 'Débito', 'Boleto', 'Vale', 'Outro'];
// Instituições de cada pessoa: as cadastradas e as que já apareceram em algum lançamento.
export function contasDe(contas, movs) {
  const r = new Map(), junta = (p, i) => { if (!p) return; if (!r.has(p)) r.set(p, new Set()); if (i) r.get(p).add(i); };
  for (const c of contas) junta(c.pessoa, c.instituicao);
  for (const m of movs) junta(m.pagador, m.instituicao);
  const ordem = (a, b) => a.localeCompare(b, 'pt-BR');
  return new Map([...r].sort((a, b) => ordem(a[0], b[0])).map(([p, is]) => [p, [...is].sort(ordem)]));
}
// Com o dinheiro de outra pessoa, ela é a responsável, e a conta usada aparece depois.
export const dePagador = (l) => (l.dinheiro_de ? `${l.dinheiro_de}, pela conta de ${[l.pagador, l.instituicao].filter(Boolean).join(', ') || 'outra pessoa'}` : l.partes ? l.partes.map((p) => [p.forma, p.instituicao].filter(Boolean).join(' ')).join(' + ') : [l.pagador, l.instituicao].filter(Boolean).join(', '));
export const mesmasPartes = (a, b) => { const s = (ps) => JSON.stringify((ps || []).map((p) => [p.forma, p.pagador || null, p.instituicao || null, Number(p.valor), p.parcelas]).map(String).sort()); return s(a) === s(b); };

// Contas sem prova de pagamento, da mais antiga para a mais nova. Os itens da mesma nota formam uma conta só.
export const contasAPagar = (gastos) => juntarContas(gastos.filter((g) => g.a_pagar));
function juntarContas(gastos) {
  const contas = new Map();
  for (const g of gastos) {
    const k = `${['nota', 'manual'].includes(g.fonte) && g.id_externo ? g.id_externo.split('|')[0] : g.id}|${g.data}`, c = contas.get(k);
    if (c) { c.ids.push(g.id); c.pix ||= g.pix; c.codigo_barras ||= g.codigo_barras; c.total = Math.round((c.total + Number(g.valor_total)) * 100) / 100; } else contas.set(k, { ids: [g.id], data: g.data, local: g.local, descricao: g.descricao, total: Number(g.valor_total), vencimento: g.vencimento, pix: g.pix, codigo_barras: g.codigo_barras });
  }
  return [...contas.values()].sort((a, b) => a.data.localeCompare(b.data));
}
export const diasAte = (data, hoje) => Math.round((Date.parse(data) - Date.parse(hoje)) / 864e5);
// Dias entre o vencimento e o pagamento. Zero quando foi paga em dia ou não tem vencimento.
export const diasDeAtraso = (g) => (!g.a_pagar && g.vencimento ? Math.max(0, diasAte(g.data, g.vencimento)) : 0);
export const emDias = (n) => `${n} ${n === 1 ? 'dia' : 'dias'}`;
// O que está vencido hoje e, entre as contas que venceram no período, as que foram pagas com atraso.
export function atrasos(gastos, hoje, ini = '0000', fim = '9999') {
  const soma = (cs) => Math.round(cs.reduce((s, c) => s + c.total, 0) * 100) / 100;
  const abertas = contasAPagar(gastos).filter((c) => c.data < hoje).map((c) => ({ ...c, dias: -diasAte(c.data, hoje) }));
  const pagas = juntarContas(gastos.filter((g) => diasDeAtraso(g) > 0 && g.vencimento >= ini && g.vencimento <= fim)).map((c) => ({ ...c, dias: diasDeAtraso(c) }));
  return { abertas, totalAberto: soma(abertas), pagas, totalPago: soma(pagas), media: pagas.length ? Math.round(pagas.reduce((s, c) => s + c.dias, 0) / pagas.length) : 0 };
}
export function prazo(data, hoje) {
  const n = diasAte(data, hoje), dias = `${Math.abs(n)} ${Math.abs(n) === 1 ? 'dia' : 'dias'}`;
  return n < 0 ? `Venceu há ${dias}` : n === 0 ? 'Vence hoje' : n === 1 ? 'Vence amanhã' : `Vence em ${dias}`;
}

// Dívidas em aberto por pessoa. A conta ligada a uma dívida não soma de novo, e a dívida é dada como paga junto com ela.
// O acordo aceito põe o valor novo no lugar do antigo, que fica em valor_original. As outras dívidas que ele cobre (n.cobre) ficam com valor 0, para contar uma vez.
export function resumoDividas(dividas, gastos, hoje, negociacoes = []) {
  const acordos = new Map(negociacoes.filter((n) => n.situacao === 'aceita').map((n) => [n.divida_id, n])), cobertas = new Map([...acordos.values()].flatMap((n) => (n.cobre || []).map((id) => [id, n])));
  const soma = (ls) => Math.round(ls.reduce((s, l) => s + Number(l.valor ?? l.total), 0) * 100) / 100, porId = new Map(gastos.map((g) => [g.id, g]));
  const paga = (d) => { const g = porId.get(d.gasto_id); return d.situacao === 'paga' || Boolean(g && !g.a_pagar); }, quitadas = new Set(dividas.filter(paga).map((d) => d.id));
  const todas = dividas.map((x) => { const c = !acordos.has(x.id) && cobertas.get(x.id); if (c && x.situacao !== 'paga') { const p = quitadas.has(c.divida_id) || paga(x); return { ...x, valor: p ? x.valor : 0, valor_original: x.valor, incluida: c, situacao: p ? 'paga' : 'acordo' }; }
    const n = acordos.get(x.id), d = n ? { ...x, valor: n.valor, valor_original: x.valor, acordo: n, situacao: x.situacao === 'aberta' ? 'acordo' : x.situacao } : x; const g = porId.get(d.gasto_id), quitou = g && !g.a_pagar && d.situacao !== 'paga'; return quitou ? { ...d, situacao: 'paga', paga_em: g.data } : d; });
  const abertas = todas.filter((d) => d.situacao !== 'paga'), contam = abertas.filter((d) => d.somar !== false), ligadas = new Set(dividas.map((d) => d.gasto_id).filter(Boolean));
  const contas = atrasos(gastos.filter((g) => !ligadas.has(g.id)), hoje).abertas, pessoas = new Map();
  for (const d of [...abertas].sort((a, b) => b.valor - a.valor)) pessoas.set(d.pessoa, [...(pessoas.get(d.pessoa) || []), d]);
  const tipo = (t) => { const ls = abertas.filter((d) => d.tipo === t); return { n: ls.length, total: soma(ls) }; };
  return { total: soma([...contam, ...contas]), contas, totalContas: soma(contas), protestos: tipo('protesto'), negativacoes: tipo('negativacao'), fora: soma(abertas.filter((d) => d.somar === false)),
    pessoas: [...pessoas].map(([pessoa, lista]) => ({ pessoa, lista, total: soma(lista.filter((d) => d.somar !== false)) })).sort((a, b) => a.pessoa.localeCompare(b.pessoa, 'pt-BR')),
    pagas: todas.filter((d) => d.situacao === 'paga').sort((a, b) => (b.paga_em || '').localeCompare(a.paga_em || '')) };
}
// Três meses depois do vencimento ou, sem ele, do registro. Dívida com pessoa não tem canal de negociação.
export function podeNegociar(d, hoje) {
  const desde = d.vencimento || d.registrado_em; if (!desde || d.credor_empresa === false || !['aberta', 'acordo'].includes(d.situacao)) return false;
  const [a, m, dia] = desde.split('-').map(Number), t = a * 12 + m - 1 + 3, ano = Math.floor(t / 12), mes = (t % 12) + 1, ultimo = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  return hoje > `${ano}-${String(mes).padStart(2, '0')}-${String(Math.min(dia, ultimo)).padStart(2, '0')}`;
}
export const canalDe = (canais, credor) => (credor ? canais.find((c) => semAcento(c.credor.trim()) === semAcento(credor.trim())) || null : null);
