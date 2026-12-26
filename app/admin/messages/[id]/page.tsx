import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/ActionForm";
import { Refresh } from "@/components/Refresh";
import { resumeBulk } from "@/app/actions";
import { requireAdmin } from "@/lib/auth";
import { q } from "@/lib/db";
import { showPhone } from "@/lib/phone";
import { render } from "@/lib/whatsapp";

const LABEL: Record<string, string> = { queued: "Waiting", sending: "Sending", sent: "Sent", delivered: "Delivered", read: "Read", failed: "Failed", skipped: "Skipped", simulated: "Test only" };
export default async function Campaign({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const n = Number((await params).id);
  const [c] = Number.isInteger(n) && n < 2 ** 31 ? await q("SELECT *, created_at < now() - interval '3 minutes' AS old FROM campaigns WHERE id=$1", [n]) : [];
  if (!c) notFound();
  const [counts, rows] = await Promise.all([
    q("SELECT status, count(*)::int AS n FROM campaign_messages WHERE campaign_id=$1 GROUP BY status", [n]),
    q("SELECT * FROM campaign_messages WHERE campaign_id=$1 ORDER BY (status='failed') DESC, id LIMIT 500", [n])]);
  const total = counts.reduce((s, x) => s + x.n, 0), left = counts.filter((x) => ["queued", "sending"].includes(x.status)).reduce((s, x) => s + x.n, 0);
  return <>
    <p><Link href="/admin/messages">All messages</Link></p>
    <h1>{c.audience}</h1>
    {left > 0 && c.status !== "paused" && <Refresh ms={2000} />}
    {c.test_mode && <p className="note">This was a test. Nothing was really sent.</p>}
    <p className="bubble" style={{ marginBlock: 14 }}>{render(JSON.parse(c.template), JSON.parse(c.vars), rows[0]?.name ?? "")}</p>
    <div className="card stack"><strong>{left ? `${total - left} of ${total} done` : `All ${total} done`}</strong>
      <div className="row">{Object.keys(LABEL).flatMap((s) => { const x = counts.find((y) => y.status === s); return x ? [<span key={s} className={`tag ${["delivered", "read", "sent"].includes(s) ? "good" : s === "failed" ? "bad" : ""}`}>{LABEL[s]}: {x.n}</span>] : []; })}</div>
      {c.status === "paused" && <p className="note bad">Sending stopped. {c.error}</p>}
      {left > 0 && (c.status === "paused" || c.old) && <ActionForm action={resumeBulk} submit="Continue sending"><input type="hidden" name="id" value={n} /></ActionForm>}</div>
    <div className="card scroll"><table><thead><tr><th>Name</th><th>Number</th><th>Result</th></tr></thead><tbody>
      {rows.map((r) => <tr key={r.id}><td>{r.name || "No name"}</td><td>{showPhone(r.phone)}</td><td>{LABEL[r.status]}{r.error && <><br /><span className="hint">{r.error}</span></>}</td></tr>)}</tbody></table></div>
  </>;
}
