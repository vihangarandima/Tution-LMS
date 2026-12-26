import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { q } from "./db.ts";

const COOKIE = "session";
const DAYS = 30;
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
export type User = { id: number; phone: string; name: string; role: "student" | "admin" };

export async function signIn(userId: number) {
  const token = randomBytes(32).toString("base64url");
  const expires = new Date(Date.now() + DAYS * 86400_000);
  // Replaces the old session: signing in here signs out the other device
  await q("INSERT INTO sessions(token_hash,user_id,expires_at) VALUES($1,$2,$3) ON CONFLICT(user_id) DO UPDATE SET token_hash=excluded.token_hash, expires_at=excluded.expires_at", [sha(token), userId, expires]);
  (await cookies()).set(COOKIE, token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", expires });
}
export async function signOut() {
  const jar = await cookies();
  const t = jar.get(COOKIE)?.value;
  if (t) await q("DELETE FROM sessions WHERE token_hash=$1", [sha(t)]);
  jar.delete(COOKIE);
}
export const currentUser = cache(async (): Promise<User | null> => {
  const t = (await cookies()).get(COOKIE)?.value;
  if (!t) return null;
  return (await q<User>("SELECT u.id,u.phone,u.name,u.role FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=$1 AND s.expires_at>now()", [sha(t)]))[0] ?? null;
});
export async function requireUser() { return (await currentUser()) ?? redirect("/login"); }
export async function requireAdmin() {
  const u = await requireUser();
  if (u.role !== "admin") redirect("/classes");
  return u;
}
