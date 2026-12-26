import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { q } from "@/lib/db";
import { checkoutHash, payhereOn, payhereUrl } from "@/lib/payhere";
import { monthName } from "@/lib/time";

export default async function Online({ params }: { params: Promise<{ id: string }> }) {
  const u = await requireUser();
  const [p] = await q("SELECT p.*, c.name FROM payments p JOIN classes c ON c.id=p.class_id WHERE p.id=$1 AND p.user_id=$2 AND p.method='payhere' AND p.status='pending'", [(await params).id, u.id]);
  if (!p || !payhereOn()) redirect("/classes");
  const app = (process.env.APP_URL || process.env.RENDER_EXTERNAL_URL || "http://localhost:3000").replace(/\/$/, ""), amount = p.amount.toFixed(2), [first, ...rest] = u.name.split(" ");
  const f = {
    merchant_id: process.env.PAYHERE_MERCHANT_ID!, return_url: `${app}/classes`, cancel_url: `${app}/classes`, notify_url: `${app}/api/payhere/notify`,
    order_id: p.id, items: `${p.name}, ${monthName(p.month)}`, currency: "LKR", amount, hash: checkoutHash(p.id, amount),
    first_name: first, last_name: rest.join(" ") || first, phone: u.phone, address: "Sri Lanka", city: "Colombo", country: "Sri Lanka",
  };
  return <div className="narrow"><h1>Pay online</h1><form className="card stack" method="post" action={payhereUrl()}>
    {Object.entries(f).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
    <p>{f.items}: <strong>Rs. {p.amount.toLocaleString("en")}</strong></p>
    <label>Email for your receipt<input name="email" type="email" autoComplete="email" required /></label>
    <button className="btn">Continue to PayHere</button>
  </form></div>;
}
