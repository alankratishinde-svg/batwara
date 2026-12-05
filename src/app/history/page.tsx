"use client";
import { useEffect, useMemo, useState } from "react";
import { api, CAT_META, recentIds } from "@/lib/client";
import { compute, rupees, type Result } from "@/lib/engine";
import type { Expense } from "@/lib/types";
import { Avatar, Logo } from "@/components/ui";

type Row = { doc: Expense; created_at: string; r: Result };
type Filter = "all" | "open" | "settled";

const when = (row: Row) => {
  const d = row.doc.date ? new Date(row.doc.date + "T12:00:00") : new Date(row.created_at);
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
};

export default function History() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const [photo, setPhoto] = useState<string | null>(null);

  useEffect(() => {
    const ids = recentIds();
    if (!ids.length) return setRows([]);
    api<{ docs: { doc: Expense; created_at: string }[] }>(`/api/expenses?ids=${ids.join(",")}`)
      .then((r) => setRows(r.docs.map((d) => ({ ...d, r: compute(d.doc) }))))
      .catch((e) => setError(e.message));
  }, []);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setPhoto(null);
    addEventListener("keydown", esc);
    return () => removeEventListener("keydown", esc);
  }, []);

  const stats = useMemo(() => {
    const all = rows ?? [];
    return {
      total: all.reduce((s, x) => s + x.r.grandTotal, 0),
      bills: all.length,
      scanned: all.filter((x) => x.doc.receipt).length,
      open: all.reduce((s, x) => s + x.r.transfers.reduce((a, t) => a + t.paise, 0), 0),
      paid: all.reduce((s, x) => s + x.doc.settled.reduce((a, t) => a + t.paise, 0), 0),
    };
  }, [rows]);

  const shown = (rows ?? []).filter((x) => {
    const open = x.r.transfers.length > 0;
    if (filter === "open" && !open) return false;
    if (filter === "settled" && (open || !x.doc.people.length)) return false;
    const needle = q.trim().toLowerCase();
    return !needle || [x.doc.title, x.doc.merchant, ...x.doc.people.map((p) => p.name)].join(" ").toLowerCase().includes(needle);
  });

  // every money movement: recorded payments and the ones still to make
  const payments = shown.flatMap((x) => {
    const name = (id: string) => x.doc.people.find((p) => p.id === id);
    return [
      ...x.r.transfers.map((t) => ({ ...t, done: false, at: "", row: x, from: name(t.from), to: name(t.to) })),
      ...x.doc.settled.map((t) => ({ ...t, done: true, row: x, from: name(t.from), to: name(t.to) })),
    ];
  }).filter((p) => p.from && p.to).sort((a, b) => Number(a.done) - Number(b.done) || b.at.localeCompare(a.at));

  return (
    <main className="mx-auto max-w-6xl px-4 pb-24 pt-4 md:px-8">
      <header className="flex items-center justify-between">
        <Logo />
        <nav className="flex gap-1 text-sm">
          <a href="/" className="rounded-full px-3 py-1.5 text-muted hover:text-ink">Home</a>
          <a href="/history" aria-current="page" className="glass rounded-full px-3 py-1.5">History</a>
        </nav>
      </header>

      <h1 className="display mt-10 text-[44px] md:text-[64px]">History</h1>
      <p className="mt-2 text-muted">Every bill you split on this device, with the photo you scanned and every payment.</p>

      <section className="mt-8 grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          ["Total split", rupees(stats.total), `${stats.bills} bill${stats.bills === 1 ? "" : "s"}`],
          ["Bills scanned", String(stats.scanned), "photos kept"],
          ["Still to settle", rupees(stats.open), "across all tabs", true],
          ["Settled", rupees(stats.paid), "marked as paid"],
        ].map(([k, v, s, hot]) => (
          <div key={k as string} className={`glass relative overflow-hidden rounded-3xl p-4 md:p-5 ${hot ? "shadow-glow" : ""}`}>
            {hot && <div className="sun pointer-events-none absolute -right-10 -top-10 h-28 w-28 opacity-80 blur-[2px]" />}
            <p className="label relative text-muted">{k}</p>
            <p className="num relative mt-2 text-2xl md:text-3xl">{v}</p>
            <p className="relative mt-1 text-xs text-muted">{s}</p>
          </div>
        ))}
      </section>

      <div className="mt-8 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="flex gap-1.5" role="tablist" aria-label="Filter">
          {([["all", "All"], ["open", "To settle"], ["settled", "Settled"]] as const).map(([f, l]) => (
            <button key={f} role="tab" aria-selected={filter === f} onClick={() => setFilter(f)}
              className={`rounded-full px-4 py-2 text-sm ${filter === f ? "sunfill" : "glass text-muted hover:text-ink"}`}>{l}</button>
          ))}
        </div>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by place or person" aria-label="Search history"
          className="h-11 rounded-full bg-white/[0.06] px-5 text-sm outline-none ring-1 ring-white/15 focus:ring-accent md:w-72" />
      </div>

      {error && <p role="alert" className="mt-6 rounded-2xl bg-bad/10 px-4 py-3 text-sm text-bad">{error}</p>}
      {!rows && !error && <div className="mt-6 grid gap-4 md:grid-cols-3">{[0, 1, 2].map((i) => <div key={i} className="h-72 animate-pulse rounded-3xl bg-white/5" />)}</div>}
      {rows && !rows.length && (
        <div className="glass mt-8 rounded-3xl p-10 text-center">
          <p className="display text-3xl">Nothing here yet</p>
          <p className="mt-2 text-muted">Scan your first bill and it will show up here.</p>
          <a href="/" className="sunfill mt-6 inline-block rounded-full px-6 py-3">Scan a bill</a>
        </div>
      )}
      {rows && rows.length > 0 && !shown.length && <p className="mt-8 text-center text-muted">No tabs match that.</p>}

      {shown.length > 0 && (
        <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start">
          <section aria-label="Bills" className="grid gap-4 sm:grid-cols-2">
            {shown.map((x) => {
              const open = x.r.transfers.length;
              return (
                <article key={x.doc.id} className="glass pop overflow-hidden rounded-3xl">
                  {x.doc.receipt ? (
                    <button onClick={() => setPhoto(x.doc.receipt)} className="group relative block h-40 w-full overflow-hidden bg-white/5" aria-label={`View bill photo for ${x.doc.title}`}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={`/api/receipts/${x.doc.receipt}`} alt="" loading="lazy" className="h-full w-full object-cover object-top opacity-85 transition group-hover:scale-[1.03] group-hover:opacity-100" />
                      <span className="label glass absolute bottom-3 left-3 rounded-full px-2.5 py-1 text-[10px]">View bill</span>
                    </button>
                  ) : (
                    <div className="relative grid h-40 place-items-center overflow-hidden bg-white/[0.03]">
                      <div className="sun absolute h-32 w-32 opacity-60 blur-[3px]" />
                      <span className="relative text-4xl">{CAT_META[x.doc.category].icon}</span>
                      <span className="label absolute bottom-3 left-3 text-[10px] text-muted">{x.doc.source === "sample" ? "Sample bill" : "No photo"}</span>
                    </div>
                  )}
                  <a href={`/t/${x.doc.id}`} className="block p-4 hover:bg-white/[0.03]">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-lg">{x.doc.title}</p>
                        <p className="mt-0.5 text-xs text-muted">{when(x)} · {CAT_META[x.doc.category].label}</p>
                      </div>
                      <p className="num shrink-0 text-lg">{rupees(x.r.grandTotal)}</p>
                    </div>
                    <div className="mt-3 flex items-center justify-between">
                      <div className="flex -space-x-1.5">{x.doc.people.slice(0, 6).map((p) => <Avatar key={p.id} p={p} size={24} />)}</div>
                      <span className={`rounded-full px-2.5 py-1 text-xs ${!x.doc.people.length ? "bg-white/10 text-muted" : open ? "sunfill" : "bg-good/15 text-good"}`}>
                        {!x.doc.people.length ? "Add people" : open ? `${open} to settle` : "Settled"}
                      </span>
                    </div>
                  </a>
                </article>
              );
            })}
          </section>

          <section aria-label="Payments" className="glass rounded-3xl p-4 md:p-5 lg:sticky lg:top-4">
            <h2 className="display text-[23px]">Payments</h2>
            <p className="text-xs text-muted">Who pays whom, across every tab. Nothing is paid automatically.</p>
            {!payments.length ? <p className="py-6 text-center text-sm text-muted">No payments yet.</p> : (
              <ul className="mt-3 divide-y divide-white/10">
                {payments.map((p, i) => (
                  <li key={i}>
                    <a href={`/t/${p.row.doc.id}`} className="flex items-center gap-3 py-3">
                      <div className="flex -space-x-1.5"><Avatar p={p.from!} size={28} /><Avatar p={p.to!} size={28} /></div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm">{p.from!.name} → {p.to!.name}</p>
                        <p className="truncate text-xs text-muted">{p.row.doc.title}{p.done && p.at ? ` · paid ${new Date(p.at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}` : ""}</p>
                      </div>
                      <div className="text-right">
                        <p className="num text-sm">{rupees(p.paise)}</p>
                        <p className={`text-[11px] ${p.done ? "text-good" : "text-warn"}`}>{p.done ? "Paid" : "Pending"}</p>
                      </div>
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      {photo && (
        <div role="dialog" aria-modal="true" aria-label="Bill photo" onClick={() => setPhoto(null)} className="fixed inset-0 z-50 grid place-items-center bg-black/75 p-4 backdrop-blur-sm">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/api/receipts/${photo}`} alt="Bill photo" className="pop max-h-[88vh] max-w-full rounded-3xl shadow-2xl" />
          <button onClick={() => setPhoto(null)} className="glass absolute right-4 top-4 rounded-full px-4 py-2 text-sm">Close</button>
        </div>
      )}
    </main>
  );
}
