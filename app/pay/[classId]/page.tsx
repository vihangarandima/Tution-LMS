import { redirect } from "next/navigation";
import { ActionForm } from "@/components/ActionForm";
import { payOnline, paySlip } from "@/app/actions";
import { requireUser } from "@/lib/auth";
import { q } from "@/lib/db";
import { payhereOn } from "@/lib/payhere";
import { hasAccess } from "@/lib/payments";
import { addMonths, isMonth, monthName, monthOf } from "@/lib/time";

export default async function Pay({ params, searchParams }: { params: Promise<{ classId: string }>; searchParams: Promise<{ month?: string }> }) {
  const u = await requireUser(), n = Number((await params).classId), { month } = await searchParams, now = monthOf(new Date());
  const [c] = Number.isInteger(n) && n < 2 ** 31 ? await q("SELECT * FROM classes WHERE id=$1", [n]) : [];
  if (!c || !isMonth(month) || month < now || month > addMonths(now, 1) || (await hasAccess(u.id, c.id, month))) redirect("/classes");
  const hidden = <><input type="hidden" name="class" value={c.id} /><input type="hidden" name="month" value={month} /></>;
  return <div className="narrow">
    <h1>Pay for {c.name}</h1>
    <p>{monthName(month)}: <strong>Rs. {c.monthly_fee.toLocaleString("en")}</strong></p>
    {payhereOn() && <div className="card stack"><h3>Pay online</h3><p className="hint">Your class opens as soon as the payment goes through.</p>
      <ActionForm action={payOnline} submit="Pay with PayHere">{hidden}</ActionForm></div>}
    <div className="card stack"><h3>Pay by bank transfer</h3>
      <p className="note pre">{process.env.BANK_DETAILS || "Ask your teacher for the bank account details."}</p>
      <ActionForm action={paySlip} submit="Send slip">{hidden}
        <label>Reference number on the slip<input name="reference" required maxLength={60} /></label>
        <label>Photo or PDF of the slip<input name="slip" type="file" accept="image/jpeg,image/png,application/pdf" required /></label>
        <p className="hint">Your class opens after the teacher checks the slip.</p>
      </ActionForm></div>
  </div>;
}
