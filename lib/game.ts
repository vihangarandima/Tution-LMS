import { q } from "./db.ts";

export type GameScoreRow = {
  user_id: number;
  name: string;
  points: number;
  correct: number;
  total: number;
  best_streak: number;
  played_at: Date;
  place: number;
};

export async function saveGameScore(quizId: number, userId: number, points: number, correct: number, total: number, bestStreak: number) {
  const safePoints = Math.max(0, Math.min(1_000_000, Math.round(points)));
  const safeCorrect = Math.max(0, Math.min(total, Math.round(correct)));
  const safeTotal = Math.max(1, Math.min(500, Math.round(total)));
  const safeStreak = Math.max(0, Math.min(safeTotal, Math.round(bestStreak)));
  await q(
    `INSERT INTO game_scores(quiz_id, user_id, points, correct, total, best_streak)
     VALUES($1, $2, $3, $4, $5, $6)`,
    [quizId, userId, safePoints, safeCorrect, safeTotal, safeStreak],
  );
}

export async function getGameLeaderboard(quizId: number): Promise<GameScoreRow[]> {
  return q<GameScoreRow>(
    `WITH best AS (
       SELECT DISTINCT ON (user_id) user_id, points, correct, total, best_streak, played_at
       FROM game_scores
       WHERE quiz_id = $1
       ORDER BY user_id, points DESC, best_streak DESC, played_at ASC
     )
     SELECT b.user_id, u.name, b.points, b.correct, b.total, b.best_streak, b.played_at,
            rank() OVER (ORDER BY b.points DESC, b.best_streak DESC)::int AS place
     FROM best b JOIN users u ON u.id = b.user_id
     ORDER BY b.points DESC, b.best_streak DESC, u.name
     LIMIT 20`,
    [quizId],
  );
}
