"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Reloads the page data on a timer. With `newest`, the message list moves to its end when that id changes. */
export function ChatRefresh({ seconds = 5, newest }: { seconds?: number; newest?: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => {
      if (!document.hidden) router.refresh();
    }, seconds * 1000);
    return () => clearInterval(t);
  }, [router, seconds]);
  useEffect(() => {
    const list = newest === undefined ? null : document.querySelector(".chat-list");
    if (list) list.scrollTop = list.scrollHeight;
  }, [newest]);
  return null;
}
