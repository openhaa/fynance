// Edge Function "criar-conta": cria a conta de quem tem um convite válido, sem mensagem de confirmação no e-mail.
// Publicada sem exigir login (verify_jwt desligado): quem chama ainda não tem conta. O convite é a permissão.
// O convite só é gasto depois, quando a pessoa entra e o site chama aceitar_convite.
import { createClient } from "npm:@supabase/supabase-js@2";

const ORIGENS = ["https://fynance.ynfra.pro", "http://localhost:8765"];
const cors = (origem: string | null) => ({
  "Access-Control-Allow-Origin": origem && ORIGENS.includes(origem) ? origem : ORIGENS[0],
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
});

Deno.serve(async (req) => {
  const h = cors(req.headers.get("origin"));
  if (req.method === "OPTIONS") return new Response("ok", { headers: h });
  const resp = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { ...h, "Content-Type": "application/json" } });
  try {
    const bruto = await req.text();
    if (bruto.length > 2000) return resp({ erro: "Pedido inválido." }, 413);
    const corpo = JSON.parse(bruto) ?? {};
    const convite = String(corpo.convite ?? ""), email = String(corpo.email ?? "").trim().toLowerCase(), senha = String(corpo.senha ?? "");
    if (!/^[0-9a-f]{64}$/.test(convite)) return resp({ erro: "Convite inválido, vencido ou já usado." }, 400);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200) return resp({ erro: "Confira o e-mail: parece incompleto." }, 400);
    if (senha.length < 10) return resp({ erro: "A senha precisa ter 10 caracteres ou mais." }, 400);
    if (new TextEncoder().encode(senha).length > 72) return resp({ erro: "Senha longa demais. Use até 72 caracteres." }, 400);

    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: vale, error: falha } = await admin.rpc("conferir_convite", { token: convite });
    if (falha) throw new Error("convite");
    if (!vale) return resp({ erro: "Convite inválido, vencido ou já usado. Peça outro para quem convidou." }, 403);

    const { error } = await admin.auth.admin.createUser({ email, password: senha, email_confirm: true });
    if (error?.code === "email_exists" || error?.code === "user_already_exists") return resp({ erro: "Este e-mail já tem conta. Toque em Já tenho conta." }, 409);
    if (error?.code === "weak_password") return resp({ erro: "Senha fácil de adivinhar. Escolha outra." }, 400);
    if (error) throw new Error(error.code ?? "conta");
    return resp({ ok: true });
  } catch (e) {
    // Sem e-mail, senha ou convite no registro.
    console.error(e instanceof SyntaxError ? "pedido inválido" : e instanceof Error ? e.message.slice(0, 80) : "erro desconhecido");
    return resp({ erro: e instanceof SyntaxError ? "Pedido inválido." : "Não consegui criar a conta agora. Tente de novo." }, e instanceof SyntaxError ? 400 : 500);
  }
});
