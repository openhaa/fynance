// Leitura da API do Pluggy, só consulta. Testada em tests/bancos.test.mjs com respostas inventadas.
const API = 'https://api.pluggy.ai';

// O erro que chega à tela nunca leva a resposta do Pluggy nem as chaves.
export class ErroPluggy extends Error {}
async function pedir(url, opcoes, buscar) {
  let r; try { r = await buscar(url, { ...opcoes, signal: AbortSignal.timeout(25_000) }); } catch { throw new ErroPluggy('O Pluggy não respondeu. Tente de novo mais tarde.'); }
  if (r.ok) return r.json();
  await r.body?.cancel?.();
  if (r.status === 429) throw new ErroPluggy('O Pluggy pediu uma pausa. Tente de novo em alguns minutos.');
  if (url.endsWith('/auth')) throw new ErroPluggy('O Pluggy recusou as chaves. Gere novas no Pluggy Passport e troque os segredos no Supabase.');
  if ([401, 403, 404].includes(r.status)) throw new ErroPluggy('O Pluggy não liberou esta conexão. Confira se ela está marcada em Acesso via API.');
  throw new ErroPluggy(`O Pluggy respondeu com erro ${r.status}. Tente de novo mais tarde.`);
}
export async function entrar(clientId, clientSecret, buscar = fetch) {
  const r = await pedir(`${API}/auth`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ clientId, clientSecret }) }, buscar);
  if (!r.apiKey) throw new ErroPluggy('O Pluggy recusou as chaves.');
  return r.apiKey;
}

// A data vem em UTC. Meia-noite em ponto é só o dia, sem hora; o resto passa para o horário de São Paulo.
export const dia = (iso) => (/T00:00:00(\.0+)?Z$/.test(iso) || iso.length === 10 ? iso.slice(0, 10) : new Date(Date.parse(iso) - 3 * 3600_000).toISOString().slice(0, 10));

const CAMPOS = (t) => ({ id: t.id, data: dia(t.date), descricao: String(t.description || t.descriptionRaw || 'Sem descrição').slice(0, 300), valor: Number(t.amountInAccountCurrency ?? t.amount), moeda: t.amountInAccountCurrency == null ? t.currencyCode : 'BRL', tipo: t.type, pendente: t.status === 'PENDING', propria: /^same person transfer/i.test(t.category || ''),
  parcela: t.creditCardMetadata?.installmentNumber || null, parcelas: t.creditCardMetadata?.totalInstallments || null });

// Estado da conexão. Se o Pluggy não disser, a coleta segue sem ele.
export async function lerSituacao(chave, item, buscar = fetch) {
  try {
    const i = await pedir(`${API}/items/${encodeURIComponent(item)}`, { headers: { 'X-API-KEY': chave } }, buscar);
    return i.status ? { estado: String(i.status).slice(0, 40), atualizado_em: i.lastUpdatedAt || null, consentimento_ate: i.consentExpiresAt || null } : null;
  } catch { return null; }
}
// Vencimento e total das faturas fechadas. Nem todo banco informa.
async function lerFaturas(ir, conta) {
  try { return ((await ir(`/bills?accountId=${encodeURIComponent(conta)}`)).results || []).filter((f) => f.dueDate && f.totalAmount != null && (!f.totalAmountCurrencyCode || f.totalAmountCurrencyCode === 'BRL')).map((f) => ({ vence: dia(f.dueDate), total: Number(f.totalAmount) })).sort((a, b) => b.vence.localeCompare(a.vence)).slice(0, 12); } catch { return []; }
}

// Uma conexão: contas, saldo, limite e lançamentos desde a data pedida.
export async function lerBanco(chave, item, desde, buscar = fetch) {
  const ir = (caminho) => pedir(`${API}${caminho}`, { headers: { 'X-API-KEY': chave } }, buscar);
  const contas = (await ir(`/accounts?itemId=${encodeURIComponent(item)}`)).results || [], saida = [];
  if (!contas.length) throw new ErroPluggy('O banco não compartilhou nenhuma conta.');
  for (const c of contas) {
    const origem = c.type === 'CREDIT' ? 'fatura' : 'extrato', transacoes = [];
    let proxima = `?accountId=${encodeURIComponent(c.id)}&dateFrom=${desde[origem]}`;
    for (let n = 0; proxima; n++) {
      if (n >= 40) throw new ErroPluggy('Lançamentos demais para uma coleta.');
      const p = await ir(`/v2/transactions${proxima}`); transacoes.push(...p.results.map(CAMPOS)); proxima = p.next;
    }
    saida.push({ origem, faturas: origem === 'fatura' ? await lerFaturas(ir, c.id) : [], saldo: c.balance ?? null, limite_livre: c.creditData?.availableCreditLimit ?? null, transacoes });
  }
  return saida;
}
