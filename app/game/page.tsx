import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { canPlay, lessonProgress, starsFor } from "@/lib/game";
import { LESSONS } from "@/lib/game-lessons";

export default async function GameLessons() {
  const u = await requireUser();
  const [open, done] = await Promise.all([canPlay(u), lessonProgress(u.id)]);
  const stars = (n: number) => { const r = done.find((d) => d.lesson === n); return r ? starsFor(r.correct, r.total) : 0; };
  const total = LESSONS.reduce((sum, l) => sum + stars(l.n), 0);
  return <>
    <div className="row between"><h1>Drive to Parliament</h1>{u.role !== "admin" && open && <span className="tag wait gap">{total} of {LESSONS.length * 3} stars</span>}</div>
    <p className="gap">Pick a lesson from the A/L Political Science syllabus and drive through the right answers.</p>
    {!open && <section className="card locked stack"><h2 className="flush">Pay to play</h2><p>The game opens when you have paid for a class this month.</p><Link className="btn" href="/classes">Go to my classes</Link></section>}
    {([12, 13] as const).map((g) => <section key={g}><h2>Grade {g}</h2><ol className="lessons">{LESSONS.filter((l) => l.grade === g).map((l) => {
      const best = done.find((d) => d.lesson === l.n), s = stars(l.n);
      const body = <><span className="lesson-no">{l.n}</span><span className="lesson-text"><strong>{l.title}</strong><span className="hint">{l.about}</span>
        {open && <span className="lesson-best">{best ? <><span className="drive-stars" role="img" aria-label={`${s} of 3 stars`}>{"★".repeat(s)}<span>{"★".repeat(3 - s)}</span></span> Best {best.points.toLocaleString("en")}</> : "Not played yet"}</span>}</span></>;
      return <li key={l.n}>{open ? <Link href={`/game/${l.n}`}>{body}</Link> : <div>{body}<span className="tag">Locked</span></div>}</li>;
    })}</ol></section>)}
  </>;
}
