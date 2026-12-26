import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { currentUser } from "@/lib/auth";
import { logout } from "./actions";
import { Nav } from "@/components/Nav";
import "@fontsource-variable/anek-latin";
import "@fontsource-variable/anek-tamil";
import "@fontsource-variable/noto-sans-sinhala";
import "./globals.css";

export const metadata: Metadata = { title: "Class Pass", description: "Online tuition classes" };
export const viewport: Viewport = { themeColor: "#0b5552" };
export const dynamic = "force-dynamic";

export default async function Layout({ children }: { children: React.ReactNode }) {
  const u = await currentUser();
  return (
    <html lang="en"><body className={u ? "in" : "out"}>
      <header className="top"><div className="wrap">
        <Link href="/" className="brand">Class Pass</Link>
        {u && <><Nav admin={u.role === "admin"} /><div className="mine">{u.role === "admin" && <Link href="/account">Account</Link>}<form action={logout}><button className="link">Log out</button></form></div></>}
      </div></header>
      <main className="wrap">{children}</main>
    </body></html>
  );
}
