import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { q } from "@/lib/db";
import { monthName, monthOf, showTime } from "@/lib/time";

export default async function Classes() {
  const u = await requireUser(), now = monthOf(new Date());
  const classes = await q(`SELECT c.*,
    EXISTS(SELECT 1 FROM access a WHERE a.user_id=$1 AND a.class_id=c.id AND a.month=$2) AS paid,
    EXISTS(SELECT 1 FROM payments p WHERE p.user_id=$1 AND p.class_id=c.id AND p.month=$2 AND p.method='slip' AND p.status='pending') AS checking,
    (SELECT min(starts_at) FROM lessons l WHERE l.class_id=c.id AND l.starts_at + l.duration_min * interval '1 minute' > now()) AS next
    FROM classes c ORDER BY paid DESC, c.name`, [u.id, now]);
  return <>
    <h1>Hello, {u.name.split(" ")[0]}</h1>
    {!classes.length && <p>There are no classes yet.</p>}
    <div className="cols">{classes.map((c) => <section className="card stack" key={c.id}>
      <div className="row between"><h2 className="flush">{c.name}</h2>
        <span className={`tag ${c.paid ? "good" : c.checking ? "wait" : "bad"}`}>{c.paid ? "Paid" : c.checking ? "Slip being checked" : "Not paid"}</span></div>
      <p className="hint">{monthName(now)}, Rs. {c.monthly_fee.toLocaleString("en")} a month<br />{c.next ? `Next live class: ${showTime(c.next)}` : "No live class planned yet"}</p>
      <Link className={`btn ${c.paid ? "" : "quiet"}`} href={`/classes/${c.id}`}>{c.paid ? "Open class" : "View class"}</Link>
    </section>)}</div>
  </>;
}
