import { q } from "./db.ts";
import { getLesson } from "./game-lessons.ts";
import { monthOf } from "./time.ts";

export const LIVES = 3;
export const MAX_BALLOTS = 60;
export type GameScoreRow = { user_id: number; name: string; points: number; correct: number; total: number; place: number };
export type GameResult = { points: number; correct: number; total: number; stars: number; board: GameScoreRow[] };

/** The game is for the teacher, and for students who paid for any class this month. */
export async function canPlay(user: { id: number; role: string }) {
  return user.role === "admin" || (await q("SELECT 1 FROM access WHERE user_id=$1 AND month=$2 LIMIT 1", [user.id, monthOf(new Date())])).length > 0;
}

export const starsFor = (correct: number, total: number) => (correct >= total ? 3 : correct >= total * 0.8 ? 2 : correct >= total * 0.5 ? 1 : 0);

/** Marks one drive on the server. Each answer is [question, option], in the order played; option 0 is correct. Null if it is not a possible game. */
export function scoreDrive(lessonNo: unknown, answers: unknown, ballots: unknown) {
  const lesson = getLesson(lessonNo);
  if (!lesson || !Array.isArray(answers) || !answers.length || answers.length > lesson.questions.length) return null;
  const seen = new Set<number>();
  let correct = 0, wrong = 0, streak = 0, best = 0, points = 0;
  for (const a of answers) {
    if (!Array.isArray(a) || wrong >= LIVES) return null;
    const [question, option] = a;
    if (!lesson.questions[question] || seen.has(question) || ![0, 1, 2].includes(option)) return null;
    seen.add(question);
    if (option === 0) { correct++; streak++; best = Math.max(best, streak); points += 100 + 20 * (streak - 1); }
    else { wrong++; streak = 0; }
  }
  if (answers.length < lesson.questions.length && wrong < LIVES) return null; // stopped half way
  const picked = Number.isInteger(ballots) ? Math.max(0, Math.min(MAX_BALLOTS, ballots as number)) : 0;
  return { lesson: lesson.n, correct, best, total: lesson.questions.length, points: points + picked * 5 };
}

export const saveDrive = (userId: number, s: NonNullable<ReturnType<typeof scoreDrive>>) =>
  q("INSERT INTO lesson_scores(lesson,user_id,points,correct,total,best_streak) VALUES($1,$2,$3,$4,$5,$6)", [s.lesson, userId, s.points, s.correct, s.total, s.best]);

export const leaderboard = (lesson: number) => q<GameScoreRow>(
  `WITH best AS (SELECT DISTINCT ON (user_id) user_id, points, correct, total FROM lesson_scores WHERE lesson=$1 ORDER BY user_id, points DESC, played_at)
   SELECT b.*, u.name, rank() OVER (ORDER BY b.points DESC)::int AS place FROM best b JOIN users u ON u.id=b.user_id
   WHERE u.role='student' ORDER BY b.points DESC, u.name LIMIT 20`, [lesson]);

/** A student's best result in each lesson they have played. */
export const lessonProgress = (userId: number) => q<{ lesson: number; points: number; correct: number; total: number; plays: number }>(
  "SELECT lesson, max(points)::int AS points, max(correct)::int AS correct, max(total)::int AS total, count(*)::int AS plays FROM lesson_scores WHERE user_id=$1 GROUP BY lesson ORDER BY lesson", [userId]);
