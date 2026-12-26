import type { Metadata } from "next";
import Link from "next/link";
import { Teacher } from "@/components/Teacher";
import { currentUser } from "@/lib/auth";
import { teacher } from "@/lib/teacher";
export const metadata: Metadata = { title: `About ${teacher.name}` };
export default async function About() {
  const u = await currentUser();
  return <><p><Link href={u ? "/" : "/login"}>{u ? "Back to classes" : "Log in"}</Link></p><Teacher heading="h1" /></>;
}
