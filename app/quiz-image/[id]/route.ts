import { requireUser } from "@/lib/auth";
import { q } from "@/lib/db";
import { getAttempt, studentQuiz } from "@/lib/quiz";
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await requireUser(), { id } = await params;
  const [n] = /^\d{1,9}$/.test(id) ? await q("SELECT quiz_id, image, image_type FROM questions WHERE id=$1 AND image IS NOT NULL", [Number(id)]) : [];
  // Students see a photo only after they have started the quiz
  const ok = n && (u.role === "admin" || ((await studentQuiz(u.id, n.quiz_id)).z && (await getAttempt(u.id, n.quiz_id))));
  if (!ok) return new Response("Not found", { status: 404 });
  return new Response(n.image, { headers: { "Content-Type": n.image_type, "Cache-Control": "private, no-store" } });
}
