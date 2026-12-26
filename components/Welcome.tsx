import type { ReactNode } from "react";
import { MonthBox } from "./MonthCard";
import { addMonths, monthOf } from "@/lib/time";
export function Welcome({ children }: { children: ReactNode }) {
  const now = monthOf(new Date());
  return <div className="welcome"><div className="pitch">
    <p className="say">Your class card, on your phone.</p>
    <div className="pass" aria-hidden="true"><div className="passhead">2027 A/L Physics</div><div className="months">{[-2, -1, 0].map((n) => <MonthBox key={n} month={addMonths(now, n)} paid />)}</div></div>
    <p className="sub">Pay for the month, then join live classes, watch videos and do quizzes.</p>
  </div><div className="entry">{children}</div></div>;
}
