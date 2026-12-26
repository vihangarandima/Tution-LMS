"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const ICON = {
  pay: "M4 7h16v11H4zM4 11h16M8 15h3", book: "M12 6c-2-1.500-5-2-8-1.500v13c3-.5 6 0 8 1.500 2-1.500 5-2 8-1.500v-13c-3-.5-6 0-8 1.500zM12 6v13",
  people: "M9 11a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7zM2.500 20c.5-4 3-6 6.500-6s6 2 6.500 6M16 4.500a3.500 3.500 0 0 1 0 6.500M18 14.500c2 .8 3.200 2.700 3.500 5.500",
  phone: "M8 3h8v18H8zM11 18h2", chat: "M4 5h16v11H10l-5 4v-4H4z", marks: "M5 20V11M12 20V4M19 20v-6", me: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.500 20.500c.8-4 3.500-6 7.500-6s6.700 2 7.500 6",
};
const TEACHER = [["/admin", "Payments", "pay"], ["/admin/classes", "Classes", "book"], ["/admin/students", "Students", "people"], ["/admin/numbers", "Numbers", "phone"], ["/admin/messages", "WhatsApp", "chat"]] as const;
const STUDENT = [["/classes", "My classes", "book"], ["/marks", "My marks", "marks"], ["/account", "Account", "me"]] as const;
// Pages that belong to a tab but live at another address
const HOME: [RegExp, string][] = [[/^\/admin\/(quizzes|attendance)/, "/admin/classes"], [/^\/(pay|watch)\//, "/classes"], [/^\/quiz\//, "/marks"]];

export function Nav({ admin }: { admin: boolean }) {
  const path = usePathname(), at = HOME.find(([r]) => r.test(path))?.[1] ?? path;
  return <nav className="nav" aria-label="Main">{(admin ? TEACHER : STUDENT).map(([href, label, icon]) => {
    const on = href === "/admin" ? at === href : at === href || at.startsWith(href + "/");
    return <Link key={href} href={href} aria-current={on ? "page" : undefined}><svg viewBox="0 0 24 24" aria-hidden="true"><path d={ICON[icon]} /></svg>{label}</Link>;
  })}</nav>;
}
