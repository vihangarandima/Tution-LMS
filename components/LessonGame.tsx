"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { GameResult, GameScoreRow } from "@/lib/game";
import { draw, GATE_START, LANE_COLORS, type Scene } from "@/lib/game-art";
import type { GameQuestion } from "@/lib/game-lessons";

const LIVES = 3; // the server marks with the same number, see lib/game.ts
const PACES = [["Relaxed", 26], ["Normal", 16], ["Fast", 10]] as const; // seconds to reach a gate
type Turn = { q: number; order: number[] }; // order: which option is behind gate A, B, C
type Phase = "intro" | "drive" | "answer" | "done";

function shuffle<T>(list: T[]): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}
const freshScene = (progress = 0): Scene => ({ x: 1, lane: 1, gate: GATE_START, items: [], scroll: 0, bump: 0, progress });

export function LessonGame({ lesson, questions, board: firstBoard, next, save }: {
  lesson: number; questions: GameQuestion[]; board: GameScoreRow[]; next: { n: number; title: string } | null;
  save: (lesson: number, answers: [number, number][], ballots: number) => Promise<GameResult | null>;
}) {
  const [phase, setPhase] = useState<Phase>("intro");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [at, setAt] = useState(0);
  const [lane, setLane] = useState(1);
  const [lives, setLives] = useState(LIVES);
  const [ballots, setBallots] = useState(0);
  const [answers, setAnswers] = useState<[number, number][]>([]);
  const [paused, setPaused] = useState(false);
  const [pace, setPace] = useState(1);
  const [sound, setSound] = useState(true);
  const [result, setResult] = useState<GameResult | null>(null);
  const [saveState, setSaveState] = useState<"saving" | "failed" | "saved">("saving");
  const [board, setBoard] = useState(firstBoard);

  const canvas = useRef<HTMLCanvasElement>(null), stage = useRef<HTMLDivElement>(null), go = useRef<HTMLButtonElement>(null);
  const scene = useRef<Scene>(freshScene()), boost = useRef(false), spawn = useRef(0), touch = useRef<number | null>(null);
  const audio = useRef<AudioContext | null>(null);

  const turn = turns[at], question = turn && questions[turn.q];
  const last = answers[answers.length - 1], right = last?.[1] === 0;
  let streak = 0;
  for (let i = answers.length - 1; i >= 0 && answers[i][1] === 0; i--) streak++;

  const beep = useCallback((notes: number[], type: OscillatorType = "triangle") => {
    if (!sound) return;
    try {
      const ctx = (audio.current ??= new AudioContext());
      void ctx.resume();
      notes.forEach((f, i) => {
        const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + i * 0.09;
        o.type = type; o.frequency.value = f; o.connect(g); g.connect(ctx.destination);
        g.gain.setValueAtTime(0.09, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
        o.start(t); o.stop(t + 0.2);
      });
    } catch { /* no sound on this device */ }
  }, [sound]);

  const paint = useCallback(() => {
    const el = canvas.current, c = el?.getContext("2d");
    if (!el || !c) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1), w = el.clientWidth, h = el.clientHeight;
    if (el.width !== Math.round(w * dpr) || el.height !== Math.round(h * dpr)) { el.width = Math.round(w * dpr); el.height = Math.round(h * dpr); }
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw(c, w, h, scene.current);
  }, []);

  const steer = useCallback((to: number) => {
    const n = Math.max(0, Math.min(2, to));
    scene.current.lane = n; setLane(n);
  }, []);

  const start = () => {
    setTurns(shuffle(questions.map((_, i) => i)).map((q) => ({ q, order: shuffle([0, 1, 2]) })));
    scene.current = freshScene(); boost.current = false; spawn.current = 0;
    setAt(0); setLane(1); setLives(LIVES); setBallots(0); setAnswers([]); setPaused(false); setResult(null);
    setPhase("drive"); beep([392, 523]);
  };

  const finish = useCallback(async () => {
    setPhase("done"); setSaveState("saving");
    try {
      const r = await save(lesson, answers, ballots);
      if (!r) return setSaveState("failed");
      setResult(r); setBoard(r.board); setSaveState("saved");
    } catch { setSaveState("failed"); }
  }, [answers, ballots, lesson, save]);

  const onward = useCallback(() => {
    if (lives <= 0 || at + 1 >= turns.length) { beep([523, 659, 784, 1047]); return void finish(); }
    Object.assign(scene.current, { gate: GATE_START, items: [], progress: (at + 1) / turns.length });
    boost.current = false; spawn.current = 0;
    setAt(at + 1); setPhase("drive");
  }, [at, beep, finish, lives, turns.length]);

  // The drive itself
  useEffect(() => {
    if (phase !== "drive" || paused || !turn) return;
    let frame = 0, before = performance.now(), over = false;
    const step = (now: number) => {
      const dt = Math.min(0.05, (now - before) / 1000), s = scene.current;
      before = now;
      const move = (GATE_START / PACES[pace][1]) * (boost.current ? 6 : 1) * dt;
      s.scroll += move; s.gate -= move; s.bump = Math.max(0, s.bump - dt);
      s.x += (s.lane - s.x) * Math.min(1, dt * 11);
      spawn.current -= move;
      if (spawn.current <= 0 && s.gate > 150 && !boost.current) { // nothing new close to a gate, so choosing stays calm
        spawn.current = 26 + Math.random() * 16;
        const free = Math.floor(Math.random() * 3), ballotLane = (free + 1) % 3;
        s.items.push({ d: 120, lane: ballotLane, kind: "ballot" });
        if (Math.random() < 0.6) s.items.push({ d: 120, lane: free, kind: "hole" });
      }
      s.items = s.items.filter((i) => {
        i.d -= move;
        if (i.d > 0) return true;
        if (Math.round(s.x) === i.lane) {
          if (i.kind === "ballot") { setBallots((n) => Math.min(60, n + 1)); beep([880]); }
          else { setBallots((n) => Math.max(0, n - 1)); s.bump = 0.35; beep([130], "square"); }
        }
        return false;
      });
      paint();
      if (s.gate <= 0 && !over) {
        over = true;
        const option = turn.order[s.lane];
        setAnswers((a) => [...a, [turn.q, option]]);
        if (option === 0) beep([523, 784]); else { setLives((n) => n - 1); beep([220, 165], "sawtooth"); }
        setPhase("answer");
        return;
      }
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [beep, pace, paint, paused, phase, turn]);

  useEffect(() => { // redraw a still picture when the size changes
    if (!canvas.current) return;
    const o = new ResizeObserver(paint);
    o.observe(canvas.current); paint();
    return () => o.disconnect();
  }, [paint, phase]);

  useEffect(() => {
    const hide = () => { if (document.hidden) setPaused(true); };
    document.addEventListener("visibilitychange", hide);
    return () => document.removeEventListener("visibilitychange", hide);
  }, []);
  useEffect(() => () => { void audio.current?.close(); }, []);

  useEffect(() => {
    if (phase === "answer") go.current?.focus({ preventScroll: true });
    if (phase === "drive" && at === 0) stage.current?.scrollIntoView({ block: "start" });
  }, [phase, at]);

  useEffect(() => {
    if (phase !== "drive") return;
    const key = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key.toLowerCase(), now = scene.current.lane;
      if (k === "p" || k === "escape") setPaused((p) => !p);
      else if (paused) return;
      else if (k === "arrowleft") steer(now - 1);
      else if (k === "arrowright") steer(now + 1);
      else if ("abc".includes(k) && k.length === 1) steer("abc".indexOf(k));
      else if ("123".includes(k) && k.length === 1) steer(Number(k) - 1);
      else if (k === "arrowup") boost.current = true;
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [paused, phase, steer]);

  const boardCard = board.length > 0 && <section className="card stack"><h2 className="flush">Best drivers in this lesson</h2>
    <div className="scroll"><table><thead><tr><th>Place</th><th>Student</th><th>Points</th><th>Correct</th></tr></thead>
      <tbody>{board.map((r) => <tr key={r.user_id}><td>{r.place}</td><td>{r.name}</td><td><strong>{r.points.toLocaleString("en")}</strong></td><td>{r.correct}/{r.total}</td></tr>)}</tbody></table></div></section>;
  const soundButton = <button type="button" className="btn quiet" aria-pressed={sound} onClick={() => setSound(!sound)}>Sound {sound ? "on" : "off"}</button>;

  if (phase === "intro") return <>
    <section className="card stack">
      <canvas ref={canvas} className="drive-view" role="img" aria-label="A tuk-tuk on the road to Parliament" />
      <h2 className="flush">Drive to Parliament</h2>
      <ul className="drive-rules">
        <li><strong>Read the question</strong> and steer through the gate with the right answer: A, B or C.</li>
        <li><strong>Collect ballot papers</strong> for extra points and miss the potholes.</li>
        <li><strong>{LIVES} wrong answers</strong> end the drive. {questions.length} gates take you to Parliament.</li>
      </ul>
      <p className="hint">On a phone, tap an answer or swipe the road. On a computer, use the arrow keys. Press up to speed to the gate.</p>
      <fieldset className="plain drive-pace"><legend>Speed</legend>{PACES.map(([name, secs], i) => <label className="opt" key={name}><input type="radio" name="pace" checked={pace === i} onChange={() => setPace(i)} /><span>{name} <span className="hint">{secs} s a question</span></span></label>)}</fieldset>
      <div className="row"><button type="button" className="btn live" onClick={start}>Start driving</button>{soundButton}</div>
    </section>{boardCard}</>;

  if (phase === "done") {
    const correct = answers.filter((a) => a[1] === 0).length, arrived = lives > 0;
    const missed = answers.filter((a) => a[1] !== 0).map((a) => questions[a[0]]);
    return <>
      <section className="card stack" aria-live="polite">
        <h2 className="flush">{arrived ? "You reached Parliament" : "Your drive ended early"}</h2>
        {result ? <><p className="mark">{result.points.toLocaleString("en")} <span className="hint">points</span></p><p className="drive-stars" role="img" aria-label={`${result.stars} of 3 stars`}>{"★".repeat(result.stars)}<span>{"★".repeat(3 - result.stars)}</span></p></>
          : saveState === "saving" ? <p className="hint">Saving your score…</p>
          : <div className="note bad row between"><span>Your score was not saved. Check your connection.</span><button type="button" className="btn quiet" onClick={() => void finish()}>Try again</button></div>}
        <p className="flush">{correct} of {questions.length} correct, {ballots} ballot paper{ballots === 1 ? "" : "s"} collected.{result && result.stars < 3 && ` Get all ${questions.length} right for 3 stars.`}</p>
        <div className="row"><button type="button" className="btn live" onClick={start}>Drive again</button>
          {next && <Link className="btn quiet" href={`/game/${next.n}`}>Next lesson: {next.title}</Link>}<Link className="btn quiet" href="/game">All lessons</Link></div>
      </section>
      {missed.length > 0 && <section className="card stack"><h2 className="flush">Learn from this drive</h2>{missed.map((m) => <div key={m.text}><p className="flush">{m.text}</p><p className="flush"><strong>{m.options[0]}.</strong> {m.why}</p></div>)}</section>}
      {boardCard}</>;
  }

  return <div className="drive" ref={stage}>
    <div className="drive-hud">
      <span>Gate <strong>{at + 1}/{turns.length}</strong></span>
      <span>Ballots <strong>{ballots}</strong></span>
      <span>Streak <strong>{streak}</strong></span>
      <span role="img" aria-label={`${lives} chances left`} className="drive-lives">{"♥".repeat(lives)}<i>{"♥".repeat(LIVES - lives)}</i></span>
    </div>
    <div className="drive-ask">
      <p className="drive-q" aria-live="polite">{question.text}</p>
      <div className="drive-opts">{turn.order.map((o, i) => {
        const state = phase === "answer" ? (o === 0 ? " is-right" : last[1] === o ? " is-wrong" : "") : lane === i ? " is-on" : "";
        return <button key={i} type="button" className={`drive-opt${state}`} aria-pressed={lane === i} disabled={phase === "answer" || paused} onClick={() => steer(i)}>
          <b style={{ background: LANE_COLORS[i] }}>{"ABC"[i]}</b><span>{question.options[o]}</span></button>; })}</div>
    </div>
    <div className="drive-stage">
      <canvas ref={canvas} className="drive-view" role="img" aria-label={`Road to Parliament. You are in lane ${"ABC"[lane]}.`}
        onPointerDown={(e) => { touch.current = e.clientX; }}
        onPointerUp={(e) => {
          if (touch.current === null || phase !== "drive" || paused) return;
          const dx = e.clientX - touch.current, r = e.currentTarget.getBoundingClientRect();
          touch.current = null;
          if (Math.abs(dx) > 24) steer(scene.current.lane + Math.sign(dx)); else steer(Math.floor(((e.clientX - r.left) / r.width) * 3));
        }} onPointerCancel={() => { touch.current = null; }} />
      {phase === "drive" && paused && <div className="drive-over"><div className="card stack"><h2 className="flush">Paused</h2><button type="button" className="btn live" onClick={() => setPaused(false)}>Keep driving</button></div></div>}
      {phase === "answer" && <div className="drive-over"><div className="card stack" role="status">
        <h2 className={`flush ${right ? "drive-yes" : "drive-no"}`}>{right ? (streak > 1 ? `Correct, ${streak} in a row` : "Correct") : "Wrong gate"}</h2>
        <p className="flush">{!right && <><strong>{question.options[0]}.</strong> </>}{question.why}</p>
        <button type="button" ref={go} className="btn live" onClick={onward}>{lives <= 0 || at + 1 >= turns.length ? "See my score" : "Next gate"}</button></div></div>}
    </div>
    <div className="row"><button type="button" className="btn" disabled={phase !== "drive" || paused} onClick={() => { boost.current = true; }}>Go to the gate</button>
      <button type="button" className="btn quiet" disabled={phase !== "drive"} onClick={() => setPaused(!paused)}>{paused ? "Resume" : "Pause"}</button>{soundButton}</div>
  </div>;
}
