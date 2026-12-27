import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { canPlay, lessonProgress, starsFor } from "@/lib/game";
import { LESSONS } from "@/lib/game-lessons";

export default async function GameLessons() {
  const u = await requireUser();
  const [open, done] = await Promise.all([canPlay(u), lessonProgress(u.id)]);
  const stars = (n: number) => { const r = done.find((d) => d.lesson === n); return r ? starsFor(r.correct, r.total) : 0; };
  const total = LESSONS.reduce((sum, l) => sum + stars(l.n), 0);
  return <div lang="si">
    <div className="row between"><h1>පාර්ලිමේන්තුවට ගමනක්</h1>{u.role !== "admin" && open && <span className="tag wait gap">තරු {LESSONS.length * 3}න් {total}ක්</span>}</div>
    <p className="gap">උසස් පෙළ දේශපාලන විද්‍යාව විෂය නිර්දේශයෙන් පාඩමක් තෝරාගෙන නිවැරදි පිළිතුරු ඔස්සේ ගමන් කරන්න.</p>
    {!open && <section className="card locked stack"><h2 className="flush">ක්‍රීඩා කිරීමට ගෙවන්න</h2><p>මේ මාසයේ පන්තියකට ගෙවූ පසු ක්‍රීඩාව විවෘත වේ.</p><Link className="btn" href="/classes">මගේ පන්ති වෙත යන්න</Link></section>}
    {([12, 13] as const).map((g) => <section key={g}><h2>{g} ශ්‍රේණිය</h2><ol className="lessons">{LESSONS.filter((l) => l.grade === g).map((l) => {
      const best = done.find((d) => d.lesson === l.n), s = stars(l.n);
      const body = <><span className="lesson-no">{l.n}</span><span className="lesson-text"><strong>{l.title}</strong><span className="hint">{l.about}</span>
        {open && <span className="lesson-best">{best ? <><span className="drive-stars" role="img" aria-label={`තරු 3න් ${s}ක්`}>{"★".repeat(s)}<span>{"★".repeat(3 - s)}</span></span> හොඳම ලකුණු {best.points.toLocaleString("en")}</> : "තවම ක්‍රීඩා කර නැත"}</span>}</span></>;
      return <li key={l.n}>{open ? <Link href={`/game/${l.n}`}>{body}</Link> : <div>{body}<span className="tag">අගුළු දමා ඇත</span></div>}</li>;
    })}</ol></section>)}
  </div>;
}
