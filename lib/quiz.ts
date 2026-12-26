import { q, tx } from "./db.ts";
import { hasAccess } from "./payments.ts";

export type Question = { id: number; pos: number; text: string; options: string[]; correct: number; has_image: boolean };
export type Quiz = { id: number; class_id: number; month: string; title: string; minutes: number | null; closes_at: Date | null; published: boolean; closed: boolean; class: string };
export type Attempt = { id: number; submitted_at: Date | null; score: number | null; total: number | null; seconds_left: number | null };

// The time limit or the closing time, whichever is first. LEAST skips the one that is not set.
const DEADLINE = "LEAST(a.started_at + z.minutes * interval '1 minute', z.closes_at)";
const GRACE = "interval '10 seconds'"; // for an answer sent at the last moment on a slow connection
const num = (v: unknown) => (/^\d{1,9}$/.test(String(v)) ? Number(v) : 0);

export async function getQuiz(id: unknown): Promise<Quiz | undefined> {
  return (await q<Quiz>("SELECT z.*, c.name AS class, COALESCE(z.closes_at <= now(), false) AS closed FROM quizzes z JOIN classes c ON c.id=z.class_id WHERE z.id=$1", [num(id)]))[0];
}
export async function getQuestions(quizId: number): Promise<Question[]> {
  return (await q("SELECT id, pos, text, options, correct, image IS NOT NULL AS has_image FROM questions WHERE quiz_id=$1 ORDER BY pos, id", [quizId])).map((r) => ({ ...r, options: JSON.parse(r.options) }));
}
/** A published quiz, only if this student paid for its month. */
export async function studentQuiz(userId: number, id: unknown) {
  const z = await getQuiz(id);
  if (!z?.published) return {};
  return (await hasAccess(userId, z.class_id, z.month)) ? { z } : { pay: `/classes/${z.class_id}?month=${z.month}` };
}

const MARK = `score=(SELECT count(*) FROM answers s JOIN questions n ON n.id=s.question_id WHERE s.attempt_id=a.id AND s.choice=n.correct),
  total=(SELECT count(*) FROM questions n WHERE n.quiz_id=a.quiz_id)`;

/** Marks every attempt whose time ran out, from the answers saved so far. Call before showing marks. */
export const finishLate = () => q(`UPDATE attempts a SET submitted_at=${DEADLINE}, ${MARK} FROM quizzes z WHERE z.id=a.quiz_id AND a.submitted_at IS NULL AND ${DEADLINE} + ${GRACE} < now()`);

export async function getAttempt(userId: number, quizId: number): Promise<Attempt | undefined> {
  return (await q<Attempt>(`SELECT a.id, a.submitted_at, a.score, a.total, CEIL(EXTRACT(EPOCH FROM ${DEADLINE} - now()))::int AS seconds_left
    FROM attempts a JOIN quizzes z ON z.id=a.quiz_id WHERE a.user_id=$1 AND a.quiz_id=$2`, [userId, quizId]))[0];
}
export async function startQuiz(userId: number, id: unknown) {
  const { z } = await studentQuiz(userId, id);
  if (!z || z.closed) return false;
  // Unique per student and quiz, so a second start keeps the first clock running
  await q("INSERT INTO attempts(quiz_id,user_id) VALUES($1,$2) ON CONFLICT DO NOTHING", [z.id, userId]);
  return true;
}
/** Saves answers while time remains. With done, also hands in. Returns false if it was too late. */
export async function saveAnswers(userId: number, id: unknown, answers: Record<string, unknown>, done: boolean): Promise<boolean> {
  const { z } = await studentQuiz(userId, id);
  if (!z) return false;
  const picks = Object.entries(answers).slice(0, 500).map(([k, v]) => [num(k), num(v)]);
  return tx(async (t) => {
    const [a] = await t(`SELECT a.id FROM attempts a JOIN quizzes z ON z.id=a.quiz_id WHERE a.user_id=$1 AND a.quiz_id=$2 AND a.submitted_at IS NULL
      AND (${DEADLINE} IS NULL OR ${DEADLINE} + ${GRACE} >= now()) FOR UPDATE OF a`, [userId, z.id]);
    if (!a) return false;
    await t(`INSERT INTO answers(attempt_id,question_id,choice) SELECT $1::int, n.id, p.choice FROM unnest($2::int[],$3::int[]) AS p(question, choice)
      JOIN questions n ON n.id=p.question AND n.quiz_id=$4 AND p.choice < json_array_length(n.options::json)
      ON CONFLICT(attempt_id,question_id) DO UPDATE SET choice=excluded.choice`, [a.id, picks.map((p) => p[0]), picks.map((p) => p[1]), z.id]);
    if (done) await t(`UPDATE attempts a SET submitted_at=now(), ${MARK} WHERE a.id=$1`, [a.id]);
    return true;
  });
}
export const myAnswers = async (attemptId: number): Promise<Record<number, number>> =>
  Object.fromEntries((await q("SELECT question_id, choice FROM answers WHERE attempt_id=$1", [attemptId])).map((r) => [r.question_id, r.choice]));

/** Runs a change only while the quiz is a draft, so marks always match the questions students saw. */
export function editDraft(quizId: number, change: (t: typeof q) => Promise<unknown>) {
  return tx(async (t) => {
    const [z] = await t("SELECT 1 FROM quizzes WHERE id=$1 AND NOT published FOR UPDATE", [quizId]);
    if (z) await change(t);
    return !!z;
  });
}
export const percent = (score: number, total: number) => (total ? Math.round((score / total) * 100) : 0);
