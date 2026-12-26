import test, { after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

const registered: any[] = [];
let status = "PENDING", code = "VERIFIED";
const fake = createServer((req, res) => {
  let b = "";
  req.on("data", (d) => (b += d)).on("end", () => {
    const send = (s: number, o: unknown) => { res.statusCode = s; res.end(JSON.stringify(o)); };
    if (req.headers.authorization !== "Bearer good") return send(401, { error: { code: 190, message: "Invalid token" } });
    if (req.url!.includes("/A/phone_numbers")) return send(200, { data: [{ id: "P", display_phone_number: "+94 77 000 0009", verified_name: "Test Class", code_verification_status: code, status }] });
    if (req.url!.includes("/A/message_templates")) return send(200, { data: [{ name: "fee_reminder", language: "en", status: "APPROVED" }] });
    if (req.method === "POST" && req.url!.endsWith("/P/register")) { registered.push(JSON.parse(b)); return send(200, { success: true }); }
    send(404, { error: { code: 100, message: "Unknown" } });
  });
}).listen(0, "127.0.0.1");
await new Promise((r) => fake.once("listening", r));
after(() => { fake.close(); });

function run(cmd: string, input = "", env: Record<string, string> = {}) {
  return new Promise<{ exit: number | null; out: string }>((done) => {
    const p = spawn(process.execPath, ["scripts/whatsapp.mjs", ...cmd.split(" ")], { env: { ...process.env, WHATSAPP_API_BASE: `http://127.0.0.1:${(fake.address() as AddressInfo).port}`, WHATSAPP_TOKEN: "good", WHATSAPP_PHONE_NUMBER_ID: "P", WHATSAPP_BUSINESS_ACCOUNT_ID: "A", ...env } });
    let out = "";
    p.stdout.on("data", (d) => (out += d)); p.stderr.on("data", (d) => (out += d));
    p.on("close", (exit) => done({ exit, out }));
    p.stdin.end(input);
  });
}

test("check only reads, and explains bad settings", async () => {
  const [ok, blank, token, wrongId] = await Promise.all([run("check"), run("check", "", { WHATSAPP_TOKEN: "" }), run("check", "", { WHATSAPP_TOKEN: "secret-bad" }), run("check", "", { WHATSAPP_PHONE_NUMBER_ID: "X" })]);
  assert.equal(ok.exit, 0); assert.match(ok.out, /fee_reminder \(en\): APPROVED[\s\S]*not registered yet/);
  assert.equal(blank.exit, 1); assert.match(blank.out, /WHATSAPP_TOKEN/);
  assert.equal(token.exit, 1); assert.match(token.out, /wrong or has expired/); assert.doesNotMatch(token.out, /secret-bad/);
  assert.equal(wrongId.exit, 1); assert.match(wrongId.out, /\(ID P\)/);
  assert.equal(registered.length, 0);
});
test("register needs a valid PIN, a verified number, and runs once", async () => {
  const bad = await run("register", "12ab\n");
  assert.equal(bad.exit, 1); assert.equal(registered.length, 0);
  code = "NOT_VERIFIED"; assert.equal((await run("register", "123456\n")).exit, 1); assert.equal(registered.length, 0);
  code = "VERIFIED"; const ok = await run("register", "123456\n");
  assert.equal(ok.exit, 0); assert.deepEqual(registered, [{ messaging_product: "whatsapp", pin: "123456" }]);
  status = "CONNECTED"; assert.match((await run("register", "123456\n")).out, /already registered/); assert.equal(registered.length, 1);
  await run("register --again", "123456\n"); assert.equal(registered.length, 2);
});
