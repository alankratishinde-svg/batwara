"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { api, CAT_META, fileToJpeg, recentIds, remember, toJpeg } from "@/lib/client";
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

  async function onFile(input: HTMLInputElement) {
    const f = input.files?.[0];
    input.value = ""; // so picking the same file again still fires
    if (!f) return;
    setError("");
    try {
      await scan(await fileToJpeg(f), "scan");
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const manual = () =>
    create({ title: "Shared expense", category: "other", items: [], charges: [], extras: [], people: [], payer: null, source: "manual", printedTotal: null, settled: [] })
      .catch((e) => { setError(e.message); setBusy(""); });

  return (
    <main className="mx-auto max-w-6xl px-5 pb-20 pt-6 md:px-10">
      <header className="flex items-center justify-between">
        <Logo />
        <nav className="flex gap-1 text-sm"><a href="#how" className="hidden rounded-full px-3 py-1.5 text-muted hover:text-ink sm:inline">How it works</a><a href="/history" className="glass rounded-full px-3 py-1.5">History</a></nav>
      </header>

      <section className="mt-10 grid items-center gap-10 md:mt-20 md:grid-cols-[1.2fr_1fr] md:gap-16">
        <div>
          <p className="label glass inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-ink">
            <span className="h-1.5 w-1.5 rounded-full bg-accent" /> Bill splitting that listens
          </p>
          <h1 className="display mt-6 text-[3rem] md:text-[62px] xl:text-[78px]">
            Say who had what.<br /><span className="bg-gradient-to-r from-[#f4a64c] via-[#ef6b4a] to-[#e0456a] bg-clip-text text-transparent">We do the maths.</span>
          </h1>
          <p className="mt-6 max-w-md text-[19px] leading-[1.4] text-muted">
            Split the bill, not the friendship.
          </p>

          <div className="mt-9 flex flex-col gap-3 sm:flex-row">
            <button onClick={() => camera.current?.click()} disabled={!!busy}
              className="sunfill flex h-14 items-center justify-center gap-3 rounded-full px-8 text-[17px] shadow-glow transition hover:brightness-105 active:scale-[0.98] disabled:opacity-60">
              <CameraIcon /> Scan a bill
            </button>
            <button onClick={() => upload.current?.click()} disabled={!!busy}
              className="glass flex h-14 items-center justify-center rounded-full px-7 font-normal transition hover:brightness-125 disabled:opacity-60">
              Upload photo or PDF
            </button>
          </div>
          <div className="mt-5 flex flex-wrap gap-x-6 gap-y-2 text-sm">
            <button onClick={() => toJpeg("/sample-dinner.svg").then((img) => scan(img, "sample"))} disabled={!!busy} className="font-medium text-accent underline-offset-4 hover:underline">
              Try a sample dinner bill →
            </button>
            <button onClick={manual} disabled={!!busy} className="text-muted underline-offset-4 hover:underline">No bill? Start from scratch</button>
          </div>
          <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={(e) => onFile(e.currentTarget)} />
          <input ref={upload} type="file" accept="image/*,.heic,.heif,application/pdf" hidden onChange={(e) => onFile(e.currentTarget)} />
          {error && <p role="alert" className="pop mt-5 rounded-2xl bg-bad/10 px-4 py-3 text-sm text-bad">{error}</p>}
        </div>

        <ReceiptStage preview={preview} busy={busy} onRetake={() => { setPreview(null); setError(""); camera.current?.click(); }} />
      </section>

      <Recent recent={recent} />

      <section id="how" className="mt-24 grid gap-4 md:grid-cols-3">
        {[
          ["01", "Snap", "An open-source vision model reads every line, GST and discount — and flags anything it isn't sure about."],
          ["02", "Say it", "Tap the mic: “C didn’t have the starters, add 300 for the cab, A and C only.” Ambiguous? It asks."],
          ["03", "Settle", "Exact to the paisa, every share explained, fewest possible UPI transfers. Nothing paid automatically."],
        ].map(([n, t, d]) => (
          <div key={n} className="rounded-3xl bg-card p-6 shadow-lift">
            <p className="num label text-accent">{n}</p>
            <h3 className="display mt-3 text-[33px]">{t}</h3>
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
      <div className="relative mx-auto grid aspect-square w-full max-w-md place-items-center" aria-hidden>
        <div className="sun absolute -inset-[2%] blur-[6px]" />
        <div className="glass float relative w-[78%] rounded-[28px] p-6 shadow-[0_30px_70px_rgb(0_0_0/0.45)]">
          <div className="flex items-center justify-between text-sm text-ink/70">
            <span>The Tandoor House</span>
            <span className="relative h-7 w-11"><i className="absolute left-0 h-7 w-7 rounded-full border border-white/70" /><i className="absolute left-4 h-7 w-7 rounded-full border border-white/70" /></span>
          </div>
          <div className="mt-4">
            {[["Margherita Pizza", "600.00"], ["Paneer Tikka", "300.00"], ["Lime Soda ×3", "300.00"], ["CGST + SGST", "60.00"]].map(([n, p]) => (
              <div key={n} className="flex justify-between border-b border-white/15 py-2 text-sm last:border-0"><span>{n}</span><span className="num">{p}</span></div>
            ))}
          </div>
          <p className="num mt-4 text-[34px]">₹ 1260.00</p>
          <div className="mt-3 flex items-center justify-between text-xs text-ink/60"><span>Aditi · Bilal · Chirag</span><span>🎙 “C skipped the paneer”</span></div>
        </div>
      </div>
    );
  return (
    <div className="glass pop relative mx-auto w-full max-w-sm overflow-hidden rounded-[32px] p-3 shadow-2xl">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={preview} alt="Your bill" className="max-h-[440px] w-full rounded-3xl bg-white object-contain" />
      {busy && <div className="scanline pointer-events-none absolute inset-x-3 h-1 rounded-full bg-accent shadow-[0_0_24px_6px_rgb(200_85_61/0.55)]" />}
      <div className="mt-3 flex items-center justify-between px-2 pb-1 text-sm text-ink/80">
        <span aria-live="polite">{busy === "reading" ? "Reading every line…" : busy === "saving" ? "Setting up your tab…" : "Couldn't read it"}</span>
        {!busy && <button onClick={onRetake} className="rounded-full border border-white/30 px-3 py-1">Retake</button>}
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
        <h2 className="display text-[33px]">Your tabs <a href="/history" className="ml-2 align-middle text-sm text-accent hover:underline">See all →</a></h2>
        {pending > 0 && <p className="text-sm text-muted">Still to settle: <span className="num font-medium text-ink">{rupees(pending)}</span></p>}
      </div>
      <div className="mt-4 grid gap-3 md:grid-cols-2 lg:grid-cols-3">
        {rows.slice(0, 6).map(({ doc, r }) => {
          const open = r.transfers.length;
          return (
            <a key={doc.id} href={`/t/${doc.id}`} className="pop flex items-center gap-4 rounded-2xl bg-card shadow-lift p-4 transition hover:-translate-y-0.5 hover:shadow-md">
              <span className="grid h-12 w-12 place-items-center rounded-2xl bg-accent-soft text-2xl">{CAT_META[doc.category].icon}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{doc.title}</p>
                <div className="mt-1 flex items-center gap-2">
                  <div className="flex -space-x-1.5">{doc.people.slice(0, 5).map((p) => <Avatar key={p.id} p={p} size={20} />)}</div>
                  <span className={`text-xs ${open ? "text-warn" : "text-good"}`}>{!doc.people.length ? "add people" : open ? `${open} to settle` : "settled"}</span>
                </div>
              </div>
              <p className="num font-medium">{rupees(r.grandTotal)}</p>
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
