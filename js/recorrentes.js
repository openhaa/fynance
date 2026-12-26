// Descobre assinaturas, contas e rendas que se repetem. Regras puras, testadas em tests/painel.test.mjs.
import { semAcento } from './regras.js';
import { ehConta } from './metricas.js';
import { temTag } from './tags.js';
import { lugar, mediana, somar } from './painel.js';

const dias = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
const maisMeses = (data, n) => { const [a, m, d] = data.split('-').map(Number), fim = new Date(Date.UTC(a, m - 1 + n + 1, 0)).getUTCDate(); return new Date(Date.UTC(a, m - 1 + n, Math.min(d, fim))).toISOString().slice(0, 10); };
// "Paypal *Microsoft", "EBW*Spotify" e "Dl*Google Youtube" são da empresa que vem depois do asterisco.
const base = (n) => semAcento(n).replace(/^(paypal|ebw|ebn|dl|mp|pag|pg|iz|ec|htm|asa|mercadopago|pagseguro)\s*\*\s*/, '').replace(/\.com(\.br)?\b|\bbr\b|\bbrasil\b/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
// A mesma empresa aparece com nomes diferentes de um mês para o outro.
const IGUAIS = [[/netflix/, 'netflix'], [/youtube ?mem/, 'youtube membros'], [/youtube ?prem/, 'youtube premium'], [/spotify/, 'spotify'], [/serasa/, 'serasa'], [/wellhub|gympass/, 'wellhub'], [/disney/, 'disney'], [/\bcpfl/, 'cpfl'], [/^claro( |$)(?!shop)/, 'claro']];
const chaveDe = (nome) => { const b = base(nome); return IGUAIS.find(([re]) => re.test(b))?.[1] || b; };
const CONTAS = /\b(cpfl|enel|energisa|equatorial|cemig|copel|neoenergia|sabesp|saneamento|sanepar|copasa|comgas|claro|vivo|telefonica|tim|net servicos|condominio|imobiliaria|internet|telecom)\b/;
const semMes = (d) => semAcento(d).replace(/\b(janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro|jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)\b|[\d/.-]+/g, ' ').replace(/\s+/g, ' ').trim();
const MESES = /[\s:,-]*\b(janeiro|fevereiro|março|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro|\d{2}\/\d{4})\b/gi;
const parcelada = (m) => m.parcela || /\bparcela\b|\d+\/\d+\s*$/i.test(`${m.descricao || ''}`) || (!m.detalhado && /parcela \d+/i.test(m.local));

// Onde a pessoa vê e cancela cada assinatura. Páginas oficiais.
const GERENCIAR = [[/spotify/, 'https://www.spotify.com/br-pt/account/'], [/netflix/, 'https://www.netflix.com/account'], [/youtube/, 'https://www.youtube.com/paid_memberships'], [/^google/, 'https://play.google.com/store/account/subscriptions'], [/^apple/, 'https://apps.apple.com/account/subscriptions'], [/microsoft|xbox/, 'https://account.microsoft.com/services'], [/^amazon|prime/, 'https://www.amazon.com.br/yourmembershipsandsubscriptions'], [/disney/, 'https://www.disneyplus.com/account'], [/anthropic|claude/, 'https://claude.ai/settings/billing'], [/openai|chatgpt/, 'https://chatgpt.com/']];

// Itens da mesma nota são uma cobrança só.
function juntarNota(ls) {
  const r = new Map();
  for (const l of ls) { const k = l.detalhado ? `${l.data}|${semAcento(l.local)}` : l.id, a = r.get(k); if (a) a.valor = somar([a.valor, l.valor]); else r.set(k, { ...l }); }
  return [...r.values()];
}
function serie(ls, hoje, folga) {
  const feitas = ls.filter((l) => l.data <= hoje && !l.a_pagar).sort((a, b) => a.data.localeCompare(b.data));
  // Cobranças a menos de 20 dias da primeira são da mesma vez: Netflix pode cair em 1º e em 30 de março.
  const grupos = []; for (const l of juntarNota(feitas)) { const g = grupos.at(-1); if (g && dias(g[0].data, l.data) < 20) g.push(l); else grupos.push([l]); }
  const vezes = grupos.map((g) => ({ data: g[0].data, valor: g[0].valor, soma: somar(g.map((x) => x.valor)), n: g.length }));
  if (vezes.length < 2) return null;
  const gaps = vezes.slice(1).map((v, i) => dias(vezes[i].data, v.data)), rec = gaps.slice(-12), ultima = vezes.at(-1);
  const anual = rec.every((g) => g >= 340 && g <= 390), regular = rec.filter((g) => (g >= 20 && g <= 45) || (g >= 50 && g <= 72)).length / rec.length;
  if (anual) return dias(ultima.data, hoje) <= 390 ? { ritmo: 'ano', vezes, feitas } : null;
  if (vezes.length < 3 || regular < 0.7 || vezes.reduce((s, v) => s + v.n, 0) / vezes.length > folga || dias(ultima.data, hoje) > 65) return null;
  return { ritmo: 'mes', vezes, feitas };
}
const perto = (a, b, t) => Math.abs(a - b) <= Math.max(a, b) * t;

export function recorrentes(movs, hoje, nomes = {}, natureza = 'gasto') {
  const desde = `${Number(hoje.slice(0, 4)) - 3}${hoje.slice(4)}`, grupos = new Map();
  for (const m of movs) {
    if (m.natureza !== natureza || m.data < desde || m.conferir || !(Number(m.valor) > 0) || parcelada(m)) continue;
    const nome = lugar(m, nomes), k = chaveDe(nome); if (!k) continue;
    const g = grupos.get(k) || { nome, linhas: [] }; g.linhas.push({ ...m, valor: Number(m.valor) }); if (m.detalhado) g.nome = m.local; grupos.set(k, g);
  }
  const saida = [];
  const junta = (chave, nome, linhas, rotulo) => {
    const conhecida = natureza === 'gasto' && CONTAS.test(chave), s = serie(linhas, hoje, conhecida ? 2.2 : 1.5); if (!s) return false;
    const recentes = s.vezes.slice(-6), valores = recentes.map((v) => (conhecida ? v.soma : v.valor)), meio = mediana(valores), estavel = valores.filter((v) => perto(v, meio, 0.1)).length / valores.length >= 0.6;
    const cat = linhas.findLast((l) => l.categoria && l.categoria !== 'Sem detalhe')?.categoria || null, conta = conhecida || linhas.some((l) => (l.detalhado || l.regra) && ehConta(l) && !temTag(l, 'Assinaturas'));
    const diasMes = recentes.map((v) => Number(v.data.slice(8))), regrado = Math.max(...diasMes) - Math.min(...diasMes) <= 8;
    if (natureza === 'gasto' && s.ritmo === 'mes' && !conta && !cat && s.vezes.length < 4) return false;
    // Valor que muda só conta quando é conta conhecida ou chega sempre nos mesmos dias. Compra de mercado não entra.
    if (!estavel && natureza === 'gasto' && !conta && !(s.vezes.length >= 4 && regrado && !linhas.some((l) => l.detalhado))) return false;
    if (estavel && natureza === 'gasto' && !conta && s.ritmo === 'mes' && !linhas.some((l) => temTag(l, 'Assinaturas')) && linhas.some((l) => l.detalhado) && !regrado) return false;
    const ultima = s.vezes.at(-1), quanto = (v) => (conhecida ? v.soma : v.valor), futuro = linhas.filter((l) => l.data > hoje || l.a_pagar).sort((a, b) => a.data.localeCompare(b.data))[0];
    let proxima = futuro?.data || ultima.data; if (!futuro) for (let i = 1; proxima <= ultima.data; i++) proxima = maisMeses(ultima.data, s.ritmo === 'ano' ? 12 * i : i);
    const valor = estavel ? quanto(ultima) : somar(s.vezes.slice(-3).map((v) => v.soma)) / Math.min(3, s.vezes.length), antes = quanto(s.vezes.at(-2));
    // Repetição de verdade: mesmo valor, em até 5 dias, só no que veio do banco.
    const banco = conhecida ? [] : s.feitas.filter((l) => !l.detalhado && dias(l.data, hoje) <= 60), dobrada = banco.find((l, i) => banco.slice(i + 1).some((o) => o.valor === l.valor && dias(l.data, o.data) <= 5));
    saida.push({ chave: `${natureza}|${chave}`, nome: rotulo ? `${nome}: ${rotulo.replace(MESES, '').replace(/[\s:,-]+$/, '')}` : nome, categoria: cat, tipo: natureza === 'ganho' ? 'renda' : conta || !estavel ? 'conta' : 'assinatura', ritmo: s.ritmo, valor: Math.round(valor * 100) / 100, estavel, porMes: Math.round((s.ritmo === 'ano' ? valor / 12 : valor) * 100) / 100,
      ultima: ultima.data, proxima, sumiu: s.ritmo === 'mes' && dias(ultima.data, hoje) > 45, vezes: s.vezes.length, subiu: estavel && quanto(ultima) > antes * 1.03 && quanto(ultima) - antes >= 0.5 ? antes : null, dobrada: dobrada ? dobrada.valor : null, link: GERENCIAR.find(([re]) => re.test(chave))?.[1] || null, serie: s.vezes.slice(-12).map((v) => ({ data: v.data, valor: quanto(v) })) });
    return true;
  };
  for (const [k, g] of grupos) {
    if (junta(k, g.nome, g.linhas)) continue;
    // Mesmo lugar com cobranças diferentes: separa pelo nome do item ou, no banco, pelo valor.
    const partes = new Map(); for (const l of g.linhas) { const p = l.detalhado ? semMes(l.descricao) : String(l.valor); partes.has(p) ? partes.get(p).push(l) : partes.set(p, [l]); }
    if (partes.size > 1 && partes.size <= 200) for (const [p, ls] of partes) if (ls.length >= 3) { const l = ls.at(-1); junta(`${k}|${p}`, g.nome, ls, l.detalhado ? l.descricao : null); }
  }
  return saida.sort((a, b) => b.porMes - a.porMes);
}
