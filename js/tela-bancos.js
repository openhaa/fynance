// Painel "Bancos" em Importar e a coleta automática ao abrir o site. As chaves ficam no Supabase; aqui só chega o que o banco devolveu.
import * as db from './dados.js';
import { casarTransferencias, precisaColetar, situacaoDoBanco, traduzirBanco } from './bancos.js';
import { h, icone } from './ui.js';
import { logoDe } from './logos.js';
import { reais } from './regras.js';

const quando = (iso) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });
const hojeSP = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
let andando = null;

async function coletar(E) {
  const controle = E.atual.id, ligacoes = E.ligacoes.filter((l) => l.ativa);
  let r;
  try { r = await db.coletarBancos(controle); } catch (e) {
    // Guarda a falha para mostrar no painel e não insistir a cada abertura.
    for (const l of ligacoes) await db.gravarColeta(l.id, { erro: e.message }).catch(() => {});
    throw e;
  }
  let novas = 0; const falhas = [], lidos = new Map();
  for (const b of r.bancos) { const l = ligacoes.find((x) => x.id === b.ligacao); if (l && !b.erro) lidos.set(b.ligacao, traduzirBanco(b, l, hojeSP())); }
  casarTransferencias([...lidos.values()]);
  for (const b of r.bancos) {
    const l = ligacoes.find((x) => x.id === b.ligacao); if (!l) continue;
    if (b.erro) falhas.push(`${l.instituicao}: ${b.erro}`);
    novas += await db.gravarColeta(l.id, { situacao: b.situacao || null, ...(b.erro ? { erro: b.erro } : lidos.get(l.id)) });
  }
  if (novas) await db.rpc('cruzar', { controle });
  return { novas, falhas };
}
const texto = ({ novas, falhas }) => [novas ? `${novas} ${novas === 1 ? 'lançamento novo' : 'lançamentos novos'} do banco.` : !falhas.length && 'Nada novo no banco.', ...falhas].filter(Boolean).join(' ');

async function rodar(E, p, sozinha) {
  if (andando) return andando;
  const controle = E.atual.id;
  andando = coletar(E);
  try {
    const r = await andando; andando = null;
    if (E.atual?.id !== controle) return;
    // Quem está preenchendo algo não perde o que digitou.
    const ocupada = sozinha && (document.querySelector('dialog[open]') || /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName || ''));
    if (ocupada) { if (r.novas) p.avisar(`${texto(r)} Atualize a página para ver.`); return; }
    if (r.novas || !sozinha) { await p.recarregar(); p.avisar(texto(r)); }
  } catch (e) { andando = null; if (sozinha) return; await p.recarregar(); throw e; }
}
// Uma vez por dia, na primeira abertura: os bancos só atualizam a cada 24 horas.
export const coletarSozinha = (E, p) => { if (E.atual && E.ligacoes?.length && precisaColetar(E.ligacoes)) rodar(E, p, true).catch(() => {}); };

export function painelBancos(E, p) {
  const ligacoes = (E.ligacoes || []).filter((l) => l.ativa); if (!ligacoes.length) return null;
  return h('section', { class: 'painel estreito' }, h('h2', {}, 'Bancos'),
    h('p', { class: 'fraco' }, 'Traz compras, Pix e pagamentos direto do banco, na primeira vez que o site é aberto no dia. Só consulta: não paga nem transfere.'),
    h('ul', { class: 'entrou' }, ligacoes.map((l) => { const s = situacaoDoBanco(l); return h('li', {}, logoDe(l.instituicao), h('span', { class: 'meio' }, `${l.instituicao} de ${l.pagador}`,
      h('small', {}, l.coletado_em ? `Última coleta: ${quando(l.coletado_em)}` : 'Ainda não coletado'),
      l.limite_livre != null && h('small', {}, `Limite livre no cartão: ${reais(Number(l.limite_livre))}`),
      s && h('small', { class: `estado ${s.nivel === 'ruim' ? 'passou' : 'perto'}` }, icone('alerta'), h('span', {}, h('b', {}, s.titulo), `. ${s.texto}`))), l.saldo != null && h('b', {}, reais(Number(l.saldo)))); })),
    h('div', { class: 'acoes' }, h('button', { type: 'button', class: 'forte', onclick: (ev) => { const b = ev.currentTarget; b.disabled = true; b.lastChild.textContent = 'Coletando…'; p.tentar(() => rodar(E, p, false), b); } }, icone('coletar'), h('span', {}, 'Coletar agora'))));
}
