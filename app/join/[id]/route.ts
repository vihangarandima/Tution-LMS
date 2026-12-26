import { redirect } from "next/navigation";
import { recordJoin } from "@/lib/attendance";
import { requireUser } from "@/lib/auth";
import { q } from "@/lib/db";
import { hasAccess } from "@/lib/payments";
import { joinState, monthOf } from "@/lib/time";
import { registerStudent } from "@/lib/zoom";

// The only way to a class link. Payment is checked on every click.
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await requireUser(), n = Number((await params).id);
  const [l] = Number.isInteger(n) && n < 2 ** 31 ? await q("SELECT * FROM lessons WHERE id=$1", [n]) : [];
  if (!l) redirect("/classes");
  const month = monthOf(l.starts_at);
  if (!(await hasAccess(u.id, l.class_id, month))) redirect(`/classes/${l.class_id}?month=${month}`);
  if (joinState(l.starts_at, l.duration_min) !== "open") redirect(`/classes/${l.class_id}?month=${month}`);
  let url: string | null = l.manual_url;
  if (l.zoom_meeting_id) {
    const mine = () => q("SELECT join_url FROM zoom_registrants WHERE lesson_id=$1 AND user_id=$2", [l.id, u.id]);
    let [r] = await mine();
    if (!r) {
      try {
        await q("INSERT INTO zoom_registrants(lesson_id,user_id,join_url) VALUES($1,$2,$3) ON CONFLICT DO NOTHING", [l.id, u.id, await registerStudent(l.zoom_meeting_id, u)]);
      } catch (e) { console.error("zoom join", l.id, e); redirect(`/classes/${l.class_id}?month=${month}&problem=zoom`); }
      [r] = await mine();
    }
    url = r.join_url;
  }
  await recordJoin(l.id, u.id);
  return new Response(null, { status: 303, headers: { Location: url!, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
}
