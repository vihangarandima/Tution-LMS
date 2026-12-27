import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { finishDrive } from "@/app/actions";
import { LessonGame } from "@/components/LessonGame";
import { requireUser } from "@/lib/auth";
import { canPlay, leaderboard } from "@/lib/game";
import { getLesson } from "@/lib/game-lessons";

export default async function PlayLesson({ params }: { params: Promise<{ lesson: string }> }) {
  const u = await requireUser(), l = getLesson((await params).lesson);
  if (!l) notFound();
  if (!(await canPlay(u))) redirect("/game");
  const next = getLesson(l.n + 1);
  return <div lang="si">
    <p><Link href="/game">සියලු පාඩම්</Link></p>
    <h1>{l.n}. {l.title}</h1>
    <LessonGame key={l.n} lesson={l.n} questions={l.questions} board={await leaderboard(l.n)} next={next ? { n: next.n, title: next.title } : null} save={finishDrive} />
  </div>;
}
