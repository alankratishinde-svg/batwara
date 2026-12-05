"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { compute, rupees } from "@/lib/engine";
import { api, remember } from "@/lib/client";
import type { Expense } from "@/lib/types";
import { PHRASES, withPhrases } from "./LiveBill";
import { Avatar } from "./ui";

/** Adds .in to [data-reveal] blocks as they enter, so their children rise in turn. */
export function useReveal() {
  useEffect(() => {
    const els = document.querySelectorAll("[data-reveal]");
    const io = new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && (e.target.classList.add("in"), io.unobserve(e.target))), { rootMargin: "0px 0px -10% 0px" });
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);
}

const DEMO = withPhrases([0, 1, 2, 3]);
const R = compute(DEMO);
const name = (id: string) => DEMO.people.find((p) => p.id === id)!;

/* ---------- What one photo turns into ---------- */
const OUTPUTS = ["Your bill, read in seconds", "What you owe, and why", "Who pays whom, sorted", "Ready to send to the group"] as const;

function Sheet({ i }: { i: number }) {
  if (i === 0)
    return (
      <div data-ui className="w-[min(460px,86vw)] rounded-[10px] bg-sheet p-6 text-[16px] text-sheet-ink">
        <p className="font-medium">The Tandoor House</p>
        <p className="text-[13px] text-[#6b6266]">12th Main, Indiranagar · 5 Dec 2026, 21:42</p>
        {DEMO.items.map((it) => <p key={it.id} className="mt-2 flex justify-between"><span>{it.name}{it.qty > 1 ? ` ×${it.qty}` : ""}</span><span className="num">{rupees(it.paise)}</span></p>)}
        {DEMO.charges.map((c) => <p key={c.id} className="mt-2 flex justify-between text-[#6b6266]"><span>{c.label}</span><span className="num">{rupees(c.paise)}</span></p>)}
        <p className="mt-3 flex justify-between font-medium"><span>Grand total</span><span className="num">₹1,260</span></p>
        <p className="mt-4 rounded-[8px] bg-[#e4ddd2] px-3 py-2 text-[13px]">Read by Gemma 4 · lines add up to the printed total</p>
      </div>
    );
  if (i === 1) {
    const a = R.people.find((p) => p.id === "a")!;
    return (
      <div data-ui className="w-[min(560px,86vw)] rounded-[10px] bg-sheet p-6 text-[16px] text-sheet-ink">
        <div className="flex items-center gap-3"><Avatar p={name("a")} size={36} /><div><p className="font-medium">Aditi’s share</p><p className="text-[13px] text-[#6b6266]">Every line, and why</p></div><p className="figure ml-auto text-[26px]">{rupees(a.owed)}</p></div>
        {a.lines.map((l, k) => <p key={k} className="mt-2 flex justify-between gap-4"><span>{l.label} <span className="text-[13px] text-[#6b6266]">{l.note}</span></span><span className="num">{rupees(l.paise)}</span></p>)}
      </div>
    );
  }
  if (i === 2)
    return (
      <div data-ui className="w-[min(560px,86vw)] rounded-[10px] bg-sheet p-6 text-[16px] text-sheet-ink">
        <p className="font-medium">Settle up</p>
        <p className="text-[13px] text-[#6b6266]">{R.transfers.length} UPI payments clear the whole evening</p>
        {R.transfers.map((t) => (
          <div key={t.from + t.to} className="mt-3 flex items-center gap-3 rounded-[8px] bg-[#e4ddd2] px-3 py-2.5">
            <Avatar p={name(t.from)} size={26} /><span>{name(t.from).name} pays {name(t.to).name}</span><span className="num ml-auto font-medium">{rupees(t.paise)}</span>
          </div>
        ))}
        <p className="mt-3 text-[13px] text-[#6b6266]">Nothing is paid for you. Mark each one when it’s done.</p>
      </div>
    );
  return (
    <div data-ui className="w-[min(420px,86vw)] rounded-[10px] bg-[#0b141a] p-5 text-[16px] text-[#e9edef]">
      <div className="rounded-[8px] bg-[#005c4b] p-3 leading-relaxed">
        The Tandoor House — {rupees(R.grandTotal)}<br />
        {R.people.map((p) => <span key={p.id}>{name(p.id).name}: {rupees(p.owed)}<br /></span>)}<br />
        {R.transfers.map((t) => <span key={t.from + t.to}>{name(t.from).name} → {name(t.to).name}: {rupees(t.paise)}<br /></span>)}<br />
        Every share explained: batwara-ruddy.vercel.app/t/…
        <p className="mt-1 text-right text-[12px] text-[#a7c4bd]">21:58 · read</p>
      </div>
    </div>
  );
}

export function Outputs() {
  const [sel, setSel] = useState(0);
  return (
    <section aria-labelledby="out-h" className="grid gap-8 md:grid-cols-12 md:gap-6">
      <div className="md:col-span-5" data-reveal>
        <h2 id="out-h" className="display text-step-head">One photo, four things</h2>
        <ul className="mt-6 flex snap-x gap-4 overflow-x-auto pb-2 md:block md:space-y-2 md:overflow-visible" role="tablist" aria-label="Outputs">
          {OUTPUTS.map((o, i) => (
            <li key={o} className="shrink-0 snap-start">
              <button role="tab" aria-selected={sel === i} onClick={() => setSel(i)}
                className={`press text-left text-[22px] leading-tight md:text-[clamp(28px,2.6vw,40px)] ${sel === i ? "text-ink" : "text-muted hover:text-ink"}`}>{o}</button>
            </li>
          ))}
        </ul>
        <p className="mt-6 max-w-sm text-step-body">From one photo of the bill: the lines it read, each person’s share with every line explained, the fewest payments, and a message ready for the group.</p>
      </div>
      <div className="relative h-[56svh] overflow-hidden rounded-[20px] bg-surface md:col-span-7 md:h-[60svh]">
        <div key={sel} className="pop absolute left-4 top-6 md:left-16 md:top-[72px]"><Sheet i={sel} /></div>
      </div>
    </section>
  );
}

/* ---------- Every table splits differently (real pictures) ---------- */
const PHOTOS = [
  { src: "/photos/table-spread.jpg", alt: "A table full of dishes and drinks to share", t: "The everything-to-share table", d: "A lobster roll, salad, soup and a round of drinks. Say “we shared it all” and it splits evenly in one go." },
  { src: "/photos/brunch-spritz.jpg", alt: "Three matching drinks on a brunch table", t: "Three spritzes, one bill", d: "Same drink, same price, three ways. The obvious split takes no effort at all." },
  { src: "/photos/cutting-chai.jpg", alt: "A chai wallah pouring tea at his stall in Kumbakonam", t: "Two cuttings for Bilal", d: "“Bilal had two.” Shares follow the glasses, not the headcount.", video: "/video/making-chai.webm" },
  { src: "/photos/rickshaw-night.jpg", alt: "An auto rickshaw at night", t: "The ride after", d: "Never on the bill. Only the people in the auto chip in, and whoever paid gets it back." },
];

export function Tables() {
  return (
    <section aria-labelledby="tab-h">
      <div className="grid gap-6 md:grid-cols-12" data-reveal>
        <h2 id="tab-h" className="display text-step-head md:col-span-6">No two tables split the same</h2>
        <p className="text-step-body text-ink md:col-span-5 md:col-start-8 md:self-end">Shared plates, solo sips, the extra chai, the auto home. Tell it the way you’d tell a friend, and the maths keeps up.</p>
      </div>
      <div className="mt-10 grid gap-8 md:grid-cols-12 md:gap-6">
        <figure className="md:col-span-7" data-reveal>
          <div className="overflow-hidden"><img src={PHOTOS[0].src} alt={PHOTOS[0].alt} className="drift aspect-[4/3] w-full object-cover object-[50%_32%]" /></div>
          <figcaption className="mt-3"><p className="text-step-lead">{PHOTOS[0].t}</p><p className="text-step-body">{PHOTOS[0].d}</p></figcaption>
        </figure>
        <div className="flex flex-col justify-between gap-6 md:col-span-5">
          {PHOTOS.slice(1).map((p) => (
            <figure key={p.src} className="grid grid-cols-[112px_1fr] items-center gap-5 md:grid-cols-[minmax(0,0.9fr)_minmax(0,1fr)]" data-reveal>
              {"video" in p && p.video ? (
                <video src={p.video} poster={p.src} aria-label={p.alt} autoPlay muted loop playsInline preload="none" className="aspect-[3/5] w-full object-cover" />
              ) : (
                <img src={p.src} alt={p.alt} loading="lazy" className="aspect-[4/3] w-full object-cover" />
              )}
              <figcaption><p className="text-step-lead">{p.t}</p><p className="mt-1 text-step-body">{p.d}</p></figcaption>
            </figure>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ---------- From photo to payment: a slider drives both halves ---------- */
const STAGES = [
  { n: "Snap", clause: "First, snap the bill." },
  { n: "Add people", clause: "Then, add who was there." },
  { n: "Say it", clause: "Say who had what." },
  { n: "Settle", clause: "Finally, settle up." },
];

function StageFragment({ s }: { s: number }) {
  if (s === 0)
    return (
      <div data-ui className="relative w-[300px] overflow-hidden rounded-[10px] bg-sheet p-4 text-[14px] text-sheet-ink">
        <div className="scanline pointer-events-none absolute inset-x-0 h-0.5 bg-accent" />
        {DEMO.items.map((it) => <p key={it.id} className="flex justify-between py-1"><span>{it.name}</span><span className="num">{rupees(it.paise)}</span></p>)}
        <p className="mt-2 rounded-[6px] bg-[#e4ddd2] px-2 py-1 text-[13px]">3 items, 2 taxes found · total matches</p>
      </div>
    );
  if (s === 1)
    return (
      <div data-ui className="w-[340px] rounded-[10px] bg-raise p-4">
        <p className="text-[14px] text-muted">Who was there?</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {DEMO.people.map((p, k) => <span key={p.id} className="flex items-center gap-1.5 rounded-full bg-surface py-1 pl-1 pr-3 text-[15px]"><Avatar p={p} size={26} />{p.name}{k === 0 && <span className="ml-1 rounded-full bg-accent px-2 text-[12px] text-accent-ink">paid</span>}</span>)}
        </div>
      </div>
    );
  if (s === 2)
    return (
      <div data-ui className="w-[360px] space-y-2 rounded-[10px] bg-raise p-4 text-[14px]">
        <p className="ml-auto w-fit max-w-[85%] rounded-[14px] bg-surface px-3 py-2">“Chirag ne paneer nahi khaya, aur cab 300 Aditi aur Chirag ka.”</p>
        <div className="max-w-[90%] rounded-[14px] bg-[#e4ddd2] px-3 py-2 text-sheet-ink">Done.<br /><span className="text-[13px] text-[#6b6266]">Paneer Tikka: Aditi, Bilal · Added Cab ₹300: Aditi, Chirag</span></div>
      </div>
    );
  return (
    <div data-ui className="w-[340px] space-y-2 rounded-[10px] bg-raise p-4 text-[14px]">
      {R.transfers.map((t) => <div key={t.from + t.to} className="flex items-center gap-2 rounded-[8px] bg-surface px-3 py-2.5"><Avatar p={name(t.from)} size={24} />{name(t.from).name} → {name(t.to).name}<span className="num ml-auto">{rupees(t.paise)}</span></div>)}
    </div>
  );
}

export function Stages() {
  const [s, setS] = useState(0);
  return (
    <section aria-labelledby="st-h" className="overflow-hidden rounded-[20px]">
      <div className="grid md:min-h-[62svh] md:grid-cols-2">
        <div className="order-2 flex flex-col justify-between gap-8 bg-surface p-6 md:order-1 md:p-10">
          <h2 id="st-h" key={s} className="pop display text-[clamp(40px,4.4vw,72px)]">{STAGES[s].clause}</h2>
          <ol className="grid grid-cols-2 gap-x-6 gap-y-1 text-[16px] md:grid-cols-4">
            {STAGES.map((st, k) => <li key={st.n}><button onClick={() => setS(k)} className={`press text-left ${k === s ? "text-ink" : "text-muted hover:text-ink"}`}>{st.n}</button></li>)}
          </ol>
        </div>
        <div className="order-1 flex min-h-[46svh] items-center justify-center bg-raise p-6 md:order-2">
          <div key={s} className="pop"><StageFragment s={s} /></div>
        </div>
      </div>
      <div className="bg-surface px-6 pb-6 md:px-10 md:pb-10">
        <label className="sr-only" htmlFor="stage">Step</label>
        <input id="stage" type="range" min={0} max={3} step={1} value={s} onChange={(e) => setS(+e.target.value)}
          className="h-10 w-full cursor-pointer accent-[#ff6a3d]" aria-valuetext={STAGES[s].n} />
      </div>
    </section>
  );
}

/* ---------- Honest proof: what it runs on ---------- */
export function BuiltOn() {
  return (
    <section aria-labelledby="bo-h" className="flex flex-col gap-6 py-6 md:flex-row md:items-center md:justify-between" data-reveal>
      <h2 id="bo-h" className="text-[18px] text-muted">Runs on free, open tools</h2>
      <ul className="grid grid-cols-2 gap-x-8 gap-y-4 text-[22px] md:flex md:gap-12">
        {["Gemma 4", "Nemotron", "Deepgram", "Neon", "Vercel"].map((n) => <li key={n}>{n}</li>)}
      </ul>
    </section>
  );
}

/* ---------- Questions ---------- */
const FAQ = [
  ["Does Batwara pay anyone for me?", "No. It works out who owes whom and gives you the fewest UPI payments. You pay in your own UPI app and mark each payment as done."],
  ["Can I speak in Hinglish?", "Yes. “Chirag ne paneer nahi khaya” works as well as English. If something is unclear, it asks one question instead of guessing."],
  ["Does the AI decide the amounts?", "Never. The AI only turns your words into changes like “paneer: Aditi and Bilal”. A separate calculator does every rupee, in paise, so the shares always add up to the bill exactly."],
  ["What about GST, service charge and discounts?", "They are read from the bill and shared in proportion to what each person had. Tips are shared equally unless you say otherwise."],
  ["What if it misreads the bill?", "Unclear lines are highlighted, and if the lines don’t add up to the printed total it tells you. Every line, price and person can be edited by hand."],
  ["Is it free?", "Yes. It runs on free, open AI models and free tiers. There is no account to create."],
  ["Who can see my bill?", "Anyone you share the tab’s link with, and no one else. The link is long and unguessable. The bill photo is kept so you can find it later in History."],
]

export function Faq() {
  return (
    <section aria-labelledby="faq-h" className="grid gap-8 md:grid-cols-12">
      <h2 id="faq-h" className="display text-step-head md:col-span-4">Questions</h2>
      <div className="space-y-2 md:col-span-8" data-reveal>
        {FAQ.map(([q, a], i) => (
          <details key={q} name="faq" open={i === 0} className="group rounded-[16px] bg-surface open:bg-accent open:text-accent-ink">
            <summary className="press flex min-h-[64px] cursor-pointer list-none items-center justify-between gap-4 px-6 py-4 text-[18px] font-medium md:text-[20px]">
              {q}
              <span aria-hidden className="relative h-4 w-4 shrink-0"><i className="absolute left-0 top-[6.5px] h-[3px] w-4 bg-current" /><i className="absolute left-0 top-[6.5px] h-[3px] w-4 rotate-90 bg-current transition group-open:rotate-0" /></span>
            </summary>
            <p className="max-w-[52ch] px-6 pb-6 text-[17px]">{a}</p>
          </details>
        ))}
      </div>
    </section>
  );
}

/* ---------- Closing sentence with the table in it ---------- */
export function Close() {
  const router = useRouter();
  const [names, setNames] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const start = async (e: React.FormEvent) => {
    e.preventDefault();
    const list = [...new Set(names.split(/[,&]| and /i).map((n) => n.trim().slice(0, 40)).filter(Boolean))].slice(0, 20);
    if (!list.length) return setErr("Type at least one name.");
    setBusy(true);
    try {
      const people = list.map((n, i) => ({ id: crypto.randomUUID().slice(0, 8), name: n, color: i }));
      const doc: Partial<Expense> = { title: "Shared expense", category: "other", items: [], charges: [], extras: [], people, payer: people[0].id, source: "manual", printedTotal: null, settled: [] };
      const { doc: saved } = await api<{ doc: Expense }>("/api/expenses", { method: "POST", body: JSON.stringify({ doc }) });
      remember(saved.id);
      router.push(`/t/${saved.id}`);
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <section aria-labelledby="cl-h" data-reveal>
      <form onSubmit={start}>
        <h2 id="cl-h" className="display text-[clamp(40px,6vw,96px)]">
          <span className="block">Dinner with</span>
          <span className="flex flex-wrap items-baseline gap-x-[0.25em] gap-y-2">
            <input value={names} onChange={(e) => setNames(e.target.value)} placeholder="Aditi, Bilal" aria-label="Who was at the table"
              className="h-[1.1em] w-full min-w-0 rounded-[12px] bg-raise px-[0.3em] outline-none placeholder:text-muted focus:ring-2 focus:ring-accent md:w-[7.5em]" />
            <button disabled={busy} className="press h-[1.1em] rounded-[12px] bg-accent px-[0.3em] text-accent-ink disabled:opacity-60">{busy ? "…" : "split it"}</button>
          </span>
        </h2>
        <p className="mt-4 text-[16px] text-muted">Opens a tab with these people. Add the bill or just type what was spent.</p>
        {err && <p role="alert" className="mt-2 text-[16px] text-bad">{err}</p>}
      </form>
    </section>
  );
}

export function Footer() {
  return (
    <footer className="mt-[30svh] pb-8 text-[14px]">
      <div className="grid gap-2 md:grid-cols-[1fr_auto_1fr] md:items-baseline">
        <p className="text-muted">Batwara, bill splitting for India</p>
        <nav className="flex gap-6"><a href="/history" className="hover:text-accent">History</a><a href="#faq-h" className="hover:text-accent">Questions</a><a href="#st-h" className="hover:text-accent">How it works</a></nav>
        <p className="text-muted md:text-right">2026</p>
      </div>
      <p className="mt-4 max-w-[75ch] text-[13px] text-muted">
        Table and brunch photos supplied by the site owner · “Cutting glass of masala chai” by Dev Jadiya, CC BY-SA 4.0 · “Auto rickshaw at night” by Satyam Vishwakarma, CC0 · Video: “Making chai in Kumbakonam” by Arian Zwegers, CC BY 2.0. All via Wikimedia Commons, Flickr and the WordPress Photo Directory.
      </p>
    </footer>
  );
}

export { PHRASES };
