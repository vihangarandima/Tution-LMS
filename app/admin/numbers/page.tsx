import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { NumberImport } from "@/components/NumberImport";
import { importNumbers, optOut, removeMember } from "@/app/actions";
import { requireAdmin } from "@/lib/auth";
import { q } from "@/lib/db";
import { showPhone } from "@/lib/phone";

export default async function Numbers({ searchParams }: { searchParams: Promise<{ list?: string }> }) {
  await requireAdmin();
  const n = Number((await searchParams).list), open = Number.isInteger(n) && n > 0 && n < 2 ** 31 ? n : 0;
  const [lists, members] = await Promise.all([
    q("SELECT l.id,l.name,(SELECT count(*)::int FROM list_members m WHERE m.list_id=l.id) AS n FROM lists l ORDER BY l.name"),
    q("SELECT c.phone,c.name,EXISTS(SELECT 1 FROM opt_outs o WHERE o.phone=c.phone) AS out FROM list_members m JOIN contacts c ON c.phone=m.phone WHERE m.list_id=$1 ORDER BY c.name,c.phone LIMIT 500", [open]),
  ]);
  return <>
    <h1>Phone numbers</h1>
    <div className="cols">
      <div className="card stack"><h3>Add numbers</h3><NumberImport action={importNumbers} lists={lists.map((l) => l.name)} /></div>
      <div>
        <div className="card"><h3>Your lists</h3>{lists.length ? lists.map((l) => <div className="lesson" key={l.id}><Link href={`/admin/numbers?list=${l.id}`}>{l.name}</Link><span>{l.n}</span></div>) : <p className="hint">Saved lists show here.</p>}
          {lists.length > 0 && <p style={{ marginTop: 16 }}><Link className="btn" href="/admin/messages">Send a message</Link></p>}</div>
        <div className="card stack"><h3>Stop messages to a number</h3><ActionForm action={optOut} submit="Stop messages" tone="danger"><label>Mobile number<input name="phone" type="tel" required /></label></ActionForm></div>
      </div>
    </div>
    {open > 0 && members.length > 0 && <><h2>{lists.find((l) => l.id === open)?.name}</h2><div className="card scroll"><table><thead><tr><th>Name</th><th>Number</th><th></th></tr></thead><tbody>
      {members.map((m) => <tr key={m.phone}><td>{m.name || "No name"}</td><td>{showPhone(m.phone)} {m.out && <span className="tag bad">Opted out</span>}</td>
        <td><ActionForm action={removeMember} submit="Remove" tone="quiet"><input type="hidden" name="list" value={open} /><input type="hidden" name="phone" value={m.phone} /></ActionForm></td></tr>)}
    </tbody></table></div></>}
  </>;
}
