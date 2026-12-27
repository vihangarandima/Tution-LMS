import { q, tx, type Query } from "./db.ts";
import { dayStart, nextDayStart } from "./time.ts";

async function open(t: Query, id: string) {
  const [p] = await t("UPDATE payments SET status='approved', reviewed_at=now() WHERE id=$1 AND status='pending' RETURNING *", [id]);
  if (p) await t("INSERT INTO access(user_id,class_id,month,payment_id) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING", [p.user_id, p.class_id, p.month, p.id]);
  return !!p;
}
/** Marks a pending payment as paid and opens the class for that month, together or not at all. */
export const approvePayment = (id: string) => tx((t) => open(t, id));

export async function hasAccess(userId: number, classId: number, month: string) {
  return (await q("SELECT 1 FROM access WHERE user_id=$1 AND class_id=$2 AND month=$3", [userId, classId, month])).length > 0;
}

export type Material = { id: number; class_id: number; month: string; kind: "video" | "file" | "link" | "notice"; title: string; url: string | null; body: string | null; file: Uint8Array | null; file_type: string | null };
/** A material, only if this person may open it: the teacher, or a student who paid for its month. */
export async function openMaterial(user: { id: number; role: string }, idText: string): Promise<{ m?: Material; pay?: string }> {
  const n = /^\d{1,9}$/.test(idText) ? Number(idText) : 0;
  const [m] = await q<Material>("SELECT * FROM materials WHERE id=$1", [n]);
  if (!m) return {};
  if (user.role === "admin" || (await hasAccess(user.id, m.class_id, m.month))) return { m };
  return { pay: `/classes/${m.class_id}?month=${m.month}` };
}

/** Applies an already verified PayHere notification. */
export async function applyPayhere(f: Record<string, string>) {
  return tx(async (t) => {
    const [p] = await t("SELECT * FROM payments WHERE id=$1 AND method='payhere' FOR UPDATE", [f.order_id]);
    if (!p || f.payhere_currency !== "LKR" || Number(f.payhere_amount) !== p.amount) return "ignored";
    if (f.status_code === "2") return (await open(t, p.id)) ? "approved" : "ignored";
    if (f.status_code === "-3") { // chargeback
      await t("UPDATE payments SET status='refunded', reviewed_at=now() WHERE id=$1", [p.id]);
      await t("DELETE FROM access WHERE payment_id=$1", [p.id]);
      return "refunded";
    }
    return "ignored"; // pending, cancelled and failed: the student can pay again
  });
}

export type IncomeSummary = {
  total: number;
  count: number;
  payhere: { total: number; count: number };
  slip: { total: number; count: number };
  byClass: { classId: number; className: string; total: number; count: number }[];
};

/** Sums approved payments whose confirmation time falls in [fromDay, toDay] (Sri Lanka time). */
export async function incomeInPeriod(fromDay: string, toDay: string): Promise<IncomeSummary> {
  const rows = await q<{ class_id: number; class_name: string; method: "slip" | "payhere"; count: number; total: number }>(
    `SELECT c.id AS class_id, c.name AS class_name, p.method, count(*)::int AS count, COALESCE(sum(p.amount), 0)::int AS total
     FROM payments p
     JOIN classes c ON c.id = p.class_id
     WHERE p.status = 'approved'
       AND COALESCE(p.reviewed_at, p.created_at) >= $1
       AND COALESCE(p.reviewed_at, p.created_at) < $2
     GROUP BY c.id, c.name, p.method`,
    [dayStart(fromDay), nextDayStart(toDay)],
  );
  const payhere = { total: 0, count: 0 };
  const slip = { total: 0, count: 0 };
  const classes = new Map<number, { classId: number; className: string; total: number; count: number }>();
  for (const r of rows) {
    const bucket = r.method === "payhere" ? payhere : slip;
    bucket.total += r.total;
    bucket.count += r.count;
    const prev = classes.get(r.class_id) ?? { classId: r.class_id, className: r.class_name, total: 0, count: 0 };
    prev.total += r.total;
    prev.count += r.count;
    classes.set(r.class_id, prev);
  }
  const byClass = [...classes.values()].sort((a, b) => b.total - a.total || a.className.localeCompare(b.className));
  return { total: payhere.total + slip.total, count: payhere.count + slip.count, payhere, slip, byClass };
}
