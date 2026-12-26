import { createHmac, timingSafeEqual } from "node:crypto";

export type Template = { name: string; language: string; category: string; body: string; vars: string[]; named: boolean };

export const waLive = () => !!(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID && process.env.WHATSAPP_BUSINESS_ACCOUNT_ID);
const base = () => `${process.env.WHATSAPP_API_BASE || "https://graph.facebook.com"}/${process.env.WHATSAPP_API_VERSION || "v27.0"}`;
const auth = () => ({ Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}` });

export const varsOf = (body: string) => [...new Set([...body.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((m) => m[1]))];

const SAMPLES: Template[] = [
  { name: "class_reminder", language: "en", category: "UTILITY", body: "Hello {{1}}, your {{2}} class is on {{3}}. Log in to the class site to join." },
  { name: "fee_reminder", language: "en", category: "UTILITY", body: "Hello {{1}}, the fee for {{2}} is due. Please pay to keep your access to the class." },
  { name: "class_cancelled", language: "en", category: "UTILITY", body: "Hello {{1}}, the {{2}} class on {{3}} is cancelled. The new time is {{4}}." },
].map((t) => ({ ...t, vars: varsOf(t.body), named: false }));

/** Templates Meta has approved. In test mode, three samples. */
export async function listTemplates(): Promise<Template[]> {
  if (!waLive()) return SAMPLES;
  const r = await fetch(`${base()}/${process.env.WHATSAPP_BUSINESS_ACCOUNT_ID}/message_templates?status=APPROVED&limit=200&fields=name,language,category,components,parameter_format`,
    { headers: auth(), signal: AbortSignal.timeout(15000), cache: "no-store" });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error?.message ?? `WhatsApp error ${r.status}`);
  return j.data.flatMap((t: any) => {
    const parts: any[] = t.components ?? [];
    const body = parts.find((c) => c.type === "BODY")?.text;
    // Only templates whose variables are all in the body text can be filled in from our form
    const fits = body && t.category !== "AUTHENTICATION" && parts.every((c) =>
      c.type === "BODY" || c.type === "FOOTER" ||
      (c.type === "HEADER" && c.format === "TEXT" && !c.text.includes("{{")) ||
      (c.type === "BUTTONS" && c.buttons.every((b: any) => ["QUICK_REPLY", "PHONE_NUMBER", "URL"].includes(b.type) && !b.url?.includes("{{"))));
    return fits ? [{ name: t.name, language: t.language, category: t.category, body, vars: varsOf(body), named: t.parameter_format === "NAMED" }] : [];
  });
}

/** Fills {name}; WhatsApp rejects line breaks and long gaps in a variable. */
export const fillVar = (v: string, name: string) => v.replaceAll("{name}", name || "Student").replace(/\s+/g, " ").trim();
export const render = (t: Template, vars: Record<string, string>, name: string) =>
  t.body.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k) => fillVar(vars[k] ?? "", name));

export class WaError extends Error {
  stop: boolean; // the whole send must stop, not just this number
  constructor(message: string, stop: boolean) { super(message); this.stop = stop; }
}
// Token, permission, rate/spam limits, billing, account locked, template missing or paused
const STOP = new Set([0, 3, 4, 10, 190, 80007, 130429, 131005, 131031, 131042, 131048, 132001, 132015, 132016, 133010]);

export async function sendTemplate(to: string, t: Template, vars: Record<string, string>, name: string, ref: string): Promise<string> {
  const parameters = t.vars.map((k) => ({ type: "text", ...(t.named ? { parameter_name: k } : {}), text: fillVar(vars[k] ?? "", name) }));
  const r = await fetch(`${base()}/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
    method: "POST", headers: { ...auth(), "Content-Type": "application/json" }, signal: AbortSignal.timeout(20000),
    body: JSON.stringify({
      messaging_product: "whatsapp", to, type: "template", biz_opaque_callback_data: ref,
      template: { name: t.name, language: { code: t.language }, ...(parameters.length ? { components: [{ type: "body", parameters }] } : {}) },
    }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new WaError(j.error?.error_data?.details ?? j.error?.message ?? `WhatsApp error ${r.status}`, STOP.has(j.error?.code) || r.status === 429);
  return j.messages?.[0]?.id ?? "";
}

export function verifyWebhook(raw: string, header: string | null) {
  const secret = process.env.WHATSAPP_APP_SECRET;
  if (!secret || !header) return false;
  const want = Buffer.from("sha256=" + createHmac("sha256", secret).update(raw).digest("hex"));
  const got = Buffer.from(header);
  return want.length === got.length && timingSafeEqual(want, got);
}
