import Link from "next/link";
import { ExamCountdown } from "@/components/ExamCountdown";
import { MonthBox } from "@/components/MonthCard";
import { teacher } from "@/lib/teacher";
import { requireUser } from "@/lib/auth";
import { q } from "@/lib/db";
import { getExamSetting } from "@/lib/settings";
import { addMonths, dayStart, monthName, monthOf, showDate, showTime } from "@/lib/time";

export default async function Classes() {
  const u = await requireUser(), now = monthOf(new Date());
  const [classes, access, exam] = await Promise.all([
    q(`SELECT c.*,
      EXISTS(SELECT 1 FROM access a WHERE a.user_id=$1 AND a.class_id=c.id AND a.month=$2) AS paid,
      EXISTS(SELECT 1 FROM payments p WHERE p.user_id=$1 AND p.class_id=c.id AND p.month=$2 AND p.method='slip' AND p.status='pending') AS checking,
      (SELECT min(starts_at) FROM lessons l WHERE l.class_id=c.id AND l.starts_at + l.duration_min * interval '1 minute' > now()) AS next
      FROM classes c ORDER BY paid DESC, c.name`, [u.id, now]),
    q("SELECT class_id, month FROM access WHERE user_id=$1", [u.id]),
    getExamSetting(),
  ]);
  return <>
    {exam.date && <ExamCountdown title={exam.title} dateIso={exam.date} label={showDate(dayStart(exam.date))} />}
    <h1>Hello, {u.name.split(" ")[0]}</h1>
    {!classes.length && <p>There are no classes yet.</p>}
    <div className="cols">{classes.map((c) => <section className="pass" key={c.id}>
      <h2 className="passhead">{c.name}</h2>
      <div className="months">{[-2, -1, 0, 1].map((n) => addMonths(now, n)).map((m) => <MonthBox key={m} month={m} paid={access.some((a) => a.class_id === c.id && a.month === m)} note={m !== now ? undefined : c.checking ? "Checking" : "Not paid"} />)}</div>
      <div className="passfoot stack">
      <p className="hint">{monthName(now)}, Rs. {c.monthly_fee.toLocaleString("en")} a month<br />{c.next ? `Next live class: ${showTime(c.next)}` : "No live class planned yet"}</p>
      <Link className={`btn ${c.paid ? "" : "quiet"}`} href={`/classes/${c.id}`}>{c.paid ? "Open class" : "View class"}</Link></div>
    </section>)}</div>
    <p className="aboutline"><Link href="/teacher">About {teacher.name}</Link></p>
  </>;
}
