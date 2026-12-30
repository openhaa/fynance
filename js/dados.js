// Acesso ao Supabase. As permissões são garantidas pelo banco (banco/*.sql), não por este arquivo.
const cfg = window.CONFIG_SITE;
const sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});

function traduz(e) {
  const m = String(e?.message || e);
  const t = [
    [/Invalid login/i, 'E-mail ou senha incorretos.'],
    [/Email not confirmed/i, 'Confirme o seu e-mail pelo link que enviamos.'],
    [/already registered/i, 'Este e-mail já tem conta. Use Entrar.'],
    [/rate limit|security purposes/i, 'Muitas tentativas. Aguarde alguns minutos.'],
    [/not authorized/i, 'O envio de e-mails ainda não está liberado para este endereço. Avise quem administra o site.'],
    [/at least (\d+) char|weak/i, 'Use uma senha mais longa, com letras e números.'],
    [/Failed to fetch|NetworkError|Load failed/i, 'Sem conexão com a internet.'],
    [/row-level security|permission denied/i, 'Seu acesso não permite esta ação.'],
    [/duplicate key/i, 'Esta nota já foi lançada.'],
    [/check constraint/i, 'Há um valor fora do permitido. Confira os campos.'],
  ].find(([r]) => r.test(m));
  return new Error(t ? t[1] : m);
}
async function ok(p) { const { data, error } = await p; if (error) throw traduz(error); return data; }
const volta = () => location.origin + location.pathname;

export const sessao = async () => (await ok(sb.auth.getSession())).session?.user || null;
export const entrar = (email, password) => ok(sb.auth.signInWithPassword({ email, password }));
export const cadastrar = (email, password) => ok(sb.auth.signUp({ email, password, options: { emailRedirectTo: volta() } }));
export const recuperar = (email) => ok(sb.auth.resetPasswordForEmail(email, { redirectTo: volta() }));
export const trocarSenha = (password) => ok(sb.auth.updateUser({ password }));
export const guardarPreferencias = (fynance) => ok(sb.auth.updateUser({ data: { fynance } }));
export const sair = () => ok(sb.auth.signOut());
export const aoMudar = (f) => sb.auth.onAuthStateChange((ev) => f(ev));

export const rpc = (nome, args) => ok(sb.rpc(nome, args));
export const controles = () => ok(sb.from('controles').select('id,nome').order('criado_em'));
export const membros = (c) => ok(sb.from('membros').select('user_id,email,papel').eq('controle_id', c).order('desde'));

// O Supabase devolve no máximo 1000 linhas por vez. Pede quatro páginas juntas a partir da segunda.
export async function todos(tabela, c, colunas = '*', filtro = {}, ordem = 'data') {
  const pagina = (n) => {
    let q = sb.from(tabela).select(colunas).eq('controle_id', c);
    for (const [k, v] of Object.entries(filtro)) q = q.eq(k, v);
    return ok(q.order(ordem, { ascending: false }).order('id').range(n * 1000, n * 1000 + 999));
  };
  const tudo = await pagina(0);
  for (let n = 1; tudo.length === n * 1000; n += 4) for (const parte of await Promise.all([0, 1, 2, 3].map((i) => pagina(n + i)))) tudo.push(...parte);
  return tudo;
}
// A função responde { erro } em português quando não consegue ler.
async function funcao(nome, corpo) {
  const { data, error } = await sb.functions.invoke(nome, { body: corpo });
  if (!error) return data;
  let erro; try { erro = (await error.context.json()).erro; } catch { /* sem resposta da função */ }
  throw erro ? new Error(erro) : traduz(/Failed to send/i.test(error.message) ? 'Failed to fetch' : 'Não consegui ler agora. Tente de novo.');
}
export const perguntar = (corpo) => funcao('perguntar', corpo);
export const coletarBancos = (controle) => funcao('coletar-bancos', { controle });
export const gravarColeta = (ligacao, dados) => rpc('gravar_coleta', { ligacao, dados });
export const lerNota = (corpo) => funcao('ler-nota', corpo);
export const criarConta = (corpo) => funcao('criar-conta', corpo);
export const lerQR = (corpo) => funcao('ler-qr', corpo);
export const inserir = (t, linha) => ok(sb.from(t).insert(linha));
async function umaLinha(p) { if (!(await ok(p)).length) throw new Error('Seu acesso não permite esta ação.'); }
export const empresas = (c) => ok(sb.from('empresas').select('*').eq('controle_id', c));
// Quem só lança cadastra empresa nova; o nome das que já existem fica como está.
export const gravarEmpresas = (linhas, edita) => ok(sb.from('empresas').upsert(linhas, { onConflict: 'controle_id,cnpj', ignoreDuplicates: !edita }));
export const contas = (c) => ok(sb.from('contas').select('*').eq('controle_id', c));
export const gravarConta = (linha) => ok(sb.from('contas').upsert(linha, { onConflict: 'controle_id,pessoa,instituicao', ignoreDuplicates: true }));
export const apagarConta = ({ controle_id, pessoa, instituicao }) => umaLinha(sb.from('contas').delete().eq('controle_id', controle_id).eq('pessoa', pessoa).eq('instituicao', instituicao).select('pessoa'));
// Tabelas pequenas, sem paginação. "conflito" são as colunas da chave.
export const tabela = (t, c) => ok(sb.from(t).select('*').eq('controle_id', c).limit(1000));
export const saldos = (c) => ok(sb.from('saldos').select('*').eq('controle_id', c).order('data', { ascending: false }).limit(1000));
export const transacoesEntre = async (c, de, ate) => {
  const r = []; for (let n = 0; ; n++) { const l = await ok(sb.from('transacoes').select('id_externo,origem,data,valor,pagador,instituicao').eq('controle_id', c).gte('data', de).lte('data', ate).order('id').range(n * 1000, n * 1000 + 999)); r.push(...l); if (l.length < 1000) return r; }
};
export const gravar = (t, linhas, conflito) => ok(sb.from(t).upsert(linhas, { onConflict: conflito }));
export const apagarOnde = (t, chave) => umaLinha(Object.entries(chave).reduce((q, [k, v]) => q.eq(k, v), sb.from(t).delete()).select('controle_id'));
export const canais = (c) => ok(sb.from('canais').select('*').eq('controle_id', c));
export const gravarCanal = (linha) => ok(sb.from('canais').upsert(linha, { onConflict: 'controle_id,credor' }));
export const pagamentos = (c) => todos('pagamentos', c, '*', {}, 'criado_em');
export const repasses = (c) => ok(sb.from('repasses').select('*').eq('controle_id', c).eq('aceito', true).order('criado_em', { ascending: false }).limit(1000));
export const sugerirRepasses = (controle) => rpc('sugerir_repasses', { controle });
export const decidirRepasse = (controle, transferencia, compra, aceita) => rpc('decidir_repasse', { controle, transferencia, compra, aceita });
export const dividir = (controle, itens, partes) => rpc('dividir', { controle, itens, partes: partes || [] });
export const alterar = (t, id, linha) => umaLinha(sb.from(t).update(linha).eq('id', id).select('id'));
export const alterarVarios = (t, ids, linha) => umaLinha(sb.from(t).update(linha).in('id', ids).select('id'));
export const apagar = (t, id) => umaLinha(sb.from(t).delete().eq('id', id).select('id'));

// Reimportar o mesmo arquivo não duplica: a chave é o identificador de origem.
export async function importar(t, c, linhas, avanco) {
  const chave = t === 'transacoes' ? 'controle_id,origem,id_externo' : 'controle_id,fonte,id_externo';
  let novas = 0;
  for (let i = 0; i < linhas.length; i += 500) {
    const lote = linhas.slice(i, i + 500).map((l) => ({ ...l, controle_id: c }));
    novas += (await ok(sb.from(t).upsert(lote, { onConflict: chave, ignoreDuplicates: true, defaultToNull: false }).select('id'))).length;
    avanco?.(Math.min(i + 500, linhas.length), linhas.length);
  }
  return novas;
}
