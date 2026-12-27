import { currentUser } from "@/lib/auth";
import { canViewChatImage } from "@/lib/chat";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await currentUser();
  if (!u) return new Response("Log in required", { status: 401 });
  const row = await canViewChatImage(u, (await params).id);
  if (!row) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(row.image), {
    headers: { "Content-Type": row.image_type, "Cache-Control": "private, max-age=300" },
  });
}
