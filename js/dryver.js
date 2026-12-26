// Coleta do Dryver: lê com o login da própria pessoa e traduz para gastos e ganhos do Fynance.
// O navegador busca direto no banco do Dryver, que só responde a quem é membro de lá.
import { semAcento } from './regras.js';
import { comLigadas, limparTags } from './tags.js';

const cfg = globalThis.window?.CONFIG_SITE?.dryver;
const CHAVE = 'fynance-dryver';
let cliente;
const sb = () => (cliente ||= window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'fynance-dryver-sessao' } }));

function traduz(e) {
  const m = String(e?.message || e);
  if (/Invalid login/i.test(m)) return new Error('E-mail ou senha do Dryver incorretos.');
  if (/rate limit/i.test(m)) return new Error('Muitas tentativas no Dryver. Aguarde alguns minutos.');
  if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return new Error('Não consegui falar com o Dryver. Confira a internet e tente de novo.');
  return new Error(`Dryver: ${m}`);
}
async function ok(p) { const { data, error } = await p; if (error) throw traduz(error); return data; }

// A ligação vale para um controle só: trocar de controle não leva os dados junto.
export const ligadoA = (controle) => localStorage.getItem(CHAVE) === controle;
export async function conectar(controle, email, password) {
  await ok(sb().auth.signInWithPassword({ email, password }));
  localStorage.setItem(CHAVE, controle);
}
// Sai só neste aparelho: o Dryver continua aberto nos outros.
export async function desconectar() {
  if (!localStorage.getItem(CHAVE)) return;
  localStorage.removeItem(CHAVE);
  await sb().auth.signOut({ scope: 'local' }).catch(() => {});
}

async function tudo(tabela, filtro = {}) {
  const linhas = [];
  for (let n = 0; ; n += 1000) {
    let q = sb().from(tabela).select('*');
    for (const [k, v] of Object.entries(filtro)) q = q.eq(k, v);
    const parte = await ok(q.order('id').range(n, n + 999));
    linhas.push(...parte);
    if (parte.length < 1000) return linhas;
  }
}
export async function buscar() {
  if (!(await ok(sb().auth.getSession())).session) { await desconectar(); throw new Error('Sua entrada no Dryver venceu. Entre de novo.'); }
  const [painel, tagsCorrida, corridas, abastecimentos, despesas] = await Promise.all([tudo('painel_dados', { colecao: 'arquivo' }), tudo('painel_dados', { colecao: 'tags_corrida' }), tudo('corridas'), tudo('abastecimentos'), tudo('despesas')]);
  const r = traduzir({ painel, tagsCorrida, corridas, abastecimentos, despesas });
  if (!r.gastos.length && !r.ganhos.length) throw new Error('O Dryver não devolveu nada. Confira se este usuário tem acesso aos dados de lá.');
  return r;
}

const centavos = (n) => Math.round((Number(n) || 0) * 100) / 100;
const texto = (t) => String(t ?? '').trim();
const COMBUSTIVEL = { etanol: 'Etanol Comum', 'gasolina comum': 'Gasolina Comum', 'gasolina aditivada': 'Gasolina Aditivada', 'elétrico': 'Recarga Elétrica' };
const MANUTENCAO = ['Troca de óleo', 'Manutenção', 'Pneus', 'Freios', 'Revisão', 'Peças', 'Alinhamento e balanceamento'];

// Junta o arquivo do painel com o que foi lançado no site, com as mesmas regras do painel do Dryver para não repetir.
export function traduzir({ painel = [], tagsCorrida = [], corridas = [], abastecimentos = [], despesas = [] }) {
  const arquivo = (nome) => painel.filter((r) => r.id.split('#')[0] === nome).sort((a, b) => a.id.split('#')[1] - b.id.split('#')[1]).flatMap((r) => r.dados?.rows || []);
  const gastos = [], ganhos = [];
  // As tags do Dryver vêm depois da principal do Fynance. Sem a coluna lá, vai null e o banco não mexe nas tags daqui.
  const comTags = [...corridas, ...abastecimentos, ...despesas].some((l) => Array.isArray(l.tags));
  const juntar = (l, tags) => ({ ...l, tags: comTags && Array.isArray(tags) ? limparTags([...comLigadas([l.categoria, l.subcategoria]), ...tags]) : null });
  const gasto = (l, tags) => gastos.push(juntar({ quantidade: 1, medida: 'UN', desconto_total: 0, tipo_custo: 'Variável', ...l }, tags));

  // Corridas: o valor é o que ficou para o motorista. A 99 pode estar nos dois lugares.
  const arq = arquivo('corridas_arquivo'), ja99 = new Set(arq.filter((c) => c.app === '99').map((c) => `${c.data}|${c.inicio}`));
  const manuais = corridas.filter((c) => c.data && !(c.app === '99' && ja99.has(`${c.data}|${texto(c.inicio).slice(0, 5)}`)))
    .map((c) => ({ ...c, id: `m_${c.id}`, recebido: (Number(c.valor) || 0) + (Number(c.gorjeta) || 0) }));
  // As da coleta têm as tags à parte. Madrugada sai da hora de início, como no painel do Dryver.
  const marcadas = new Map(tagsCorrida.map((t) => [t.id, t.dados?.tags || []]));
  const daCorrida = (c) => [...(c.tags || marcadas.get(c.id) || []).filter((t) => semAcento(t) !== 'madrugada'), ...(/^0[0-5]:/.test(texto(c.inicio)) ? ['Madrugada'] : [])];
  const todas = [...arq, ...manuais], varios = new Set(todas.map((c) => c.motorista).filter(Boolean)).size > 1;
  for (const c of todas) {
    const valor = centavos(c.recebido); if (!valor) continue;
    const app = c.app === 'LalaMove' ? 'Lalamove' : texto(c.app) || 'Particular', particular = app === 'Particular';
    const km = Number(c.km) > 0 && `${Number(c.km).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} km`;
    const partes = [particular ? 'Corrida particular' : texto(c.tipo) || 'Corrida', km, varios && c.motorista].filter(Boolean).join(', ');
    // Pago na mão do motorista: o banco usa o valor do passageiro para achar o Pix no extrato e não contar em dobro.
    const pago = /dinheiro/i.test(c.pagamento) ? 'dinheiro' : /pix/i.test(c.pagamento) ? 'pix' : null;
    ganhos.push(juntar({ id_externo: `corrida:${c.id}`, data: c.data, local: particular ? texto(c.cliente) || app : app, descricao: partes + (pago ? ` (${pago})` : ''), categoria: 'Corridas', tipo_ganho: 'Variável', valor,
      valor_pago: pago ? centavos(c.pago_usuario) || valor : null }, daCorrida(c)));
  }

  const abastecer = (id, a, litros) => {
    const valor = centavos(a.valor), desconto = centavos(a.desconto), q = Number(litros) > 0 ? Number(litros) : 1; if (!valor) return;
    gasto({ id_externo: `abastecimento:${id}`, data: a.data, local: texto(a.posto) || 'Posto não informado', descricao: COMBUSTIVEL[texto(a.combustivel).toLowerCase()] || texto(a.combustivel) || 'Combustível',
      quantidade: q, medida: Number(litros) > 0 ? (/el[eé]trico/i.test(a.combustivel) ? 'kWh' : 'L') : 'UN', valor_unitario: Number(((valor + desconto) / q).toFixed(6)), desconto_total: desconto, categoria: 'Transporte', subcategoria: 'Combustível', pagamento: texto(a.pagamento) || null }, a.tags);
  };
  const abArq = arquivo('abastecimentos'), odometros = new Set(abArq.map((a) => a.odometro).filter(Boolean));
  // O arquivo do Drivvo não traz a forma de pagamento: vale a que foi escolhida no site para o mesmo abastecimento.
  const doSite = new Map(abastecimentos.filter((a) => a.odometro && a.tags).map((a) => [a.odometro, a.tags]));
  const pagamentos = new Map(abastecimentos.filter((a) => a.odometro && a.pagamento).map((a) => [a.odometro, a.pagamento]));
  for (const a of abArq) abastecer(a.id, { ...a, pagamento: a.pagamento || pagamentos.get(a.odometro), tags: doSite.get(a.odometro) || [] }, a.litros);
  for (const a of abastecimentos) if (!(abArq.length && a.fonte === 'drivvo') && !(a.odometro && odometros.has(a.odometro))) abastecer(a.id, a, a.litros);
  // O diário guarda os abastecimentos dos carros de antes do Drivvo.
  for (const d of arquivo('diario_carro')) if (d.fonte !== 'Drivvo') abastecer(`diario-${d.data}-${d.carro}`, { ...d, valor: d.gasto_combustivel }, d.litros);

  const dArq = arquivo('drivvo_despesas'), chave = (d) => `${d.data}|${centavos(d.valor).toFixed(2)}`, jaD = new Set(dArq.map(chave));
  const tagsSite = new Map(despesas.map((d) => [chave(d), d.tags]));
  for (const d of [...dArq.map((x) => ({ ...x, tags: tagsSite.get(chave(x)) })), ...despesas.filter((x) => !(dArq.length && x.fonte === 'drivvo') && !jaD.has(chave(x)))]) {
    const valor = centavos(d.valor), tipo = texto(d.categoria || d.tipo) || 'Outros'; if (!valor) continue;
    // No Drivvo a oficina vem no fim da descrição, depois da última vírgula.
    const corte = d.fonte === 'Drivvo' ? texto(d.descricao).lastIndexOf(', ') : -1, desc = texto(d.descricao) || tipo;
    const [, comida] = tipo.match(/^Alimentação(?::\s*(.+))?$/) || [], alimento = /^Alimentação/.test(tipo);
    gasto({ id_externo: `despesa:${d.id}`, data: d.data, local: texto(d.local) || (corte > 0 ? desc.slice(corte + 2) : 'Local não informado'), descricao: corte > 0 ? desc.slice(0, corte) : desc, valor_unitario: valor,
      categoria: alimento ? (comida === 'Bebida' ? 'Bebida' : 'Alimentação') : 'Transporte', subcategoria: alimento ? 'Durante o trabalho' : MANUTENCAO.includes(tipo) ? 'Manutenção' : tipo }, d.tags);
  }

  // Pedágios da NuTag. O estorno anula a passagem de mesmo valor mais próxima antes dele.
  const tag = arquivo('pedagios').map((p) => ({ id: p.id, data: p.data, valor: centavos(p.valor) })).sort((a, b) => a.data.localeCompare(b.data));
  for (const e of tag.filter((p) => p.valor < 0)) { const alvo = tag.filter((p) => p.valor === -e.valor && p.data <= e.data).pop(); if (alvo) alvo.valor = 0; }
  const pagos = tag.filter((p) => p.valor > 0), noDia = {};
  for (const p of pagos) noDia[p.data] = (noDia[p.data] || 0) + p.valor;
  // Pedágio anotado na corrida só entra se a fatura ainda não trouxe esse valor no dia.
  for (const c of corridas) {
    const valor = centavos(c.pedagio); if (!(valor > 0)) continue;
    if ((noDia[c.data] || 0) >= valor - 0.01) noDia[c.data] -= valor; else pagos.push({ id: `corrida-${c.id}`, data: c.data, valor });
  }
  for (const p of pagos) gasto({ id_externo: `pedagio:${p.id}`, data: p.data, local: p.id.startsWith('corrida-') ? 'Pedágio' : 'Pedágio e estacionamento (NuTag)', descricao: 'Pedágio', valor_unitario: p.valor, categoria: 'Transporte', subcategoria: 'Pedágio' });
  return { gastos, ganhos };
}
