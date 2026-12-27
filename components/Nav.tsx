"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const ICON = {
  pay: "M4 7h16v11H4zM4 11h16M8 15h3",
  book: "M12 6c-2-1.500-5-2-8-1.500v13c3-.5 6 0 8 1.500 2-1.500 5-2 8-1.500v-13c-3-.5-6 0-8 1.500zM12 6v13",
  people: "M9 11a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7zM2.500 20c.5-4 3-6 6.500-6s6 2 6.500 6M16 4.500a3.500 3.500 0 0 1 0 6.500M18 14.500c2 .8 3.200 2.700 3.500 5.500",
  phone: "M8 3h8v18H8zM11 18h2",
  chat: "M4 5h16v11H10l-5 4v-4H4z",
  ask: "M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z",
  game: "M7 8h10a5 5 0 0 1 0 10c-2 0-2.500-2-5-2s-3 2-5 2A5 5 0 0 1 7 8zM8 11v4M6 13h4M16 12h.01M18 14h.01",
  marks: "M5 20V11M12 20V4M19 20v-6",
  me: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.500 20.500c.8-4 3.500-6 7.500-6s6.700 2 7.500 6",
};

const TEACHER = [
  ["/admin", "Payments", "pay"],
  ["/admin/classes", "Classes", "book"],
  ["/admin/students", "Students", "people"],
  ["/admin/chat", "Chat", "ask"],
  ["/admin/numbers", "Numbers", "phone"],
  ["/admin/messages", "WhatsApp", "chat"],
] as const;

const STUDENT = [
  ["/classes", "My classes", "book"],
  ["/game", "Game", "game"],
  ["/marks", "My marks", "marks"],
  ["/chat", "Chat", "ask"],
  ["/account", "Account", "me"],
] as const;

// Pages that belong to a tab but live at another address
const HOME: [RegExp, string][] = [
  [/^\/admin\/(quizzes|papers|attendance)/, "/admin/classes"],
  [/^\/(pay|watch|papers)\//, "/classes"],
  [/^\/quiz\//, "/marks"],
];

export function Nav({ admin, chatUnread = 0, pendingSlips = 0 }: { admin: boolean; chatUnread?: number; pendingSlips?: number }) {
  const path = usePathname(), at = HOME.find(([r]) => r.test(path))?.[1] ?? path;
  const items = admin ? TEACHER : STUDENT;
  return (
    <nav className="nav" aria-label="Main">
      {items.map(([href, label, icon]) => {
        const on = href === "/admin" ? at === href : at === href || at.startsWith(href + "/");
        const badge = (href === "/chat" || href === "/admin/chat") ? chatUnread : href === "/admin" ? pendingSlips : 0;
        return (
          <Link key={href} href={href} aria-current={on ? "page" : undefined}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={ICON[icon]} /></svg>
            <span className="nav-label">{label}</span>
            {badge > 0 && <span className="nav-badge">{badge > 99 ? "99+" : badge}</span>}
          </Link>
        );
      })}
    </nav>
  );
}
