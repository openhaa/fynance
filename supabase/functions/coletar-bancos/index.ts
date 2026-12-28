// Edge Function "coletar-bancos": lê saldo e lançamentos dos bancos ligados, pelo Pluggy, e devolve ao site.
// Não grava nada: o site classifica e grava com a permissão da pessoa. Só dono e administrador podem usar.
// Segredos necessários (Edge Functions > Secrets): PLUGGY_CLIENT_ID e PLUGGY_CLIENT_SECRET.
import { createClient } from "npm:@supabase/supabase-js@2";
import { entrar, ErroPluggy, lerBanco, lerSituacao } from "./pluggy.js";

const ORIGENS = ["https://fynance.ynfra.pro", "http://localhost:8765"];
const cors = (origem: string | null) => ({
  "Access-Control-Allow-Origin": origem && ORIGENS.includes(origem) ? origem : ORIGENS[0],
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
});
const JANELA = 60; // dias relidos a cada coleta, para pegar o que o banco corrige depois

Deno.serve(async (req) => {
  const h = cors(req.headers.get("origin"));
  if (req.method === "OPTIONS") return new Response("ok", { headers: h });
  const resp = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { ...h, "Content-Type": "application/json" } });
  try {
    const autorizacao = req.headers.get("Authorization") ?? "";
    const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: autorizacao } }, auth: { persistSession: false },
    });
    const { data: quem } = await sb.auth.getUser(autorizacao.replace(/^Bearer /i, ""));
    if (!quem?.user) return resp({ erro: "Entre de novo para coletar." }, 401);
    const corpo = await req.json();
    // A permissão do banco só mostra as ligações a dono e administrador do controle.
    const { data: ligacoes, error } = await sb.from("ligacoes_banco").select("id,item_id,desde_extrato,desde_fatura").eq("controle_id", String(corpo.controle)).eq("ativa", true);
    if (error) throw error;
    if (!ligacoes?.length) return resp({ erro: "Nenhum banco ligado a este controle." }, 404);
    const id = Deno.env.get("PLUGGY_CLIENT_ID")?.trim(), segredo = Deno.env.get("PLUGGY_CLIENT_SECRET")?.trim();
    if (!id || !segredo) return resp({ erro: "Faltam as chaves do Pluggy nos segredos do Supabase." }, 503);

    const chave = await entrar(id, segredo);
    const limite = new Date(Date.now() - JANELA * 86_400_000).toISOString().slice(0, 10);
    const bancos = await Promise.all(ligacoes.map(async (l) => {
      const desde = { extrato: l.desde_extrato > limite ? l.desde_extrato : limite, fatura: l.desde_fatura > limite ? l.desde_fatura : limite };
      const situacao = lerSituacao(chave, l.item_id);
      try { return { ligacao: l.id, desde, contas: await lerBanco(chave, l.item_id, desde), situacao: await situacao }; } catch (e) {
        if (!(e instanceof ErroPluggy)) console.error(e instanceof Error ? e.name : "erro");
        return { ligacao: l.id, erro: e instanceof ErroPluggy ? e.message : "Não consegui ler este banco agora.", situacao: await situacao };
      }
    }));
    // Só a contagem vai para o registro, nunca os lançamentos.
    console.log(JSON.stringify({ bancos: bancos.length, falhas: bancos.filter((b) => "erro" in b).length }));
    return resp({ bancos });
  } catch (e) {
    if (e instanceof ErroPluggy) return resp({ erro: e.message }, 502);
    console.error(e instanceof Error ? e.name : "erro desconhecido");
    return resp({ erro: "Não consegui coletar agora. Tente de novo." }, 500);
  }
});
