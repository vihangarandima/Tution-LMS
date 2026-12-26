"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
export function Refresh({ ms }: { ms: number }) {
  const r = useRouter();
  useEffect(() => { const i = setInterval(() => r.refresh(), ms); return () => clearInterval(i); }, [r, ms]);
  return null;
}
