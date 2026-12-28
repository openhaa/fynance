// Traduz o que a função coletar-bancos devolve para as transações do Fynance. Regras puras, testadas em tests/bancos.test.mjs.
import { classificar, semAcento } from './regras.js';

export const ESPERA_HORAS = 12;
export const precisaColetar = (ligacoes, agora = Date.now()) => ligacoes.some((l) => l.ativa && (!l.tentado_em || agora - Date.parse(l.tentado_em) > ESPERA_HORAS * 3600_000));

// O que dizer sobre a conexão com o banco. Nulo quando está tudo certo.
const DIA = 86400_000, ONDE = 'Abra o Pluggy Passport, entre na conexão deste banco e autorize de novo.';
export function situacaoDoBanco(l, agora = Date.now()) {
  const b = l.instituicao, diz = (nivel, tipo, titulo, texto) => ({ nivel, tipo, titulo, texto }), ate = l.consentimento_ate && Date.parse(l.consentimento_ate);
  if (['LOGIN_ERROR', 'WAITING_USER_INPUT'].includes(l.situacao) || /não liberou esta conexão/.test(l.erro || '')) return diz('ruim', 'reconectar', `Reconecte o ${b}`, `O banco pediu a sua autorização de novo, e os lançamentos novos pararam de chegar. ${ONDE}`);
  if (ate && ate <= agora) return diz('ruim', 'vencida', `A autorização do ${b} venceu`, ONDE);
  if (l.erro) return diz('atencao', 'erro', `Não consegui ler o ${b}`, l.erro);
  const parado = l.atualizado_em ? Math.floor((agora - Date.parse(l.atualizado_em)) / DIA) : 0;
  if (parado >= 3) return diz('ruim', 'parado', `${b} sem dados novos há ${parado} dias`, `A conexão pode ter caído. ${ONDE}`);
  if (l.situacao === 'OUTDATED') return diz('atencao', 'atrasado', `${b} não atualizou`, 'O banco falhou na última atualização. Costuma voltar sozinho em um dia.');
  if (ate && ate - agora <= 7 * DIA) return diz('atencao', 'vencendo', `A autorização do ${b} vence em breve`, `Vale até ${new Date(ate).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })}. Renove no Pluggy Passport para não parar.`);
  return null;
}

const PROPRIA = 'Entre contas próprias';
const centavos = (n) => Math.round(Math.abs(n) * 100) / 100;
function traduzirUma(origem, t, titular) {
  // O nome de quem mandou ou recebeu vem depois de uma barra. A parcela fica no fim, como na fatura do banco.
  let descricao = t.descricao.replace(/\s*\|\s*/g, ' - ').replace(/\s+/g, ' ').trim();
  const m = descricao.match(/^(.*?)(?: - Parcela)?\s+(\d{1,3}\/\d{1,3})$/i), parcela = t.parcelas > 1 && t.parcela ? `${t.parcela}/${t.parcelas}` : m?.[2];
  if (parcela) descricao = `${m ? m[1] : descricao} - Parcela ${parcela}`;
  // No cartão, compra é positiva e pagamento é negativo. Na conta, vale o tipo.
  const sai = origem === 'fatura' ? t.valor > 0 : t.tipo ? t.tipo === 'DEBIT' : t.valor < 0, d = semAcento(descricao);
  const [tipo, motivo] = origem === 'fatura' && !sai ? ['ignorar', 'Pagamento ou estorno'] : /cashback/.test(d) && !sai ? ['ganho', null]
    : /^ganhos uber\b/.test(d) && !sai ? ['ignorar', 'Repasse da Uber, corridas já contadas'] : /^pgto fat\b/.test(d) ? ['ignorar', 'Pagamento de fatura'] : t.propria && origem === 'extrato' ? ['ignorar', PROPRIA] : classificar(descricao, sai ? -1 : 1, titular);
  return { id_externo: `pluggy|${t.id}`, data: t.data, descricao, valor: centavos(t.valor), tipo, motivo };
}
export function traduzirBanco({ desde, contas }, { titular = '' } = {}, hoje) {
  const origens = [];
  for (const origem of ['extrato', 'fatura']) {
    const daqui = contas.filter((c) => c.origem === origem); if (!daqui.length) continue;
    // Parcelas futuras, pagamentos agendados e cobranças pendentes na conta ainda não aconteceram. No cartão, a fatura aberta inteira é pendente. Moeda sem conversão também espera.
    const linhas = daqui.flatMap((c) => c.transacoes).filter((t) => t.data <= hoje && t.valor && t.moeda === 'BRL' && !(origem === 'extrato' && t.pendente)).map((t) => traduzirUma(origem, t, titular));
    // Estorno ou IOF devolvido anula a cobrança original de mesmo valor.
    if (origem === 'fatura') for (const e of linhas.filter((x) => x.motivo === 'Pagamento ou estorno' && !/^pagamento/.test(semAcento(x.descricao)))) {
      const nome = semAcento(e.descricao).replace(/^(iof de volta de|estorno( de)?|credito de)\s*/, '').replace(/"/g, ''), iof = /^iof/.test(semAcento(e.descricao));
      const alvo = linhas.find((x) => x.tipo === 'gasto' && x.valor === e.valor && x.data <= e.data && (iof ? /^iof/.test(semAcento(x.descricao)) : nome.length > 3 && semAcento(x.descricao).replace(/"/g, '').includes(nome)));
      if (alvo) { alvo.tipo = 'ignorar'; alvo.motivo = 'Compra estornada'; }
    }
    origens.push({ origem, de: desde[origem], linhas });
  }
  const soma = (origem, campo) => { const v = contas.filter((c) => c.origem === origem && c[campo] != null).map((c) => Number(c[campo])); return v.length ? Math.round(v.reduce((s, n) => s + n, 0) * 100) / 100 : null; };
  return { saldo: soma('extrato', 'saldo'), limite_livre: soma('fatura', 'limite_livre'), faturas: contas.flatMap((c) => c.faturas || []), origens };
}
// Alguns bancos não dizem para quem foi o Pix. Se o mesmo valor entrou em outra conta da pessoa em até 3 dias, é transferência própria.
export function casarTransferencias(bancos) {
  const linhas = bancos.flatMap((b, i) => b.origens.filter((o) => o.origem === 'extrato').flatMap((o) => o.linhas.map((l) => ({ l, i })))), usadas = new Set();
  for (const { l, i } of linhas.filter((x) => x.l.tipo === 'gasto' && /^(debito )?(envio (de )?pix|pix enviado)$/.test(semAcento(x.l.descricao)))) {
    const par = linhas.find((x) => x.i !== i && !usadas.has(x.l) && x.l.motivo === PROPRIA && /receb/.test(semAcento(x.l.descricao)) && x.l.valor === l.valor && Math.abs(Date.parse(x.l.data) - Date.parse(l.data)) <= 3 * 86400_000);
    if (par) { usadas.add(par.l); l.tipo = 'ignorar'; l.motivo = PROPRIA; }
  }
  return bancos;
}
