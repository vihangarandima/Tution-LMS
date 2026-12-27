import { q } from "./db.ts";

export type ChatMessage = {
  id: number;
  student_id: number;
  sender_id: number;
  body: string;
  has_image: boolean;
  created_at: Date;
  sender_name: string;
  sender_role: "student" | "admin";
};

export type ChatThread = {
  student_id: number;
  student_name: string;
  student_phone: string;
  last_body: string;
  last_has_image: boolean;
  last_at: Date;
  last_sender_role: "student" | "admin";
  unread: number;
};

export async function sendChatMessage(
  studentId: number,
  sender: { id: number; role: string },
  rawBody: string,
  image: Uint8Array | null = null,
  imageType: string | null = null,
) {
  const body = rawBody.trim().slice(0, 2000);
  if (!body && !image) return false;
  const isAdmin = sender.role === "admin";
  await q(
    `INSERT INTO chat_messages(student_id, sender_id, body, image, image_type, read_by_admin, read_by_student)
     VALUES($1, $2, $3, $4, $5, $6, $7)`,
    [studentId, sender.id, body, image, imageType, isAdmin, !isAdmin],
  );
  return true;
}

export async function getChatMessages(studentId: number, markReadFor: "admin" | "student"): Promise<ChatMessage[]> {
  if (markReadFor === "admin") {
    await q("UPDATE chat_messages SET read_by_admin=true WHERE student_id=$1 AND NOT read_by_admin", [studentId]);
  } else {
    await q("UPDATE chat_messages SET read_by_student=true WHERE student_id=$1 AND NOT read_by_student", [studentId]);
  }
  return q<ChatMessage>(
    `SELECT m.id, m.student_id, m.sender_id, m.body, (m.image IS NOT NULL) AS has_image,
            m.created_at, u.name AS sender_name, u.role AS sender_role
     FROM chat_messages m JOIN users u ON u.id = m.sender_id
     WHERE m.student_id = $1
     ORDER BY m.id ASC
     LIMIT 300`,
    [studentId],
  );
}

export async function listChatThreads(): Promise<ChatThread[]> {
  return q<ChatThread>(
    `SELECT u.id AS student_id, u.name AS student_name, u.phone AS student_phone,
            last_m.body AS last_body, last_m.has_image AS last_has_image, last_m.created_at AS last_at, su.role AS last_sender_role,
            (SELECT count(*)::int FROM chat_messages um WHERE um.student_id = u.id AND NOT um.read_by_admin) AS unread
     FROM users u
     JOIN LATERAL (
       SELECT body, (image IS NOT NULL) AS has_image, created_at, sender_id FROM chat_messages m WHERE m.student_id = u.id ORDER BY m.id DESC LIMIT 1
     ) last_m ON true
     JOIN users su ON su.id = last_m.sender_id
     WHERE u.role = 'student'
     ORDER BY unread DESC, last_m.created_at DESC
     LIMIT 100`,
  );
}

export async function canViewChatImage(user: { id: number; role: string }, messageId: unknown) {
  const n = /^\d{1,9}$/.test(String(messageId)) ? Number(messageId) : 0;
  const [row] = await q<{ student_id: number; image: Uint8Array; image_type: string }>(
    "SELECT student_id, image, image_type FROM chat_messages WHERE id=$1 AND image IS NOT NULL",
    [n],
  );
  if (!row) return null;
  if (user.role === "admin" || row.student_id === user.id) return row;
  return null;
}

export async function unreadChatCount(user: { id: number; role: string }): Promise<number> {
  if (user.role === "admin") {
    const [r] = await q<{ n: number }>("SELECT count(*)::int AS n FROM chat_messages WHERE NOT read_by_admin");
    return r?.n ?? 0;
  }
  const [r] = await q<{ n: number }>("SELECT count(*)::int AS n FROM chat_messages WHERE student_id=$1 AND NOT read_by_student", [user.id]);
  return r?.n ?? 0;
}
