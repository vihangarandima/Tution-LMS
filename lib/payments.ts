import { q, tx, type Query } from "./db.ts";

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
