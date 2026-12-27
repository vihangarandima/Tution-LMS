import test from "node:test";
import assert from "node:assert/strict";
process.env.PGLITE_DIR = "memory://";
delete process.env.DATABASE_URL;

const { parseMcqText } = await import("../lib/mcq-parser.ts");
const { q } = await import("../lib/db.ts");
const { sendChatMessage, getChatMessages, listChatThreads, unreadChatCount } = await import("../lib/chat.ts");
const { canPlay, leaderboard, saveDrive, scoreDrive, starsFor } = await import("../lib/game.ts");
const { LESSONS } = await import("../lib/game-lessons.ts");
const { monthOf } = await import("../lib/time.ts");
const { canViewPage, getSubmission, studentPaper } = await import("../lib/papers.ts");
const { closeCheckin, openCheckin, recordCheckin, classAttendance } = await import("../lib/attendance.ts");
const { getExamSetting, saveExamSetting } = await import("../lib/settings.ts");
const { normalizeAiQuestions } = await import("../lib/ai-mcq.ts");

test("parseMcqText parses numbered questions, inline/multiline options, and answer keys", () => {
  const sample = `
1. What is the capital of Sri Lanka?
(1) Galle
(2) Sri Jayawardenepura Kotte
(3) Kandy
(4) Jaffna

2. Which branch makes laws?
(1) Executive  (2) Legislature  (3) Judiciary  (4) Media

3. Democracy means rule by the:
A. King
B. Army
C. People
D. Court
Ans: C

Answer Key:
1. 2
2. 1
`;
  const parsed = parseMcqText(sample);
  assert.equal(parsed.length, 3);
  assert.equal(parsed[0].text, "What is the capital of Sri Lanka?");
  assert.deepEqual(parsed[0].options, ["Galle", "Sri Jayawardenepura Kotte", "Kandy", "Jaffna"]);
  assert.equal(parsed[0].correct, 1);
  assert.equal(parsed[0].hasAnswer, true);

  assert.equal(parsed[1].options.length, 4);
  assert.equal(parsed[1].options[1], "Legislature");
  assert.equal(parsed[1].correct, 0);

  assert.equal(parsed[2].correct, 2);
  assert.equal(parsed[2].hasAnswer, true);

  // Null bytes from Sinhala/complex-script PDF extraction must be stripped for PostgreSQL
  const withNull = parseMcqText("1. ව\u0000වස්ථාව?\n(1) අ\u0000\n(2) ආ");
  assert.equal(withNull.length, 1);
  assert.equal(withNull[0].text.includes("\u0000"), false);
  assert.equal(withNull[0].options[0].includes("\u0000"), false);
});

test("chat messages support unread counts and thread inbox", async () => {
  const [admin] = await q("INSERT INTO users(phone,name,password_hash,role) VALUES('94771000001','Sir','x','admin') RETURNING id");
  const [s1] = await q("INSERT INTO users(phone,name,password_hash,role) VALUES('94771000002','Nimal','x','student') RETURNING id");

  await sendChatMessage(s1.id, { id: s1.id, role: "student" }, "Sir, I have a question on essay 1");
  assert.equal(await unreadChatCount({ id: admin.id, role: "admin" }), 1);
  assert.equal(await unreadChatCount({ id: s1.id, role: "student" }), 0);

  const threads = await listChatThreads();
  assert.equal(threads.length, 1);
  assert.equal(threads[0].student_name, "Nimal");
  assert.equal(threads[0].unread, 1);

  const adminMsgs = await getChatMessages(s1.id, "admin");
  assert.equal(adminMsgs.length, 1);
  assert.equal(await unreadChatCount({ id: admin.id, role: "admin" }), 0);

  await sendChatMessage(s1.id, { id: admin.id, role: "admin" }, "Sure, ask away!");
  assert.equal(await unreadChatCount({ id: s1.id, role: "student" }), 1);
  await getChatMessages(s1.id, "student");
  assert.equal(await unreadChatCount({ id: s1.id, role: "student" }), 0);
});

test("the game has all 15 syllabus lessons with complete questions", () => {
  assert.deepEqual(LESSONS.map((l) => l.n), Array.from({ length: 15 }, (_, i) => i + 1));
  for (const l of LESSONS) {
    assert.equal(l.questions.length, 10, l.title);
    assert.equal(new Set(l.questions.map((x) => x.text)).size, 10, l.title);
    for (const x of l.questions) { assert.equal(new Set(x.options).size, 3, x.text); assert.ok(x.why && x.options.every(Boolean), x.text); }
  }
});

test("a drive is marked on the server, and impossible ones are refused", () => {
  const all = (option: number) => Array.from({ length: 10 }, (_, i) => [i, option]);
  assert.deepEqual(scoreDrive(1, all(0), 4), { lesson: 1, correct: 10, best: 10, total: 10, points: 1920 });
  assert.equal(scoreDrive(1, all(0), 9999)?.points, 1900 + 300);
  assert.equal(scoreDrive(1, [[0, 0], [1, 1], [2, 2], [3, 1]], 0)?.points, 100); // three wrong end it
  assert.equal(scoreDrive(1, all(1), 0), null); // went on after three wrong
  assert.equal(scoreDrive(1, [[0, 0]], 0), null); // stopped half way
  assert.equal(scoreDrive(1, [[0, 0], [0, 0]], 0), null); // same question twice
  assert.equal(scoreDrive(16, all(0), 0), null);
  assert.equal(scoreDrive(1, "x", 0), null);
  assert.deepEqual([10, 8, 5, 4].map((n) => starsFor(n, 10)), [3, 2, 1, 0]);
});

test("the game opens with payment for this month, and the board keeps each best score", async () => {
  const [s1] = await q("SELECT id FROM users WHERE phone='94771000002'");
  const [s2] = await q("INSERT INTO users(phone,name,password_hash,role) VALUES('94771000003','Kamani','x','student') RETURNING id");
  const [c] = await q("INSERT INTO classes(name,monthly_fee) VALUES('PolSci',2500) RETURNING id");
  await q("INSERT INTO access(user_id,class_id,month) VALUES($1,$2,'2020-01'),($3,$2,$4)", [s1.id, c.id, s2.id, monthOf(new Date())]);
  assert.equal(await canPlay({ id: s1.id, role: "student" }), false);
  assert.equal(await canPlay({ id: s2.id, role: "student" }), true);
  assert.equal(await canPlay({ id: s1.id, role: "admin" }), true);

  const drive = { lesson: 3, correct: 5, total: 10, best: 2 };
  await saveDrive(s1.id, { ...drive, points: 300 });
  await saveDrive(s1.id, { ...drive, points: 520 });
  await saveDrive(s2.id, { ...drive, points: 680 });
  assert.deepEqual((await leaderboard(3)).map((r) => [r.place, r.name, r.points]), [[1, "Kamani", 680], [2, "Nimal", 520]]);
  assert.equal((await leaderboard(4)).length, 0);
});

test("essay paper access and page visibility respect payment and ownership", async () => {
  const [admin] = await q("SELECT id FROM users WHERE phone='94771000001'");
  const [s1] = await q("SELECT id FROM users WHERE phone='94771000002'");
  const [s2] = await q("SELECT id FROM users WHERE phone='94771000003'");
  const [c] = await q("SELECT id FROM classes WHERE name='PolSci'");
  const [p] = await q("INSERT INTO papers(class_id,month,title,max_marks,file,file_type) VALUES($1,'2026-12','Essay 1',100,$2,'application/pdf') RETURNING id", [c.id, Buffer.from("%PDF-1.4")]);

  assert.ok((await studentPaper({ id: s1.id, role: "student" }, p.id)).pay);
  assert.ok((await studentPaper({ id: admin.id, role: "admin" }, p.id)).p);

  await q("INSERT INTO access(user_id,class_id,month) VALUES($1,$2,'2026-12')", [s1.id, c.id]);
  assert.ok((await studentPaper({ id: s1.id, role: "student" }, p.id)).p);

  const [sub] = await q("INSERT INTO paper_submissions(paper_id,user_id) VALUES($1,$2) RETURNING id", [p.id, s1.id]);
  const [pg] = await q("INSERT INTO paper_pages(submission_id,pos,image,image_type) VALUES($1,1,$2,'image/jpeg') RETURNING id", [sub.id, Buffer.from([0xff, 0xd8, 0xff])]);

  const loaded = await getSubmission(p.id, s1.id);
  assert.equal(loaded?.pages.length, 1);
  assert.ok(await canViewPage({ id: s1.id, role: "student" }, pg.id));
  assert.ok(await canViewPage({ id: admin.id, role: "admin" }, pg.id));
  assert.equal(await canViewPage({ id: s2.id, role: "student" }, pg.id), null);
});

test("mid-class check-in link marks attendance and updates classAttendance", async () => {
  const [s1] = await q("SELECT id FROM users WHERE phone='94771000002'");
  const [c] = await q("SELECT id FROM classes WHERE name='PolSci'");
  const [l] = await q("INSERT INTO lessons(class_id,title,starts_at,duration_min,tracked) VALUES($1,'Week 1',now(),120,true) RETURNING id", [c.id]);

  const opened = await openCheckin(l.id, 10);
  assert.ok(opened?.checkin_code);
  assert.equal(await recordCheckin(l.id, s1.id, "WRONGCODE"), "invalid");
  assert.equal(await recordCheckin(l.id, s1.id, opened!.checkin_code), "ok");

  const att = await classAttendance(c.id, new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 7));
  const row = att.rows.find((r) => r.id === s1.id);
  const idx = att.lessons.findIndex((x) => x.id === l.id);
  assert.ok(row?.cells[idx]?.checkedInAt);
  assert.equal(row?.cells[idx]?.mark, "joined");

  await closeCheckin(l.id);
  assert.equal(await recordCheckin(l.id, s1.id, opened!.checkin_code), "closed");
});

test("exam countdown settings save and validate dates", async () => {
  assert.equal(await saveExamSetting("2027 A/L", "not-a-date"), false);
  assert.equal(await saveExamSetting("2027 A/L Political Science", "2027-08-02"), true);
  assert.deepEqual(await getExamSetting(), { title: "2027 A/L Political Science", date: "2027-08-02" });
});

test("normalizeAiQuestions cleans null bytes and validates structure", () => {
  const res = normalizeAiQuestions([
    { text: "ව්‍යවස්ථාව?\u0000", options: ["එක", "දෙක\u0000", "තුන", "හතර"], correct: 2, hasAnswer: true },
    { text: "Invalid only one option", options: ["Only"], correct: 0, hasAnswer: false },
    { text: "No key", options: ["A", "B"], correct: 1, hasAnswer: false },
  ]);
  assert.equal(res.length, 2);
  assert.equal(res[0].text, "ව්‍යවස්ථාව?");
  assert.equal(res[0].options[1], "දෙක");
  assert.equal(res[0].correct, 2);
  assert.equal(res[0].hasAnswer, true);
  assert.equal(res[1].correct, 0);
  assert.equal(res[1].hasAnswer, false);
});
