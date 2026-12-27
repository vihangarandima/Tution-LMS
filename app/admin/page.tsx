import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { approveSlip, rejectSlip } from "@/app/actions";
import { requireAdmin } from "@/lib/auth";
import { q } from "@/lib/db";
import { incomeInPeriod } from "@/lib/payments";
import { showPhone } from "@/lib/phone";
import { addMonths, dayStart, monthEndDay, monthName, monthOf, resolvePeriod, showDate, showTime } from "@/lib/time";

export default async function Payments({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  await requireAdmin();
  const s = await searchParams;
  const now = new Date(), curMonth = monthOf(now), lastMonth = addMonths(curMonth, -1), year = curMonth.slice(0, 4);
  const { from, to } = resolvePeriod(s.from, s.to, now);
  const thisMonthFrom = `${curMonth}-01`, thisMonthTo = monthEndDay(curMonth);
  const lastMonthFrom = `${lastMonth}-01`, lastMonthTo = monthEndDay(lastMonth);
  const thisYearFrom = `${year}-01-01`, thisYearTo = `${year}-12-31`;
  const isThisMonth = from === thisMonthFrom && to === thisMonthTo;
  const isLastMonth = from === lastMonthFrom && to === lastMonthTo;
  const isThisYear = from === thisYearFrom && to === thisYearTo;
  const periodLabel = isThisMonth ? monthName(curMonth) : isLastMonth ? monthName(lastMonth) : `${showDate(dayStart(from))} – ${showDate(dayStart(to))}`;

  const cols = "p.id,p.month,p.amount,p.method,p.status,p.reference,p.created_at,u.name,u.phone,c.name AS class";
  const fromSql = "FROM payments p JOIN users u ON u.id=p.user_id JOIN classes c ON c.id=p.class_id";
  const norm = (x: string) => `upper(regexp_replace(${x}.reference,'[^A-Za-z0-9]','','g'))`;
  const [income, slips, recent] = await Promise.all([
    incomeInPeriod(from, to),
    q(`SELECT ${cols}, (SELECT count(*)::int FROM payments d WHERE d.id<>p.id AND d.status IN ('pending','approved') AND (d.slip_hash=p.slip_hash OR ${norm("d")}=${norm("p")})) AS same ${fromSql} WHERE p.method='slip' AND p.status='pending' ORDER BY p.created_at LIMIT 100`),
    q(`SELECT ${cols} ${fromSql} WHERE p.status<>'pending' ORDER BY p.reviewed_at DESC LIMIT 30`),
  ]);
  return <>
    <h1>Payments</h1>
    <section className="card stack">
      <div className="row between">
        <h2 className="flush">Income</h2>
        <span className="hint">{periodLabel}</span>
      </div>
      <div>
        <p className="mark">Rs. {income.total.toLocaleString("en")}</p>
        <p className="hint">
          {income.count} approved payment{income.count === 1 ? "" : "s"}
          {income.count > 0 && ` · Rs. ${income.payhere.total.toLocaleString("en")} PayHere (${income.payhere.count}) · Rs. ${income.slip.total.toLocaleString("en")} Bank slip (${income.slip.count})`}
        </p>
      </div>
      <nav className="tabs" style={{ marginBottom: 0 }} aria-label="Income period">
        <Link href="/admin" aria-current={isThisMonth ? "page" : undefined}>This month</Link>
        <Link href={`/admin?from=${lastMonthFrom}&to=${lastMonthTo}`} aria-current={isLastMonth ? "page" : undefined}>Last month</Link>
        <Link href={`/admin?from=${thisYearFrom}&to=${thisYearTo}`} aria-current={isThisYear ? "page" : undefined}>This year</Link>
      </nav>
      <form className="row" method="get" key={`${from}_${to}`}>
        <label style={{ flex: "1 1 150px" }}>From<input type="date" name="from" defaultValue={from} required /></label>
        <label style={{ flex: "1 1 150px" }}>To<input type="date" name="to" defaultValue={to} required /></label>
        <button className="btn quiet" style={{ alignSelf: "end" }}>Show</button>
      </form>
      {income.byClass.length > 0 && <div className="scroll">
        <table>
          <thead><tr><th>Class</th><th>Payments</th><th>Income</th></tr></thead>
          <tbody>
            {income.byClass.map((c) => <tr key={c.classId}>
              <td>{c.className}</td>
              <td>{c.count}</td>
              <td>Rs. {c.total.toLocaleString("en")}</td>
            </tr>)}
          </tbody>
        </table>
      </div>}
    </section>
    <h2>Slips to check</h2>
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
