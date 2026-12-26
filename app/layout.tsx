import type { Metadata } from "next";
import Link from "next/link";
import { currentUser } from "@/lib/auth";
import { logout } from "./actions";
import "./globals.css";

export const metadata: Metadata = { title: "Class Pass", description: "Online tuition classes" };
export const dynamic = "force-dynamic";

export default async function Layout({ children }: { children: React.ReactNode }) {
  const u = await currentUser();
  return (
    <html lang="en"><body>
      <header className="top"><div className="wrap">
        <Link href="/" className="brand">Class Pass</Link>
        {u && <nav>
          {u.role === "admin"
            ? <><Link href="/admin">Payments</Link><Link href="/admin/classes">Classes</Link><Link href="/admin/students">Students</Link><Link href="/admin/numbers">Numbers</Link><Link href="/admin/messages">WhatsApp</Link></>
            : <><Link href="/classes">My classes</Link><Link href="/marks">My marks</Link></>}
          <Link href="/account">Account</Link>
          <form action={logout}><button className="link">Log out</button></form>
        </nav>}
      </div></header>
      <main className="wrap">{children}</main>
    </body></html>
  );
}
