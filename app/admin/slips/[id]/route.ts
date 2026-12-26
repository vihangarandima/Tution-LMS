import { requireAdmin } from "@/lib/auth";
import { q } from "@/lib/db";
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const [p] = await q("SELECT slip, slip_type FROM payments WHERE id=$1 AND slip IS NOT NULL", [(await params).id]);
  if (!p) return new Response("Not found", { status: 404 });
  return new Response(p.slip, { headers: { "Content-Type": p.slip_type, "Cache-Control": "private, no-store" } });
}
