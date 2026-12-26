import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { addClass } from "@/app/actions";
import { requireAdmin } from "@/lib/auth";
import { q } from "@/lib/db";
import { monthName, monthOf, showTime } from "@/lib/time";

export default async function AdminClasses() {
  await requireAdmin();
  const m = monthOf(new Date());
  const classes = await q(`SELECT c.*, (SELECT count(*)::int FROM access a WHERE a.class_id=c.id AND a.month=$1) AS paid,
    (SELECT min(starts_at) FROM lessons l WHERE l.class_id=c.id AND l.starts_at + l.duration_min * interval '1 minute' > now()) AS next FROM classes c ORDER BY name`, [m]);
  return <>
    <h1>Classes</h1>
    <div className="cols">{classes.map((c) => <section className="card stack" key={c.id}>
      <h2 className="flush">{c.name}</h2>
      <p className="hint">Rs. {c.monthly_fee.toLocaleString("en")} a month<br />{c.paid} paid for {monthName(m)}<br />{c.next ? `Next live class: ${showTime(c.next)}` : "No live class planned"}</p>
      <Link className="btn" href={`/admin/classes/${c.id}`}>Lessons, videos and notes</Link>
    </section>)}
      <div className="card stack"><h2 className="flush">Add a class</h2><ActionForm action={addClass} submit="Add class">
        <label>Name<input name="name" required maxLength={80} placeholder="2027 A/L Political Science" /></label>
        <label>Monthly fee (Rs.)<input name="fee" type="number" min={1} step={1} required /></label></ActionForm></div>
    </div>
  </>;
}
