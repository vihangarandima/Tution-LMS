import { q, tx } from "./db.ts";
import { normalizePhone } from "./phone.ts";

/** Real student ids out of the ones given. Teacher accounts are never included. */
export const studentIds = async (ids: number[]): Promise<number[]> =>
  (await q("SELECT id FROM users WHERE role='student' AND id=ANY($1::int[]) ORDER BY id", [ids])).map((r) => r.id);

/** Removes the accounts and everything tied to them, payments and slips included. Returns how many went. */
export async function deleteStudents(ids: number[]): Promise<number> {
  return tx(async (t) => {
    const found = await t("SELECT id, phone FROM users WHERE role='student' AND id=ANY($1::int[]) FOR UPDATE", [ids]), mine = found.map((r) => r.id);
    await t("DELETE FROM access WHERE user_id=ANY($1::int[])", [mine]); // before payments, which it points at
    await t("DELETE FROM payments WHERE user_id=ANY($1::int[])", [mine]);
    await t("DELETE FROM login_failures WHERE phone=ANY($1::text[])", [found.map((r) => r.phone)]);
    await t("DELETE FROM users WHERE id=ANY($1::int[])", [mine]); // sessions, joins, marks and Zoom links go with it
    return mine.length;
  });
}

/** Returns an error to show, or null when saved. */
export async function editStudent(id: number, name: string, phoneText: string, wa: boolean): Promise<string | null> {
  const phone = normalizePhone(phoneText);
  if (!name) return "Enter the student’s name.";
  if (!phone) return "Enter a valid mobile number, like 0771234567.";
  if ((await q("SELECT 1 FROM users WHERE phone=$1 AND id<>$2", [phone, id])).length) return "Another account already uses this number.";
  try {
    const r = await q("UPDATE users SET name=$2, phone=$3, wa_opt_in=$4 WHERE id=$1 AND role='student' RETURNING id", [id, name, phone, wa]);
    return r.length ? null : "This student no longer exists.";
  } catch (e) { if ((e as { code?: string }).code === "23505") return "Another account already uses this number."; throw e; }
}

export async function bulkAccess(ids: number[], classId: number, month: string, open: boolean): Promise<number> {
  const mine = await studentIds(ids);
  if (open) await q("INSERT INTO access(user_id,class_id,month) SELECT u, $2::int, $3::text FROM unnest($1::int[]) u ON CONFLICT DO NOTHING", [mine, classId, month]);
  else await q("DELETE FROM access WHERE user_id=ANY($1::int[]) AND class_id=$2 AND month=$3", [mine, classId, month]);
  return mine.length;
}
