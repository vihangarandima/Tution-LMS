// npm run whatsapp:check     looks only, changes nothing
// npm run whatsapp:register  final step for a new number (add "-- --again" after a display name change)
import { createInterface } from "node:readline/promises";

const { WHATSAPP_TOKEN: token, WHATSAPP_PHONE_NUMBER_ID: phoneId, WHATSAPP_BUSINESS_ACCOUNT_ID: accountId } = process.env;
const base = `${process.env.WHATSAPP_API_BASE || "https://graph.facebook.com"}/${process.env.WHATSAPP_API_VERSION || "v27.0"}`;
const register = process.argv[2] === "register", again = process.argv.includes("--again");

async function api(path, body) {
  const r = await fetch(`${base}/${path}`, {
    method: body ? "POST" : "GET", body: body && JSON.stringify(body), signal: AbortSignal.timeout(20000),
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
  });
  const j = await r.json().catch(() => ({}));
  if (r.ok) return j;
  const e = j.error ?? {};
  const hint = {
    190: "The token is wrong or has expired. Generate a new system user token.",
    100: "Check that both IDs are correct and not swapped, and that the system user can access the WhatsApp account and the messaging account.",
    200: "The token has no permission. Give the system user access to the WhatsApp account and the messaging account.",
    10: "The token needs whatsapp_business_messaging and whatsapp_business_management.",
    133005: "This number already has a different PIN. Use that PIN, or change it in WhatsApp Manager.",
    133016: "Too many tries. Meta blocks this number for 72 hours. Wait before trying again.",
  }[e.code];
  throw new Error(`${e.message ?? `Meta answered ${r.status}`}${e.code ? ` (code ${e.code})` : ""}${hint ? `\n${hint}` : ""}`);
}

async function main() {
  const missing = Object.entries({ WHATSAPP_TOKEN: token, WHATSAPP_PHONE_NUMBER_ID: phoneId, WHATSAPP_BUSINESS_ACCOUNT_ID: accountId }).filter(([, v]) => !v).map(([k]) => k);
  if (missing.length) throw new Error(`Fill these in .env.local first: ${missing.join(", ")}`);

  const { data: numbers = [] } = await api(`${accountId}/phone_numbers?fields=id,display_phone_number,verified_name,code_verification_status,status&limit=100`);
  const n = numbers.find((x) => x.id === phoneId);
  if (!n) throw new Error(`WHATSAPP_PHONE_NUMBER_ID is not in this account. Numbers found: ${numbers.map((x) => `${x.display_phone_number} (ID ${x.id})`).join(", ") || "none"}`);
  console.log(`Number:     ${n.display_phone_number}, ${n.verified_name ?? "no display name"}`);
  console.log(`Code check: ${n.code_verification_status ?? "unknown"}`);
  console.log(`Status:     ${n.status ?? "unknown"}`);

  if (!register) {
    const { data: t = [] } = await api(`${accountId}/message_templates?fields=name,language,status&limit=100`);
    console.log(`Templates:  ${t.length ? "" : "none yet"}`);
    for (const x of t) console.log(`  ${x.name} (${x.language}): ${x.status}`);
    console.log(n.status === "CONNECTED" ? "\nThe number is registered." : "\nThe number is not registered yet. Run: npm run whatsapp:register");
    return;
  }
  if (n.status === "CONNECTED" && !again) return console.log("\nThis number is already registered. Nothing to do.");
  if (n.code_verification_status === "NOT_VERIFIED") throw new Error("Enter the SMS or call code for this number in WhatsApp Manager first.");

  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const pin = (await rl.question("\nChoose a 6-digit PIN and write it down. If the number already has a PIN, enter that one.\nPIN: ")).trim();
  rl.close();
  if (!/^\d{6}$/.test(pin)) throw new Error("The PIN must be exactly 6 digits. Nothing was changed.");
  await api(`${phoneId}/register`, { messaging_product: "whatsapp", pin });
  console.log("\nRegistered. Keep the PIN somewhere safe, then restart the LMS.");
}

main().catch((e) => { console.error(`\n${e.name === "TimeoutError" ? "Meta did not answer. Run the check before trying again." : e.message}`); process.exitCode = 1; });
