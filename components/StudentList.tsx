"use client";
import Link from "next/link";
import { useActionState, useState, startTransition } from "react";
import type { Result } from "./ActionForm";

type Row = { id: number; name: string; phone: string; joined: string; tags: string[] };
type Opt = { value: string; label: string };
const people = (n: number) => `${n} student${n === 1 ? "" : "s"}`;

/** The students, with tick boxes and one bar of actions for everyone ticked. */
export function StudentList({ rows, classes, months, action }: { rows: Row[]; classes: Opt[]; months: Opt[]; action: (p: Result, d: FormData) => Promise<Result> }) {
  const [ticked, setTicked] = useState<Set<number>>(new Set()), [what, setWhat] = useState("open");
  const [state, run, busy] = useActionState(async (p: Result, d: FormData) => { const r = await action(p, d); if (r?.ok) { setTicked(new Set()); setWhat("open"); } return r; }, null);
  const chosen = rows.filter((r) => ticked.has(r.id)), all = rows.length > 0 && chosen.length === rows.length;
  const flip = (id: number) => setTicked((s) => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n; });
  return <>
    {chosen.length > 0 && <form className="card stack bulk" onSubmit={(e) => { e.preventDefault(); const d = new FormData(e.currentTarget); chosen.forEach((r) => d.append("ids", String(r.id))); startTransition(() => run(d)); }}>
      <div className="row between"><strong aria-live="polite">{people(chosen.length)} selected</strong><button type="button" className="btn quiet" onClick={() => setTicked(new Set())}>Clear</button></div>
      <div className="bulkfields">
        <label>Action<select name="do" value={what} onChange={(e) => setWhat(e.target.value)}><option value="open">Open a class without payment</option><option value="remove">Remove class access</option><option value="delete">Delete students</option></select></label>
        {what !== "delete" && <><label>Class<select name="class">{classes.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</select></label>
          <label>Month<select name="month">{months.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}</select></label></>}
      </div>
      {what === "delete" && <div className="note bad"><p><strong>This cannot be undone.</strong> It deletes the account, payments, slips, marks and attendance of: {chosen.slice(0, 10).map((r) => r.name).join(", ")}{chosen.length > 10 ? ` and ${chosen.length - 10} more` : ""}.</p>
        <label className="check" key={chosen.map((r) => r.id).join()}><input type="checkbox" name="sure" required /> Yes, delete {people(chosen.length)} for good</label></div>}
      <button className={`btn ${what === "delete" ? "danger" : ""}`} disabled={busy}>{busy ? "Please wait…" : what === "delete" ? `Delete ${people(chosen.length)}` : what === "open" ? `Open class for ${people(chosen.length)}` : `Remove access for ${people(chosen.length)}`}</button>
    </form>}
    {state?.error && <p className="note bad gap" role="alert">{state.error}</p>}
    {state?.ok && !chosen.length && <p className="note good gap" role="status">{state.ok}</p>}
    <div className="card students">
      <label className="check pickall"><input type="checkbox" checked={all} ref={(el) => { if (el) el.indeterminate = chosen.length > 0 && !all; }} onChange={() => setTicked(all ? new Set() : new Set(rows.map((r) => r.id)))} /> Select all {rows.length}</label>
      {rows.map((r) => <div className="student" key={r.id}>
        <input type="checkbox" checked={ticked.has(r.id)} onChange={() => flip(r.id)} aria-label={`Select ${r.name}`} />
        <Link href={`/admin/students/${r.id}`}><strong>{r.name}</strong><span className="hint">{r.phone}</span><span className="hint">Joined {r.joined}</span>
          <span className="row">{r.tags.length ? r.tags.map((t) => <span className="tag good" key={t}>{t}</span>) : <span className="tag bad">Not paid</span>}</span></Link>
      </div>)}
    </div>
  </>;
}
