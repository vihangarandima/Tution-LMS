import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { ExamCountdown } from "@/components/ExamCountdown";
import { approveSlip, rejectSlip, saveExamCountdown } from "@/app/actions";
import { requireAdmin } from "@/lib/auth";
import { q } from "@/lib/db";
import { incomeInPeriod } from "@/lib/payments";
import { showPhone } from "@/lib/phone";
import { getExamSetting } from "@/lib/settings";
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

  const cols = "p.id,p.month,p.amount,p.method,p.status,p.reference,p.slip_type,p.created_at,u.name,u.phone,c.name AS class";
  const fromSql = "FROM payments p JOIN users u ON u.id=p.user_id JOIN classes c ON c.id=p.class_id";
  const norm = (x: string) => `upper(regexp_replace(${x}.reference,'[^A-Za-z0-9]','','g'))`;
  const [income, slips, recent, exam] = await Promise.all([
    incomeInPeriod(from, to),
    q(`SELECT ${cols}, (SELECT count(*)::int FROM payments d WHERE d.id<>p.id AND d.status IN ('pending','approved') AND (d.slip_hash=p.slip_hash OR ${norm("d")}=${norm("p")})) AS same ${fromSql} WHERE p.method='slip' AND p.status='pending' ORDER BY p.created_at LIMIT 100`),
    q(`SELECT ${cols} ${fromSql} WHERE p.status<>'pending' ORDER BY p.reviewed_at DESC LIMIT 30`),
    getExamSetting(),
  ]);
  return <>
    {exam.date && <ExamCountdown title={exam.title} dateIso={exam.date} label={showDate(dayStart(exam.date))} />}
    <details className="gap"><summary>{exam.date ? "Change exam countdown date" : "Set exam countdown timer"}</summary>
      <div className="card">
        <ActionForm action={saveExamCountdown} submit="Save exam date" tone="quiet">
          <div className="row" style={{ alignItems: "end" }}>
            <label style={{ flex: "1 1 200px" }}>Exam name<input name="title" defaultValue={exam.title} placeholder="2027 A/L Exam" maxLength={80} required /></label>
            <label style={{ flex: "0 1 190px" }}>Exam date<input name="date" type="date" defaultValue={exam.date ?? ""} required /></label>
          </div>
        </ActionForm>
      </div>
    </details>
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
    <h2>Slips to check{slips.length > 0 && ` (${slips.length})`}</h2>
    {!slips.length && <p className="hint">No slips are waiting.</p>}
    {slips.length > 0 && <div className="card tight">{slips.map((p) => {
      const isPdf = p.slip_type === "application/pdf";
      return <div className="slip-row" key={p.id}>
        <a className="slip-thumb" href={`/admin/slips/${p.id}`} target="_blank" rel="noreferrer" title="Open full slip">
          {isPdf ? <span>PDF</span> : <img src={`/admin/slips/${p.id}`} alt={`Slip from ${p.name}`} />}
        </a>
        <div className="slip-info">
          <div className="row" style={{ gap: 8 }}>
            <strong>{p.name}</strong>
            <strong>Rs. {p.amount.toLocaleString("en")}</strong>
            {p.same > 0 && <span className="tag bad">Duplicate ({p.same})</span>}
          </div>
          <div className="hint">{p.class} · {monthName(p.month)} · {showPhone(p.phone)}</div>
          <div className="hint">Ref: <strong>{p.reference}</strong> · {showTime(p.created_at)} · <a href={`/admin/slips/${p.id}`} target="_blank" rel="noreferrer">Open slip</a></div>
        </div>
        <div className="slip-actions">
          <ActionForm action={approveSlip} submit="Approve"><input type="hidden" name="id" value={p.id} /></ActionForm>
          <details className="slip-reject"><summary className="btn danger">Reject</summary>
            <div className="slip-reject-box">
              <ActionForm action={rejectSlip} submit="Confirm reject" tone="danger"><input type="hidden" name="id" value={p.id} />
                <input name="note" placeholder="Reason (e.g. blurry slip)" required /></ActionForm>
            </div>
          </details>
        </div>
      </div>;
    })}</div>}
    <h2>Recent payments</h2>
    <div className="card scroll">{recent.length ? <table className="recent"><thead><tr><th>Student</th><th>Class</th><th>Paid by</th><th>Amount</th><th>Result</th></tr></thead><tbody>
      {recent.map((p) => <tr key={p.id}><td>{p.name}</td><td>{p.class}<br /><span className="hint">{monthName(p.month)}</span></td><td>{p.method === "slip" ? <>{`Bank slip`}<br /><a className="hint" href={`/admin/slips/${p.id}`} target="_blank" rel="noreferrer">View slip</a></> : "PayHere"}</td><td>{p.amount.toLocaleString("en")}</td>
        <td><span className={`tag ${p.status === "approved" ? "good" : "bad"}`}>{p.status}</span></td></tr>)}
    </tbody></table> : "Checked payments will show here."}</div>
  </>;
}
