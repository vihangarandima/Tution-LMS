import Link from "next/link";
import { notFound } from "next/navigation";
import { deleteStudent, resetPassword, saveStudent, setAccess } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { requireAdmin } from "@/lib/auth";
import { q } from "@/lib/db";
import { showPhone } from "@/lib/phone";
import { addMonths, monthName, monthOf, showClock, showDate, showTime } from "@/lib/time";

export default async function Student({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const id = Number((await params).id), now = monthOf(new Date());
  if (!Number.isInteger(id) || id < 1 || id > 2 ** 31 - 1) notFound();
  const [[s], access, payments, joins, marks, classes] = await Promise.all([
    q("SELECT id,name,phone,wa_opt_in,created_at, EXISTS(SELECT 1 FROM opt_outs o WHERE o.phone=users.phone) AS stopped FROM users WHERE id=$1 AND role='student'", [id]),
    q("SELECT a.month, a.payment_id, c.name AS class, c.id AS class_id FROM access a JOIN classes c ON c.id=a.class_id WHERE a.user_id=$1 ORDER BY a.month DESC, c.name", [id]),
    q("SELECT p.id,p.month,p.amount,p.method,p.status,p.reference,p.created_at,p.slip IS NOT NULL AS has_slip,c.name AS class FROM payments p JOIN classes c ON c.id=p.class_id WHERE p.user_id=$1 ORDER BY p.created_at DESC", [id]),
    q("SELECT l.id,l.title,l.starts_at,j.first_at,c.name AS class FROM joins j JOIN lessons l ON l.id=j.lesson_id JOIN classes c ON c.id=l.class_id WHERE j.user_id=$1 ORDER BY l.starts_at DESC", [id]),
    q("SELECT z.id,z.title,a.score,a.total,a.submitted_at FROM attempts a JOIN quizzes z ON z.id=a.quiz_id WHERE a.user_id=$1 AND a.submitted_at IS NOT NULL ORDER BY a.submitted_at DESC", [id]),
    q("SELECT id,name FROM classes ORDER BY name"),
  ]);
  if (!s) notFound();
  const hidden = <input type="hidden" name="user" value={s.id} />;
  return <>
    <p><Link href="/admin/students">Back to students</Link></p>
    <h1>{s.name}</h1>
    <dl className="card details">
      <div><dt>Joined</dt><dd>{showDate(s.created_at)}, {showClock(s.created_at)}</dd></div>
      <div><dt>Mobile number</dt><dd><a href={`tel:+${s.phone}`}>{showPhone(s.phone)}</a></dd></div>
      <div><dt>WhatsApp messages</dt><dd>{s.stopped ? "Asked to stop" : s.wa_opt_in ? "Agreed" : "Not agreed"}</dd></div>
      <div><dt>Student ID</dt><dd>{s.id}</dd></div>
    </dl>
    <div className="cols">
      <section className="card"><h2 className="flush gap">Edit details</h2><ActionForm action={saveStudent} submit="Save changes">{hidden}
        <label>Full name<input name="name" defaultValue={s.name} required maxLength={80} autoComplete="off" /></label>
        <label>Mobile number<input name="phone" type="tel" defaultValue={showPhone(s.phone)} required autoComplete="off" /></label>
        <label className="check"><input type="checkbox" name="wa" defaultChecked={s.wa_opt_in} /> Student agreed to WhatsApp messages</label>
        <p className="hint">The student logs in with this mobile number.</p></ActionForm></section>
      <section className="card"><h2 className="flush gap">Class access</h2>
        <div className="row gap">{access.length ? access.map((a) => <span className={`tag ${a.month >= now ? "good" : ""}`} key={a.class_id + a.month}>{a.class}, {monthName(a.month)}{a.payment_id ? "" : ", free"}</span>) : <span className="tag bad">Not paid</span>}</div>
        <ActionForm action={setAccess} submit="Save access">{hidden}
          <label>Class<select name="class">{classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          <label>Month<select name="month">{[now, addMonths(now, 1)].map((m) => <option key={m} value={m}>{monthName(m)}</option>)}</select></label>
          <label>Action<select name="remove"><option value="">Open without payment (free card)</option><option value="1">Remove access</option></select></label></ActionForm></section>
    </div>
    <h2>Payments</h2>
    <div className="card">{payments.length ? payments.map((p) => <div className="lesson first" key={p.id}><div><strong>Rs. {p.amount.toLocaleString("en")}</strong><br /><span className="hint">{p.class}, {monthName(p.month)}<br />{p.method === "slip" ? `Bank slip ${p.reference ?? ""}` : "PayHere"}, {showDate(p.created_at)}</span></div>
      <div className="row">{p.has_slip && <a href={`/admin/slips/${p.id}`} target="_blank">Open slip</a>}<span className={`tag ${p.status === "approved" ? "good" : p.status === "pending" ? "wait" : "bad"}`}>{p.status}</span></div></div>) : "No payments yet."}</div>
    <div className="cols">
      <section><h2>Live classes joined</h2><div className="card">{joins.length ? joins.map((j) => <div className="lesson first" key={j.id}><div><strong>{j.title}</strong><br /><span className="hint">{j.class}, {showTime(j.starts_at)}</span></div><span className="hint">Joined {showClock(j.first_at)}</span></div>) : "None yet."}</div></section>
      <section><h2>Quiz marks</h2><div className="card">{marks.length ? marks.map((m) => <div className="lesson first" key={m.id}><div><strong>{m.title}</strong><br /><span className="hint">{showDate(m.submitted_at)}</span></div><strong>{m.score}/{m.total}</strong></div>) : "None yet."}</div></section>
    </div>
    <h2>Password and account</h2>
    <div className="cols">
      <section className="card"><ActionForm action={resetPassword} submit="Set password" tone="quiet">{hidden}
        <label>New password<input name="password" minLength={8} required autoComplete="off" /></label>
        <p className="hint">Passwords are stored scrambled, so nobody can see the old one. You can set a new one here.</p></ActionForm></section>
      <section className="card"><details><summary className="warn">Delete this student</summary><ActionForm action={deleteStudent} submit="Delete student" tone="danger">{hidden}
        <p className="note bad"><strong>This cannot be undone.</strong> It deletes the account, {payments.length} payment{payments.length === 1 ? "" : "s"} with any slips, and all marks and attendance.</p>
        <label className="check"><input type="checkbox" name="sure" required /> Yes, delete {s.name} for good</label></ActionForm></details></section>
    </div>
  </>;
}
