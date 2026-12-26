import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { openMaterial } from "@/lib/payments";

// Files and links go through here, so payment is checked on every click.
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { m, pay } = await openMaterial(await requireUser(), (await params).id);
  if (!m) redirect(pay ?? "/classes");
  if (m.kind === "video") redirect(`/watch/${m.id}`);
  if (m.kind === "link") return new Response(null, { status: 303, headers: { Location: m.url!, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
  if (m.kind !== "file") redirect(`/classes/${m.class_id}?month=${m.month}`);
  return new Response(m.file as BodyInit, { headers: {
    "Content-Type": m.file_type!, "Cache-Control": "private, no-store",
    "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(m.title)}.${{ "application/pdf": "pdf", "image/png": "png" }[m.file_type!] ?? "jpg"}`,
  } });
}
