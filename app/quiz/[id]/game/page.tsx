import Link from "next/link";
import { redirect } from "next/navigation";
import { QuizGame } from "@/components/QuizGame";
import { recordGameScore } from "@/app/actions";
import { requireUser } from "@/lib/auth";
import { getGameLeaderboard } from "@/lib/game";
import { getAttempt, getQuestions, getQuiz, studentQuiz } from "@/lib/quiz";
import { showTime } from "@/lib/time";

export default async function QuizGamePage({ params }: { params: Promise<{ id: string }> }) {
  const u = await requireUser(), { id } = await params;
  const { z, pay } = u.role === "admin" ? { z: await getQuiz(id), pay: undefined } : await studentQuiz(u.id, id);
  if (!z) redirect(pay ?? (u.role === "admin" ? "/admin/classes" : "/classes"));

  const [attempt, questions, board] = await Promise.all([
    u.role === "admin" ? Promise.resolve(undefined) : getAttempt(u.id, z.id),
    getQuestions(z.id),
    getGameLeaderboard(z.id),
  ]);

  const unlocked = u.role === "admin" || !z.closes_at || z.closed || !!attempt?.submitted_at;

  return <>
    <p><Link href={u.role === "admin" ? `/admin/quizzes/${z.id}` : `/classes/${z.class_id}?month=${z.month}`}>Back to {z.class}</Link></p>
    <h1>{z.title}</h1>
    {!questions.length ? (
      <p className="hint">This quiz has no questions yet.</p>
    ) : !unlocked ? (
      <section className="card stack locked">
        <h2 className="flush">Finish the quiz first</h2>
        <p className="flush">Game mode unlocks after you submit your official attempt or after the quiz closes on {showTime(z.closes_at!)}.</p>
        <Link className="btn" href={`/quiz/${z.id}`}>Go to quiz</Link>
      </section>
    ) : (
      <QuizGame quizId={z.id} title={z.title} questions={questions} initialBoard={board} saveScore={recordGameScore} />
    )}
  </>;
}
