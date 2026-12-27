import type { ReactNode } from "react";
import Link from "next/link";
import { teacher } from "@/lib/teacher";
import { MonthBox } from "./MonthCard";
import { addMonths, monthOf } from "@/lib/time";
export function Welcome({ children }: { children: ReactNode }) {
  const now = monthOf(new Date());
  return <div className="welcome"><div className="pitch">
    <div className="lead">{teacher.portrait && <img src={teacher.portrait.src} alt={teacher.portrait.alt} width={teacher.portrait.width} height={teacher.portrait.height} />}<p className="say">{teacher.subject} with {teacher.name}</p></div>
    <div className="pass" aria-hidden="true"><div className="passhead">{teacher.brand}</div><div className="months">{[-2, -1, 0].map((n) => <MonthBox key={n} month={addMonths(now, n)} paid />)}</div></div>
    <p className="sub">Pay for the month, then join live classes, watch videos and play the lesson game.</p>
    <p><Link className="about" href="/teacher">About {teacher.name}</Link></p>
  </div><div className="entry">{children}</div></div>;
}
