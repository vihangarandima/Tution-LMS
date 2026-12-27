"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { GameResult, GameScoreRow } from "@/lib/game";
import { draw, GATE_START, LANE_COLORS, type Scene } from "@/lib/game-art";
import type { GameQuestion } from "@/lib/game-lessons";

const LIVES = 3; // the server marks with the same number, see lib/game.ts
const PACES = [["සෙමින්", 26], ["සාමාන්‍ය", 16], ["වේගයෙන්", 10]] as const; // seconds to reach a gate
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
  const scene = useRef<Scene>(freshScene()), boost = useRef(false), spawn = useRef(0), touch = useRef<number | null>(null), swiped = useRef(false), shownAt = useRef(0);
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
    if (performance.now() - shownAt.current < 450) return; // a tap meant for the road must not skip the explanation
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
          else { setBallots((n) => Math.max(0, n - 1)); s.bump = 0.35; beep([130], "square"); navigator.vibrate?.(40); }
        }
        return false;
      });
      paint();
      if (s.gate <= 0 && !over) {
        over = true;
        const option = turn.order[s.lane];
        setAnswers((a) => [...a, [turn.q, option]]);
        if (option === 0) beep([523, 784]); else { setLives((n) => n - 1); beep([220, 165], "sawtooth"); navigator.vibrate?.([60, 50, 60]); }
        shownAt.current = now;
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

  const boardCard = board.length > 0 && <section className="card stack"><h2 className="flush">මේ පාඩමේ හොඳම රියදුරෝ</h2>
    <div className="scroll"><table><thead><tr><th>ස්ථානය</th><th>සිසුවා</th><th>ලකුණු</th><th>නිවැරදි</th></tr></thead>
      <tbody>{board.map((r) => <tr key={r.user_id}><td>{r.place}</td><td>{r.name}</td><td><strong>{r.points.toLocaleString("en")}</strong></td><td>{r.correct}/{r.total}</td></tr>)}</tbody></table></div></section>;
  const soundButton = <button type="button" className="btn quiet" onClick={() => setSound(!sound)}>{sound ? "ශබ්දය නවත්වන්න" : "ශබ්දය දමන්න"}</button>;

  if (phase === "intro") return <>
    <section className="card stack">
      <canvas ref={canvas} className="drive-view" role="img" aria-label="පාර්ලිමේන්තුවට යන පාරේ ත්‍රීවීලයක්" />
      <h2 className="flush">පාර්ලිමේන්තුවට ගමනක්</h2>
      <ul className="drive-rules">
        <li><strong>ප්‍රශ්නය කියවන්න.</strong> නිවැරදි පිළිතුර ඇති A, B හෝ C ගේට්ටුවෙන් යන්න.</li>
        <li><strong>ඡන්ද පත්‍රිකා එකතු කරන්න.</strong> ඒවාට අමතර ලකුණු ලැබේ. පාරේ වළවල් මඟහරින්න.</li>
        <li><strong>වැරදි පිළිතුරු {LIVES}ක්</strong> දුන්නොත් ගමන අවසන්. පාර්ලිමේන්තුවට ගේට්ටු {questions.length}ක් පසු කළ යුතුයි.</li>
      </ul>
      <p className="hint for-touch">පිළිතුර තට්ටු කරන්න, නැතහොත් පාර මත ඇඟිල්ල පැත්තට අදින්න.</p>
      <p className="hint for-keys">ඊතල යතුරුවලින් හැරෙන්න. ඉහළ ඊතලයෙන් ගේට්ටුවට ඉක්මනින් යා හැකියි.</p>
      <fieldset className="plain drive-pace"><legend>වේගය</legend>{PACES.map(([name, secs], i) => <label className="opt" key={name}><input type="radio" name="pace" checked={pace === i} onChange={() => setPace(i)} /><span>{name} <span className="hint">ප්‍රශ්නයකට තත්පර {secs}</span></span></label>)}</fieldset>
      <div className="row">{soundButton}</div>
      <div className="row drive-start"><button type="button" className="btn live" onClick={start}>ගමන අරඹන්න</button></div>
    </section>{boardCard}</>;

  if (phase === "done") {
    const correct = answers.filter((a) => a[1] === 0).length, arrived = lives > 0;
    const missed = answers.filter((a) => a[1] !== 0).map((a) => questions[a[0]]);
    return <>
      <section className="card stack" aria-live="polite">
        <h2 className="flush">{arrived ? "ඔබ පාර්ලිමේන්තුවට ළඟා වුණා" : "ගමන අතරමඟ නැවතුණා"}</h2>
        {result ? <><p className="mark">{result.points.toLocaleString("en")} <span className="hint">ලකුණු</span></p><p className="drive-stars" role="img" aria-label={`තරු 3න් ${result.stars}ක්`}>{"★".repeat(result.stars)}<span>{"★".repeat(3 - result.stars)}</span></p></>
          : saveState === "saving" ? <p className="hint">ලකුණු සුරකිමින්…</p>
          : <div className="note bad row between"><span>ඔබේ ලකුණු සුරැකුණේ නැහැ. අන්තර්ජාල සබඳතාව පරීක්ෂා කරන්න.</span><button type="button" className="btn quiet" onClick={() => void finish()}>නැවත උත්සාහ කරන්න</button></div>}
        <p className="flush">ප්‍රශ්න {questions.length}න් {correct}ක් නිවැරදියි. ඡන්ද පත්‍රිකා {ballots}ක් එකතු කළා.{result && result.stars < 3 && ` තරු 3ක් ගන්න ප්‍රශ්න ${questions.length}ම නිවැරදි කරන්න.`}</p>
        <div className="row drive-end"><button type="button" className="btn live" onClick={start}>නැවත යන්න</button>
          {next && <Link className="btn quiet" href={`/game/${next.n}`}>ඊළඟ පාඩම: {next.title}</Link>}<Link className="btn quiet" href="/game">සියලු පාඩම්</Link></div>
      </section>
      {missed.length > 0 && <section className="card stack"><h2 className="flush">වැරදුණු ප්‍රශ්න ඉගෙන ගන්න</h2>{missed.map((m) => <div key={m.text}><p className="flush">{m.text}</p><p className="flush"><strong>{m.options[0]}.</strong> {m.why}</p></div>)}</section>}
      {boardCard}</>;
  }

  return <div className="drive" ref={stage}>
    <div className="drive-hud">
      <button type="button" className="drive-pause" aria-label="ගමන නවත්වන්න" disabled={phase !== "drive" || paused} onClick={() => setPaused(true)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14M16 5v14" /></svg></button>
      <span>ගේට්ටුව <strong>{at + 1}/{turns.length}</strong></span>
      <span>ඡන්ද පත්‍රිකා <strong>{ballots}</strong></span>
      <span className="drive-streak">එක දිගට <strong>{streak}</strong></span>
      <span role="img" aria-label={`තව අවස්ථා ${lives}ක්`} className="drive-lives">{"♥".repeat(lives)}<i>{"♥".repeat(LIVES - lives)}</i></span>
      <span className="drive-route" aria-hidden="true">{turns.map((t, i) => <i key={t.q} className={answers[i] ? (answers[i][1] === 0 ? "ok" : "no") : i === at ? "now" : ""} />)}</span>
    </div>
    <div className="drive-ask">
      <p className="drive-q" aria-live="polite">{question.text}</p>
      <div className="drive-opts">{turn.order.map((o, i) => {
        const state = phase === "answer" ? (o === 0 ? " is-right" : last[1] === o ? " is-wrong" : "") : lane === i ? " is-on" : "";
        return <button key={i} type="button" className={`drive-opt${state}`} aria-pressed={lane === i} disabled={phase === "answer" || paused} onClick={() => steer(i)}>
          <b style={{ background: LANE_COLORS[i] }}>{"ABC"[i]}</b><span>{question.options[o]}</span></button>; })}</div>
    </div>
    <div className="drive-stage">
      <canvas ref={canvas} className="drive-view" role="img" aria-label={`පාර්ලිමේන්තුවට යන පාර. ඔබ සිටින්නේ ${"ABC"[lane]} තීරුවේ.`}
        onPointerDown={(e) => { touch.current = e.clientX; swiped.current = false; }}
        onPointerMove={(e) => { // turn during the swipe, not after the finger lifts
          if (touch.current === null || phase !== "drive" || paused) return;
          const dx = e.clientX - touch.current;
          if (Math.abs(dx) > 28) { steer(scene.current.lane + Math.sign(dx)); touch.current = e.clientX; swiped.current = true; }
        }}
        onPointerUp={(e) => {
          const tap = touch.current !== null && !swiped.current, r = e.currentTarget.getBoundingClientRect();
          touch.current = null;
          if (tap && phase === "drive" && !paused) steer(Math.floor(((e.clientX - r.left) / r.width) * 3));
        }} onPointerCancel={() => { touch.current = null; }} />
      {phase === "drive" && paused && <div className="drive-over"><div className="card stack"><h2 className="flush">ගමන නවතා ඇත</h2><button type="button" className="btn live" onClick={() => setPaused(false)}>ඉදිරියට යන්න</button>{soundButton}<button type="button" className="btn quiet" onClick={() => { scene.current = freshScene(); setPhase("intro"); }}>ගමන අවසන් කරන්න</button></div></div>}
      {phase === "answer" && <div className="drive-over"><div className="card stack" role="status">
        <h2 className={`flush ${right ? "drive-yes" : "drive-no"}`}>{right ? (streak > 1 ? `නිවැරදියි, එක දිගට ${streak}ක්` : "නිවැරදියි") : "වැරදි ගේට්ටුව"}</h2>
        <p className="flush">{!right && <><strong>{question.options[0]}.</strong> </>}{question.why}</p>
        <button type="button" ref={go} className="btn live" onClick={onward}>{lives <= 0 || at + 1 >= turns.length ? "මගේ ලකුණු බලන්න" : "ඊළඟ ගේට්ටුව"}</button></div></div>}
    </div>
    <div className="row drive-controls"><button type="button" className="btn" disabled={phase !== "drive" || paused} onClick={() => { boost.current = true; }}>ගේට්ටුවට යන්න</button>
      <button type="button" className="btn quiet" disabled={phase !== "drive"} onClick={() => setPaused(!paused)}>{paused ? "ඉදිරියට යන්න" : "නවත්වන්න"}</button>{soundButton}</div>
  </div>;
}
