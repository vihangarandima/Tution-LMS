import { q, tx } from "./db.ts";
import { sendTemplate, waLive, WaError, type Template } from "./whatsapp.ts";
import { isMonth, monthName } from "./time.ts";

export type Person = { phone: string; name: string };

/** "list:3", "paid:2:2027-01" or "unpaid:2:2027-01". People who opted out are never included. */
export async function audience(key: string): Promise<{ label: string; people: Person[] } | null> {
  const [kind, idText, month] = key.split(":");
  const id = Number(idText);
  if (!Number.isInteger(id)) return null;
  const notOut = "NOT EXISTS (SELECT 1 FROM opt_outs o WHERE o.phone = x.phone)";
  if (kind === "list") {
    const [l] = await q("SELECT name FROM lists WHERE id=$1", [id]);
    if (!l) return null;
    return { label: l.name, people: await q<Person>(`SELECT x.phone, x.name FROM contacts x JOIN list_members m ON m.phone=x.phone WHERE m.list_id=$1 AND ${notOut} ORDER BY x.name, x.phone`, [id]) };
  }
  if ((kind !== "paid" && kind !== "unpaid") || !isMonth(month)) return null;
  const [c] = await q("SELECT name FROM classes WHERE id=$1", [id]);
  if (!c) return null;
  const has = "EXISTS (SELECT 1 FROM access a WHERE a.user_id=x.id AND a.class_id=$1 AND a.month=$2)";
  const known = "EXISTS (SELECT 1 FROM access a WHERE a.user_id=x.id AND a.class_id=$1 AND a.month<$2)";
  return {
    label: `${c.name}: ${kind === "paid" ? "paid" : "not paid"} for ${monthName(month)}`,
    people: await q<Person>(`SELECT x.phone, x.name FROM users x WHERE x.role='student' AND x.wa_opt_in AND ${notOut} AND ${kind === "paid" ? has : `NOT ${has} AND ${known}`} ORDER BY x.name`, [id, month]),
  };
}

/** Saves the send. The same requestKey (a double click) returns the first one. */
export function createCampaign(requestKey: string, label: string, t: Template, vars: Record<string, string>, people: Person[]) {
  return tx(async (t2) => {
    const [c] = await t2("INSERT INTO campaigns(request_key,audience,template,vars,test_mode) VALUES($1,$2,$3,$4,$5) ON CONFLICT(request_key) DO NOTHING RETURNING id",
      [requestKey, label, JSON.stringify(t), JSON.stringify(vars), !waLive()]);
    if (!c) return (await t2("SELECT id FROM campaigns WHERE request_key=$1", [requestKey]))[0].id as number;
    await t2("INSERT INTO campaign_messages(campaign_id,phone,name) SELECT $1::int, * FROM unnest($2::text[], $3::text[])",
      [c.id, people.map((p) => p.phone), people.map((p) => p.name)]);
    return c.id as number;
  });
}

/** Sends what is still queued. Each number is claimed first, so no one is messaged twice. */
export async function runCampaign(id: number) {
  const [c] = await q("SELECT * FROM campaigns WHERE id=$1", [id]);
  if (!c) return;
  const t: Template = JSON.parse(c.template), vars = JSON.parse(c.vars);
  const pause = (why: string) => q("UPDATE campaigns SET status='paused', error=$2 WHERE id=$1", [id, why]);
  if (!c.test_mode && !waLive()) return pause("WhatsApp is not connected.");
  await q("UPDATE campaigns SET status='sending', error=NULL WHERE id=$1", [id]);
  // Claimed long ago with no result: the server stopped midway. It may have gone out, so never resend.
  await q("UPDATE campaign_messages SET status='failed', error='Interrupted. It may have been sent, so it was not sent again.' WHERE campaign_id=$1 AND status='sending' AND updated_at < now() - interval '2 minutes'", [id]);
  try {
    for (;;) {
      await q("UPDATE campaign_messages m SET status='skipped', error='Opted out' WHERE campaign_id=$1 AND status='queued' AND EXISTS (SELECT 1 FROM opt_outs o WHERE o.phone=m.phone)", [id]);
      const batch = await q(`UPDATE campaign_messages SET status='sending', updated_at=now() WHERE id IN
        (SELECT id FROM campaign_messages WHERE campaign_id=$1 AND status='queued' ORDER BY id LIMIT 10 FOR UPDATE SKIP LOCKED) RETURNING id, phone, name`, [id]);
      if (!batch.length) break;
      let stop = "";
      await Promise.all(batch.map(async (m) => {
        try {
          const wa = c.test_mode ? null : await sendTemplate(m.phone, t, vars, m.name, String(m.id));
          // A delivery report can arrive before this line, so only move on from 'sending'
          await q("UPDATE campaign_messages SET wa_id=$2, status=CASE WHEN status='sending' THEN $3 ELSE status END, updated_at=now() WHERE id=$1", [m.id, wa, c.test_mode ? "simulated" : "sent"]);
        } catch (e) {
          const known = e instanceof WaError;
          if (known && e.stop) { stop = e.message; await q("UPDATE campaign_messages SET status='queued' WHERE id=$1", [m.id]); }
          else await q("UPDATE campaign_messages SET status='failed', error=$2, updated_at=now() WHERE id=$1 AND status='sending'",
            [m.id, known ? e.message : "No answer from WhatsApp. It may have been sent, so it was not sent again."]);
        }
      }));
      if (stop) return void (await pause(stop));
      if (!c.test_mode) await new Promise((r) => setTimeout(r, 250)); // well under Meta's rate limit
    }
    await q("UPDATE campaigns SET status='done' WHERE id=$1 AND NOT EXISTS (SELECT 1 FROM campaign_messages WHERE campaign_id=$1 AND status IN ('queued','sending'))", [id]);
  } catch (e) {
    console.error("campaign", id, e);
    await pause("Stopped by a server error. Press Continue to send the rest.").catch(() => {});
  }
}

const RANK = "CASE status WHEN 'read' THEN 3 WHEN 'delivered' THEN 2 WHEN 'sent' THEN 1 ELSE 0 END";
/** Delivery reports and STOP / START replies from Meta. */
export async function applyWebhook(body: any) {
  for (const v of (body?.entry ?? []).flatMap((e: any) => e.changes ?? []).map((c: any) => c.value ?? {})) {
    for (const s of v.statuses ?? []) {
      const rank = ({ sent: 1, delivered: 2, read: 3 } as Record<string, number>)[s.status];
      const ref = /^\d{1,9}$/.test(s.biz_opaque_callback_data ?? "") ? Number(s.biz_opaque_callback_data) : 0;
      const where = "(wa_id=$1 OR (wa_id IS NULL AND id=$2))";
      if (rank) await q(`UPDATE campaign_messages SET status=$3, updated_at=now() WHERE ${where} AND ${RANK} < $4`, [s.id, ref, s.status, rank]);
      else if (s.status === "failed") await q(`UPDATE campaign_messages SET status='failed', error=$3, updated_at=now() WHERE ${where} AND status NOT IN ('delivered','read')`,
        [s.id, ref, s.errors?.[0]?.error_data?.details ?? s.errors?.[0]?.title ?? "Not delivered"]);
    }
    for (const m of v.messages ?? []) {
      const word = (m.text?.body ?? m.button?.text ?? "").trim().toLowerCase();
      if (["stop", "unsubscribe", "stop promotions"].includes(word)) await q("INSERT INTO opt_outs(phone) VALUES($1) ON CONFLICT DO NOTHING", [m.from]);
      else if (word === "start") await q("DELETE FROM opt_outs WHERE phone=$1", [m.from]);
    }
  }
}
