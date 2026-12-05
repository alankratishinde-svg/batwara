"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { api, CAT_META, recentIds, remember, toJpeg } from "@/lib/client";
import { compute, rupees } from "@/lib/engine";
import type { Expense } from "@/lib/types";
import { Avatar, Logo } from "@/components/ui";

type Draft = Omit<Expense, "id" | "people" | "payer" | "source" | "settled">;

export default function Home() {
  const router = useRouter();
  const camera = useRef<HTMLInputElement>(null);
  const upload = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState<"" | "reading" | "saving">("");
  const [error, setError] = useState("");
  const [recent, setRecent] = useState<{ doc: Expense; updated_at: string }[] | null>(null);

  useEffect(() => {
    const ids = recentIds();
    if (!ids.length) return setRecent([]);
    api<{ docs: { doc: Expense; updated_at: string }[] }>(`/api/expenses?ids=${ids.join(",")}`)
      .then((r) => setRecent(r.docs))
      .catch(() => setRecent([]));
  }, []);

  async function create(doc: Partial<Expense>) {
    setBusy("saving");
    const { doc: saved } = await api<{ doc: Expense }>("/api/expenses", { method: "POST", body: JSON.stringify({ doc }) });
    remember(saved.id);
    router.push(`/t/${saved.id}`);
  }

  async function scan(image: string, source: "scan" | "sample") {
    setError("");
    setPreview(image);
    setBusy("reading");
    try {
      const { draft } = await api<{ draft: Draft }>("/api/scan", { method: "POST", body: JSON.stringify({ image }) });
      await create({ ...draft, people: [], payer: null, source, settled: [] });
    } catch (e) {
      setError((e as Error).message);
      setBusy("");
    }
  }

  async function onFile(f?: File | null) {
    if (!f) return;
    if (!f.type.startsWith("image/")) return setError("That's not a photo. PDFs aren't supported yet — take a screenshot of the bill instead.");
    try {
      await scan(await toJpeg(f), "scan");
    } catch {
      setError("Couldn't open that image. Try a JPEG or PNG.");
    }
  }

  const manual = () =>
    create({ title: "Shared expense", category: "other", items: [], charges: [], extras: [], people: [], payer: null, source: "manual", printedTotal: null, settled: [] })
      .catch((e) => { setError(e.message); setBusy(""); });

  return (
    <main className="mx-auto max-w-6xl px-5 pb-20 pt-6 md:px-10">
      <header className="flex items-center justify-between">
        <Logo />
        <a href="#how" className="text-sm text-muted hover:text-ink">How it works</a>
      </header>

      <section className="mt-10 grid items-center gap-10 md:mt-16 md:grid-cols-[1.15fr_1fr]">
        <div>
          <p className="inline-flex items-center gap-2 rounded-full border border-line bg-card px-3 py-1 text-xs font-medium text-muted">
            <span className="h-1.5 w-1.5 rounded-full bg-accent" /> Bill splitting that listens
          </p>
          <h1 className="display mt-5 text-[2.75rem] font-extrabold leading-[0.95] md:text-7xl">
            Snap the bill.<br />Say who had what.<br /><span className="text-accent">Done.</span>
          </h1>
          <p className="mt-5 max-w-md text-lg text-muted">
            “Everyone shared the pizza, only Aditi and Bilal had the paneer.” Batwara turns that into exact shares — and shows the maths behind every rupee.
          </p>

          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <button onClick={() => camera.current?.click()} disabled={!!busy}
              className="group flex h-14 items-center justify-center gap-3 rounded-2xl bg-ink px-7 text-lg font-semibold text-paper shadow-[0_6px_0_#000] transition active:translate-y-1 active:shadow-[0_2px_0_#000] disabled:opacity-60">
              <CameraIcon /> Scan a bill
            </button>
            <button onClick={() => upload.current?.click()} disabled={!!busy}
              className="flex h-14 items-center justify-center rounded-2xl border-2 border-ink px-6 font-semibold transition hover:bg-card disabled:opacity-60">
              Upload photo
            </button>
          </div>
          <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm">
            <button onClick={() => toJpeg("/sample-dinner.svg").then((img) => scan(img, "sample"))} disabled={!!busy} className="font-medium text-accent underline-offset-4 hover:underline">
              Try a sample dinner bill →
            </button>
            <button onClick={manual} disabled={!!busy} className="text-muted underline-offset-4 hover:underline">No bill? Start from scratch</button>
          </div>
          <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={(e) => onFile(e.target.files?.[0])} />
          <input ref={upload} type="file" accept="image/*" hidden onChange={(e) => onFile(e.target.files?.[0])} />
          {error && <p role="alert" className="pop mt-5 rounded-xl border border-bad/30 bg-bad/5 px-4 py-3 text-sm text-bad">{error}</p>}
        </div>

        <ReceiptStage preview={preview} busy={busy} onRetake={() => { setPreview(null); setError(""); camera.current?.click(); }} />
      </section>

      <Recent recent={recent} />

      <section id="how" className="mt-20 grid gap-4 md:grid-cols-3">
        {[
          ["01", "Snap", "An open-source vision model reads every line, GST and discount — and flags anything it isn't sure about."],
          ["02", "Say it", "Tap the mic: “C didn’t have the starters, add 300 for the cab, A and C only.” Ambiguous? It asks."],
          ["03", "Settle", "Exact to the paisa, every share explained, fewest possible UPI transfers. Nothing paid automatically."],
        ].map(([n, t, d]) => (
          <div key={n} className="rounded-3xl border border-line bg-card p-6">
            <p className="num text-sm text-accent">{n}</p>
            <h3 className="display mt-2 text-2xl font-bold">{t}</h3>
            <p className="mt-2 text-muted">{d}</p>
          </div>
        ))}
      </section>
    </main>
  );
}

function ReceiptStage({ preview, busy, onRetake }: { preview: string | null; busy: string; onRetake: () => void }) {
  if (!preview)
    return (
      <div className="relative mx-auto w-full max-w-sm rotate-2" aria-hidden>
        <div className="torn rounded-t-2xl bg-card p-6 shadow-xl">
          <p className="num text-center text-xs tracking-widest text-muted">THE TANDOOR HOUSE</p>
          {[["Margherita Pizza", "600", ["#e8553d", "#178f8a", "#7b5cd6"]], ["Paneer Tikka", "300", ["#e8553d", "#178f8a"]], ["Lime Soda ×3", "300", ["#e8553d", "#178f8a", "#7b5cd6"]]].map(([n, p, c]) => (
            <div key={n as string} className="mt-4 flex items-center justify-between border-b border-dashed border-line pb-3">
              <div>
                <p className="font-medium">{n as string}</p>
                <div className="mt-1 flex -space-x-1">{(c as string[]).map((x) => <span key={x} className="h-4 w-4 rounded-full ring-2 ring-card" style={{ background: x }} />)}</div>
              </div>
              <p className="num">₹{p as string}</p>
            </div>
          ))}
          <div className="mt-4 grid grid-cols-3 gap-2 text-center">
            {[["A", "₹483", "#e8553d"], ["B", "₹483", "#178f8a"], ["C", "₹334", "#7b5cd6"]].map(([n, v, c]) => (
              <div key={n} className="rounded-xl py-2" style={{ background: c + "1a" }}>
                <p className="text-xs font-semibold" style={{ color: c }}>{n}</p>
                <p className="num font-semibold">{v}</p>
              </div>
            ))}
          </div>
        </div>
        <div className="absolute -left-6 -top-5 -rotate-6 rounded-2xl bg-ink px-4 py-3 text-sm text-paper shadow-lg">
          🎙️ “C didn’t eat the paneer”
        </div>
      </div>
    );
  return (
    <div className="pop relative mx-auto w-full max-w-sm overflow-hidden rounded-3xl border border-line bg-card p-3 shadow-xl">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={preview} alt="Your bill" className="max-h-[440px] w-full rounded-2xl object-contain" />
      {busy && <div className="scanline pointer-events-none absolute inset-x-3 h-1 rounded bg-accent shadow-[0_0_24px_6px_rgb(255_90_31/0.5)]" />}
      <div className="mt-3 flex items-center justify-between px-1 text-sm">
        <span className="text-muted" aria-live="polite">{busy === "reading" ? "Reading every line…" : busy === "saving" ? "Setting up your tab…" : "Couldn't read it"}</span>
        {!busy && <button onClick={onRetake} className="font-semibold text-accent">Retake</button>}
      </div>
    </div>
  );
}

function Recent({ recent }: { recent: { doc: Expense; updated_at: string }[] | null }) {
  if (!recent?.length) return null;
  const rows = recent.map(({ doc }) => ({ doc, r: compute(doc) }));
  const pending = rows.reduce((s, x) => s + x.r.transfers.reduce((a, t) => a + t.paise, 0), 0);
  return (
    <section className="mt-16">
      <div className="flex items-end justify-between">
        <h2 className="display text-2xl font-bold">Your tabs</h2>
        {pending > 0 && <p className="text-sm text-muted">Still to settle: <span className="num font-semibold text-ink">{rupees(pending)}</span></p>}
      </div>
      <div className="mt-4 grid gap-3 md:grid-cols-2 lg:grid-cols-3">
        {rows.map(({ doc, r }) => {
          const open = r.transfers.length;
          return (
            <a key={doc.id} href={`/t/${doc.id}`} className="pop flex items-center gap-4 rounded-2xl border border-line bg-card p-4 transition hover:-translate-y-0.5 hover:shadow-md">
              <span className="grid h-12 w-12 place-items-center rounded-xl bg-paper text-2xl">{CAT_META[doc.category].icon}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{doc.title}</p>
                <div className="mt-1 flex items-center gap-2">
                  <div className="flex -space-x-1.5">{doc.people.slice(0, 5).map((p) => <Avatar key={p.id} p={p} size={20} />)}</div>
                  <span className={`text-xs ${open ? "text-warn" : "text-good"}`}>{!doc.people.length ? "add people" : open ? `${open} to settle` : "settled"}</span>
                </div>
              </div>
              <p className="num font-semibold">{rupees(r.grandTotal)}</p>
            </a>
          );
        })}
      </div>
    </section>
  );
}

const CameraIcon = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M3 8a2 2 0 0 1 2-2h2l2-2h6l2 2h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /><circle cx="12" cy="13" r="4" />
  </svg>
);
