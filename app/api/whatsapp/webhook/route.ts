import { applyWebhook } from "@/lib/campaigns";
import { verifyWebhook } from "@/lib/whatsapp";
export async function GET(req: Request) {
  const p = new URL(req.url).searchParams, want = process.env.WHATSAPP_VERIFY_TOKEN;
  if (want && p.get("hub.mode") === "subscribe" && p.get("hub.verify_token") === want)
    return new Response(p.get("hub.challenge") ?? "", { headers: { "Content-Type": "text/plain" } });
  return new Response("Forbidden", { status: 403 });
}
export async function POST(req: Request) {
  const raw = await req.text();
  if (!verifyWebhook(raw, req.headers.get("x-hub-signature-256"))) return new Response("Bad signature", { status: 403 });
  await applyWebhook(JSON.parse(raw));
  return new Response("OK");
}
