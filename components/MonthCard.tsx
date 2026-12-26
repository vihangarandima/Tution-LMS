import Link from "next/link";
/** One box on the class card. A paid month gets the rubber stamp. */
export function MonthBox({ month, paid, note, href, current }: { month: string; paid: boolean; note?: string; href?: string; current?: boolean }) {
  const d = new Date(month + "-15T00:00:00Z"), f = (o: Intl.DateTimeFormatOptions) => d.toLocaleDateString("en-GB", { ...o, timeZone: "UTC" });
  const inside = <><span className="mname">{f({ month: "short" })} <small>{f({ year: "numeric" })}</small></span>{paid ? <span className="stamp">Paid</span> : <span className="due">{note ?? "\u00a0"}</span>}</>;
  return href ? <Link className="month" href={href} aria-current={current ? "page" : undefined}>{inside}</Link> : <span className="month">{inside}</span>;
}
