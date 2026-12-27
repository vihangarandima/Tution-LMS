"use server";
import { createHash, randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import type { Result } from "@/components/ActionForm";
import { aiMcqOn, extractMcqWithGemini } from "@/lib/ai-mcq";
import { closeCheckin, openCheckin, recordCheckin } from "@/lib/attendance";
import { requireAdmin, requireUser, signIn, signOut } from "@/lib/auth";
import { audience, createCampaign, runCampaign } from "@/lib/campaigns";
import { sendChatMessage } from "@/lib/chat";
import { q, tx } from "@/lib/db";
import { canPlay, leaderboard, saveDrive, scoreDrive, starsFor, type GameResult } from "@/lib/game";
import { parseMcqText } from "@/lib/mcq-parser";
import { getPaper, studentPaper } from "@/lib/papers";
import { checkPassword, hashPassword } from "@/lib/password";
import { payhereOn } from "@/lib/payhere";
import { approvePayment, hasAccess } from "@/lib/payments";
import { extractPdfText } from "@/lib/pdf";
import { normalizePhone, parseNumbers } from "@/lib/phone";
import { editDraft, saveAnswers, startQuiz, studentQuiz } from "@/lib/quiz";
import { saveExamSetting } from "@/lib/settings";
import { bulkAccess, deleteStudents, editStudent } from "@/lib/students";
import { addMonths, isMonth, monthName, monthOf, parseLocal } from "@/lib/time";
import { listTemplates } from "@/lib/whatsapp";
import { embedUrl } from "@/lib/video";
import { createMeeting, deleteMeeting, zoomOn } from "@/lib/zoom";

const str = (d: FormData, k: string, max = 200) => String(d.get(k) ?? "").trim().slice(0, max);
const id = (d: FormData, k: string) => { const n = Number(d.get(k)); return Number.isInteger(n) && n > 0 && n < 2 ** 31 ? n : 0; };

export async function register(_: Result, d: FormData): Promise<Result> {
  const name = str(d, "name", 80), phone = normalizePhone(str(d, "phone")), pw = String(d.get("password") ?? "");
  if (!name) return { error: "Enter your name." };
  if (!phone) return { error: "Enter a valid mobile number, like 0771234567." };
  if (pw.length < 8 || pw.length > 200) return { error: "Use a password of at least 8 characters." };
  const [u] = await q("INSERT INTO users(phone,name,password_hash,wa_opt_in) VALUES($1,$2,$3,$4) ON CONFLICT(phone) DO NOTHING RETURNING id",
    [phone, name, await hashPassword(pw), d.get("wa") === "on"]);
  if (!u) return { error: "This number already has an account. Log in instead." };
  await signIn(u.id);
  redirect("/classes");
}

export async function login(_: Result, d: FormData): Promise<Result> {
  const phone = normalizePhone(str(d, "phone"));
  const wrong = { error: "The phone number or password is wrong." };
  if (!phone) return wrong;
  const [f] = await q("SELECT count(*)::int AS n FROM login_failures WHERE phone=$1 AND at > now() - interval '15 minutes'", [phone]);
  if (f.n >= 10) return { error: "Too many wrong tries. Wait 15 minutes and try again." };
  const [u] = await q("SELECT id, role, password_hash FROM users WHERE phone=$1", [phone]);
  if (!u || !(await checkPassword(String(d.get("password") ?? "").slice(0, 200), u.password_hash))) {
    await q("INSERT INTO login_failures(phone) VALUES($1)", [phone]);
    return wrong;
  }
  await q("DELETE FROM login_failures WHERE phone=$1 OR at < now() - interval '1 day'", [phone]);
  await signIn(u.id);
  redirect(u.role === "admin" ? "/admin" : "/classes");
}
export async function logout() { await signOut(); redirect("/login"); }

export async function changePassword(_: Result, d: FormData): Promise<Result> {
  const u = await requireUser(), pw = String(d.get("password") ?? "");
  if (pw.length < 8 || pw.length > 200) return { error: "Use at least 8 characters." };
  if (pw !== String(d.get("again") ?? "")) return { error: "The two new passwords are different." };
  const [f] = await q("SELECT count(*)::int AS n FROM login_failures WHERE phone=$1 AND at > now() - interval '15 minutes'", [u.phone]);
  if (f.n >= 10) return { error: "Too many wrong tries. Wait 15 minutes and try again." };
  const [me] = await q("SELECT password_hash FROM users WHERE id=$1", [u.id]);
  if (!(await checkPassword(String(d.get("current") ?? "").slice(0, 200), me.password_hash))) {
    await q("INSERT INTO login_failures(phone) VALUES($1)", [u.phone]);
    return { error: "Your current password is wrong." };
  }
  await q("UPDATE users SET password_hash=$2 WHERE id=$1", [u.id, await hashPassword(pw)]);
  return { ok: "Password changed." };
}

// ---- Student payments

async function payable(userId: number, d: FormData) {
  const classId = id(d, "class"), month = str(d, "month"), now = monthOf(new Date());
  const [c] = await q("SELECT * FROM classes WHERE id=$1", [classId]);
  if (!c || !isMonth(month) || month < now || month > addMonths(now, 1)) return { error: "This class or month cannot be paid for." };
  if (await hasAccess(userId, classId, month)) return { error: `You have already paid for ${monthName(month)}.` };
  return { c, month };
}

function fileType(b: Buffer) {
  if (b.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return "image/jpeg";
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]))) return "image/png";
  if (b.subarray(0, 5).toString() === "%PDF-") return "application/pdf";
  return null;
}

export async function paySlip(_: Result, d: FormData): Promise<Result> {
  const u = await requireUser(), p = await payable(u.id, d);
  if ("error" in p) return { error: p.error };
  const ref = str(d, "reference", 60), file = d.get("slip");
  if (!ref) return { error: "Enter the reference number on your slip." };
  if (!(file instanceof File) || !file.size) return { error: "Add a photo of your slip." };
  if (file.size > 5 * 1024 * 1024) return { error: "The file is larger than 5 MB. Choose a smaller one." };
  const buf = Buffer.from(await file.arrayBuffer()), type = fileType(buf);
  if (!type) return { error: "Use a JPG, PNG or PDF file." };
  const [row] = await q("INSERT INTO payments(id,user_id,class_id,month,amount,method,reference,slip,slip_type,slip_hash) VALUES($1,$2,$3,$4,$5,'slip',$6,$7,$8,$9) ON CONFLICT DO NOTHING RETURNING id",
    [randomUUID(), u.id, p.c.id, p.month, p.c.monthly_fee, ref, buf, type, createHash("sha256").update(buf).digest("hex")]);
  if (!row) return { error: "Your slip for this month is already being checked." };
  redirect(`/classes/${p.c.id}?month=${p.month}`);
}

export async function payOnline(_: Result, d: FormData): Promise<Result> {
  const u = await requireUser(), p = await payable(u.id, d);
  if ("error" in p) return { error: p.error };
  if (!payhereOn()) return { error: "Online payment is not available. Use a bank slip." };
  const pid = randomUUID();
  await q("INSERT INTO payments(id,user_id,class_id,month,amount,method) VALUES($1,$2,$3,$4,$5,'payhere')", [pid, u.id, p.c.id, p.month, p.c.monthly_fee]);
  redirect(`/pay/online/${pid}`);
}

// ---- Teacher

export async function approveSlip(_: Result, d: FormData): Promise<Result> {
  await requireAdmin();
  const ok = await approvePayment(str(d, "id"));
  revalidatePath("/admin");
  return ok ? null : { error: "This payment was already checked." };
}
export async function rejectSlip(_: Result, d: FormData): Promise<Result> {
  await requireAdmin();
  const note = str(d, "note");
  if (!note) return { error: "Write a reason, so the student knows what to fix." };
  const r = await q("UPDATE payments SET status='rejected', note=$2, reviewed_at=now() WHERE id=$1 AND status='pending' RETURNING id", [str(d, "id"), note]);
  revalidatePath("/admin");
  return r.length ? null : { error: "This payment was already checked." };
}

export async function addClass(_: Result, d: FormData): Promise<Result> {
  await requireAdmin();
  const name = str(d, "name", 80), fee = id(d, "fee");
  if (!name || !fee || fee > 1_000_000) return { error: "Enter a name and a monthly fee in whole rupees." };
  await q("INSERT INTO classes(name,monthly_fee) VALUES($1,$2)", [name, fee]);
  revalidatePath("/admin/classes");
  return { ok: `${name} added.` };
}

export async function addLesson(_: Result, d: FormData): Promise<Result> {
  await requireAdmin();
  const classId = id(d, "class"), title = str(d, "title", 100), start = parseLocal(str(d, "start")), mins = id(d, "mins"), link = str(d, "link", 1000);
  const [c] = await q("SELECT name FROM classes WHERE id=$1", [classId]);
  if (!c || !title || !start || mins < 10 || mins > 600) return { error: "Enter a title, a start time and a length of 10 to 600 minutes." };
  if (start.getTime() < Date.now() - 3600_000) return { error: "The start time is in the past." };
  let meeting: string | null = null;
  if (zoomOn()) {
    try { meeting = await createMeeting(`${c.name}: ${title}`, start, mins); }
    catch (e) { return { error: `The Zoom meeting was not created. ${(e as Error).message}` }; }
  } else if (!URL.canParse(link) || new URL(link).protocol !== "https:") return { error: "Paste the full meeting link, starting with https://" };
  await q("INSERT INTO lessons(class_id,title,starts_at,duration_min,zoom_meeting_id,manual_url) VALUES($1,$2,$3,$4,$5,$6)", [classId, title, start, mins, meeting, meeting ? null : link]);
  revalidatePath("/admin/classes", "layout");
  return { ok: "Lesson added." };
}

export async function deleteLesson(_: Result, d: FormData): Promise<Result> {
  await requireAdmin();
  const [l] = await q("SELECT id, zoom_meeting_id FROM lessons WHERE id=$1", [id(d, "id")]);
  if (l?.zoom_meeting_id) {
    try { await deleteMeeting(l.zoom_meeting_id); } catch (e) { return { error: `The lesson was not deleted. ${(e as Error).message}` }; }
  }
  if (l) await q("DELETE FROM lessons WHERE id=$1", [l.id]);
  revalidatePath("/admin/classes", "layout");
  return null;
}

export async function addMaterial(_: Result, d: FormData): Promise<Result> {
  await requireAdmin();
  const classId = id(d, "class"), month = str(d, "month"), kind = str(d, "kind"), title = str(d, "title", 120), url = str(d, "url", 1000);
  if (!title || !isMonth(month) || !(await q("SELECT 1 FROM classes WHERE id=$1", [classId])).length) return { error: "Enter a title and choose a month." };
  let body: string | null = null, file: Buffer | null = null, type: string | null = null;
  if (kind === "video") { if (!embedUrl(url)) return { error: "Paste a YouTube, Vimeo or Google Drive video link." }; }
  else if (kind === "link") { if (!URL.canParse(url) || new URL(url).protocol !== "https:") return { error: "Paste the full link, starting with https://" }; }
  else if (kind === "notice") { body = str(d, "body", 5000); if (!body) return { error: "Write the notice." }; }
  else if (kind === "file") {
    const f = d.get("file");
    if (!(f instanceof File) || !f.size) return { error: "Choose a file." };
    if (f.size > 20 * 1024 * 1024) return { error: "The file is larger than 20 MB. Choose a smaller one." };
    file = Buffer.from(await f.arrayBuffer()); type = fileType(file);
    if (!type) return { error: "Use a PDF, JPG or PNG file." };
  } else return { error: "Choose what to add." };
  await q("INSERT INTO materials(class_id,month,kind,title,url,body,file,file_type) VALUES($1,$2,$3,$4,$5,$6,$7,$8)", [classId, month, kind, title, kind === "video" || kind === "link" ? url : null, body, file, type]);
  revalidatePath("/admin/classes", "layout");
  return { ok: `${title} added for ${monthName(month)}.` };
}
export async function deleteMaterial(_: Result, d: FormData): Promise<Result> {
  await requireAdmin();
  await q("DELETE FROM materials WHERE id=$1", [id(d, "id")]);
  revalidatePath("/admin/classes", "layout");
  return null;
}

// ---- Quizzes

export async function addQuiz(_: Result, d: FormData): Promise<Result> {
  await requireAdmin();
  const classId = id(d, "class"), title = str(d, "title", 120), month = str(d, "month"), mins = str(d, "minutes"), closes = str(d, "closes");
  if (!title || !isMonth(month) || !(await q("SELECT 1 FROM classes WHERE id=$1", [classId])).length) return { error: "Enter a title and choose a month." };
  const minutes = mins ? id(d, "minutes") : null, close = closes ? parseLocal(closes) : null;
  if (mins && (!minutes || minutes > 600)) return { error: "The time limit must be 1 to 600 minutes." };
  if (closes && (!close || close.getTime() < Date.now())) return { error: "The closing time must be in the future." };
  const [z] = await q("INSERT INTO quizzes(class_id,month,title,minutes,closes_at) VALUES($1,$2,$3,$4,$5) RETURNING id", [classId, month, title, minutes, close]);
  redirect(`/admin/quizzes/${z.id}`);
}
const PUBLISHED = { error: "This quiz is published, so its questions can’t change." };
export async function addQuestion(_: Result, d: FormData): Promise<Result> {
  await requireAdmin();
  const quiz = id(d, "quiz"), text = str(d, "text", 2000), f = d.get("image");
  const all = [0, 1, 2, 3, 4].map((n) => str(d, `option${n}`, 300)), options = all.filter(Boolean), right = all[Number(d.get("correct"))];
  if (options.length < 2) return { error: "Write at least two answers." };
  if (new Set(options).size < options.length) return { error: "Two answers are the same. Change one." };
  if (!right) return { error: "The answer marked correct is empty." };
  let image: Buffer | null = null, type: string | null = null;
  if (f instanceof File && f.size) {
    if (f.size > 5 * 1024 * 1024) return { error: "The photo is larger than 5 MB. Choose a smaller one." };
    image = Buffer.from(await f.arrayBuffer()); type = fileType(image);
    if (!type?.startsWith("image/")) return { error: "Use a JPG or PNG photo." };
  }
  if (!text && !image) return { error: "Write the question or add a photo of it." };
  const ok = await editDraft(quiz, (t) => t("INSERT INTO questions(quiz_id,pos,text,options,correct,image,image_type) SELECT $1::int, COALESCE(max(pos),0)+1, $2::text, $3::text, $4::int, $5::bytea, $6::text FROM questions WHERE quiz_id=$1::int",
    [quiz, text, JSON.stringify(options), options.indexOf(right), image, type]));
  revalidatePath(`/admin/quizzes/${quiz}`);
  return ok ? { ok: "Question added." } : PUBLISHED;
}
export async function deleteQuestion(_: Result, d: FormData): Promise<Result> {
  await requireAdmin();
  const quiz = id(d, "quiz"), ok = await editDraft(quiz, (t) => t("DELETE FROM questions WHERE id=$1 AND quiz_id=$2", [id(d, "id"), quiz]));
  revalidatePath(`/admin/quizzes/${quiz}`);
  return ok ? null : PUBLISHED;
}
export async function publishQuiz(_: Result, d: FormData): Promise<Result> {
  await requireAdmin();
  const quiz = id(d, "quiz");
  let count = 0;
  const ok = await editDraft(quiz, async (t) => {
    count = (await t("SELECT count(*)::int AS n FROM questions WHERE quiz_id=$1", [quiz]))[0].n;
    if (count) await t("UPDATE quizzes SET published=true WHERE id=$1", [quiz]);
  });
  revalidatePath(`/admin/quizzes/${quiz}`);
  return ok && !count ? { error: "Add at least one question first." } : null;
}
export async function unpublishQuiz(_: Result, d: FormData): Promise<Result> {
  await requireAdmin();
  const quiz = id(d, "quiz");
  const r = await q("UPDATE quizzes SET published=false WHERE id=$1 AND NOT EXISTS (SELECT 1 FROM attempts WHERE quiz_id=$1) RETURNING id", [quiz]);
  revalidatePath(`/admin/quizzes/${quiz}`);
  return r.length ? null : { error: "A student has already started this quiz." };
}
export async function deleteQuiz(_: Result, d: FormData): Promise<Result> {
  await requireAdmin();
  const [z] = await q("DELETE FROM quizzes WHERE id=$1 RETURNING class_id", [id(d, "quiz")]);
  redirect(z ? `/admin/classes/${z.class_id}` : "/admin/classes");
}
export async function resetAttempt(_: Result, d: FormData): Promise<Result> {
  await requireAdmin();
  const quiz = id(d, "quiz");
  await q("DELETE FROM attempts WHERE quiz_id=$1 AND user_id=$2", [quiz, id(d, "user")]);
  revalidatePath(`/admin/quizzes/${quiz}`);
  return null;
}
export async function beginQuiz(_: Result, d: FormData): Promise<Result> {
  const u = await requireUser(), quiz = id(d, "quiz");
  const ok = await startQuiz(u.id, quiz);
  revalidatePath(`/quiz/${quiz}`);
  return ok ? null : { error: "This quiz is not open." };
}
/** Called by the quiz page after each tap, and once more to hand in. */
export async function answerQuiz(quiz: number, answers: Record<string, number>, done: boolean): Promise<boolean> {
  const u = await requireUser();
  return saveAnswers(u.id, quiz, answers && typeof answers === "object" ? answers : {}, done === true);
}

export async function setAccess(_: Result, d: FormData): Promise<Result> {
  await requireAdmin();
  const u = id(d, "user"), c = id(d, "class"), m = str(d, "month");
  if (!isMonth(m) || !(await q("SELECT 1 FROM users, classes WHERE users.id=$1 AND users.role='student' AND classes.id=$2", [u, c])).length) return { error: "Choose a class and month." };
  if (d.get("remove")) await q("DELETE FROM access WHERE user_id=$1 AND class_id=$2 AND month=$3", [u, c, m]);
  else await q("INSERT INTO access(user_id,class_id,month) VALUES($1,$2,$3) ON CONFLICT DO NOTHING", [u, c, m]);
  revalidatePath("/admin/students", "layout");
  return { ok: d.get("remove") ? "Access removed." : "Access opened." };
}

export async function saveStudent(_: Result, d: FormData): Promise<Result> {
  await requireAdmin();
  const error = await editStudent(id(d, "user"), str(d, "name", 80), str(d, "phone"), d.get("wa") === "on");
  if (error) return { error };
  revalidatePath("/admin/students", "layout");
  return { ok: "Changes saved." };
}
export async function deleteStudent(_: Result, d: FormData): Promise<Result> {
  await requireAdmin();
  if (d.get("sure") !== "on") return { error: "Tick the box to confirm." };
  await deleteStudents([id(d, "user")]);
  revalidatePath("/admin", "layout");
  redirect("/admin/students");
}
/** One action for every ticked student. */
export async function bulkStudents(_: Result, d: FormData): Promise<Result> {
  await requireAdmin();
  const ids = [...new Set(d.getAll("ids").map(Number))].filter((n) => Number.isInteger(n) && n > 0 && n < 2 ** 31).slice(0, 1000), what = str(d, "do");
  if (!ids.length) return { error: "Select at least one student." };
  const some = (n: number) => `${n} student${n === 1 ? "" : "s"}`;
  if (what === "delete") {
    if (d.get("sure") !== "on") return { error: "Tick the box to confirm." };
    const n = await deleteStudents(ids);
    revalidatePath("/admin", "layout");
    return { ok: `${some(n)} deleted.` };
  }
  const c = id(d, "class"), m = str(d, "month");
  if ((what !== "open" && what !== "remove") || !isMonth(m) || !(await q("SELECT 1 FROM classes WHERE id=$1", [c])).length) return { error: "Choose a class and month." };
  const n = await bulkAccess(ids, c, m, what === "open");
  revalidatePath("/admin/students", "layout");
  return { ok: what === "open" ? `Class opened for ${some(n)}.` : `Access removed for ${some(n)}.` };
}

export async function resetPassword(_: Result, d: FormData): Promise<Result> {
  await requireAdmin();
  const pw = String(d.get("password") ?? ""), u = id(d, "user");
  if (pw.length < 8 || pw.length > 200) return { error: "Use at least 8 characters." };
  const hash = await hashPassword(pw);
  await tx(async (t) => {
    const [r] = await t("UPDATE users SET password_hash=$2 WHERE id=$1 AND role='student' RETURNING phone", [u, hash]);
    if (r) { await t("DELETE FROM sessions WHERE user_id=$1", [u]); await t("DELETE FROM login_failures WHERE phone=$1", [r.phone]); }
  });
  return { ok: "Password changed. Tell the student the new one." };
}

export async function importNumbers(_: Result, d: FormData): Promise<Result> {
  await requireAdmin();
  const name = str(d, "list", 60);
  if (!name) return { error: "Name the list." };
  if (d.get("consent") !== "on") return { error: "Confirm that these people agreed to get messages." };
  const { contacts, skipped } = parseNumbers(String(d.get("numbers") ?? "").slice(0, 2_000_000));
  if (!contacts.length) return { error: "No valid mobile numbers found." };
  if (contacts.length > 20_000) return { error: "Add at most 20,000 numbers at a time." };
  const phones = contacts.map((c) => c.phone);
  await tx(async (t) => {
    await t("INSERT INTO contacts(phone,name) SELECT * FROM unnest($1::text[],$2::text[]) ON CONFLICT(phone) DO UPDATE SET name=CASE WHEN excluded.name<>'' THEN excluded.name ELSE contacts.name END", [phones, contacts.map((c) => c.name)]);
    const [l] = await t("INSERT INTO lists(name) VALUES($1) ON CONFLICT(name) DO UPDATE SET name=excluded.name RETURNING id", [name]);
    await t("INSERT INTO list_members(list_id,phone) SELECT $1::int, * FROM unnest($2::text[]) ON CONFLICT DO NOTHING", [l.id, phones]);
  });
  revalidatePath("/admin/numbers");
  return { ok: `${contacts.length} numbers saved to ${name}.${skipped.length ? ` ${skipped.length} lines were skipped.` : ""}` };
}
export async function removeMember(_: Result, d: FormData): Promise<Result> {
  await requireAdmin();
  await q("DELETE FROM list_members WHERE list_id=$1 AND phone=$2", [id(d, "list"), str(d, "phone")]);
  revalidatePath("/admin/numbers");
  return null;
}
export async function optOut(_: Result, d: FormData): Promise<Result> {
  await requireAdmin();
  const phone = normalizePhone(str(d, "phone"));
  if (!phone) return { error: "Enter a valid mobile number." };
  await q("INSERT INTO opt_outs(phone) VALUES($1) ON CONFLICT DO NOTHING", [phone]);
  revalidatePath("/admin/numbers");
  return { ok: "This number will not be messaged again." };
}

export async function sendBulk(_: Result, d: FormData): Promise<Result> {
  await requireAdmin();
  const key = str(d, "key"), a = await audience(str(d, "audience"));
  if (!/^[\w-]{20,60}$/.test(key) || !a?.people.length) return { error: "Choose a group with at least one person." };
  if (a.people.length !== Number(d.get("count"))) return { error: `This group changed and now has ${a.people.length} people. Reload the page and check it again.` };
  let campaign: number;
  try {
    const t = (await listTemplates()).find((x) => `${x.name}|${x.language}` === d.get("template"));
    const raw = JSON.parse(String(d.get("vars"))) as Record<string, unknown>;
    if (!t) return { error: "This message template is no longer available." };
    const vars = Object.fromEntries(t.vars.map((v) => [v, String(raw[v] ?? "").trim().slice(0, 300)]));
    if (Object.values(vars).some((v) => !v)) return { error: "Fill in every blank in the message." };
    campaign = await createCampaign(key, a.label, t, vars, a.people);
  } catch (e) { return { error: `The messages were not sent. ${(e as Error).message}` }; }
  after(() => runCampaign(campaign));
  redirect(`/admin/messages/${campaign}`);
}
export async function resumeBulk(_: Result, d: FormData): Promise<Result> {
  await requireAdmin();
  const c = id(d, "id");
  after(() => runCampaign(c));
  return { ok: "Sending the rest." };
}

// ---- MCQ PDF Import

export async function importMcqPaper(_: Result, d: FormData): Promise<Result> {
  await requireAdmin();
  const classId = id(d, "class"), title = str(d, "title", 120), month = str(d, "month"), mins = str(d, "minutes"), closes = str(d, "closes");
  if (!title || !isMonth(month) || !(await q("SELECT 1 FROM classes WHERE id=$1", [classId])).length) return { error: "Enter a title and choose a month." };
  const minutes = mins ? id(d, "minutes") : null, close = closes ? parseLocal(closes) : null;
  if (mins && (!minutes || minutes > 600)) return { error: "The time limit must be 1 to 600 minutes." };
  if (closes && (!close || close.getTime() < Date.now())) return { error: "The closing time must be in the future." };

  let rawText = String(d.get("rawText") ?? "").trim();
  let parsed = [] as ReturnType<typeof parseMcqText>;
  const f = d.get("pdf");
  if (f instanceof File && f.size > 0) {
    if (f.size > 20 * 1024 * 1024) return { error: "The PDF is larger than 20 MB." };
    const bytes = Buffer.from(await f.arrayBuffer());
    const type = fileType(bytes);
    if (type !== "application/pdf") return { error: "Please upload a valid PDF file." };
    const uint8 = new Uint8Array(bytes);
    if (aiMcqOn()) {
      try { parsed = await extractMcqWithGemini(uint8); }
      catch (e) { console.error("gemini mcq import", e); }
    }
    if (!parsed.length) {
      try { rawText = await extractPdfText(uint8); }
      catch { return { error: "Could not read text from this PDF. It may be scanned images — paste the questions in the text box below instead." }; }
    }
  }
  if (!parsed.length) {
    if (!rawText) return { error: "Upload a PDF or paste the MCQ paper text." };
    parsed = parseMcqText(rawText);
  }
  if (!parsed.length) return { error: "No MCQ questions could be detected. Make sure questions are numbered (e.g. 1. ...) with options like (1) ... (2) ... or A. ... B. ..." };

  let quizId: number;
  try {
    quizId = await tx(async (t) => {
      const [z] = await t("INSERT INTO quizzes(class_id,month,title,minutes,closes_at) VALUES($1,$2,$3,$4,$5) RETURNING id", [classId, month, title, minutes, close]);
      for (let i = 0; i < parsed.length; i++) {
        const p = parsed[i];
        await t("INSERT INTO questions(quiz_id,pos,text,options,correct) VALUES($1,$2,$3,$4,$5)", [z.id, i + 1, p.text, JSON.stringify(p.options), p.correct]);
      }
      return z.id as number;
    });
  } catch (e) {
    console.error("importMcqPaper db", e);
    return { error: `Could not save the imported quiz: ${(e as Error).message}` };
  }
  redirect(`/admin/quizzes/${quizId}?imported=${parsed.length}`);
}

export async function setQuestionCorrect(_: Result, d: FormData): Promise<Result> {
  await requireAdmin();
  const quiz = id(d, "quiz"), qId = id(d, "id"), correct = Number(d.get("correct"));
  if (!Number.isInteger(correct) || correct < 0 || correct > 4) return { error: "Invalid answer option." };
  const ok = await editDraft(quiz, (t) => t("UPDATE questions SET correct=$1 WHERE id=$2 AND quiz_id=$3 AND $1 < json_array_length(options::json)", [correct, qId, quiz]));
  revalidatePath(`/admin/quizzes/${quiz}`);
  return ok ? { ok: "Answer updated." } : PUBLISHED;
}

export async function updateQuestion(_: Result, d: FormData): Promise<Result> {
  await requireAdmin();
  const quiz = id(d, "quiz"), qId = id(d, "id");
  const text = str(d, "text", 2000).replace(/\u0000/g, "");
  const all = [0, 1, 2, 3, 4].map((n) => str(d, `option${n}`, 300).replace(/\u0000/g, ""));
  const options = all.filter(Boolean);
  const picked = all[Number(d.get("correct"))];
  if (!text) return { error: "Question text cannot be empty." };
  if (options.length < 2) return { error: "Write at least two answers." };
  if (!picked) return { error: "The answer marked correct is empty." };
  const ok = await editDraft(quiz, (t) =>
    t("UPDATE questions SET text=$1, options=$2, correct=$3 WHERE id=$4 AND quiz_id=$5",
      [text, JSON.stringify(options), Math.max(0, options.indexOf(picked)), qId, quiz]),
  );
  revalidatePath(`/admin/quizzes/${quiz}`);
  return ok ? { ok: "Question updated." } : PUBLISHED;
}

// ---- Essay Papers

export async function addPaper(_: Result, d: FormData): Promise<Result> {
  await requireAdmin();
  const classId = id(d, "class"), month = str(d, "month"), title = str(d, "title", 120);
  const instructions = str(d, "instructions", 1000) || null, maxMarks = id(d, "maxMarks") || 100;
  const closes = str(d, "closes"), close = closes ? parseLocal(closes) : null;
  if (!title || !isMonth(month) || !(await q("SELECT 1 FROM classes WHERE id=$1", [classId])).length) return { error: "Enter a title and choose a month." };
  if (maxMarks < 1 || maxMarks > 1000) return { error: "Max marks must be between 1 and 1000." };
  if (closes && (!close || close.getTime() < Date.now())) return { error: "The closing time must be in the future." };
  const f = d.get("file");
  if (!(f instanceof File) || !f.size) return { error: "Upload the exam paper PDF." };
  if (f.size > 20 * 1024 * 1024) return { error: "The PDF is larger than 20 MB." };
  const file = Buffer.from(await f.arrayBuffer()), type = fileType(file);
  if (type !== "application/pdf") return { error: "Essay papers must be a PDF file." };
  const [p] = await q(
    "INSERT INTO papers(class_id,month,title,instructions,max_marks,closes_at,file,file_type) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id",
    [classId, month, title, instructions, maxMarks, close, file, type],
  );
  revalidatePath(`/admin/classes/${classId}`);
  redirect(`/admin/papers/${p.id}`);
}

export async function deletePaper(_: Result, d: FormData): Promise<Result> {
  await requireAdmin();
  const [p] = await q("DELETE FROM papers WHERE id=$1 RETURNING class_id", [id(d, "id")]);
  revalidatePath("/admin/classes", "layout");
  redirect(p ? `/admin/classes/${p.class_id}` : "/admin/classes");
}

export async function submitPaper(_: Result, d: FormData): Promise<Result> {
  const u = await requireUser(), paperId = id(d, "paper");
  const { p } = await studentPaper(u, paperId);
  if (!p) return { error: "You do not have access to this paper." };
  if (p.closed) return { error: "This paper has closed for submissions." };
  const files = d.getAll("pages").filter((x): x is File => x instanceof File && x.size > 0);
  if (!files.length) return { error: "Choose at least one photo of your answer sheet." };
  if (files.length > 10) return { error: "Upload up to 10 photos at a time." };
  const prepared: { buf: Buffer; type: string }[] = [];
  for (const f of files) {
    if (f.size > 5 * 1024 * 1024) return { error: `Photo "${f.name}" is larger than 5 MB.` };
    const buf = Buffer.from(await f.arrayBuffer()), type = fileType(buf);
    if (!type?.startsWith("image/")) return { error: `"${f.name}" must be a JPG or PNG image.` };
    prepared.push({ buf, type });
  }
  const ok = await tx(async (t) => {
    const [existing] = await t("SELECT id, marked_at FROM paper_submissions WHERE paper_id=$1 AND user_id=$2 FOR UPDATE", [p.id, u.id]);
    if (existing?.marked_at) return false;
    let subId: number;
    if (existing) {
      subId = existing.id;
      await t("UPDATE paper_submissions SET submitted_at=now() WHERE id=$1", [subId]);
      await t("DELETE FROM paper_pages WHERE submission_id=$1", [subId]);
    } else {
      const [created] = await t("INSERT INTO paper_submissions(paper_id,user_id) VALUES($1,$2) RETURNING id", [p.id, u.id]);
      subId = created.id;
    }
    for (let i = 0; i < prepared.length; i++) {
      await t("INSERT INTO paper_pages(submission_id,pos,image,image_type) VALUES($1,$2,$3,$4)", [subId, i + 1, prepared[i].buf, prepared[i].type]);
    }
    return true;
  });
  revalidatePath(`/papers/${p.id}`);
  return ok ? { ok: "Your answer sheets were submitted." } : { error: "Your teacher has already marked this paper." };
}

export async function markPaper(_: Result, d: FormData): Promise<Result> {
  await requireAdmin();
  const subId = id(d, "submission"), paperId = id(d, "paper"), rawMarks = str(d, "marks", 10), feedback = str(d, "feedback", 2000) || null;
  const p = await getPaper(paperId);
  if (!p) return { error: "Paper not found." };
  const marks = Number(rawMarks);
  if (rawMarks === "" || !Number.isInteger(marks) || marks < 0 || marks > p.max_marks) return { error: `Marks must be between 0 and ${p.max_marks}.` };
  await q("UPDATE paper_submissions SET marks=$1, feedback=$2, marked_at=now() WHERE id=$3 AND paper_id=$4", [marks, feedback, subId, p.id]);
  revalidatePath(`/admin/papers/${p.id}`);
  return { ok: "Mark saved." };
}

// ---- Lesson game

/** Marks and saves one drive. The teacher can try the game, but is not saved. */
export async function finishDrive(lesson: number, answers: [number, number][], ballots: number): Promise<GameResult | null> {
  const u = await requireUser(), s = scoreDrive(lesson, answers, ballots);
  if (!s || !(await canPlay(u))) return null;
  if (u.role !== "admin") await saveDrive(u.id, s);
  return { points: s.points, correct: s.correct, total: s.total, stars: starsFor(s.correct, s.total), board: await leaderboard(s.lesson) };
}

// ---- Chat Room

export async function sendChat(_: Result, d: FormData): Promise<Result> {
  const u = await requireUser();
  const body = str(d, "body", 2000);
  let image: Buffer | null = null, type: string | null = null;
  const f = d.get("image");
  if (f instanceof File && f.size > 0) {
    if (f.size > 5 * 1024 * 1024) return { error: "The image is larger than 5 MB. Choose a smaller one." };
    image = Buffer.from(await f.arrayBuffer());
    type = fileType(image);
    if (!type?.startsWith("image/")) return { error: "Attach a JPG or PNG image." };
  }
  if (!body && !image) return { error: "Write a message or attach an image." };
  if (u.role === "admin") {
    const studentId = id(d, "student");
    if (!studentId || !(await q("SELECT 1 FROM users WHERE id=$1 AND role='student'", [studentId])).length) return { error: "Student not found." };
    await sendChatMessage(studentId, u, body, image, type);
    revalidatePath(`/admin/chat/${studentId}`);
    revalidatePath("/admin/chat");
  } else {
    await sendChatMessage(u.id, u, body, image, type);
    revalidatePath("/chat");
  }
  return null;
}

// ---- Live Attendance Check-In

export async function startCheckin(_: Result, d: FormData): Promise<Result> {
  await requireAdmin();
  const lessonId = id(d, "lesson"), classId = id(d, "class"), minutes = id(d, "minutes") || 10;
  if (!lessonId) return { error: "Lesson not found." };
  const row = await openCheckin(lessonId, minutes);
  if (!row) return { error: "Lesson not found." };
  revalidatePath(`/admin/attendance/${classId}`);
  return { ok: `Check-in open for ${minutes} minutes.` };
}

export async function stopCheckin(_: Result, d: FormData): Promise<Result> {
  await requireAdmin();
  const lessonId = id(d, "lesson"), classId = id(d, "class");
  if (lessonId) await closeCheckin(lessonId);
  revalidatePath(`/admin/attendance/${classId}`);
  return { ok: "Check-in closed." };
}

export async function markAttendance(_: Result, d: FormData): Promise<Result> {
  const u = await requireUser();
  const lessonId = id(d, "lesson"), code = str(d, "code", 40);
  const [l] = await q<{ class_id: number; starts_at: Date }>("SELECT class_id, starts_at FROM lessons WHERE id=$1", [lessonId]);
  if (!l) return { error: "Lesson not found." };
  const month = monthOf(l.starts_at);
  if (u.role !== "admin" && !(await hasAccess(u.id, l.class_id, month))) return { error: "Pay for this month first to mark attendance." };
  const res = await recordCheckin(lessonId, u.id, code);
  if (res === "invalid") return { error: "This attendance link is invalid." };
  if (res === "closed") return { error: "This attendance link has closed." };
  revalidatePath(`/attend/${lessonId}`);
  revalidatePath(`/admin/attendance/${l.class_id}`);
  return { ok: "Attendance marked!" };
}

// ---- Exam Countdown Settings

export async function saveExamCountdown(_: Result, d: FormData): Promise<Result> {
  await requireAdmin();
  const title = str(d, "title", 80), date = str(d, "date", 20);
  const ok = await saveExamSetting(title, date);
  if (!ok) return { error: "Pick a valid exam date." };
  revalidatePath("/admin");
  revalidatePath("/classes");
  return { ok: "Exam countdown saved." };
}
