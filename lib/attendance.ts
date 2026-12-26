import { q } from "./db.ts";
import { addMonths, joinState, monthStart } from "./time.ts";

export type Mark = "joined" | "absent" | "coming" | "live" | "unpaid" | "unrecorded";
export type Lesson = { id: number; title: string; starts_at: Date; duration_min: number; tracked: boolean };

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

export async function classAttendance(classId: number, month: string) {
  const [lessons, students, joins] = await Promise.all([
    q<Lesson>("SELECT id,title,starts_at,duration_min,tracked FROM lessons WHERE class_id=$1 AND starts_at>=$2 AND starts_at<$3 ORDER BY starts_at", [classId, monthStart(month), monthStart(addMonths(month, 1))]),
    // Paid students, and anyone who joined even if their access was removed later
    q(`SELECT u.id,u.name,u.phone,a.created_at AS paid_at FROM users u LEFT JOIN access a ON a.user_id=u.id AND a.class_id=$1 AND a.month=$2
      WHERE a.user_id IS NOT NULL OR EXISTS (SELECT 1 FROM joins j JOIN lessons l ON l.id=j.lesson_id WHERE j.user_id=u.id AND l.class_id=$1 AND l.starts_at>=$3 AND l.starts_at<$4) ORDER BY u.name`,
      [classId, month, monthStart(month), monthStart(addMonths(month, 1))]),
    q("SELECT j.lesson_id,j.user_id,j.first_at FROM joins j JOIN lessons l ON l.id=j.lesson_id WHERE l.class_id=$1 AND l.starts_at>=$2 AND l.starts_at<$3", [classId, monthStart(month), monthStart(addMonths(month, 1))]),
  ]);
  const at = new Map<string, Date>(joins.map((j) => [`${j.lesson_id}:${j.user_id}`, j.first_at]));
  return { lessons, rows: students.map((s) => {
    const cells = lessons.map((l) => { const joinedAt = at.get(`${l.id}:${s.id}`) ?? null; return { mark: markOf(l, s.paid_at, joinedAt), joinedAt }; });
    return { id: s.id as number, name: s.name as string, phone: s.phone as string, cells, ...tally(cells.map((c) => c.mark)) };
  }) };
}
