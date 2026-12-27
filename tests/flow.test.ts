import test, { after } from "node:test";
import assert from "node:assert/strict";
import { createHash, createHmac } from "node:crypto";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
process.env.PGLITE_DIR = "memory://";
// TEST_DATABASE_URL runs the same tests on a real, EMPTY PostgreSQL database
if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
else delete process.env.DATABASE_URL;
Object.assign(process.env, { PAYHERE_MERCHANT_ID: "121", PAYHERE_MERCHANT_SECRET: "shh", WHATSAPP_APP_SECRET: "app" });
const { linkProblem, q } = await import("../lib/db.ts");
const { applyPayhere, approvePayment, hasAccess, incomeInPeriod, openMaterial } = await import("../lib/payments.ts");
const { verifyNotify } = await import("../lib/payhere.ts");
const { verifyWebhook, listTemplates, render } = await import("../lib/whatsapp.ts");
const { applyWebhook, audience, createCampaign, runCampaign } = await import("../lib/campaigns.ts");

const quiz = await import("../lib/quiz.ts");

const { classAttendance, markOf, recordJoin } = await import("../lib/attendance.ts");

// Stand-in for Meta's API
const got: any[] = [];
let mode = "ok";
const fake = createServer((req, res) => {
  let b = "";
  req.on("data", (d) => (b += d)).on("end", () => {
    const m = JSON.parse(b);
    const fail = (code: number, message: string) => { res.statusCode = 400; res.end(JSON.stringify({ error: { code, message } })); };
    if (mode === "limit") return fail(131048, "Spam rate limit hit");
    if (m.to === "94700000003") return fail(131026, "Not on WhatsApp");
    got.push(m);
    res.end(JSON.stringify({ messages: [{ id: "wamid." + m.to }] }));
  });
}).listen(0, "127.0.0.1");
await new Promise((r) => fake.once("listening", r));
after(() => { fake.close(); setTimeout(() => process.exit(), 50).unref(); });

const md5 = (s: string) => createHash("md5").update(s).digest("hex").toUpperCase();
const notice = (order: string, amount: string, code: string) => ({
  merchant_id: "121", order_id: order, payhere_amount: amount, payhere_currency: "LKR", status_code: code,
  md5sig: md5("121" + order + amount + "LKR" + code + md5("shh")) });

await q("INSERT INTO users(phone,name,password_hash,wa_opt_in) VALUES('94770000001','Amal','x',true),('94770000002','Bimal','x',true),('94770000003','Chamari','x',false)");
await q("INSERT INTO classes(name,monthly_fee) VALUES('Physics',2500)");
const pay = (id: string, u: number, month: string, method = "payhere") => q("INSERT INTO payments(id,user_id,class_id,month,amount,method) VALUES($1,$2,1,$3,2500,$4)", [id, u, month, method]);

test("only a correct signed payment opens the class, for that month only", async () => {
  await pay("a", 1, "2027-01");
  assert.equal(verifyNotify({ ...notice("a", "2500.00", "2"), md5sig: "BAD" }), false);
  assert.equal(verifyNotify({ ...notice("a", "2500.00", "0"), status_code: "2" }), false);
  assert.equal(verifyNotify(notice("a", "2500.00", "2")), true);
  await applyPayhere(notice("a", "10.00", "2"));
  await applyPayhere(notice("a", "2500.00", "0"));
  assert.equal(await hasAccess(1, 1, "2027-01"), false);
  assert.equal(await applyPayhere(notice("a", "2500.00", "2")), "approved");
  assert.equal(await applyPayhere(notice("a", "2500.00", "2")), "ignored");
  assert.equal(await hasAccess(1, 1, "2027-01"), true);
  assert.equal(await hasAccess(1, 1, "2027-02"), false);
  assert.equal(await hasAccess(2, 1, "2027-01"), false);
});
test("a chargeback closes it again; a rejected slip cannot be approved", async () => {
  await applyPayhere(notice("a", "2500.00", "-3"));
  assert.equal(await hasAccess(1, 1, "2027-01"), false);
  await pay("s", 2, "2027-01", "slip");
  await assert.rejects(pay("s2", 2, "2027-01", "slip"));
  await q("UPDATE payments SET status='rejected' WHERE id='s'");
  assert.equal(await approvePayment("s"), false);
});
test("paid and unpaid audiences respect consent", async () => {
  await q("INSERT INTO access(user_id,class_id,month) VALUES(1,1,'2027-01'),(1,1,'2027-02'),(2,1,'2027-01'),(3,1,'2027-01')");
  const names = async (k: string) => (await audience(k))!.people.map((p) => p.name);
  assert.deepEqual(await names("paid:1:2027-01"), ["Amal", "Bimal"]);
  assert.deepEqual(await names("unpaid:1:2027-02"), ["Bimal"]);
  assert.equal(await audience("paid:1:x"), null);
});
test("materials open only for the teacher or a student who paid for that month", async () => {
  await q("INSERT INTO materials(class_id,month,kind,title,url) VALUES(1,'2027-02','link','Paper','https://example.com/p')");
  const get = (id: number, role = "student") => openMaterial({ id, role }, "1");
  assert.equal((await get(1)).m?.title, "Paper");
  assert.deepEqual(await get(2), { pay: "/classes/1?month=2027-02" }); // paid for January only
  assert.equal((await get(99, "admin")).m?.title, "Paper");
  assert.deepEqual(await openMaterial({ id: 1, role: "student" }, "1 OR 1=1"), {});
});
test("quiz: locked until paid, one attempt, marked on the server, time limit kept", async () => {
  await q("INSERT INTO quizzes(class_id,month,title,minutes) VALUES(1,'2027-02','Waves',10)");
  await quiz.editDraft(1, (t) => t("INSERT INTO questions(quiz_id,pos,text,options,correct) VALUES(1,1,'a','[\"x\",\"y\"]',1),(1,2,'b','[\"x\",\"y\"]',0),(1,3,'c','[\"x\",\"y\"]',0)"));
  assert.equal(await quiz.startQuiz(1, 1), false); // still a draft
  await q("UPDATE quizzes SET published=true WHERE id=1");
  assert.equal(await quiz.editDraft(1, (t) => t("DELETE FROM questions")), false);
  assert.equal(await quiz.startQuiz(2, 1), false); // paid for January only
  assert.equal(await quiz.saveAnswers(1, 1, { 1: 1 }, true), false); // not started
  assert.equal(await quiz.startQuiz(1, 1), true);
  await q("UPDATE attempts SET started_at = started_at - interval '5 minutes'");
  await quiz.startQuiz(1, 1);
  const left = (await quiz.getAttempt(1, 1))!.seconds_left!;
  assert.ok(left > 290 && left <= 300, String(left)); // a second start does not reset the clock
  assert.equal(await quiz.saveAnswers(1, 1, { 1: 0, 2: 0, 3: 7, 999: 0, x: 1 }, false), true);
  assert.deepEqual(await quiz.myAnswers(1), { 1: 0, 2: 0 });
  assert.equal(await quiz.saveAnswers(1, 1, { 1: 1 }, true), true);
  const a = (await quiz.getAttempt(1, 1))!;
  assert.deepEqual([a.score, a.total], [2, 3]);
  assert.equal(await quiz.saveAnswers(1, 1, { 3: 0 }, true), false); // already handed in

  await q("INSERT INTO access(user_id,class_id,month) VALUES(3,1,'2027-02')");
  await quiz.startQuiz(3, 1); await quiz.saveAnswers(3, 1, { 1: 1 }, false);
  await quiz.finishLate(); assert.equal((await quiz.getAttempt(3, 1))!.submitted_at, null);
  await q("UPDATE attempts SET started_at = started_at - interval '11 minutes' WHERE user_id=3");
  assert.equal(await quiz.saveAnswers(3, 1, { 2: 0 }, true), false); // too late
  await quiz.finishLate(); assert.equal((await quiz.getAttempt(3, 1))!.score, 1); // saved answers still count
});
test("attendance: joined, absent, and cases that must not count as absent", async () => {
  const at = (m: number) => new Date(Date.UTC(2027, 0, 5, 10, m));
  const l = { id: 1, title: "x", starts_at: at(0), duration_min: 60, tracked: true };
  assert.equal(markOf(l, at(-99), at(5), at(300)), "joined");
  assert.equal(markOf(l, at(-99), null, at(300)), "absent");
  assert.equal(markOf(l, at(-99), null, at(20)), "live");
  assert.equal(markOf(l, at(-99), null, at(-60)), "coming");
  assert.equal(markOf(l, at(120), null, at(300)), "unpaid"); // paid after it ended
  assert.equal(markOf({ ...l, tracked: false }, at(-99), null, at(300)), "unrecorded");

  await q("INSERT INTO classes(name,monthly_fee) VALUES('Maths',1000)");
  await q("INSERT INTO lessons(class_id,title,starts_at,duration_min) VALUES(2,'Old','2026-03-01T05:00:00Z',60),(2,'Next month','2026-03-31T18:30:00Z',60)");
  await q("INSERT INTO access(user_id,class_id,month,created_at) VALUES(1,2,'2026-03','2026-02-28'),(2,2,'2026-03','2026-02-28')");
  const [{ id }] = await q("SELECT id FROM lessons WHERE title='Old'");
  await recordJoin(id, 1); await recordJoin(id, 1);
  const r = await classAttendance(2, "2026-03");
  assert.deepEqual(r.lessons.map((x) => x.title), ["Old"]);
  assert.deepEqual(r.rows.map((x) => [x.name, x.cells[0].mark, x.joined, x.held]), [["Amal", "joined", 1, 1], ["Bimal", "absent", 0, 1]]);
  assert.equal((await q("SELECT times FROM joins"))[0].times, 2);
});
test("bulk send: test mode, live, errors, limit, opt-out, reports", async () => {
  const [t] = await listTemplates();
  const vars = { "1": "{name}", "2": "Physics", "3": "Monday\n5pm" };
  assert.equal(render(t, vars, "Amal"), "Hello Amal, your Physics class is on Monday 5pm. Log in to the class site to join.");
  const people = [1, 2, 3, 4].map((n) => ({ phone: "9470000000" + n, name: "P" + n }));
  const state = async (id: number) => (await q("SELECT status FROM campaign_messages WHERE campaign_id=$1 ORDER BY id", [id])).map((r) => r.status);
  const test1 = await createCampaign("k0", "x", t, vars, people);
  await runCampaign(test1);
  assert.deepEqual([got.length, new Set(await state(test1)).size, (await state(test1))[0]], [0, 1, "simulated"]);

  Object.assign(process.env, { WHATSAPP_TOKEN: "t", WHATSAPP_PHONE_NUMBER_ID: "1", WHATSAPP_BUSINESS_ACCOUNT_ID: "2", WHATSAPP_API_BASE: `http://127.0.0.1:${(fake.address() as AddressInfo).port}` });
  const id = await createCampaign("k1", "x", t, vars, people);
  assert.equal(await createCampaign("k1", "x", t, vars, people), id);
  await applyWebhook({ entry: [{ changes: [{ value: { messages: [{ from: "94700000004", text: { body: " Stop " } }] } }] }] });
  mode = "limit"; await runCampaign(id);
  assert.equal((await q("SELECT status FROM campaigns WHERE id=$1", [id]))[0].status, "paused");
  assert.deepEqual(await state(id), ["queued", "queued", "queued", "skipped"]);
  mode = "ok"; await Promise.all([runCampaign(id), runCampaign(id)]);
  assert.deepEqual(await state(id), ["sent", "sent", "failed", "skipped"]);
  assert.deepEqual(got.map((m) => m.to).sort(), ["94700000001", "94700000002"]);
  assert.equal(got[0].template.components[0].parameters[2].text, "Monday 5pm");

  const report = (status: string) => applyWebhook({ entry: [{ changes: [{ value: { statuses: [{ id: "wamid.94700000001", status }] } }] }] });
  await report("read"); await report("delivered");
  assert.equal((await state(id))[0], "read");
  const raw = "{}", sig = "sha256=" + createHmac("sha256", "app").update(raw).digest("hex");
  assert.deepEqual([verifyWebhook(raw, sig), verifyWebhook("{ }", sig), verifyWebhook(raw, null)], [true, false, false]);
});

test("the teacher can edit students, and deleting takes everything of theirs and nothing else", async () => {
  const { bulkAccess, deleteStudents, editStudent } = await import("../lib/students.ts");
  const [boss] = await q("INSERT INTO users(phone,name,password_hash,role) VALUES('94770000090','Boss','x','admin') RETURNING id");
  const [a, b, c] = (await q("INSERT INTO users(phone,name,password_hash) VALUES('94770000091','Dilan','x'),('94770000092','Esha','x'),('94770000093','Farah','x') RETURNING id")).map((r) => r.id);
  assert.match((await editStudent(a, "Dilan", "0770000092", false))!, /already uses/);
  assert.match((await editStudent(a, "Dilan", "12", false))!, /valid mobile/);
  assert.match((await editStudent(boss.id, "X", "0770000099", false))!, /no longer exists/);
  assert.equal(await editStudent(a, "Dilan P", "077 000 0094", true), null);
  assert.deepEqual((await q("SELECT name,phone,wa_opt_in FROM users WHERE id=$1", [a]))[0], { name: "Dilan P", phone: "94770000094", wa_opt_in: true });
  assert.equal(await bulkAccess([a, b, c, boss.id], 1, "2027-05", true), 3);
  assert.equal(await bulkAccess([c], 1, "2027-05", false), 1);
  assert.deepEqual([await hasAccess(a, 1, "2027-05"), await hasAccess(b, 1, "2027-05"), await hasAccess(c, 1, "2027-05")], [true, true, false]);
  await pay("del", a, "2027-06"); await approvePayment("del"); await pay("keep", b, "2027-06");
  await q("INSERT INTO sessions(token_hash,user_id,expires_at) VALUES('tok',$1,now())", [a]);
  const others = (await q("SELECT count(*)::int AS n FROM users"))[0].n;
  assert.equal(await deleteStudents([a, c, boss.id, 999999]), 2);
  assert.equal((await q("SELECT count(*)::int AS n FROM users"))[0].n, others - 2);
  assert.equal((await q("SELECT 1 FROM payments WHERE id='del'")).length + (await q("SELECT 1 FROM access WHERE user_id=$1", [a])).length + (await q("SELECT 1 FROM sessions WHERE user_id=$1", [a])).length, 0);
  assert.equal((await q("SELECT 1 FROM payments WHERE id='keep'")).length, 1);
  assert.equal(await hasAccess(b, 1, "2027-05"), true);
});

test("incomeInPeriod sums only approved payments in the Sri Lanka date range", async () => {
  const [chem] = await q("INSERT INTO classes(name,monthly_fee) VALUES('Chemistry',3000) RETURNING id");
  await q(
    `INSERT INTO payments(id,user_id,class_id,month,amount,method,status,reviewed_at) VALUES
     ('inc1',2,1,'2028-03',2500,'payhere','approved','2028-03-01T00:00:00+05:30'),
     ('inc2',2,$1,'2028-03',3000,'slip','approved','2028-03-31T23:59:59+05:30'),
     ('inc3',2,1,'2028-04',2500,'payhere','approved','2028-04-01T00:00:00+05:30'),
     ('inc4',2,1,'2028-03',2500,'slip','pending',NULL),
     ('inc5',2,1,'2028-03',2500,'slip','rejected','2028-03-10T12:00:00+05:30'),
     ('inc6',2,1,'2028-03',2500,'payhere','refunded','2028-03-12T12:00:00+05:30')`,
    [chem.id],
  );
  const res = await incomeInPeriod("2028-03-01", "2028-03-31");
  assert.equal(res.total, 5500);
  assert.equal(res.count, 2);
  assert.deepEqual(res.payhere, { total: 2500, count: 1 });
  assert.deepEqual(res.slip, { total: 3000, count: 1 });
  assert.deepEqual(res.byClass, [
    { classId: chem.id, className: "Chemistry", total: 3000, count: 1 },
    { classId: 1, className: "Physics", total: 2500, count: 1 },
  ]);
  const empty = await incomeInPeriod("2028-02-01", "2028-02-29");
  assert.equal(empty.total, 0);
  assert.equal(empty.count, 0);
  assert.deepEqual(empty.byClass, []);
});

test("a wrong database link is explained without revealing its login", () => {
  const good = "postgresql://owner:hunter2@db.example.com/main";
  assert.equal(linkProblem(good), null);
  assert.match(linkProblem("https://github.com/a/b")!, /leads to github\.com$/);
  const mixed = linkProblem("https://github.com/a/b" + good)!;
  assert.match(mixed, /comes later in it/);
  for (const bad of ["https://github.com/a/b" + good, " " + good, "psql '" + good + "'", "hunter2"])
    assert.doesNotMatch(linkProblem(bad)!, /hunter2|owner/);
});
