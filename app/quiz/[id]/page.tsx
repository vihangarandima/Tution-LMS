import Link from "next/link";
import { redirect } from "next/navigation";
import { ActionForm } from "@/components/ActionForm";
import { QuizForm } from "@/components/QuizForm";
import { answerQuiz, beginQuiz } from "@/app/actions";
import { requireUser } from "@/lib/auth";
import { finishLate, getAttempt, getQuestions, myAnswers, percent, studentQuiz } from "@/lib/quiz";
import { mins, showTime } from "@/lib/time";

export default async function QuizPage({ params }: { params: Promise<{ id: string }> }) {
  const u = await requireUser(), { id } = await params;
  if (u.role === "admin") redirect(`/admin/quizzes/${id}`);
  const { z, pay } = await studentQuiz(u.id, id);
  if (!z) redirect(pay ?? "/classes");
  await finishLate();
  const [a, questions] = await Promise.all([getAttempt(u.id, z.id), getQuestions(z.id)]);
  const mine = a ? await myAnswers(a.id) : {};
  const top = <><p><Link href={`/classes/${z.class_id}?month=${z.month}`}>Back to {z.class}</Link></p><h1>{z.title}</h1></>;

  if (!a) return <div className="narrow">{top}<div className="card stack">
    {z.closed ? <p className="flush">This quiz closed on {showTime(z.closes_at!)}.</p> : <>
      <p className="flush">{questions.length} question{questions.length === 1 ? "" : "s"}.{z.minutes ? ` You have ${mins(z.minutes)}, and the time keeps running if you leave the page.` : ""}{z.closes_at ? ` It closes on ${showTime(z.closes_at)}.` : ""} You can do it once.</p>
      <ActionForm action={beginQuiz} submit="Start quiz"><input type="hidden" name="quiz" value={z.id} /></ActionForm></>}
  </div></div>;

  // Correct answers are never sent to the browser before the student hands in
  if (!a.submitted_at) return <>{top}<QuizForm quiz={z.id} saved={mine} secondsLeft={a.seconds_left === null ? null : Math.max(0, a.seconds_left)} action={answerQuiz}
    questions={questions.map(({ id, text, options, has_image }) => ({ id, text, options, has_image }))} /></>;

  const show = !z.closes_at || z.closed;
  return <>{top}
    <section className="card stack"><p className="hint flush">Your mark</p><p className="mark">{a.score} / {a.total} <span className="hint">({percent(a.score!, a.total!)}%)</span></p>
      {!show && <p className="hint flush">The correct answers will show here after the quiz closes on {showTime(z.closes_at!)}.</p>}
      {show && questions.length > 0 && <div className="row"><Link className="btn live" href={`/quiz/${z.id}/game`}>Play as Quiz Game</Link></div>}
    </section>
    {show && questions.map((x, i) => <section className="card stack" key={x.id}>
      <div className="row between"><h3>Question {i + 1}</h3><span className={`tag ${mine[x.id] === x.correct ? "good" : "bad"}`}>{mine[x.id] === undefined ? "Not answered" : mine[x.id] === x.correct ? "Correct" : "Wrong"}</span></div>
      {x.text && <p className="pre flush">{x.text}</p>}{x.has_image && <img className="qimg" src={`/quiz-image/${x.id}`} alt={`Picture for question ${i + 1}`} />}
      <p className="flush">Correct answer: <strong>{x.options[x.correct]}</strong>{mine[x.id] !== undefined && mine[x.id] !== x.correct && <><br />Your answer: {x.options[mine[x.id]]}</>}</p>
    </section>)}
  </>;
}
