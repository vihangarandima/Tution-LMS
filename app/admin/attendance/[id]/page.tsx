import Link from "next/link";
import { notFound } from "next/navigation";
import { classAttendance, type Mark } from "@/lib/attendance";
import { requireAdmin } from "@/lib/auth";
import { q } from "@/lib/db";
import { showPhone } from "@/lib/phone";
import { percent } from "@/lib/quiz";
import { addMonths, isMonth, monthName, monthOf, showClock, showDay } from "@/lib/time";

const SHOW: Record<Exclude<Mark, "joined">, [string, string]> = {
  absent: ["Absent", "tag bad"], live: ["Not joined yet", "tag wait"], coming: ["Coming", "hint"], unpaid: ["Paid later", "hint"], unrecorded: ["Not recorded", "hint"],
};
export default async function Attendance({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ month?: string }> }) {
  await requireAdmin();
  const { id } = await params, asked = (await searchParams).month;
  const [c] = /^\d{1,9}$/.test(id) ? await q("SELECT * FROM classes WHERE id=$1", [Number(id)]) : [];
  if (!c) notFound();
  const month = isMonth(asked) ? asked : monthOf(new Date());
  const { lessons, rows } = await classAttendance(c.id, month);
  const go = (m: string) => `/admin/attendance/${c.id}?month=${m}`;
  return <>
    <p><Link href={`/admin/classes/${c.id}`}>Back to {c.name}</Link></p>
    <h1>Attendance, {monthName(month)}</h1>
    <nav className="tabs" aria-label="Month"><Link href={go(addMonths(month, -1))}>{monthName(addMonths(month, -1))}</Link><Link href={go(month)} aria-current="page">{monthName(month)}</Link><Link href={go(addMonths(month, 1))}>{monthName(addMonths(month, 1))}</Link></nav>
    {!lessons.length ? <p>There are no live classes in this month.</p> : !rows.length ? <p>No student has paid for this month yet.</p> : <div className="card scroll"><table className="grid"><thead><tr><th>Student</th><th>Total</th>
      {lessons.map((l, i) => <th key={l.id}>{l.title}<br />{showDay(l.starts_at)}, {showClock(l.starts_at)}<br />{rows.filter((r) => r.cells[i].mark === "joined").length} of {rows.length} joined</th>)}</tr></thead><tbody>
      {rows.map((r) => <tr key={r.id}><td><strong>{r.name}</strong><br /><span className="hint">{showPhone(r.phone)}</span></td><td>{r.held ? <>{r.joined} of {r.held}<br /><span className="hint">{percent(r.joined, r.held)}%</span></> : ""}</td>
        {r.cells.map((x, i) => <td key={lessons[i].id}>{x.mark === "joined" ? <><span className="tag good">Joined</span><br /><span className="hint">{showClock(x.joinedAt!)}</span></> : <span className={SHOW[x.mark][1]}>{SHOW[x.mark][0]}</span>}</td>)}</tr>)}
    </tbody></table></div>}
    <p className="hint">A student counts as joined when they press Join class. It does not show how long they stayed. Absent shows 30 minutes after the class ends.</p>
  </>;
}
