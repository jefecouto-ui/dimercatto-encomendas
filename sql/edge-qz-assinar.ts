// qz-assinar: assina as mensagens do QZ Tray (impressora térmica) para o painel.
// A chave privada fica só no segredo QZ_CHAVE_PRIVADA do Supabase; nunca vai para o site.
// Só assina para quem está logado no painel E faz parte da equipe, e só o hash SHA-256 que o QZ Tray manda.
import { createClient } from "npm:@supabase/supabase-js@2";
const ORIGENS = ["https://encomendas.dimercatto.com.br", "https://jefecouto-ui.github.io"];
function cors(req: Request) {
  const o = req.headers.get("origin") || "";
  return {
    "Access-Control-Allow-Origin": ORIGENS.includes(o) ? o : ORIGENS[0],
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}
let chave: CryptoKey | null = null;
async function obterChave(): Promise<CryptoKey | null> {
  if (chave) return chave;
  const pem = Deno.env.get("QZ_CHAVE_PRIVADA");
  if (!pem) return null;
  const b64 = pem.replace(/\\n/g, "\n").replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const der = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  chave = await crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-512" }, false, ["sign"]);
  return chave;
}
Deno.serve(async (req) => {
  const h = cors(req);
  if (req.method === "OPTIONS") return new Response("ok", { headers: h });
  if (req.method !== "POST") return new Response("método não permitido", { status: 405, headers: h });
  try {
    const texto = (await req.text()).trim();
    if (!/^[0-9a-f]{64}$/.test(texto)) return new Response("pedido inválido", { status: 400, headers: h });
    const autorizacao = req.headers.get("Authorization") || "";
    const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: autorizacao } }, auth: { persistSession: false },
    });
    const { data: u } = await sb.auth.getUser(autorizacao.replace(/^Bearer\s+/i, ""));
    const email = u?.user?.email?.toLowerCase();
    if (!email) return new Response("entre no painel", { status: 401, headers: h });
    const { data: eq } = await sb.from("equipe").select("email").eq("email", email).limit(1);
    if (!eq || !eq.length) return new Response("sem permissão", { status: 403, headers: h });
    const k = await obterChave();
    if (!k) return new Response("chave não configurada", { status: 503, headers: h });
    const assinatura = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", k, new TextEncoder().encode(texto));
    let bin = ""; new Uint8Array(assinatura).forEach((b) => bin += String.fromCharCode(b));
    return new Response(btoa(bin), { headers: { ...h, "Content-Type": "text/plain" } });
  } catch (_e) {
    return new Response("erro ao assinar", { status: 500, headers: h });
  }
});
