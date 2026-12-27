import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { currentUser } from "@/lib/auth";
import { unreadChatCount } from "@/lib/chat";
import { q } from "@/lib/db";
import { logout } from "./actions";
import { teacher } from "@/lib/teacher";
import { Nav } from "@/components/Nav";
import "@fontsource-variable/anek-latin";
import "@fontsource-variable/anek-tamil";
import "@fontsource-variable/noto-sans-sinhala";
import "./globals.css";

export const metadata: Metadata = { title: `${teacher.brand}, ${teacher.name}`, description: teacher.intro };
export const viewport: Viewport = { themeColor: "#073f3d", viewportFit: "cover" };
export const dynamic = "force-dynamic";

export default async function Layout({ children }: { children: React.ReactNode }) {
  const u = await currentUser();
  if (!u) {
    return (
      <html lang="en"><body className="out">
        <header className="top"><div className="wrap">
          <Link href="/" className="brand">{teacher.brand}</Link>
        </div></header>
        <main className="wrap">{children}</main>
      </body></html>
    );
  }
  const isAdmin = u.role === "admin";
  const [chatUnread, pendingSlips] = await Promise.all([
    unreadChatCount(u).catch(() => 0),
    isAdmin ? q<{ n: number }>("SELECT count(*)::int AS n FROM payments WHERE method='slip' AND status='pending'").then((r) => r[0]?.n ?? 0).catch(() => 0) : Promise.resolve(0),
  ]);
  const initials = u.name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? "").join("") || "U";

  return (
    <html lang="en"><body className="in">
      <div className="shell">
        <aside className="sidebar">
          <div className="side-top">
            <Link href="/" className="side-brand">{teacher.brand}</Link>
            <div className="side-mobile-actions">
              <form action={logout}><button className="link">Log out</button></form>
            </div>
          </div>
          <Nav admin={isAdmin} chatUnread={chatUnread} pendingSlips={pendingSlips} />
          <div className="side-foot">
            <div className="side-user">
              <span className="side-avatar" aria-hidden="true">{initials}</span>
              <div className="side-user-info">
                <strong>{u.name}</strong>
                <span>{isAdmin ? "Teacher" : "Student"}</span>
              </div>
            </div>
            <div className="side-links">
              {isAdmin && <Link href="/account">Account</Link>}
              <form action={logout}><button className="link">Log out</button></form>
            </div>
          </div>
        </aside>
        <div className="workspace">
          <main className="wrap">{children}</main>
        </div>
      </div>
    </body></html>
  );
}
