import { q } from "./db.ts";
import { isDay } from "./time.ts";

export type ExamSetting = { title: string; date: string | null };

export async function getExamSetting(): Promise<ExamSetting> {
  const rows = await q<{ key: string; value: string }>(
    "SELECT key, value FROM settings WHERE key IN ('exam_title', 'exam_date')",
  );
  const map = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return {
    title: map.exam_title?.trim() || "A/L Exam",
    date: isDay(map.exam_date) ? map.exam_date : null,
  };
}

export async function saveExamSetting(title: string, date: string) {
  const cleanTitle = title.trim().slice(0, 80) || "A/L Exam";
  if (!isDay(date)) return false;
  await q(
    `INSERT INTO settings(key, value) VALUES('exam_title', $1), ('exam_date', $2)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    [cleanTitle, date],
  );
  return true;
}
