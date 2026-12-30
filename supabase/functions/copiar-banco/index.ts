// Edge Function "copiar-banco": devolve uma cópia do banco, compactada e trancada com senha.
// Quem chama é o script do Google Drive (copia/drive.gs), uma vez por dia. Não grava nada no banco.
// Publicada sem exigir login (verify_jwt desligado): a permissão é a chave COPIA_CHAVE.
// Segredos necessários (Edge Functions > Secrets): COPIA_CHAVE e COPIA_SENHA. Como abrir e restaurar: copia/README.md.
import postgres from "npm:postgres@3.4.7";

const VOLTAS = 200_000; // o mesmo número vai no comando do openssl, em copia/README.md
const texto = new TextEncoder();
const resumo = async (t: string) => new Uint8Array(await crypto.subtle.digest("SHA-256", texto.encode(t)));
const igual = async (a: string, b: string) => { const [x, y] = await Promise.all([resumo(a), resumo(b)]); return x.reduce((d, v, i) => d | (v ^ y[i]), 0) === 0; };

// Mesmo formato de "openssl enc -aes-256-cbc -pbkdf2": abre em qualquer computador, sem programa próprio.
async function trancar(dados: ArrayBuffer, senha: string) {
  const sal = crypto.getRandomValues(new Uint8Array(8));
  const base = await crypto.subtle.importKey("raw", texto.encode(senha), "PBKDF2", false, ["deriveBits"]);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: sal, iterations: VOLTAS }, base, 384));
  const chave = await crypto.subtle.importKey("raw", bits.slice(0, 32), "AES-CBC", false, ["encrypt"]);
  return new Blob([texto.encode("Salted__"), sal, await crypto.subtle.encrypt({ name: "AES-CBC", iv: bits.slice(32) }, chave, dados)]);
}

type Tabela = { nome: string; fora: boolean; colunas: string; tipos: string; linha: string };

async function copiar(url: string) {
  const sql = postgres(url, { max: 1, prepare: false, connect_timeout: 15, idle_timeout: 5 });
  try {
    // Uma transação só, de leitura: todas as tabelas saem do mesmo instante.
    return await sql.begin("isolation level repeatable read read only", async (t) => {
      await t`set local statement_timeout = '100s'`;
      const tabelas = await t<Tabela[]>`
        select format('%I.%I', n.nspname, c.relname) nome, n.nspname = 'auth' fora,
          string_agg(format('%I', a.attname), ', ' order by a.attnum) colunas,
          string_agg(format('%I %s', a.attname, format_type(a.atttypid, a.atttypmod)), ', ' order by a.attnum) tipos,
          string_agg(format('case when %1$I is null then chr(92) || ''N'' else replace(replace(replace(replace(format(''%%s'', %1$I), chr(92), chr(92) || chr(92)), chr(9), chr(92) || ''t''), chr(10), chr(92) || ''n''), chr(13), chr(92) || ''r'') end', a.attname), ' || chr(9) || ' order by a.attnum) linha
        from pg_class c join pg_namespace n on n.oid = c.relnamespace join pg_attribute a on a.attrelid = c.oid
        where c.relkind = 'r' and a.attnum > 0 and not a.attisdropped and a.attgenerated = ''
          and (n.nspname in ('public', 'private') or (n.nspname = 'auth' and c.relname in ('users', 'identities')))
        group by 1, 2 order by 2 desc, 1`;
      const zip = new CompressionStream("gzip"), saida = new Response(zip.readable).arrayBuffer(), w = zip.writable.getWriter();
      const por = (s: string) => w.write(texto.encode(s));
      const nossas = tabelas.filter((x) => !x.fora);
      await por(`-- Cópia do Fynance, ${new Date().toISOString()}. Como restaurar: copia/README.md no repositório.
\\set ON_ERROR_STOP on
begin;
do $$ begin if current_setting('fynance.restaurar', true) is distinct from 'sim' then raise exception 'Este arquivo apaga e regrava o banco. Leia copia/README.md antes.'; end if; end $$;
set local session_replication_role = replica;
${nossas.map((x) => `create table if not exists ${x.nome} (${x.tipos});`).join("\n")}
truncate ${nossas.map((x) => x.nome).join(", ")};
`);
      let linhas = 0;
      for (const x of tabelas) {
        await por(`copy ${x.nome} (${x.colunas}) from stdin;\n`);
        // Mesmo texto do "copy to stdout", montado no banco: a leitura em fluxo da biblioteca travava às vezes no meio.
        const partes = await t.unsafe<{ n: number; dados: string }[]>(`select count(*)::int n, string_agg(l, chr(10)) || chr(10) dados from (select ${x.linha} l, row_number() over () / 1000 b from ${x.nome}) q group by b`);
        for (const p of partes) { linhas += p.n; await por(p.dados); }
        await por("\\.\n");
      }
      await por("commit;\n");
      await w.close();
      return { dados: await saida, tabelas: tabelas.length, linhas };
    });
  } finally { await sql.end({ timeout: 2 }); }
}

Deno.serve(async (req) => {
  const resp = (erro: string, status: number) => new Response(JSON.stringify({ erro }), { status, headers: { "Content-Type": "application/json" } });
  try {
    if (req.method !== "POST") return resp("Use POST.", 405);
    const chave = Deno.env.get("COPIA_CHAVE")?.trim() ?? "", senha = Deno.env.get("COPIA_SENHA")?.trim() ?? "";
    if (chave.length < 32) return resp("Falta a COPIA_CHAVE nos segredos do Supabase.", 503);
    if (!await igual(req.headers.get("x-copia-chave") ?? "", chave)) return resp("Chave inválida.", 401);
    if (senha.length < 14) return resp("Falta a COPIA_SENHA nos segredos do Supabase, com 14 caracteres ou mais.", 503);
    const { dados, tabelas, linhas } = await copiar(Deno.env.get("SUPABASE_DB_URL")!);
    const arquivo = await trancar(dados, senha);
    // Só a contagem vai para o registro, nunca os dados.
    console.log(JSON.stringify({ tabelas, linhas, bytes: arquivo.size }));
    return new Response(arquivo, { headers: { "Content-Type": "application/octet-stream", "Cache-Control": "no-store", "X-Copia-Tabelas": String(tabelas), "X-Copia-Linhas": String(linhas) } });
  } catch (e) {
    console.error(e instanceof Error ? `${e.name}: ${(e as { code?: string }).code ?? ""}` : "erro desconhecido");
    return resp("Não consegui copiar o banco agora.", 500);
  }
});
