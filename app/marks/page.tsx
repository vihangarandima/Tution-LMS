import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { q } from "@/lib/db";
import { lessonProgress } from "@/lib/game";
import { getLesson } from "@/lib/game-lessons";
import { finishLate, percent } from "@/lib/quiz";
import { monthName } from "@/lib/time";

export default async function Marks() {
  const u = await requireUser();
  await finishLate();
  const [rows, essayRows, drives] = await Promise.all([
    q("SELECT z.id,z.title,z.month,c.name AS class,a.score,a.total FROM attempts a JOIN quizzes z ON z.id=a.quiz_id JOIN classes c ON c.id=z.class_id WHERE a.user_id=$1 AND a.submitted_at IS NOT NULL ORDER BY a.submitted_at DESC LIMIT 200", [u.id]),
    q("SELECT p.id,p.title,p.month,p.max_marks,c.name AS class,s.marks,s.marked_at FROM paper_submissions s JOIN papers p ON p.id=s.paper_id JOIN classes c ON c.id=p.class_id WHERE s.user_id=$1 ORDER BY s.submitted_at DESC LIMIT 200", [u.id]),
    lessonProgress(u.id),
  ]);
  return <>
    <h1>My marks</h1>
    <h2>Lesson game</h2>
    {drives.length ? <div className="card scroll"><table className="marks"><thead><tr><th>Lesson</th><th>Best points</th><th>Most correct</th></tr></thead><tbody>
      {drives.map((d) => <tr key={d.lesson}><td><Link href={`/game/${d.lesson}`}>{d.lesson}. {getLesson(d.lesson)?.title}</Link></td><td data-label="Best points">{d.points.toLocaleString("en")}</td><td data-label="Most correct">{d.correct} / {d.total}</td></tr>)}
    </tbody></table></div> : <p className="hint">Your best scores show here after you <Link href="/game">play the game</Link>.</p>}
    {rows.length > 0 && <><h2>Earlier quizzes</h2><div className="card scroll"><table className="marks"><thead><tr><th>Quiz</th><th>Mark</th><th>Percent</th></tr></thead><tbody>
      {rows.map((r) => <tr key={r.id}><td><Link href={`/quiz/${r.id}`}>{r.title}</Link><br /><span className="hint">{r.class}, {monthName(r.month)}</span></td><td data-label="Mark">{r.score} / {r.total}</td><td data-label="Percent">{percent(r.score, r.total)}%</td></tr>)}
    </tbody></table></div></>}
    <h2>Essay Papers</h2>
    {essayRows.length ? <div className="card scroll"><table className="marks"><thead><tr><th>Paper</th><th>Mark</th><th>Status</th></tr></thead><tbody>
      {essayRows.map((r) => <tr key={r.id}><td><Link href={`/papers/${r.id}`}>{r.title}</Link><br /><span className="hint">{r.class}, {monthName(r.month)}</span></td>
        <td data-label="Mark">{r.marked_at ? `${r.marks} / ${r.max_marks}` : "—"}</td>
        <td data-label="Status"><span className={`tag ${r.marked_at ? "good" : "wait"}`}>{r.marked_at ? `${percent(r.marks, r.max_marks)}%` : "Waiting to mark"}</span></td></tr>)}
    </tbody></table></div> : <p className="hint">Your essay paper submissions and marks show here after you upload answer sheets.</p>}
  </>;
}
