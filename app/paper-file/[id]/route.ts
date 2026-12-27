import { currentUser } from "@/lib/auth";
import { q } from "@/lib/db";
import { studentPaper } from "@/lib/papers";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await currentUser();
  if (!u) return new Response("Log in required", { status: 401 });
  const { id } = await params;
  const { p } = await studentPaper(u, id);
  if (!p) return new Response("Not found", { status: 404 });
  const [row] = await q<{ file: Uint8Array; file_type: string; title: string }>("SELECT file, file_type, title FROM papers WHERE id=$1", [p.id]);
  if (!row) return new Response("Not found", { status: 404 });
  const safeName = row.title.replace(/[^\w\-. ]+/g, "_").slice(0, 80) || "paper";
  return new Response(new Uint8Array(row.file), {
    headers: {
      "Content-Type": row.file_type || "application/pdf",
      "Content-Disposition": `inline; filename="${safeName}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
