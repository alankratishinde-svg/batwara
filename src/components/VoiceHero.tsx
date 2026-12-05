"use client";
// Hero: the conversation itself. Tap a voice note, it "plays", its words appear, then the app answers
// with every share worked out by the real engine. Each note builds on the one before.
import { useEffect, useMemo, useRef, useState } from "react";
import { compute, rupees } from "@/lib/engine";
import { Avatar } from "./ui";
import { withPhrases, SAMPLE } from "./LiveBill";

const NOTES = [
  { said: "Chirag ne paneer nahi khaya, aur cab 300 Aditi aur Chirag ka.", secs: 6, uses: [0, 3], did: "Paneer Tikka: Aditi, Bilal · Added Cab ₹300, Chirag paid" },
  { said: "Add a hundred rupees tip, split between all three.", secs: 3, uses: [0, 3, 2], did: "Added Tip ₹100: everyone" },
  { said: "Actually Bilal had two sodas, Aditi had one.", secs: 4, uses: [0, 3, 2, 1], did: "Fresh Lime Soda: Bilal ×2, Aditi ×1" },
];
// fixed bar heights so the waveform looks the same on server and client
const BARS = [8, 16, 22, 12, 26, 18, 9, 20, 24, 14, 7, 19, 25, 11, 17, 22, 8, 15, 21, 10, 18, 23, 12, 16];

type Phase = "idle" | "playing" | "answered";

export default function VoiceHero() {
  const [step, setStep] = useState(0); // which note is current
  const [phase, setPhase] = useState<Phase>("idle");
  const [typed, setTyped] = useState(0);
  const timers = useRef<number[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const note = NOTES[step];
  const shown = phase === "answered" ? note.uses : step > 0 ? NOTES[step - 1].uses : [];
  const doc = useMemo(() => withPhrases(shown), [shown]);
  const r = useMemo(() => compute(doc), [doc]);
  const name = (id: string) => doc.people.find((p) => p.id === id)!;

  const play = () => {
    if (phase !== "idle") return;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    setPhase("playing");
    setTyped(reduce ? note.said.length : 0);
    const per = Math.max(18, Math.min(45, 1400 / note.said.length));
    if (!reduce) for (let i = 1; i <= note.said.length; i++) timers.current.push(window.setTimeout(() => setTyped(i), i * per));
    timers.current.push(window.setTimeout(() => setPhase("answered"), reduce ? 200 : note.said.length * per + 450));
  };
  const next = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    if (step < NOTES.length - 1) { setStep(step + 1); setPhase("idle"); setTyped(0); }
    else { setStep(0); setPhase("idle"); setTyped(0); }
  };

  return (
    <div data-ui className="flex flex-col gap-3" aria-label="Try it: a voice note and the answer">
      <p className="max-w-[46ch] text-[18px] leading-snug text-ink">Split the bill, not the friendship. Snap any bill, say who had what, and every share is worked out to the paisa.</p>
      {/* the bill being talked about */}
      <div className="flex items-center justify-between rounded-[16px] bg-surface px-4 py-3">
        <div>
          <p className="text-[13px] text-muted">The bill</p>
          <p className="text-[17px]">The Tandoor House</p>
        </div>
        <div className="text-right">
          <p className="text-[13px] text-muted">{doc.extras.length ? `bill ${rupees(r.billTotal)} + extras ${rupees(r.extrasTotal)}` : "Total"}</p>
          <p key={r.grandTotal} className="figure pop text-[26px]">{rupees(r.grandTotal)}</p>
        </div>
      </div>

      {/* the voice note */}
      <button onClick={phase === "idle" ? play : undefined} aria-label={phase === "idle" ? `Play voice note: ${note.said}` : note.said}
        className={`press ml-auto w-full max-w-[440px] rounded-[22px] rounded-br-[6px] bg-accent px-4 py-3.5 text-left text-accent-ink ${phase === "idle" ? "cursor-pointer" : "cursor-default"}`}>
        <span className="flex items-center gap-3">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-accent-ink text-accent" aria-hidden>
            {phase === "idle" ? (
              <svg width="14" height="14" viewBox="0 0 14 14"><path d="M3 1.5v11l9-5.5z" fill="currentColor" /></svg>
            ) : (
              <svg width="14" height="14" viewBox="0 0 14 14"><rect x="2" y="2" width="3.5" height="10" rx="1" fill="currentColor" /><rect x="8.5" y="2" width="3.5" height="10" rx="1" fill="currentColor" /></svg>
            )}
          </span>
          <span className="flex h-7 flex-1 items-center gap-[3px]" aria-hidden>
            {BARS.map((h, i) => (
              <i key={i} className={`w-[3px] rounded-full bg-accent-ink ${phase === "playing" ? "wave" : ""}`}
                style={{ height: h, opacity: phase === "idle" ? 0.55 : 0.9, animationDelay: `${(i % 6) * 90}ms` }} />
            ))}
          </span>
          <span className="text-[13px]">0:0{note.secs}</span>
        </span>
        <span className="mt-2 block min-h-[2.9em] text-[16px] leading-snug">
          {phase === "idle" ? <span className="opacity-75">Tap to play the voice note</span> : <>“{note.said.slice(0, typed)}{typed < note.said.length ? <span className="opacity-40">|</span> : "”"}</>}
        </span>
      </button>

      {/* the answer */}
      <div className="w-full max-w-[460px] rounded-[22px] rounded-bl-[6px] bg-surface p-4" aria-live="polite">
        {phase === "playing" ? (
          <p className="text-[15px] text-muted">Listening…</p>
        ) : (
          <>
            <p className="font-serif text-[18px] italic text-muted">
              {phase === "answered" ? "Done. Here’s how it splits:" : step === 0 ? "Before the note, everyone shares everything:" : "So far:"}
            </p>
            {phase === "answered" && <p className="pop mt-1 text-[13px] text-muted">{note.did}</p>}
            <ul className="mt-3 space-y-2">
              {r.people.map((p) => (
                <li key={p.id} className="flex items-center gap-3">
                  <Avatar p={name(p.id)} size={28} />
                  <span className="text-[16px]">{name(p.id).name}</span>
                  <span className="text-[13px] text-muted">{p.net > 0 ? `gets back ${rupees(p.net)}` : p.net < 0 ? `pays ${rupees(-p.net)}` : ""}</span>
                  <span key={p.owed} className="figure pop ml-auto text-[24px]">{rupees(p.owed)}</span>
                </li>
              ))}
            </ul>
            <div className="mt-3 flex items-center justify-between gap-3 text-[13px] text-muted">
              <span>Adds up to <span className="text-ink">{rupees(r.people.reduce((s, p) => s + p.owed, 0))}</span> exactly</span>
              {phase === "answered" && (
                <button onClick={next} className="press rounded-full bg-raise px-3.5 py-1.5 text-[14px] text-ink hover:bg-[#263132]">
                  {step < NOTES.length - 1 ? "Next voice note →" : "Start again"}
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export { SAMPLE };
