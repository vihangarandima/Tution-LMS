import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/ActionForm";
import { addQuestion, deleteQuestion, deleteQuiz, publishQuiz, resetAttempt, setQuestionCorrect, unpublishQuiz, updateQuestion } from "@/app/actions";
import { requireAdmin } from "@/lib/auth";
import { q } from "@/lib/db";
import { getGameLeaderboard } from "@/lib/game";
import { finishLate, getQuestions, getQuiz, percent } from "@/lib/quiz";
import { showPhone } from "@/lib/phone";
import { mins, monthName, showTime } from "@/lib/time";

export default async function AdminQuiz({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ imported?: string }> }) {
  await requireAdmin();
  const z = await getQuiz((await params).id), sp = await searchParams;
  if (!z) notFound();
  await finishLate();
  const [questions, marks, waiting, right, board] = await Promise.all([getQuestions(z.id),
    q("SELECT a.user_id,a.submitted_at,a.score,a.total,u.name,u.phone,CASE WHEN a.score IS NOT NULL THEN rank() OVER (ORDER BY a.score DESC NULLS LAST) END::int AS place FROM attempts a JOIN users u ON u.id=a.user_id WHERE a.quiz_id=$1 ORDER BY a.score DESC NULLS LAST, u.name", [z.id]),
    q("SELECT u.id,u.name FROM access x JOIN users u ON u.id=x.user_id WHERE x.class_id=$1 AND x.month=$2 AND NOT EXISTS (SELECT 1 FROM attempts a WHERE a.quiz_id=$3 AND a.user_id=u.id) ORDER BY u.name", [z.class_id, z.month, z.id]),
    q("SELECT n.id, count(s.choice) FILTER (WHERE s.choice=n.correct)::int AS n FROM questions n JOIN attempts a ON a.quiz_id=n.quiz_id AND a.submitted_at IS NOT NULL LEFT JOIN answers s ON s.question_id=n.id AND s.attempt_id=a.id WHERE n.quiz_id=$1 GROUP BY n.id", [z.id]),
    getGameLeaderboard(z.id)]);
  const done = marks.filter((m) => m.submitted_at), quiz = <input type="hidden" name="quiz" value={z.id} />;
  const average = done.length ? Math.round(done.reduce((s, m) => s + percent(m.score, m.total), 0) / done.length) : 0;
  return <>
    <p><Link href={`/admin/classes/${z.class_id}`}>Back to {z.class}</Link></p>
    <h1>{z.title}</h1>
    {sp.imported && <p className="note good gap">Imported {sp.imported} question{sp.imported === "1" ? "" : "s"} from the PDF! Check each correct answer below before publishing.</p>}
    <section className="card stack"><div className="row between"><span className="hint">{monthName(z.month)}{z.minutes ? `, ${mins(z.minutes)}` : ", no time limit"}{z.closes_at ? `, ${z.closed ? "closed" : "closes"} ${showTime(z.closes_at)}` : ""}</span><span className={`tag ${z.published ? "good" : "wait"}`}>{z.published ? "Published" : "Draft"}</span></div>
      {!z.published ? <><p className="flush">Students can’t see this quiz yet. Publish it when all the questions are ready.</p><ActionForm action={publishQuiz} submit={`Publish with ${questions.length} question${questions.length === 1 ? "" : "s"}`}>{quiz}</ActionForm></>
        : !marks.length && <ActionForm action={unpublishQuiz} submit="Back to draft to change questions" tone="quiet">{quiz}</ActionForm>}
    </section>
    {z.published && <><h2>Marks</h2>
      <div className="card scroll">{marks.length ? <>{done.length > 0 && <p>{done.length} handed in. Average {average}%.</p>}<table><thead><tr><th>Place</th><th>Student</th><th>Mark</th><th>Percent</th><th></th></tr></thead><tbody>
        {marks.map((m) => <tr key={m.user_id}><td>{m.place ?? ""}</td><td>{m.name}<br /><span className="hint">{showPhone(m.phone)}</span></td>{m.submitted_at ? <><td>{m.score} / {m.total}</td><td>{percent(m.score, m.total)}%</td></> : <td colSpan={2}><span className="tag wait">Doing it now</span></td>}
          <td><details><summary>Allow again</summary><p className="hint">This deletes the student’s mark.</p><ActionForm action={resetAttempt} submit="Delete mark" tone="danger">{quiz}<input type="hidden" name="user" value={m.user_id} /></ActionForm></details></td></tr>)}
      </tbody></table></> : "No one has started yet."}</div>
      {waiting.length > 0 && <div className="card"><strong>Paid but not started ({waiting.length})</strong><p className="flush">{waiting.map((w) => w.name).join(", ")}</p></div>}
      {board.length > 0 && <><h2>Quiz Game Leaderboard</h2>
        <div className="card scroll"><table><thead><tr><th>Rank</th><th>Student</th><th>Points</th><th>Correct</th><th>Best streak</th></tr></thead><tbody>
          {board.map((b) => <tr key={b.user_id}><td>#{b.place}</td><td>{b.name}</td><td><strong>{b.points.toLocaleString("en")}</strong></td><td>{b.correct}/{b.total}</td><td>{b.best_streak}</td></tr>)}
        </tbody></table></div></>}</>}
    <h2>Questions</h2>
    {questions.map((x, i) => { const r = right.find((y) => y.id === x.id); return <section className="card stack" key={x.id}>
      <div className="row between"><h3>Question {i + 1}</h3>{r && <span className="hint">{percent(r.n, done.length)}% got it right</span>}</div>
      {x.text && <p className="pre flush">{x.text}</p>}{x.has_image && <img className="qimg" src={`/quiz-image/${x.id}`} alt={`Picture for question ${i + 1}`} />}
      <ol className="flush">{x.options.map((o, n) => <li key={n}>{n === x.correct ? <strong>{o} <span className="tag good">Correct</span></strong> : o}</li>)}</ol>
      {!z.published && <>
        <div className="row between">
          <ActionForm action={setQuestionCorrect} submit="Set answer" tone="quiet">{quiz}<input type="hidden" name="id" value={x.id} />
            <label className="row" style={{ gap: 8 }}>Correct: <select name="correct" defaultValue={x.correct} style={{ width: "auto", minHeight: 40 }}>
              {x.options.map((_, n) => <option key={n} value={n}>Answer {n + 1}</option>)}
            </select></label>
          </ActionForm>
          <div className="row">
            <details><summary>Edit</summary><div className="card" style={{ marginTop: 8 }}>
              <ActionForm action={updateQuestion} submit="Save question" tone="quiet">{quiz}<input type="hidden" name="id" value={x.id} />
                <label>Question<textarea name="text" rows={3} maxLength={2000} defaultValue={x.text} required /></label>
                {[0, 1, 2, 3, 4].map((n) => <label key={n}>Answer {n + 1}{n > 1 ? " (optional)" : ""}<input name={`option${n}`} maxLength={300} defaultValue={x.options[n] ?? ""} required={n < 2} /></label>)}
                <label>Correct answer<select name="correct" defaultValue={x.correct}>{[0, 1, 2, 3, 4].map((n) => <option key={n} value={n}>Answer {n + 1}</option>)}</select></label>
              </ActionForm>
            </div></details>
            <details><summary>Delete</summary><ActionForm action={deleteQuestion} submit="Delete this question" tone="danger">{quiz}<input type="hidden" name="id" value={x.id} /></ActionForm></details>
          </div>
        </div>
      </>}
    </section>; })}
    {!z.published && <section className="card stack"><h2 className="flush">Add question {questions.length + 1}</h2><ActionForm action={addQuestion} submit="Add question">{quiz}
      <label>Question<textarea name="text" rows={3} maxLength={2000} /></label>
      <label>Photo (optional, for diagrams)<input name="image" type="file" accept="image/jpeg,image/png" /></label>
      {[0, 1, 2, 3, 4].map((n) => <label key={n}>Answer {n + 1}{n > 1 ? " (optional)" : ""}<input name={`option${n}`} maxLength={300} required={n < 2} autoComplete="off" /></label>)}
      <label>Correct answer<select name="correct">{[0, 1, 2, 3, 4].map((n) => <option key={n} value={n}>Answer {n + 1}</option>)}</select></label>
    </ActionForm></section>}
    <details><summary>Delete this quiz</summary><div className="card stack"><p className="flush">This deletes the questions and all students’ marks for it. It can’t be undone.</p><ActionForm action={deleteQuiz} submit="Delete quiz and marks" tone="danger">{quiz}</ActionForm></div></details>
  </>;
}
