// Traduz o que a função coletar-bancos devolve para as transações do Fynance. Regras puras, testadas em tests/bancos.test.mjs.
import { classificar, semAcento } from './regras.js';

export const ESPERA_HORAS = 12;
export const precisaColetar = (ligacoes, agora = Date.now()) => ligacoes.some((l) => l.ativa && (!l.tentado_em || agora - Date.parse(l.tentado_em) > ESPERA_HORAS * 3600_000));

const centavos = (n) => Math.round(Math.abs(n) * 100) / 100;
function traduzirUma(origem, t, titular) {
  // O nome de quem mandou ou recebeu vem depois de uma barra. A parcela fica no fim, como na fatura do banco.
  let descricao = t.descricao.replace(/\s*\|\s*/g, ' - ').replace(/\s+/g, ' ').trim();
  const m = descricao.match(/^(.*?)(?: - Parcela)?\s+(\d{1,3}\/\d{1,3})$/i), parcela = t.parcelas > 1 && t.parcela ? `${t.parcela}/${t.parcelas}` : m?.[2];
  if (parcela) descricao = `${m ? m[1] : descricao} - Parcela ${parcela}`;
  // No cartão, compra é positiva e pagamento é negativo. Na conta, vale o tipo.
  const sai = origem === 'fatura' ? t.valor > 0 : t.tipo ? t.tipo === 'DEBIT' : t.valor < 0, d = semAcento(descricao);
  const [tipo, motivo] = origem === 'fatura' && !sai ? ['ignorar', 'Pagamento ou estorno'] : /cashback/.test(d) && !sai ? ['ganho', null] : classificar(descricao, sai ? -1 : 1, titular);
  return { id_externo: `pluggy|${t.id}`, data: t.data, descricao, valor: centavos(t.valor), tipo, motivo };
}
export function traduzirBanco({ desde, contas }, { titular = '' } = {}, hoje) {
  const origens = [];
  for (const origem of ['extrato', 'fatura']) {
    const daqui = contas.filter((c) => c.origem === origem); if (!daqui.length) continue;
    // Parcelas futuras e pagamentos agendados ainda não aconteceram. Moeda sem conversão também espera.
    const linhas = daqui.flatMap((c) => c.transacoes).filter((t) => t.data <= hoje && t.valor && t.moeda === 'BRL').map((t) => traduzirUma(origem, t, titular));
    // Estorno ou IOF devolvido anula a cobrança original de mesmo valor.
    if (origem === 'fatura') for (const e of linhas.filter((x) => x.motivo === 'Pagamento ou estorno' && !/^pagamento/.test(semAcento(x.descricao)))) {
      const nome = semAcento(e.descricao).replace(/^(iof de volta de|estorno( de)?|credito de)\s*/, '').replace(/"/g, ''), iof = /^iof/.test(semAcento(e.descricao));
      const alvo = linhas.find((x) => x.tipo === 'gasto' && x.valor === e.valor && x.data <= e.data && (iof ? /^iof/.test(semAcento(x.descricao)) : nome.length > 3 && semAcento(x.descricao).replace(/"/g, '').includes(nome)));
      if (alvo) { alvo.tipo = 'ignorar'; alvo.motivo = 'Compra estornada'; }
    }
    origens.push({ origem, de: desde[origem], linhas });
  }
  const soma = (origem, campo) => { const v = contas.filter((c) => c.origem === origem && c[campo] != null).map((c) => Number(c[campo])); return v.length ? Math.round(v.reduce((s, n) => s + n, 0) * 100) / 100 : null; };
  return { saldo: soma('extrato', 'saldo'), limite_livre: soma('fatura', 'limite_livre'), origens };
}
