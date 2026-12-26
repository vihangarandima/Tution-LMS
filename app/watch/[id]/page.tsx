import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { openMaterial } from "@/lib/payments";
import { embedUrl } from "@/lib/video";

export default async function Watch({ params }: { params: Promise<{ id: string }> }) {
  const u = await requireUser();
  const { m, pay } = await openMaterial(u, (await params).id);
  const src = m?.kind === "video" ? embedUrl(m.url!) : null;
  if (!m || !src) redirect(pay ?? "/classes");
  return <>
    <p><Link href={u.role === "admin" ? `/admin/classes/${m.class_id}` : `/classes/${m.class_id}?month=${m.month}`}>Back to class</Link></p>
    <h1>{m.title}</h1>
    {/* YouTube refuses to play without a referrer, and the site's own policy hides it */}
    <iframe className="video" src={src} title={m.title} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
  </>;
}
