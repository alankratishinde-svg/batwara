"use client";
import { useEffect, useRef, useState } from "react";
import type { Person } from "@/lib/types";

export type Msg = { role: "user" | "assistant"; text: string; via?: "voice" | "text"; kind?: "done" | "ask" | "error"; changes?: string[] };

// Voice: record with MediaRecorder, transcribe with Deepgram Nova-3 (/api/listen), answer aloud with Aura (/api/speak).
const pickType = () => ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"].find((t) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(t)) ?? "";

export default function Assistant({ msgs, onSend, onUndo, canUndo, disabled, people, terms }: {
  msgs: Msg[]; onSend: (t: string, via: "voice" | "text") => Promise<void>; onUndo: () => void; canUndo: boolean; disabled: boolean; people: Person[]; terms: string[];
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [micError, setMicError] = useState("");
  const [canSpeak, setCanSpeak] = useState(false);
  const [voiceOn, setVoiceOn] = useState(true);
  const rec = useRef<MediaRecorder | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  const spoken = useRef(0);
  const log = useRef<HTMLDivElement>(null);

  useEffect(() => setCanSpeak(!!navigator.mediaDevices?.getUserMedia && !!pickType()), []);
  useEffect(() => { log.current?.scrollTo({ top: log.current.scrollHeight, behavior: "smooth" }); }, [msgs, busy]);

  // Speak the assistant's answer when the question was spoken.
  useEffect(() => {
    const last = msgs.at(-1), asker = msgs.at(-2);
    if (!voiceOn || msgs.length <= spoken.current || last?.role !== "assistant" || asker?.via !== "voice") return;
    spoken.current = msgs.length;
    fetch("/api/speak", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: last.text }) })
      .then((r) => (r.ok ? r.blob() : null))
      .then((b) => {
        if (!b) return;
        audio.current?.pause();
        audio.current = new Audio(URL.createObjectURL(b));
        audio.current.play().catch(() => {});
      })
      .catch(() => {});
  }, [msgs, voiceOn]);

  const send = async (t: string, via: "voice" | "text") => {
    if (!t.trim() || busy) return;
    setBusy(true);
    setText("");
    await onSend(t.trim(), via);
    setBusy(false);
  };

  const mic = async () => {
    if (listening) return rec.current?.stop();
    setMicError("");
    audio.current?.pause();
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch {
      return setMicError("Microphone is blocked. Allow it in your browser's site settings, or type instead.");
    }
    const type = pickType();
    const r = new MediaRecorder(stream, { mimeType: type });
    const chunks: Blob[] = [];
    r.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    r.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop());
      setListening(false);
      setTranscribing(true);
      try {
        const res = await fetch(`/api/listen?terms=${encodeURIComponent(terms.join("|"))}`, { method: "POST", headers: { "Content-Type": type.split(";")[0] }, body: new Blob(chunks, { type }) });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body.error || "Couldn't transcribe that.");
        setTranscribing(false);
        await send(body.text, "voice");
      } catch (e) {
        setMicError(e instanceof TypeError ? "You're offline. Type instead." : (e as Error).message);
      } finally {
        setTranscribing(false);
      }
    };
    rec.current = r;
    r.start();
    setListening(true);
    setTimeout(() => r.state === "recording" && r.stop(), 45_000); // hard cap per command
  };

  const examples = people.length >= 2
    ? [`Split everything between all ${people.length}`, `${people[people.length - 1].name} didn't have the paneer`, `Add 300 for the cab, ${people[0].name} and ${people[people.length - 1].name} only`]
    : [];

  return (
    <section aria-label="Assistant" className="glass-light fixed inset-x-0 bottom-0 z-40 rounded-t-[28px] px-3 pb-[max(env(safe-area-inset-bottom),0.75rem)] pt-3 shadow-[0_-8px_32px_rgb(18_21_19/0.12)] md:static md:rounded-3xl md:border md:border-white/15 md:bg-white/[0.06] md:p-5 md:shadow-lift">
      <div className="mb-2 hidden items-center justify-between md:flex">
        <h2 className="display text-[23px]">Just say it</h2>
        <div className="flex items-center gap-3">
          {canSpeak && <button onClick={() => { setVoiceOn(!voiceOn); audio.current?.pause(); }} aria-pressed={voiceOn} className="text-xs font-medium text-muted hover:text-ink">{voiceOn ? "🔊 Replies on" : "🔇 Replies off"}</button>}
          <button onClick={onUndo} disabled={!canUndo} className="text-xs font-medium text-muted hover:text-ink disabled:opacity-30">↶ Undo</button>
        </div>
      </div>

      <div ref={log} className="max-h-[28vh] space-y-2 overflow-y-auto md:max-h-[40vh]" aria-live="polite">
        {!msgs.length && !disabled && (
          <div className="flex flex-wrap gap-1.5 py-1">
            {examples.map((e) => <button key={e} onClick={() => send(e, "text")} className="rounded-full border border-ink/20 px-3 py-1.5 text-xs text-muted hover:border-ink hover:text-ink">“{e}”</button>)}
          </div>
        )}
        {msgs.map((m, i) => (
          <div key={i} className={`pop flex ${m.role === "user" ? "justify-end" : ""}`}>
            <div className={`max-w-[88%] rounded-3xl px-4 py-2.5 text-sm ${m.role === "user" ? "bg-white/10 text-ink" : m.kind === "error" ? "bg-bad/10 text-bad" : m.kind === "ask" ? "bg-accent-soft" : "bg-paper/70"}`}>
              {m.via === "voice" && <span aria-label="spoken">🎙️ </span>}{m.text}
              {m.changes && <ul className="mt-1 space-y-0.5 text-xs text-muted">{m.changes.map((c) => <li key={c}>✓ {c}</li>)}</ul>}
            </div>
          </div>
        ))}
        {busy && <div className="flex gap-1 px-2 py-1" aria-label="Thinking">{[0, 1, 2].map((i) => <span key={i} className="h-1.5 w-1.5 animate-bounce rounded-full bg-muted" style={{ animationDelay: `${i * 120}ms` }} />)}</div>}
      </div>

      {(transcribing || micError) && <p className={`mt-1 px-1 text-xs ${micError ? "text-bad" : "text-muted"}`} aria-live="polite">{micError || "Transcribing…"}</p>}

      <form onSubmit={(e) => { e.preventDefault(); send(text, "text"); }} className="mt-2 flex items-center gap-2">
        <button type="button" onClick={onUndo} disabled={!canUndo} aria-label="Undo" className="grid h-12 w-10 place-items-center text-lg text-muted disabled:opacity-30 md:hidden">↶</button>
        <input value={text} onChange={(e) => setText(e.target.value)} disabled={disabled || busy || listening || transcribing}
          placeholder={disabled ? "Add people first" : listening ? "Listening… tap ■ when done" : "“C didn’t have the starters”"}
          aria-label="Tell the assistant who had what" className="h-12 min-w-0 flex-1 rounded-full bg-white/[0.06] px-5 text-sm outline-none ring-1 ring-white/15 focus:ring-accent disabled:opacity-60" />
        {canSpeak ? (
          <button type="button" onClick={mic} disabled={disabled || busy || transcribing} aria-label={listening ? "Stop and send" : "Speak"} aria-pressed={listening}
            className={`sunfill grid h-12 w-12 shrink-0 place-items-center rounded-full shadow-glow transition disabled:opacity-40 ${listening ? "listening" : ""}`}>
            {listening ? <span className="h-4 w-4 rounded-sm bg-[#1a0f12]" /> : (
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></svg>
            )}
          </button>
        ) : (
          <button disabled={disabled || busy || !text.trim()} className="sunfill h-12 shrink-0 rounded-full px-5 text-sm disabled:opacity-40">Send</button>
        )}
      </form>
      {canSpeak && text.trim() && <p className="mt-1 px-1 text-[11px] text-muted">Press Enter to send</p>}
    </section>
  );
}
