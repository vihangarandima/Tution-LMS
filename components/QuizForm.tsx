"use client";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

type Q = { id: number; text: string; options: string[]; has_image: boolean };
export function QuizForm({ quiz, questions, saved, secondsLeft, action }: {
  quiz: number; questions: Q[]; saved: Record<number, number>; secondsLeft: number | null; action: (quiz: number, a: Record<string, number>, done: boolean) => Promise<boolean>;
}) {
  const router = useRouter();
  const [picks, setPicks] = useState(saved);
  const [left, setLeft] = useState(secondsLeft);
  const [note, setNote] = useState("");
  const [state, setState] = useState<"open" | "check" | "sending">("open");
  const latest = useRef(saved), auto = useRef(false);

  const save = async (next: Record<number, number>) => {
    latest.current = next; setPicks(next); setState("open");
    // All answers go each time, so one lost connection is repaired by the next tap
    try { setNote((await action(quiz, next, false)) ? "Answers saved" : "Time is up"); } catch { setNote("Not saved. Check your internet, then tap an answer again."); }
  };
  const handIn = useCallback(async () => {
    setState("sending");
    try { await action(quiz, latest.current, true); router.refresh(); } catch { setState("check"); setNote("Not handed in. Check your internet and try again."); }
  }, [action, quiz, router]);

  useEffect(() => {
    if (secondsLeft === null) return;
    const end = Date.now() + secondsLeft * 1000;
    const i = setInterval(() => {
      const s = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      setLeft(s);
      if (!s && !auto.current) { auto.current = true; void handIn(); }
    }, 500);
    return () => clearInterval(i);
  }, [secondsLeft, handIn]);

  const missing = questions.filter((x) => picks[x.id] === undefined).length;
  return <div className="stack">
    <div className="quizbar" role="status"><strong>{questions.length - missing} of {questions.length} answered</strong>
      {left !== null && <strong className={left < 60 ? "warn" : ""}>{Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")} left</strong>}{note && <span>{note}</span>}</div>
    {questions.map((x, i) => <fieldset className="card stack question" key={x.id} disabled={state === "sending" || left === 0}>
      <legend>Question {i + 1}</legend>
      {x.text && <p className="pre flush">{x.text}</p>}
      {x.has_image && <img src={`/quiz-image/${x.id}`} alt={`Picture for question ${i + 1}`} />}
      {x.options.map((o, n) => <label className="opt" key={n}><input type="radio" name={`q${x.id}`} checked={picks[x.id] === n} onChange={() => save({ ...latest.current, [x.id]: n })} />{o}</label>)}
    </fieldset>)}
    {state === "open" ? <button className="btn" onClick={() => setState("check")}>Finish quiz</button>
      : <div className="card stack locked"><p>{missing ? `${missing} ${missing === 1 ? "question has" : "questions have"} no answer.` : "All questions are answered."} You can’t change your answers after handing in.</p>
        <div className="row"><button className="btn" disabled={state === "sending"} onClick={handIn}>{state === "sending" ? "Handing in…" : "Hand in"}</button><button className="btn quiet" disabled={state === "sending"} onClick={() => setState("open")}>Go back</button></div></div>}
  </div>;
}
