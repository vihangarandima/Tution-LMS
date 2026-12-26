import { ActionForm } from "@/components/ActionForm";
import { approveSlip, rejectSlip } from "@/app/actions";
import { requireAdmin } from "@/lib/auth";
import { q } from "@/lib/db";
import { showPhone } from "@/lib/phone";
import { monthName, showTime } from "@/lib/time";

export default async function Payments() {
  await requireAdmin();
  const cols = "p.id,p.month,p.amount,p.method,p.status,p.reference,p.created_at,u.name,u.phone,c.name AS class";
  const from = "FROM payments p JOIN users u ON u.id=p.user_id JOIN classes c ON c.id=p.class_id";
  const norm = (x: string) => `upper(regexp_replace(${x}.reference,'[^A-Za-z0-9]','','g'))`;
  const [slips, recent] = await Promise.all([
    q(`SELECT ${cols}, (SELECT count(*)::int FROM payments d WHERE d.id<>p.id AND d.status IN ('pending','approved') AND (d.slip_hash=p.slip_hash OR ${norm("d")}=${norm("p")})) AS same ${from} WHERE p.method='slip' AND p.status='pending' ORDER BY p.created_at LIMIT 100`),
    q(`SELECT ${cols} ${from} WHERE p.status<>'pending' ORDER BY p.reviewed_at DESC LIMIT 30`),
  ]);
  return <>
    <h1>Slips to check</h1>
    {!slips.length && <p>No slips are waiting.</p>}
    {slips.map((p) => <section className="card stack" key={p.id}>
      <div className="row between"><h3>{p.name}</h3><strong>Rs. {p.amount.toLocaleString("en")}</strong></div>
      <div>{p.class}, {monthName(p.month)}<br /><span className="hint">{showPhone(p.phone)}, sent {showTime(p.created_at)}</span></div>
      <div>Reference: <strong>{p.reference}</strong>. <a href={`/admin/slips/${p.id}`} target="_blank">Open slip</a></div>
      {p.same > 0 && <p className="note bad">This slip or reference number was also used in {p.same} other payment{p.same > 1 ? "s" : ""}. Check it carefully.</p>}
      <ActionForm action={approveSlip} submit="Approve and open class"><input type="hidden" name="id" value={p.id} /></ActionForm>
      <details><summary>Reject this slip</summary><ActionForm action={rejectSlip} submit="Reject" tone="danger"><input type="hidden" name="id" value={p.id} />
        <label>Reason the student will see<input name="note" required /></label></ActionForm></details>
    </section>)}
    <h2>Recent payments</h2>
    <div className="card scroll">{recent.length ? <table className="recent"><thead><tr><th>Student</th><th>Class</th><th>Paid by</th><th>Amount</th><th>Result</th></tr></thead><tbody>
      {recent.map((p) => <tr key={p.id}><td>{p.name}</td><td>{p.class}<br /><span className="hint">{monthName(p.month)}</span></td><td>{p.method === "slip" ? "Bank slip" : "PayHere"}</td><td>{p.amount.toLocaleString("en")}</td>
        <td><span className={`tag ${p.status === "approved" ? "good" : "bad"}`}>{p.status}</span></td></tr>)}
    </tbody></table> : "Checked payments will show here."}</div>
  </>;
}
