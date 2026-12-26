import Link from "next/link";
import { Composer } from "@/components/Composer";
import { sendBulk } from "@/app/actions";
import { requireAdmin } from "@/lib/auth";
import { audience } from "@/lib/campaigns";
import { q } from "@/lib/db";
import { monthOf, showTime } from "@/lib/time";
import { listTemplates, waLive, type Template } from "@/lib/whatsapp";

export default async function Messages() {
  await requireAdmin();
  const live = waLive(), m = monthOf(new Date());
  const [lists, classes, sent] = await Promise.all([q("SELECT id FROM lists ORDER BY name"), q("SELECT id FROM classes ORDER BY name"),
    q("SELECT c.id,c.audience,c.status,c.test_mode,c.created_at,count(x.id)::int AS n FROM campaigns c LEFT JOIN campaign_messages x ON x.campaign_id=c.id GROUP BY c.id ORDER BY c.id DESC LIMIT 30")]);
  const keys = [...lists.map((l) => `list:${l.id}`), ...classes.flatMap((c) => [`paid:${c.id}:${m}`, `unpaid:${c.id}:${m}`])];
  const audiences = (await Promise.all(keys.map(async (key) => { const a = await audience(key); return a && { key, label: a.label, count: a.people.length }; }))).filter((a) => !!a);
  let templates: Template[] = [], problem = "";
  try { templates = await listTemplates(); } catch (e) { problem = (e as Error).message; }
  return <>
    <h1>Send WhatsApp messages</h1>
    {!live && <p className="note" style={{ marginBottom: 14 }}><strong>Test mode.</strong> WhatsApp is not connected, so nothing is really sent. You can try every step safely.</p>}
    <div className="card">{problem ? <p className="note bad">Your templates could not be loaded. {problem}</p>
      : !templates.length ? <p>Meta has not approved any message templates yet. Create one in WhatsApp Manager first.</p>
      : !audiences.length ? <p><Link href="/admin/numbers">Add phone numbers</Link> to start.</p>
      : <Composer templates={templates} audiences={audiences} live={live} action={sendBulk} />}</div>
    {sent.length > 0 && <><h2>Sent before</h2><div className="card">{sent.map((c) => <p key={c.id}><Link href={`/admin/messages/${c.id}`}>{c.audience}</Link> {c.test_mode && <span className="tag">Test</span>} {c.status === "paused" && <span className="tag bad">Paused</span>}<br /><span className="hint">{showTime(c.created_at)}, {c.n} people</span></p>)}</div></>}
  </>;
}
