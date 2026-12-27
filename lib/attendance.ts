import { randomBytes } from "node:crypto";
import { q } from "./db.ts";
import { addMonths, joinState, monthStart } from "./time.ts";

export type Mark = "joined" | "absent" | "coming" | "live" | "unpaid" | "unrecorded";
export type Lesson = {
  id: number; title: string; starts_at: Date; duration_min: number; tracked: boolean;
  checkin_code?: string | null; checkin_until?: Date | null;
};

/** What to show for one student and one live class. Only "joined" and "absent" count. */
export function markOf(l: Lesson, paidAt: Date | null, joinedAt: Date | null, now = new Date()): Mark {
  if (joinedAt) return "joined";
  if (!l.tracked) return "unrecorded"; // held before attendance existed
  const state = joinState(l.starts_at, l.duration_min, now);
  if (state !== "over") return state === "open" ? "live" : "coming";
  // Someone who paid after the class ended could not have joined it
  return paidAt && paidAt.getTime() < l.starts_at.getTime() + l.duration_min * 60_000 ? "absent" : "unpaid";
}
export function tally(marks: Mark[]) {
  const joined = marks.filter((m) => m === "joined").length;
  return { joined, held: joined + marks.filter((m) => m === "absent").length };
}

export const recordJoin = (lessonId: number, userId: number) =>
  q("INSERT INTO joins(lesson_id,user_id) VALUES($1,$2) ON CONFLICT(lesson_id,user_id) DO UPDATE SET times=joins.times+1", [lessonId, userId]);

export async function openCheckin(lessonId: number, minutes: number) {
  const safeMin = Math.max(1, Math.min(180, Math.round(minutes)));
  const code = randomBytes(6).toString("base64url");
  const [row] = await q<{ id: number; checkin_code: string; checkin_until: Date }>(
    `UPDATE lessons
     SET checkin_code = COALESCE(CASE WHEN checkin_until > now() THEN checkin_code END, $2),
         checkin_until = now() + $3 * interval '1 minute'
     WHERE id = $1
     RETURNING id, checkin_code, checkin_until`,
    [lessonId, code, safeMin],
  );
  return row ?? null;
}

export const closeCheckin = (lessonId: number) =>
  q("UPDATE lessons SET checkin_until = now() - interval '1 second' WHERE id = $1", [lessonId]);

/** Records a student's mid-class attendance check-in if the code matches and the window is open. */
export async function recordCheckin(lessonId: number, userId: number, code: string): Promise<"ok" | "closed" | "invalid"> {
  const [l] = await q<{ checkin_code: string | null; open: boolean }>(
    "SELECT checkin_code, COALESCE(checkin_until > now(), false) AS open FROM lessons WHERE id = $1",
    [lessonId],
  );
  if (!l || !l.checkin_code || l.checkin_code !== code) return "invalid";
  if (!l.open) return "closed";
  await q(
    `INSERT INTO joins(lesson_id, user_id, first_at, times, checked_in_at)
     VALUES($1, $2, now(), 1, now())
     ON CONFLICT(lesson_id, user_id) DO UPDATE
     SET checked_in_at = COALESCE(joins.checked_in_at, now())`,
    [lessonId, userId],
  );
  return "ok";
}

export async function classAttendance(classId: number, month: string) {
  const [lessons, students, joins] = await Promise.all([
    q<Lesson>("SELECT id,title,starts_at,duration_min,tracked,checkin_code,checkin_until FROM lessons WHERE class_id=$1 AND starts_at>=$2 AND starts_at<$3 ORDER BY starts_at", [classId, monthStart(month), monthStart(addMonths(month, 1))]),
    // Paid students, and anyone who joined even if their access was removed later
    q(`SELECT u.id,u.name,u.phone,a.created_at AS paid_at FROM users u LEFT JOIN access a ON a.user_id=u.id AND a.class_id=$1 AND a.month=$2
      WHERE a.user_id IS NOT NULL OR EXISTS (SELECT 1 FROM joins j JOIN lessons l ON l.id=j.lesson_id WHERE j.user_id=u.id AND l.class_id=$1 AND l.starts_at>=$3 AND l.starts_at<$4) ORDER BY u.name`,
      [classId, month, monthStart(month), monthStart(addMonths(month, 1))]),
    q("SELECT j.lesson_id,j.user_id,j.first_at,j.checked_in_at FROM joins j JOIN lessons l ON l.id=j.lesson_id WHERE l.class_id=$1 AND l.starts_at>=$2 AND l.starts_at<$3", [classId, monthStart(month), monthStart(addMonths(month, 1))]),
  ]);
  const at = new Map<string, { firstAt: Date; checkedInAt: Date | null }>(
    joins.map((j) => [`${j.lesson_id}:${j.user_id}`, { firstAt: j.first_at, checkedInAt: j.checked_in_at }]),
  );
  return { lessons, rows: students.map((s) => {
    const cells = lessons.map((l) => {
      const rec = at.get(`${l.id}:${s.id}`) ?? null;
      const joinedAt = rec?.firstAt ?? null;
      const checkedInAt = rec?.checkedInAt ?? null;
      return { mark: markOf(l, s.paid_at, joinedAt ?? checkedInAt), joinedAt, checkedInAt };
    });
    return { id: s.id as number, name: s.name as string, phone: s.phone as string, cells, ...tally(cells.map((c) => c.mark)) };
  }) };
}
