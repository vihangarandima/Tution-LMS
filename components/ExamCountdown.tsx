"use client";
import { useEffect, useState } from "react";

type Parts = { days: number; hours: number; mins: number; secs: number; past: boolean };

function calcParts(targetMs: number, nowMs: number): Parts {
  const diff = targetMs - nowMs;
  if (diff <= 0) return { days: 0, hours: 0, mins: 0, secs: 0, past: true };
  const totalSec = Math.floor(diff / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  return { days, hours, mins, secs, past: false };
}

export function ExamCountdown({ title, dateIso, label }: { title: string; dateIso: string; label: string }) {
  const targetMs = new Date(`${dateIso}T08:00:00+05:30`).getTime();
  const [parts, setParts] = useState<Parts | null>(null);

  useEffect(() => {
    setParts(calcParts(targetMs, Date.now()));
    const t = setInterval(() => setParts(calcParts(targetMs, Date.now())), 1000);
    return () => clearInterval(t);
  }, [targetMs]);

  return (
    <section className="exam-banner" aria-label="Exam countdown">
      <div className="exam-meta">
        <span className="exam-kicker">Exam Countdown</span>
        <strong className="exam-title">{title}</strong>
        <span className="exam-date">{label}</span>
      </div>
      {parts && parts.past ? (
        <div className="exam-done">Exam day has arrived! Good luck.</div>
      ) : (
        <div className="exam-grid">
          <div className="exam-unit"><strong>{parts ? parts.days : "—"}</strong><span>Days</span></div>
          <div className="exam-unit"><strong>{parts ? String(parts.hours).padStart(2, "0") : "—"}</strong><span>Hours</span></div>
          <div className="exam-unit"><strong>{parts ? String(parts.mins).padStart(2, "0") : "—"}</strong><span>Mins</span></div>
          <div className="exam-unit"><strong>{parts ? String(parts.secs).padStart(2, "0") : "—"}</strong><span>Secs</span></div>
        </div>
      )}
    </section>
  );
}
