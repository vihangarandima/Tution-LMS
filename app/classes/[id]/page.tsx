import Link from "next/link";
import { redirect } from "next/navigation";
import { MonthBox } from "@/components/MonthCard";
import { markOf, tally } from "@/lib/attendance";
import { requireUser } from "@/lib/auth";
import { q } from "@/lib/db";
import { finishLate } from "@/lib/quiz";
import { addMonths, isMonth, JOIN_EARLY_MIN, joinState, mins, monthName, monthOf, monthStart, showTime } from "@/lib/time";

export default async function ClassPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ month?: string; problem?: string }> }) {
  const u = await requireUser(), { id } = await params, s = await searchParams;
  const [c] = /^\d{1,9}$/.test(id) ? await q("SELECT * FROM classes WHERE id=$1", [Number(id)]) : [];
  if (!c) redirect("/classes");
  const now = monthOf(new Date()), next = addMonths(now, 1);
  const access = await q("SELECT month, created_at FROM access WHERE user_id=$1 AND class_id=$2", [u.id, c.id]);
  const paidMonths: string[] = access.map((r) => r.month);
  // Months already paid for stay open, so students can look back at them
  const months = [...new Set([...paidMonths, now, next])].sort();
  const month = isMonth(s.month) && months.includes(s.month) ? s.month : now, paid = paidMonths.includes(month);
  await finishLate();
  const [lessons, items, [slip], quizzes, papers] = await Promise.all([
    q("SELECT l.id,l.title,l.starts_at,l.duration_min,l.tracked,j.first_at FROM lessons l LEFT JOIN joins j ON j.lesson_id=l.id AND j.user_id=$4 WHERE l.class_id=$1 AND l.starts_at>=$2 AND l.starts_at<$3 ORDER BY l.starts_at", [c.id, monthStart(month), monthStart(addMonths(month, 1)), u.id]),
    // Before payment only titles leave the database, never links or notice text
    q(`SELECT id,kind,title,file_type,${paid ? "body" : "NULL AS body"} FROM materials WHERE class_id=$1 AND month=$2 ORDER BY id DESC`, [c.id, month]),
    q("SELECT status,note FROM payments WHERE user_id=$1 AND class_id=$2 AND month=$3 AND method='slip' ORDER BY created_at DESC LIMIT 1", [u.id, c.id, month]),
    q(`SELECT z.id,z.title,z.minutes,z.closes_at,COALESCE(z.closes_at<=now(),false) AS closed,(SELECT count(*)::int FROM questions n WHERE n.quiz_id=z.id) AS n,
      a.id AS attempt,a.submitted_at,a.score,a.total FROM quizzes z LEFT JOIN attempts a ON a.quiz_id=z.id AND a.user_id=$1 WHERE z.class_id=$2 AND z.month=$3 AND z.published ORDER BY z.id DESC`, [u.id, c.id, month]),
    q(`SELECT p.id,p.title,p.max_marks,p.closes_at,COALESCE(p.closes_at<=now(),false) AS closed,
      s.id AS submission,s.marks,s.marked_at FROM papers p LEFT JOIN paper_submissions s ON s.paper_id=p.id AND s.user_id=$1 WHERE p.class_id=$2 AND p.month=$3 ORDER BY p.id DESC`, [u.id, c.id, month]),
  ]);
  const paidAt = access.find((r) => r.month === month)?.created_at ?? null;
  const attended = lessons.map((l) => markOf(l as any, paidAt, l.first_at)), sum = tally(attended);
  const of = (k: string) => items.filter((m) => m.kind === k);
  const lock = <span className="tag">Locked</span>;
  const list = (title: string, kind: string, verb: string) => of(kind).length > 0 && <section className="card"><h2 className="flush">{title}</h2>
    {of(kind).map((m) => <div className="lesson" key={m.id}><strong>{m.title}</strong>
      {paid ? kind === "video" ? <Link className="btn quiet" href={`/watch/${m.id}`}>{verb}</Link> : <a className="btn quiet" href={`/open/${m.id}`} target="_blank" rel="noreferrer">{verb}</a> : lock}</div>)}</section>;
  return <>
    <p><Link href="/classes">My classes</Link></p>
    <div className="pass top-pass"><h1 className="passhead">{c.name}</h1>
    <nav className="months" aria-label="Month">{months.map((m) => <MonthBox key={m} month={m} paid={paidMonths.includes(m)} note={m === now ? "Not paid" : undefined} href={`/classes/${c.id}?month=${m}`} current={m === month} />)}</nav></div>
    {s.problem === "zoom" && <p className="note bad gap">Zoom did not answer. Wait a moment and press Join again.</p>}
    {!paid && <section className="card locked stack">
      {slip?.status === "pending" ? <><h2 className="flush">Your slip is being checked</h2><p>This class opens as soon as your teacher approves it.</p></>
        : <><h2 className="flush">Pay to continue</h2>
          {slip?.status === "rejected" && <p className="note bad">Your slip was not accepted: {slip.note}</p>}
          <p>Pay Rs. {c.monthly_fee.toLocaleString("en")} for {monthName(month)} to join the live classes and open the videos and notes.</p>
          <Link className="btn" href={`/pay/${c.id}?month=${month}`}>Pay now</Link></>}
    </section>}
    {paid && of("notice").map((m) => <section className="card notice" key={m.id}><h3>{m.title}</h3><p className="pre flush">{m.body}</p></section>)}
    <section className="card"><div className="row between"><h2 className="flush">Live classes</h2>{paid && sum.held > 0 && <span className="hint">You joined {sum.joined} of {sum.held}</span>}</div>
      {!lessons.length && <p className="hint">No live classes for {monthName(month)} yet.</p>}
      {lessons.map((l, i) => { const st = joinState(l.starts_at, l.duration_min); return <div className="lesson" key={l.id}>
        <span><strong>{l.title}</strong><br /><span className="hint">{showTime(l.starts_at)}, {l.duration_min} minutes</span></span>
        {st === "over" ? (paid && attended[i] === "joined" ? <span className="tag good">You joined</span> : paid && attended[i] === "absent" ? <span className="tag bad">Missed</span> : <span className="hint">Finished</span>) : !paid ? lock : st === "open" ? <a className="btn live" href={`/join/${l.id}`}>Join class</a> : <span className="hint">Opens {JOIN_EARLY_MIN} minutes before</span>}</div>; })}
    </section>
    {quizzes.length > 0 && <section className="card"><h2 className="flush">MCQ Quizzes &amp; Game</h2>
      {quizzes.map((z) => {
        const gameOpen = paid && (!z.closes_at || z.closed || !!z.submitted_at);
        return <div className="lesson" key={z.id}><span><strong>{z.title}</strong><br /><span className="hint">{z.n} question{z.n === 1 ? "" : "s"}{z.minutes ? `, ${mins(z.minutes)}` : ""}{z.closes_at ? `, ${z.closed ? "closed" : "closes"} ${showTime(z.closes_at)}` : ""}</span></span>
          {!paid ? lock : <div className="row">
            {z.submitted_at ? <Link className="btn quiet" href={`/quiz/${z.id}`}>Mark: {z.score}/{z.total}</Link> : z.closed ? <span className="hint">Closed</span>
              : <Link className="btn" href={`/quiz/${z.id}`}>{z.attempt ? "Continue" : "Start quiz"}</Link>}
            {gameOpen && z.n > 0 && <Link className="btn live" href={`/quiz/${z.id}/game`}>Play game</Link>}
          </div>}</div>;
      })}</section>}
    {papers.length > 0 && <section className="card"><h2 className="flush">Essay Papers</h2>
      {papers.map((p) => <div className="lesson" key={p.id}><span><strong>{p.title}</strong><br /><span className="hint">Max {p.max_marks} marks{p.closes_at ? `, ${p.closed ? "closed" : "due"} ${showTime(p.closes_at)}` : ""}</span></span>
        {!paid ? lock : <Link className={`btn ${p.marked_at ? "quiet" : ""}`} href={`/papers/${p.id}`}>
          {p.marked_at ? `Mark: ${p.marks}/${p.max_marks}` : p.submission ? "View submission" : p.closed ? "Closed" : "Open paper"}
        </Link>}</div>)}</section>}
    {list("Videos", "video", "Watch")}
    {list("Notes and papers", "file", "Open")}
    {list("Links", "link", "Open link")}
    {!paid && of("notice").length > 0 && <p className="hint">Notices from your teacher open after you pay.</p>}
    {!items.length && !quizzes.length && !papers.length && <p className="hint">Videos, papers, and quizzes for {monthName(month)} will show here when your teacher adds them.</p>}
  </>;
}
