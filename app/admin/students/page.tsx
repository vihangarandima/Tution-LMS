import { ActionForm } from "@/components/ActionForm";
import { resetPassword, setAccess } from "@/app/actions";
import { requireAdmin } from "@/lib/auth";
import { q } from "@/lib/db";
import { showPhone } from "@/lib/phone";
import { addMonths, monthName, monthOf } from "@/lib/time";

export default async function Students({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  await requireAdmin();
  const find = String((await searchParams).q ?? "").trim().slice(0, 80), digits = find.replace(/\D/g, "").replace(/^0/, ""), now = monthOf(new Date());
  const [students, classes] = await Promise.all([
    q("SELECT id,name,phone FROM users WHERE role='student' AND ($1='' OR strpos(lower(name),lower($1))>0 OR ($2<>'' AND strpos(phone,$2)>0)) ORDER BY name LIMIT 100", [find, digits]),
    q("SELECT id,name FROM classes ORDER BY name"),
  ]);
  const access = await q("SELECT a.*, c.name AS class FROM access a JOIN classes c ON c.id=a.class_id WHERE a.month>=$1 AND a.user_id=ANY($2::int[]) ORDER BY a.month, c.name", [now, students.map((s) => s.id)]);
  return <>
    <h1>Students</h1>
    <form className="row" style={{ marginBottom: 16 }}><input name="q" defaultValue={find} placeholder="Name or number" aria-label="Find a student" style={{ flex: 1, minWidth: 0 }} /><button className="btn quiet">Find</button></form>
    {!students.length && <p>{find ? "No student matches." : "Students show here after they create an account."}</p>}
    {students.map((s) => { const mine = access.filter((a) => a.user_id === s.id); return <section className="card" key={s.id}>
      <div className="row between"><h3>{s.name}</h3><span className="hint">{showPhone(s.phone)}, ID {s.id}</span></div>
      <div className="row" style={{ marginTop: 8 }}>{mine.length ? mine.map((a) => <span className="tag good" key={a.class_id + a.month}>{a.class}, {monthName(a.month)}</span>) : <span className="tag bad">Not paid</span>}</div>
      <details><summary>Change access or password</summary><div className="cols">
        <ActionForm action={setAccess} submit="Save access"><input type="hidden" name="user" value={s.id} />
          <label>Class<select name="class">{classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          <label>Month<select name="month">{[now, addMonths(now, 1)].map((m) => <option key={m} value={m}>{monthName(m)}</option>)}</select></label>
          <label>Action<select name="remove"><option value="">Open without payment (free card)</option><option value="1">Remove access</option></select></label></ActionForm>
        <ActionForm action={resetPassword} submit="Set password" tone="quiet"><input type="hidden" name="user" value={s.id} />
          <label>New password<input name="password" minLength={8} required autoComplete="off" /></label></ActionForm>
      </div></details>
    </section>; })}
  </>;
}
