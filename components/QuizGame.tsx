"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { GameScoreRow } from "@/lib/game";

export type GameQuestion = { id: number; text: string; options: string[]; correct: number; has_image: boolean };

const TIME_PER_Q = 20;
const MAX_LIVES = 3;
const LETTERS = ["A", "B", "C", "D", "E"];

function beep(kind: "ok" | "bad" | "win", on: boolean) {
  if (!on || typeof window === "undefined") return;
  try {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AC();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    if (kind === "ok") {
      osc.type = "triangle";
      osc.frequency.setValueAtTime(523.25, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(783.99, ctx.currentTime + 0.14);
      gain.gain.setValueAtTime(0.14, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
      osc.start(); osc.stop(ctx.currentTime + 0.25);
    } else if (kind === "bad") {
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(220, ctx.currentTime);
      osc.frequency.linearRampToValueAtTime(140, ctx.currentTime + 0.22);
      gain.gain.setValueAtTime(0.09, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
      osc.start(); osc.stop(ctx.currentTime + 0.25);
    } else {
      osc.type = "triangle";
      osc.frequency.setValueAtTime(523.25, ctx.currentTime);
      osc.frequency.setValueAtTime(659.25, ctx.currentTime + 0.12);
      osc.frequency.setValueAtTime(783.99, ctx.currentTime + 0.24);
      gain.gain.setValueAtTime(0.14, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.45);
      osc.start(); osc.stop(ctx.currentTime + 0.45);
    }
  } catch { /* ignore audio blocks */ }
}

function shuffle<T>(arr: T[]): T[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function QuizGame({
  quizId,
  title,
  questions,
  initialBoard,
  saveScore,
}: {
  quizId: number;
  title: string;
  questions: GameQuestion[];
  initialBoard: GameScoreRow[];
  saveScore: (quizId: number, points: number, correct: number, total: number, bestStreak: number) => Promise<GameScoreRow[]>;
}) {
  const [phase, setPhase] = useState<"intro" | "play" | "done">("intro");
  const [deck, setDeck] = useState<GameQuestion[]>(questions);
  const [idx, setIdx] = useState(0);
  const [points, setPoints] = useState(0);
  const [correct, setCorrect] = useState(0);
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const [lives, setLives] = useState(MAX_LIVES);
  const [timeLeft, setTimeLeft] = useState(TIME_PER_Q);
  const [picked, setPicked] = useState<number | null>(null);
  const [lastGain, setLastGain] = useState<number | null>(null);
  const [hidden, setHidden] = useState<number[]>([]);
  const [fiftyUsed, setFiftyUsed] = useState(false);
  const [sound, setSound] = useState(true);
  const [board, setBoard] = useState<GameScoreRow[]>(initialBoard);
  const [saving, setSaving] = useState(false);
  const savedRef = useRef(false);

  const cur = deck[idx];

  const finishGame = useCallback(async (finalPoints: number, finalCorrect: number, finalBestStreak: number) => {
    setPhase("done");
    beep("win", sound);
    if (savedRef.current) return;
    savedRef.current = true;
    setSaving(true);
    try {
      const updated = await saveScore(quizId, finalPoints, finalCorrect, deck.length, finalBestStreak);
      if (updated?.length) setBoard(updated);
    } finally {
      setSaving(false);
    }
  }, [deck.length, quizId, saveScore, sound]);

  const start = () => {
    setDeck(shuffle(questions));
    setIdx(0);
    setPoints(0);
    setCorrect(0);
    setStreak(0);
    setBestStreak(0);
    setLives(MAX_LIVES);
    setTimeLeft(TIME_PER_Q);
    setPicked(null);
    setLastGain(null);
    setHidden([]);
    setFiftyUsed(false);
    savedRef.current = false;
    setPhase("play");
  };

  const handleAnswer = useCallback((choice: number) => {
    if (picked !== null || phase !== "play" || !cur) return;
    setPicked(choice);
    const isRight = choice === cur.correct;
    if (isRight) {
      const nextStreak = streak + 1;
      const mult = Math.min(4, 1 + Math.floor((nextStreak - 1) / 2));
      const gain = (100 + Math.round(timeLeft * 5)) * mult;
      setStreak(nextStreak);
      setBestStreak((b) => Math.max(b, nextStreak));
      setCorrect((c) => c + 1);
      setPoints((p) => p + gain);
      setLastGain(gain);
      beep("ok", sound);
    } else {
      setStreak(0);
      setLives((l) => Math.max(0, l - 1));
      setLastGain(0);
      beep("bad", sound);
    }
  }, [cur, phase, picked, sound, streak, timeLeft]);

  const next = useCallback(() => {
    if (lives <= 0 || idx + 1 >= deck.length) {
      void finishGame(points, correct, bestStreak);
      return;
    }
    setIdx((i) => i + 1);
    setPicked(null);
    setLastGain(null);
    setHidden([]);
    setTimeLeft(TIME_PER_Q);
  }, [bestStreak, correct, deck.length, finishGame, idx, lives, points]);

  useEffect(() => {
    if (phase !== "play" || picked !== null) return;
    const t = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          clearInterval(t);
          handleAnswer(-1);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(t);
  }, [phase, picked, handleAnswer]);

  const useFifty = () => {
    if (fiftyUsed || picked !== null || !cur || cur.options.length < 3) return;
    const wrong = cur.options.map((_, i) => i).filter((i) => i !== cur.correct);
    const toHide = shuffle(wrong).slice(0, Math.min(2, cur.options.length - 2));
    setHidden(toHide);
    setFiftyUsed(true);
  };

  const boardCard = board.length > 0 && (
    <section className="card stack">
      <h2 className="flush">Class Leaderboard</h2>
      <div className="scroll">
        <table>
          <thead><tr><th>Rank</th><th>Student</th><th>Points</th><th>Correct</th><th>Streak</th></tr></thead>
          <tbody>
            {board.map((r) => (
              <tr key={r.user_id}>
                <td><strong>{r.place === 1 ? "🥇 #1" : r.place === 2 ? "🥈 #2" : r.place === 3 ? "🥉 #3" : `#${r.place}`}</strong></td>
                <td>{r.name}</td>
                <td><strong>{r.points.toLocaleString("en")}</strong></td>
                <td>{r.correct}/{r.total}</td>
                <td>{r.best_streak}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );

  if (phase === "intro") {
    return (
      <div className="stack">
        <section className="card game-hero stack">
          <span className="tag wait" style={{ justifySelf: "start" }}>Quiz Game</span>
          <h2 className="flush" style={{ fontSize: 30 }}>{title}</h2>
          <p className="flush" style={{ maxWidth: "56ch" }}>
            Answer fast to build combos and climb the leaderboard. You have <strong>{TIME_PER_Q} seconds</strong> per question, <strong>{MAX_LIVES} lives</strong>, and one <strong>50/50 lifeline</strong>!
          </p>
          <div className="stats">
            <div className="stat"><span className="hint">Questions</span><strong>{questions.length}</strong></div>
            <div className="stat"><span className="hint">Timer</span><strong>{TIME_PER_Q}s / Q</strong></div>
            <div className="stat"><span className="hint">Lives</span><strong>{"❤️".repeat(MAX_LIVES)}</strong></div>
            <div className="stat"><span className="hint">Lifeline</span><strong>50 / 50</strong></div>
          </div>
          <div className="row">
            <button type="button" className="btn live" onClick={start}>Start Game</button>
            <button type="button" className="btn quiet" onClick={() => setSound((s) => !s)}>{sound ? "Sound: On" : "Sound: Off"}</button>
          </div>
        </section>
        {boardCard}
      </div>
    );
  }

  if (phase === "done") {
    const accuracy = deck.length ? Math.round((correct / deck.length) * 100) : 0;
    return (
      <div className="stack">
        <section className="card game-hero stack" style={{ textAlign: "center", justifyItems: "center" }}>
          <span className="tag good">{lives > 0 ? "Round Complete!" : "Out of Lives!"}</span>
          <p className="mark" style={{ fontSize: 56 }}>{points.toLocaleString("en")} <span style={{ fontSize: 22, fontWeight: 600 }}>pts</span></p>
          <div className="stats" style={{ width: "100%" }}>
            <div className="stat"><span className="hint">Correct</span><strong>{correct} / {deck.length}</strong></div>
            <div className="stat"><span className="hint">Accuracy</span><strong>{accuracy}%</strong></div>
            <div className="stat"><span className="hint">Best Streak</span><strong>{bestStreak}</strong></div>
          </div>
          {saving && <p className="hint flush">Saving your score…</p>}
          <div className="row">
            <button type="button" className="btn live" onClick={start}>Play Again</button>
          </div>
        </section>
        {boardCard}
      </div>
    );
  }

  const pct = Math.max(0, Math.min(100, (timeLeft / TIME_PER_Q) * 100));
  const timerColor = timeLeft <= 5 ? "var(--red)" : timeLeft <= 10 ? "#d98a00" : "var(--green)";
  const mult = Math.min(4, 1 + Math.floor(Math.max(0, streak - 1) / 2));

  return (
    <div className="stack">
      <div className="card stack">
        <div className="game-hud">
          <div><span className="hint">Question</span><br /><strong>{idx + 1} / {deck.length}</strong></div>
          <div><span className="hint">Score</span><br /><strong>{points.toLocaleString("en")}</strong></div>
          <div><span className="hint">Streak</span><br /><strong>{streak > 0 ? `🔥 ${streak} (${mult}x)` : "—"}</strong></div>
          <div><span className="hint">Lives</span><br /><strong aria-label={`${lives} lives left`}>{"❤️".repeat(lives)}{"🤍".repeat(MAX_LIVES - lives)}</strong></div>
        </div>
        <div className="timer-track" aria-label={`${timeLeft} seconds left`}>
          <div className="timer-fill" style={{ width: `${pct}%`, background: timerColor }} />
        </div>
        <div className="row between">
          <span className="hint" style={{ fontVariantNumeric: "tabular-nums" }}>{timeLeft}s left</span>
          <div className="row">
            <button type="button" className="btn quiet" style={{ minHeight: 38, padding: "4px 12px" }} disabled={fiftyUsed || picked !== null || cur.options.length < 3} onClick={useFifty}>
              {fiftyUsed ? "50/50 used" : "50/50"}
            </button>
            <button type="button" className="btn quiet" style={{ minHeight: 38, padding: "4px 12px" }} onClick={() => setSound((s) => !s)}>
              {sound ? "🔊" : "🔇"}
            </button>
          </div>
        </div>
      </div>

      <section className="card stack">
        {cur.text && <p className="pre flush" style={{ fontSize: 20, fontWeight: 650, lineHeight: 1.35 }}>{cur.text}</p>}
        {cur.has_image && <img className="qimg" src={`/quiz-image/${cur.id}`} alt={`Picture for question ${idx + 1}`} />}
        <div className="game-opts">
          {cur.options.map((opt, i) => {
            if (hidden.includes(i)) return null;
            const isCorrect = i === cur.correct;
            const isPicked = picked === i;
            let cls = "game-opt";
            if (picked !== null) {
              if (isCorrect) cls += " is-right";
              else if (isPicked) cls += " is-wrong";
            }
            return (
              <button key={i} type="button" className={cls} disabled={picked !== null} onClick={() => handleAnswer(i)}>
                <span className="game-letter">{LETTERS[i] ?? i + 1}</span>
                <span>{opt}</span>
              </button>
            );
          })}
        </div>
        {picked !== null && (
          <div className={`note ${picked === cur.correct ? "good" : "bad"} row between`}>
            <strong>
              {picked === cur.correct
                ? `Correct! +${lastGain} points`
                : picked === -1
                  ? `Time’s up! Correct answer: ${cur.options[cur.correct]}`
                  : `Wrong! Correct answer: ${cur.options[cur.correct]}`}
            </strong>
            <button type="button" className="btn" onClick={next}>
              {lives <= 0 || idx + 1 >= deck.length ? "See Score" : "Next Question"}
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
