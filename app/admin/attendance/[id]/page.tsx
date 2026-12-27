import Link from "next/link";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { startCheckin, stopCheckin } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { ChatRefresh } from "@/components/ChatRefresh";
import { CopyButton } from "@/components/CopyButton";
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
  const hdr = await headers();
  const host = hdr.get("x-forwarded-host") || hdr.get("host") || "";
  const proto = hdr.get("x-forwarded-proto") || (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
  const baseUrl = (process.env.APP_URL?.replace(/\/$/, "") || (host ? `${proto}://${host}` : ""));
  const nowMs = Date.now();
  const anyOpen = lessons.some((l) => l.checkin_until && new Date(l.checkin_until).getTime() > nowMs);

  return <>
    {anyOpen && <ChatRefresh seconds={10} />}
    <p><Link href={`/admin/classes/${c.id}`}>Back to {c.name}</Link></p>
    <h1>Attendance, {monthName(month)}</h1>
    <nav className="tabs" aria-label="Month"><Link href={go(addMonths(month, -1))}>{monthName(addMonths(month, -1))}</Link><Link href={go(month)} aria-current="page">{monthName(month)}</Link><Link href={go(addMonths(month, 1))}>{monthName(addMonths(month, 1))}</Link></nav>

    {lessons.length > 0 && <section className="card stack">
      <div className="row between">
        <h2 className="flush">Live Zoom check-in link</h2>
        {anyOpen && <span className="tag good">Live · auto-updating</span>}
      </div>
      <p className="hint flush">Open a check-in window during your Zoom class, copy the link, and paste it into Zoom chat. The table below updates automatically as students tap it.</p>
      {lessons.map((l, i) => {
        const isOpen = !!(l.checkin_until && new Date(l.checkin_until).getTime() > nowMs);
        const link = l.checkin_code ? `${baseUrl}/attend/${l.id}?code=${l.checkin_code}` : "";
        const checkedCount = rows.filter((r) => !!r.cells[i]?.checkedInAt).length;
        return (
          <div className="lesson first" key={l.id} style={{ alignItems: "flex-start" }}>
            <div style={{ flex: "1 1 240px", minWidth: 0 }}>
              <strong>{l.title}</strong><br />
              <span className="hint">{showDay(l.starts_at)}, {showClock(l.starts_at)} · {checkedCount} checked in</span>
              {isOpen && link && (
                <div className="row" style={{ marginTop: 8 }}>
                  <input readOnly value={link} aria-label={`Check-in link for ${l.title}`} style={{ flex: "1 1 220px", minHeight: 40, fontSize: 14 }} />
                  <CopyButton text={link} label="Copy for Zoom" />
                </div>
              )}
              {isOpen && l.checkin_until && <span className="hint">Open until {showClock(l.checkin_until)}</span>}
            </div>
            <div className="row">
              {isOpen ? (
                <ActionForm action={stopCheckin} submit="Close link" tone="danger">
                  <input type="hidden" name="lesson" value={l.id} />
                  <input type="hidden" name="class" value={c.id} />
                </ActionForm>
              ) : (
                <ActionForm action={startCheckin} submit="Open check-in" tone="quiet">
                  <input type="hidden" name="lesson" value={l.id} />
                  <input type="hidden" name="class" value={c.id} />
                  <select name="minutes" defaultValue="10" aria-label="Minutes open" style={{ width: "auto", minHeight: 42 }}>
                    <option value="5">5 min</option>
                    <option value="10">10 min</option>
                    <option value="15">15 min</option>
                    <option value="30">30 min</option>
                  </select>
                </ActionForm>
              )}
            </div>
          </div>
        );
      })}
    </section>}

    {!lessons.length ? <p>There are no live classes in this month.</p> : !rows.length ? <p>No student has paid for this month yet.</p> : <div className="card scroll"><table className="grid"><thead><tr><th>Student</th><th>Total</th>
      {lessons.map((l, i) => <th key={l.id}>{l.title}<br />{showDay(l.starts_at)}, {showClock(l.starts_at)}<br />{rows.filter((r) => r.cells[i].mark === "joined").length} of {rows.length} present</th>)}</tr></thead><tbody>
      {rows.map((r) => <tr key={r.id}><td><strong>{r.name}</strong><br /><span className="hint">{showPhone(r.phone)}</span></td><td>{r.held ? <>{r.joined} of {r.held}<br /><span className="hint">{percent(r.joined, r.held)}%</span></> : ""}</td>
        {r.cells.map((x, i) => <td key={lessons[i].id}>{x.checkedInAt ? <><span className="tag good">Checked in</span><br /><span className="hint">{showClock(x.checkedInAt)}</span></> : x.mark === "joined" ? <><span className="tag good">Joined</span><br /><span className="hint">{showClock(x.joinedAt!)}</span></> : <span className={SHOW[x.mark][1]}>{SHOW[x.mark][0]}</span>}</td>)}</tr>)}
    </tbody></table></div>}
    <p className="hint">Students count as present when they press Join class or tap the mid-class check-in link. Absent shows 30 minutes after the class ends.</p>
  </>;
}
