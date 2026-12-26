import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { q } from "@/lib/db";
import { finishLate, percent } from "@/lib/quiz";
import { monthName } from "@/lib/time";

export default async function Marks() {
  const u = await requireUser();
  await finishLate();
  const rows = await q("SELECT z.id,z.title,z.month,c.name AS class,a.score,a.total FROM attempts a JOIN quizzes z ON z.id=a.quiz_id JOIN classes c ON c.id=z.class_id WHERE a.user_id=$1 AND a.submitted_at IS NOT NULL ORDER BY a.submitted_at DESC LIMIT 200", [u.id]);
  return <><h1>My marks</h1>{rows.length ? <div className="card scroll"><table><thead><tr><th>Quiz</th><th>Mark</th><th>Percent</th></tr></thead><tbody>
    {rows.map((r) => <tr key={r.id}><td><Link href={`/quiz/${r.id}`}>{r.title}</Link><br /><span className="hint">{r.class}, {monthName(r.month)}</span></td><td>{r.score} / {r.total}</td><td>{percent(r.score, r.total)}%</td></tr>)}
  </tbody></table></div> : <p>Your marks show here after you finish a quiz.</p>}</>;
}
