"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { api, CAT_META, fileToJpeg, recentIds, remember, toJpeg } from "@/lib/client";
import { compute, rupees } from "@/lib/engine";
import type { Expense } from "@/lib/types";
import { Avatar, Logo } from "@/components/ui";
import LiveBill from "@/components/LiveBill";
import { BuiltOn, Close, Faq, Footer, Outputs, Stages, Tables, useReveal } from "@/components/Landing";

type Draft = Omit<Expense, "id" | "people" | "payer" | "source" | "settled">;

export default function Home() {
  const router = useRouter();
  const camera = useRef<HTMLInputElement>(null);
  const upload = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState<"" | "reading" | "saving">("");
  const [error, setError] = useState("");
  const [recent, setRecent] = useState<{ doc: Expense }[]>([]);
  useReveal();

  useEffect(() => {
    const ids = recentIds();
    if (ids.length) api<{ docs: { doc: Expense }[] }>(`/api/expenses?ids=${ids.join(",")}`).then((r) => setRecent(r.docs)).catch(() => {});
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

  return (
    <main className="mx-auto max-w-[1360px] px-5 md:px-8">
      <header className="flex items-center justify-between py-5">
        <Logo />
        <nav className="flex items-center gap-5 text-[15px]">
          <a href="#st-h" className="hidden text-muted hover:text-ink sm:inline">How it works</a>
          <a href="/history" className="text-muted hover:text-ink">History</a>
        </nav>
      </header>

      {/* Hero: plain headline upper left, the working bill takes the rest */}
      <section className="grid gap-10 pb-16 pt-6 lg:min-h-[calc(100svh-80px)] lg:grid-cols-12 lg:items-center lg:gap-8 lg:pt-0">
        <div className="lg:col-span-5">
          <h1 className="display text-step-display">
            <span className="mask"><span>Say who</span></span>
            <span className="mask"><span>had what.</span></span>
          </h1>
          <div className="after-mask">
            <p className="mt-8 max-w-[34ch] text-step-lead">Split the bill, not the friendship. Snap any bill, say who had what, and every share is worked out to the paisa.</p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <button onClick={() => camera.current?.click()} disabled={!!busy}
                className="press flex h-14 items-center gap-2.5 rounded-full bg-accent px-7 text-[17px] font-medium text-accent-ink disabled:opacity-60">
                <CameraIcon /> Scan a bill
              </button>
              <button onClick={() => upload.current?.click()} disabled={!!busy} className="press h-14 rounded-full bg-surface px-6 text-[16px] hover:bg-raise disabled:opacity-60">
                Upload photo or PDF
              </button>
            </div>
            <p className="mt-5 text-[15px] text-muted">
              <button onClick={() => toJpeg("/sample-dinner.svg").then((img) => scan(img, "sample"))} disabled={!!busy} className="text-ink underline underline-offset-4 hover:text-accent">Scan the sample bill</button>
              {" "}to see the AI read one.
            </p>
            {error && <p role="alert" className="mt-4 max-w-md rounded-[12px] bg-accent-soft px-4 py-3 text-[15px] text-ink">{error}</p>}
          </div>
          <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={(e) => onFile(e.currentTarget)} />
          <input ref={upload} type="file" accept="image/*,.heic,.heif,application/pdf" hidden onChange={(e) => onFile(e.currentTarget)} />
        </div>

        <div className="after-mask lg:col-span-7">
          {preview ? (
            <div className="relative overflow-hidden rounded-[20px] bg-surface p-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={preview} alt="Your bill" className="max-h-[70svh] w-full rounded-[14px] bg-white object-contain" />
              {busy && <div className="scanline pointer-events-none absolute inset-x-3 h-0.5 bg-accent" />}
              <div className="flex items-center justify-between px-2 pt-3 text-[15px]">
                <span aria-live="polite">{busy === "reading" ? "Reading every line…" : busy === "saving" ? "Setting up your tab…" : "Couldn’t read it"}</span>
                {!busy && <button onClick={() => { setPreview(null); setError(""); }} className="press rounded-full bg-raise px-4 py-1.5">Back</button>}
              </div>
            </div>
          ) : (
            <LiveBill />
          )}
        </div>
      </section>

      {recent.length > 0 && (
        <section aria-labelledby="rec-h" className="pb-24" data-reveal>
          <div className="flex items-baseline justify-between">
            <h2 id="rec-h" className="text-step-lead">Your recent tabs</h2>
            <a href="/history" className="text-[15px] text-muted hover:text-ink">All history</a>
          </div>
          <ul className="mt-4 grid gap-2 md:grid-cols-3">
            {recent.slice(0, 3).map(({ doc }) => {
              const r = compute(doc);
              return (
                <li key={doc.id}>
                  <a href={`/t/${doc.id}`} className="press flex items-center gap-4 rounded-[16px] bg-surface p-4 hover:bg-raise">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[17px]">{doc.title}</p>
                      <p className="text-[13px] text-muted">{CAT_META[doc.category].label} · {!doc.people.length ? "add people" : r.transfers.length ? `${r.transfers.length} to settle` : "settled"}</p>
                    </div>
                    <div className="flex -space-x-1.5">{doc.people.slice(0, 4).map((p) => <Avatar key={p.id} p={p} size={24} />)}</div>
                    <p className="num text-[17px]">{rupees(r.grandTotal)}</p>
                  </a>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <div className="space-y-[clamp(120px,14vw,200px)] pt-16">
        <Outputs />
        <Tables />
        <Stages />
        <BuiltOn />
        <Faq />
        <Close />
      </div>
      <Footer />
    </main>
  );
}

const CameraIcon = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M3 8a2 2 0 0 1 2-2h2l2-2h6l2 2h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /><circle cx="12" cy="13" r="4" />
  </svg>
);
