import { q } from "./db.ts";
import { hasAccess } from "./payments.ts";

export type Paper = {
  id: number; class_id: number; month: string; title: string;
  instructions: string | null; max_marks: number; closes_at: Date | null;
  file_type: string; created_at: Date; closed: boolean; class: string;
};

const num = (v: unknown) => (/^\d{1,9}$/.test(String(v)) ? Number(v) : 0);

export async function getPaper(id: unknown): Promise<Paper | undefined> {
  return (await q<Paper>(
    `SELECT p.id, p.class_id, p.month, p.title, p.instructions, p.max_marks, p.closes_at, p.file_type, p.created_at,
            COALESCE(p.closes_at <= now(), false) AS closed, c.name AS class
     FROM papers p JOIN classes c ON c.id = p.class_id WHERE p.id = $1`,
    [num(id)],
  ))[0];
}

export async function studentPaper(user: { id: number; role: string }, id: unknown): Promise<{ p?: Paper; pay?: string }> {
  const p = await getPaper(id);
  if (!p) return {};
  if (user.role === "admin" || (await hasAccess(user.id, p.class_id, p.month))) return { p };
  return { pay: `/classes/${p.class_id}?month=${p.month}` };
}

export async function getSubmission(paperId: number, userId: number) {
  const [sub] = await q<{ id: number; submitted_at: Date; marks: number | null; feedback: string | null; marked_at: Date | null }>(
    `SELECT id, submitted_at, marks, feedback, marked_at FROM paper_submissions WHERE paper_id=$1 AND user_id=$2`,
    [paperId, userId],
  );
  if (!sub) return null;
  const pages = await q<{ id: number; pos: number }>(
    `SELECT id, pos FROM paper_pages WHERE submission_id=$1 ORDER BY pos, id`,
    [sub.id],
  );
  return { ...sub, pages };
}

export async function canViewPage(user: { id: number; role: string }, pageId: unknown) {
  const [row] = await q<{ image: Uint8Array; image_type: string; user_id: number }>(
    `SELECT pg.image, pg.image_type, s.user_id
     FROM paper_pages pg JOIN paper_submissions s ON s.id = pg.submission_id
     WHERE pg.id = $1`,
    [num(pageId)],
  );
  if (!row) return null;
  if (user.role === "admin" || row.user_id === user.id) return row;
  return null;
}
