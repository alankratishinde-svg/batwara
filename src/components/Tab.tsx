"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { api, CAT_META, colorOf, remember } from "@/lib/client";
import { compute, rupees, type Result } from "@/lib/engine";
import { applyOps, type CommandReply } from "@/lib/ops";
import { CATEGORIES, type Category, type Charge, type Expense, type Person, type Split } from "@/lib/types";
import { Avatar, Logo } from "./ui";
import Assistant, { type Msg } from "./Assistant";

type Source = "manual" | "voice" | "text" | "undo" | "settle";
const uid = () => crypto.randomUUID().slice(0, 8);
const toPaise = (s: string) => Math.round(parseFloat(s.replace(/[₹,\s]/g, "")) * 100);

export default function Tab() {
  const { id } = useParams<{ id: string }>();
  const [doc, setDoc] = useState<Expense | null>(null);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [saving, setSaving] = useState(false);
  const [undo, setUndo] = useState<{ doc: Expense; summary: string }[]>([]);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [flash, setFlash] = useState<Set<string>>(new Set());
  const version = useRef(0);
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  const load = useCallback(() =>
    api<{ doc: Expense; version: number }>(`/api/expenses/${id}`)
      .then((r) => { setDoc(r.doc); version.current = r.version; remember(id); })
      .catch((e) => setError(e.message)), [id]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (toast) { const t = setTimeout(() => setToast(""), 3500); return () => clearTimeout(t); } }, [toast]);

  /** Show the change at once, save it in order, roll back if the server says no. */
  const commit = useCallback((prev: Expense, next: Expense, source: Source, summary: string) => {
    setDoc(next);
    if (source !== "undo") setUndo((u) => [...u.slice(-29), { doc: prev, summary }]);
    setSaving(true);
    const run = () => api<{ version: number }>(`/api/expenses/${id}`, { method: "PUT", body: JSON.stringify({ doc: next, version: version.current, source, summary }) })
      .then((r) => { version.current = r.version; })
      .catch((e: Error & { status?: number }) => {
        setDoc(prev);
        setToast(e.message);
        if (e.status === 409) load();
      })
      .finally(() => setSaving(false));
    queue.current = queue.current.then(run);
    return queue.current;
  }, [id, load]);

  const edit = (summary: string, fn: (d: Expense) => void, source: Source = "manual") => {
    if (!doc) return;
    const next = structuredClone(doc);
    fn(next);
    commit(doc, next, source, summary);
  };

  const result = useMemo(() => (doc ? compute(doc) : null), [doc]);

  async function ask(text: string, source: "voice" | "text") {
    if (!doc) return;
    const history = msgs.slice(-8).map((m) => ({ role: m.role, content: m.text }));
    setMsgs((m) => [...m, { role: "user", text, via: source }]);
    try {
      const r = await api<CommandReply>("/api/command", { method: "POST", body: JSON.stringify({ doc, message: text, history }) });
      if (r.clarify) return setMsgs((m) => [...m, { role: "assistant", text: r.clarify!, kind: "ask" }]);
      if (!r.ops.length) return setMsgs((m) => [...m, { role: "assistant", text: r.reply || "I didn't find anything to change. Try naming the item and the people.", kind: "ask" }]);
      const out = applyOps(doc, r.ops);
      if (out.errors.length) return setMsgs((m) => [...m, { role: "assistant", text: out.errors.join(" "), kind: "ask" }]);
      await commit(doc, out.doc, source, `${source === "voice" ? "🎙️" : "💬"} ${text}`.slice(0, 300));
      setFlash(new Set([...out.doc.items, ...out.doc.extras].filter((x, i) => JSON.stringify(x) !== JSON.stringify([...doc.items, ...doc.extras][i])).map((x) => x.id)));
      setTimeout(() => setFlash(new Set()), 1500);
      setMsgs((m) => [...m, { role: "assistant", text: r.reply || "Done.", changes: out.changes, kind: "done" }]);
    } catch (e) {
      setMsgs((m) => [...m, { role: "assistant", text: (e as Error).message, kind: "error" }]);
    }
  }

  function doUndo() {
    const last = undo.at(-1);
    if (!last || !doc) return;
    setUndo((u) => u.slice(0, -1));
    commit(doc, last.doc, "undo", `Undid: ${last.summary}`.slice(0, 300));
    setMsgs((m) => [...m, { role: "assistant", text: `Undid “${last.summary.replace(/^[🎙️💬]+\s*/u, "")}”`, kind: "done" }]);
  }

  if (error) return <Shell><div className="mt-20 text-center"><p className="display text-3xl font-medium">Hmm.</p><p className="mt-2 text-muted">{error}</p><a href="/" className="mt-6 inline-block rounded-full border border-ink/30 px-4 py-2 font-medium">← Home</a></div></Shell>;
  if (!doc || !result) return <Shell><div className="mt-10 space-y-3">{[0, 1, 2].map((i) => <div key={i} className="h-24 animate-pulse rounded-3xl bg-card/60" />)}</div></Shell>;

  const noPeople = !doc.people.length;

  return (
    <Shell saving={saving}>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 md:grid-cols-[minmax(0,1fr)_400px] md:items-start">
        <div className="min-w-0 space-y-5 pb-56 md:pb-10">
          <BillHeader doc={doc} result={result} edit={edit} />
          {doc.warnings.length > 0 && (
            <div className="glass rounded-3xl p-4 text-sm text-warn">
              <p className="font-medium">Check before you split</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-5">{doc.warnings.map((w) => <li key={w}>{w}</li>)}</ul>
              <button onClick={() => edit("Dismissed scan warnings", (d) => { d.warnings = []; })} className="mt-2 text-xs font-medium underline">Looks right, dismiss</button>
            </div>
          )}
          <People doc={doc} edit={edit} />
          {!noPeople && <Items doc={doc} edit={edit} flash={flash} />}
          {!noPeople && <Charges doc={doc} edit={edit} />}
          {!noPeople && <Extras doc={doc} edit={edit} flash={flash} />}
          <div className="md:hidden"><Results doc={doc} result={result} edit={edit} /></div>
        </div>

        <aside className="md:sticky md:top-4 md:space-y-5">
          <Assistant msgs={msgs} onSend={ask} onUndo={doUndo} canUndo={undo.length > 0} disabled={noPeople} people={doc.people} terms={[...doc.people.map((p) => p.name), ...doc.items.map((i) => i.name)]} />
          <div className="hidden md:block"><Results doc={doc} result={result} edit={edit} /></div>
        </aside>
      </div>
      {toast && <div role="alert" className="glass pop fixed left-1/2 top-4 z-50 -translate-x-1/2 rounded-full px-5 py-3 text-sm shadow-xl">{toast}</div>}
    </Shell>
  );
}

type Edit = (summary: string, fn: (d: Expense) => void) => void;

function Shell({ children, saving }: { children: React.ReactNode; saving?: boolean }) {
  return (
    <main className="mx-auto max-w-6xl px-4 pt-4 md:px-8">
      <header className="mb-5 flex items-center justify-between">
        <Logo />
        <div className="flex items-center gap-3"><span className="text-xs text-muted" aria-live="polite">{saving ? "Saving…" : "Saved"}</span><a href="/history" className="glass rounded-full px-3 py-1.5 text-sm">History</a></div>
      </header>
      {children}
    </main>
  );
}

function Card({ title, hint, children, action }: { title: string; hint?: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <section className="rounded-3xl bg-card p-4 shadow-lift md:p-6">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <div>
          <h2 className="display text-[23px]">{title}</h2>
          {hint && <p className="text-xs text-muted">{hint}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function BillHeader({ doc, result, edit }: { doc: Expense; result: Result; edit: Edit }) {
  const off = doc.printedTotal != null && Math.abs(doc.printedTotal - result.billTotal) > 100;
  return (
    <section className="relative overflow-hidden rounded-[28px] shadow-lift">
      <div className="sun pointer-events-none absolute -right-16 -top-24 h-72 w-72 blur-[4px]" />
      <div className="glass relative rounded-[28px] p-4 md:p-6">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <select aria-label="Category" value={doc.category} onChange={(e) => edit(`Category → ${e.target.value}`, (d) => { d.category = e.target.value as Category; })}
            className="label mb-3 rounded-full border border-white/25 bg-transparent px-3 py-1">
            {CATEGORIES.map((c) => <option key={c} value={c} className="text-ink">{CAT_META[c].icon} {CAT_META[c].label}</option>)}
          </select>
          <Inline value={doc.title} label="Title" className="display block w-full min-w-0 bg-transparent text-[26px] md:text-[36px]"
            onSave={(v) => v && edit(`Renamed to ${v}`, (d) => { d.title = v.slice(0, 80); })} />
          {doc.receipt && <a href={`/api/receipts/${doc.receipt}`} target="_blank" rel="noopener" className="label mt-2 inline-block rounded-full border border-white/25 px-2.5 py-0.5 text-[10px] hover:bg-white/10">View bill photo ↗</a>}
          <p className="mt-2 text-xs text-ink/60">
            {[doc.date, doc.source === "sample" ? "Sample bill" : doc.source === "scan" ? "Scanned" : "Entered by hand", doc.readBy && `read by ${doc.readBy}`].filter(Boolean).join(" · ")}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p className="label text-ink/60">Total</p>
          <p className="num text-[28px] md:text-[40px]">{rupees(result.grandTotal)}</p>
          {result.extrasTotal > 0 && <p className="num text-[11px] leading-tight text-ink/60">bill {rupees(result.billTotal)}<br className="md:hidden" /> + extras {rupees(result.extrasTotal)}</p>}
        </div>
      </div>
      {off && <p className="mt-3 rounded-2xl bg-night/50 px-3 py-2 text-xs text-warn">Bill says {rupees(doc.printedTotal!)} but lines add to {rupees(result.billTotal)}.</p>}
      </div>
    </section>
  );
}

function People({ doc, edit }: { doc: Expense; edit: Edit }) {
  const [name, setName] = useState("");
  const add = () => {
    const n = name.trim().slice(0, 40);
    if (!n || doc.people.some((p) => p.name.toLowerCase() === n.toLowerCase()) || doc.people.length >= 20) return setName("");
    edit(`Added ${n}`, (d) => {
      const used = new Set(d.people.map((p) => p.color));
      d.people.push({ id: uid(), name: n, color: [...Array(20).keys()].find((c) => !used.has(c)) ?? 0 });
      if (!d.payer) d.payer = d.people[0].id;
    });
    setName("");
  };
  const empty = !doc.people.length;
  return (
    <Card title={empty ? "Who was there?" : "People"} hint={empty ? "Add everyone, including you. Then tell me who had what." : "Tap a face to mark who paid the bill."}>
      <div className="flex flex-wrap items-center gap-2">
        {doc.people.map((p) => (
          <div key={p.id} className="pop group flex items-center gap-1.5 rounded-full border border-ink/25 py-1 pl-1 pr-2.5" style={doc.payer === p.id ? { borderColor: colorOf(p.color), background: colorOf(p.color) + "14" } : undefined}>
            <button onClick={() => edit(`Bill paid by ${p.name}`, (d) => { d.payer = p.id; })} aria-label={`${p.name} paid the bill`} className="flex items-center gap-1.5">
              <Avatar p={p} size={26} />
              <span className="text-sm font-medium">{p.name}</span>
              {doc.payer === p.id && <span className="label sunfill rounded-full px-2 text-[10px]">paid</span>}
            </button>
            <button aria-label={`Remove ${p.name}`} className="ml-0.5 text-muted opacity-60 hover:text-bad hover:opacity-100"
              onClick={() => {
                const uses = JSON.stringify([doc.items, doc.extras]).includes(`"${p.id}"`) || doc.extras.some((x) => x.payer === p.id);
                if (uses) return alert(`${p.name} is on some items or paid for something. Change those first.`);
                edit(`Removed ${p.name}`, (d) => { d.people = d.people.filter((x) => x.id !== p.id); if (d.payer === p.id) d.payer = d.people[0]?.id ?? null; });
              }}>×</button>
          </div>
        ))}
        <form onSubmit={(e) => { e.preventDefault(); add(); }} className="flex items-center gap-2">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder={empty ? "Type a name, press Enter" : "+ Add person"} aria-label="Add person"
            className={`rounded-full border border-dashed border-ink/30 bg-transparent px-4 py-2 text-sm outline-none focus:border-accent ${empty ? "w-60" : "w-36"}`} autoFocus={empty} />
          {name && <button className="sunfill rounded-full px-4 py-2 text-sm">Add</button>}
        </form>
      </div>
      {empty && (
        <div className="mt-3 flex flex-wrap gap-2 text-xs text-muted">
          Quick: {["Aditi", "Bilal", "Chirag"].map((n) => <button key={n} onClick={() => setName(n)} className="rounded-full border border-ink/20 px-3 py-1 hover:border-ink hover:text-ink">{n}</button>)}
        </div>
      )}
    </Card>
  );
}

const describe = (s: Split | null, people: Person[]) => {
  const nm = (id: string) => people.find((p) => p.id === id)?.name ?? "?";
  if (!s) return "Everyone · default";
  if (s.kind === "equal") return s.people.length === people.length ? "Everyone" : s.people.map(nm).join(", ");
  if (s.kind === "shares") return Object.entries(s.shares).map(([id, w]) => `${nm(id)} ${w}${s.percent ? "%" : "×"}`).join(" · ");
  return Object.entries(s.paise).map(([id, p]) => `${nm(id)} ${rupees(p)}`).join(" · ");
};
const inSplit = (s: Split | null, id: string) => !s || (s.kind === "equal" ? s.people.includes(id) : s.kind === "shares" ? id in s.shares : id in s.paise);

function Items({ doc, edit, flash }: { doc: Expense; edit: Edit; flash: Set<string> }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <Card title="On the bill" hint="Tap faces to say who shared each item."
      action={<button onClick={() => { const id = uid(); edit("Added an item", (d) => { d.items.push({ id, name: "New item", qty: 1, paise: 0, split: null }); }); setOpen(id); }} className="text-sm font-medium text-accent">+ Item</button>}>
      {!doc.items.length && <p className="py-6 text-center text-sm text-muted">No items yet. Add one, or just tell the assistant: “add 300 for the cab, A and C only”.</p>}
      <ul className="divide-y divide-dashed divide-line">
        {doc.items.map((it) => (
          <li key={it.id} className={`py-3 ${flash.has(it.id) ? "flash rounded-xl" : ""} ${it.unsure ? "-mx-2 rounded-xl bg-warn/5 px-2" : ""}`}>
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <Inline value={it.name} label="Item name" className="w-full bg-transparent font-medium" onSave={(v) => v && v !== it.name && edit(`Renamed item to ${v}`, (d) => { d.items.find((x) => x.id === it.id)!.name = v.slice(0, 80); })} />
                <p className="text-xs text-muted">{it.qty > 1 && `×${it.qty} · `}{describe(it.split, doc.people)}{it.unsure && <span className="ml-1 font-medium text-warn">· check this line</span>}</p>
              </div>
              <Money value={it.paise} label={`${it.name} price`} onSave={(p) => edit(`${it.name} price → ${rupees(p)}`, (d) => { const x = d.items.find((x) => x.id === it.id)!; x.paise = p; x.unsure = false; })} />
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {doc.people.map((p) => {
                const on = inSplit(it.split, p.id);
                return (
                  <button key={p.id} aria-pressed={on} aria-label={`${p.name} had ${it.name}`}
                    onClick={() => edit(`${it.name}: ${on ? "removed" : "added"} ${p.name}`, (d) => {
                      const x = d.items.find((x) => x.id === it.id)!;
                      const cur = doc.people.filter((q) => inSplit(it.split, q.id)).map((q) => q.id);
                      const ids = on ? cur.filter((i) => i !== p.id) : [...cur, p.id];
                      x.split = ids.length ? { kind: "equal", people: doc.people.map((q) => q.id).filter((i) => ids.includes(i)) } : x.split;
                    })}
                    className={`flex items-center gap-1 rounded-full border py-0.5 pl-0.5 pr-2.5 text-xs transition ${on ? "border-ink/20 bg-paper/60" : "border-transparent opacity-45 hover:opacity-80"}`}>
                    <Avatar p={p} size={22} dim={!on} /> {p.name}
                  </button>
                );
              })}
              <button onClick={() => setOpen(open === it.id ? null : it.id)} className="ml-auto text-xs text-muted hover:text-ink">{open === it.id ? "close" : "more"}</button>
            </div>
            {open === it.id && (
              <div className="pop mt-3 rounded-3xl bg-white/5 p-3">
                <SplitEditor total={it.paise} split={it.split} people={doc.people} onSave={(s) => edit(`${it.name}: ${describe(s, doc.people)}`, (d) => { d.items.find((x) => x.id === it.id)!.split = s; })} />
                <div className="mt-3 flex items-center justify-between text-xs">
                  <label className="flex items-center gap-2">Qty <input type="number" min={1} defaultValue={it.qty} className="w-14 rounded-lg border border-line bg-card px-2 py-1"
                    onBlur={(e) => { const q = Math.max(1, Math.round(+e.target.value || 1)); if (q !== it.qty) edit(`${it.name} qty → ${q}`, (d) => { d.items.find((x) => x.id === it.id)!.qty = q; }); }} /></label>
                  <button onClick={() => edit(`Removed ${it.name}`, (d) => { d.items = d.items.filter((x) => x.id !== it.id); })} className="font-medium text-bad">Delete item</button>
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}

function SplitEditor({ total, split, people, onSave }: { total: number; split: Split | null; people: Person[]; onSave: (s: Split) => void }) {
  const initial = !split || split.kind === "equal" ? "equal" : split.kind === "amount" ? "amount" : split.percent ? "percent" : "qty";
  const [mode, setMode] = useState<"equal" | "qty" | "percent" | "amount">(initial);
  const [vals, setVals] = useState<Record<string, string>>(() => {
    const v: Record<string, string> = {};
    for (const p of people) {
      if (split?.kind === "shares") v[p.id] = split.shares[p.id] ? String(split.shares[p.id]) : "";
      else if (split?.kind === "amount") v[p.id] = split.paise[p.id] ? String(split.paise[p.id] / 100) : "";
      else v[p.id] = "";
    }
    return v;
  });
  const nums: Record<string, number> = Object.fromEntries(Object.entries(vals).map(([k, v]) => [k, parseFloat(v) || 0] as const).filter(([, v]) => v > 0));
  const sum = Object.values(nums).reduce((a, b) => a + b, 0);
  const err = mode === "percent" && Math.abs(sum - 100) > 0.001 ? `Adds to ${+sum.toFixed(2)}% — needs 100%` : mode === "amount" && Math.round(sum * 100) !== total ? `Adds to ${rupees(Math.round(sum * 100))} — needs ${rupees(total)}` : !Object.keys(nums).length && mode !== "equal" ? "Enter at least one" : "";
  const save = () => {
    if (mode === "equal") return onSave({ kind: "equal", people: people.map((p) => p.id) });
    if (err) return;
    if (mode === "amount") onSave({ kind: "amount", paise: Object.fromEntries(Object.entries(nums).map(([k, v]) => [k, Math.round(v * 100)])) });
    else onSave({ kind: "shares", shares: nums, percent: mode === "percent" || undefined });
  };
  return (
    <div>
      <div className="flex gap-1 rounded-full bg-card p-1 text-xs" role="tablist">
        {([["equal", "Everyone equally"], ["qty", "By quantity"], ["percent", "%"], ["amount", "₹ exact"]] as const).map(([m, l]) => (
          <button key={m} role="tab" aria-selected={mode === m} onClick={() => setMode(m)} className={`flex-1 rounded-full px-2 py-1.5 ${mode === m ? "sunfill" : "text-muted"}`}>{l}</button>
        ))}
      </div>
      {mode !== "equal" && (
        <div className="mt-2 grid grid-cols-2 gap-2">
          {people.map((p) => (
            <label key={p.id} className="flex items-center gap-2 rounded-xl bg-card px-2 py-1.5 text-sm">
              <Avatar p={p} size={20} /> <span className="flex-1 truncate">{p.name}</span>
              <input inputMode="decimal" value={vals[p.id]} onChange={(e) => setVals({ ...vals, [p.id]: e.target.value })} placeholder="0" className="num w-16 bg-transparent text-right outline-none" aria-label={`${p.name} ${mode}`} />
            </label>
          ))}
        </div>
      )}
      <div className="mt-2 flex items-center justify-between">
        <span className="text-xs text-bad">{err}</span>
        <button onClick={save} disabled={!!err} className="sunfill rounded-full px-4 py-1.5 text-xs disabled:opacity-40">Apply</button>
      </div>
    </div>
  );
}

function Charges({ doc, edit }: { doc: Expense; edit: Edit }) {
  const add = (kind: Charge["kind"], label: string) => edit(`Added ${label}`, (d) => { d.charges.push({ id: uid(), kind, label, paise: 0, method: kind === "tip" ? "equal" : "proportional" }); });
  return (
    <Card title="Taxes, charges & discounts" hint="Shared in proportion to what each person had, unless you say equally."
      action={<select aria-label="Add a charge" value="" onChange={(e) => { const [k, l] = e.target.value.split("|"); if (k) add(k as Charge["kind"], l); }} className="bg-transparent text-sm font-medium text-accent">
        <option value="">+ Add</option><option value="tax|GST">GST</option><option value="service|Service charge">Service charge</option><option value="discount|Discount">Discount</option><option value="delivery|Delivery">Delivery</option><option value="tip|Tip on bill">Tip on bill</option>
      </select>}>
      {!doc.charges.length ? <p className="text-sm text-muted">None on this bill.</p> : (
        <ul className="space-y-2">
          {doc.charges.map((c) => (
            <li key={c.id} className="flex items-center gap-2 text-sm">
              <Inline value={c.label} label="Charge name" className="min-w-0 flex-1 bg-transparent" onSave={(v) => v && edit(`Renamed charge to ${v}`, (d) => { d.charges.find((x) => x.id === c.id)!.label = v.slice(0, 60); })} />
              <button onClick={() => edit(`${c.label}: split ${c.method === "equal" ? "by consumption" : "equally"}`, (d) => { const x = d.charges.find((x) => x.id === c.id)!; x.method = x.method === "equal" ? "proportional" : "equal"; })}
                className="rounded-full border border-ink/20 px-2.5 py-0.5 text-xs text-muted hover:text-ink">{c.method === "equal" ? "equally" : "by consumption"}</button>
              <Money value={c.paise} allowNegative={c.kind === "discount"} label={`${c.label} amount`} onSave={(p) => edit(`${c.label} → ${rupees(p)}`, (d) => { d.charges.find((x) => x.id === c.id)!.paise = c.kind === "discount" ? -Math.abs(p) : p; })} />
              <button aria-label={`Remove ${c.label}`} onClick={() => edit(`Removed ${c.label}`, (d) => { d.charges = d.charges.filter((x) => x.id !== c.id); })} className="text-muted hover:text-bad">×</button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function Extras({ doc, edit, flash }: { doc: Expense; edit: Edit; flash: Set<string> }) {
  return (
    <Card title="Extras" hint="Cab, tip, parking — anything outside the bill. Each can have its own payer."
      action={<button onClick={() => edit("Added an extra", (d) => { d.extras.push({ id: uid(), title: "Cab", category: "travel", paise: 10000, payer: null, split: null }); })} className="text-sm font-medium text-accent">+ Extra</button>}>
      {!doc.extras.length ? <p className="text-sm text-muted">Try saying “add 250 for the cab, only A and C”.</p> : (
        <ul className="divide-y divide-dashed divide-line">
          {doc.extras.map((x) => (
            <li key={x.id} className={`py-3 ${flash.has(x.id) ? "flash rounded-xl" : ""}`}>
              <div className="flex items-center gap-2">
                <span aria-hidden>{CAT_META[x.category].icon}</span>
                <Inline value={x.title} label="Extra name" className="min-w-0 flex-1 bg-transparent font-medium" onSave={(v) => v && edit(`Renamed ${x.title} to ${v}`, (d) => { d.extras.find((y) => y.id === x.id)!.title = v.slice(0, 60); })} />
                <Money value={x.paise} label={`${x.title} amount`} onSave={(p) => p > 0 && edit(`${x.title} → ${rupees(p)}`, (d) => { d.extras.find((y) => y.id === x.id)!.paise = p; })} />
                <button aria-label={`Remove ${x.title}`} onClick={() => edit(`Removed ${x.title}`, (d) => { d.extras = d.extras.filter((y) => y.id !== x.id); })} className="text-muted hover:text-bad">×</button>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
                {doc.people.map((p) => {
                  const on = inSplit(x.split, p.id);
                  return (
                    <button key={p.id} aria-pressed={on} aria-label={`${p.name} shares ${x.title}`}
                      onClick={() => edit(`${x.title}: ${on ? "removed" : "added"} ${p.name}`, (d) => {
                        const y = d.extras.find((y) => y.id === x.id)!;
                        const cur = doc.people.filter((q) => inSplit(x.split, q.id)).map((q) => q.id);
                        const ids = on ? cur.filter((i) => i !== p.id) : [...cur, p.id];
                        if (ids.length) y.split = { kind: "equal", people: doc.people.map((q) => q.id).filter((i) => ids.includes(i)) };
                      })}
                      className={`flex items-center gap-1 rounded-full border py-0.5 pl-0.5 pr-2.5 ${on ? "border-ink/20 bg-paper/60" : "border-transparent opacity-45"}`}><Avatar p={p} size={20} dim={!on} />{p.name}</button>
                  );
                })}
                <label className="ml-auto flex items-center gap-1 text-muted">paid by
                  <select value={x.payer ?? ""} onChange={(e) => edit(`${x.title} paid by ${doc.people.find((p) => p.id === e.target.value)?.name ?? "bill payer"}`, (d) => { d.extras.find((y) => y.id === x.id)!.payer = e.target.value || null; })} className="rounded bg-paper px-1 py-0.5 text-ink">
                    <option value="">same as bill</option>{doc.people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </label>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function Results({ doc, result, edit }: { doc: Expense; result: Result; edit: Edit }) {
  const [open, setOpen] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const person = (id: string) => doc.people.find((p) => p.id === id)!;
  if (!doc.people.length) return null;

  const summary = () => [
    `${doc.title} — ${rupees(result.grandTotal)}`,
    ...result.people.map((r) => `${person(r.id).name}: ${rupees(r.owed)}`),
    "",
    ...(result.transfers.length ? result.transfers.map((t) => `${person(t.from).name} → ${person(t.to).name}: ${rupees(t.paise)}`) : ["All settled ✅"]),
    "",
    `Every share explained: ${location.href}`,
  ].join("\n");
  const share = async () => {
    const text = summary();
    if (navigator.share) { try { await navigator.share({ text }); return; } catch {} }
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="space-y-4">
      <Card title="Who owes what" hint="Tap a person to see exactly why.">
        {result.issues.length > 0 && (
          <ul className="mb-3 space-y-1 rounded-2xl bg-bad/10 p-3 text-xs text-bad">{result.issues.map((i) => <li key={i}>• {i}</li>)}</ul>
        )}
        <ul className="space-y-2">
          {result.people.map((r) => {
            const p = person(r.id);
            return (
              <li key={r.id} className="overflow-hidden rounded-3xl bg-paper/50">
                <button onClick={() => setOpen(open === r.id ? null : r.id)} aria-expanded={open === r.id} className="flex w-full items-center gap-3 p-3 text-left">
                  <Avatar p={p} size={34} />
                  <div className="flex-1">
                    <p className="font-medium">{p.name}</p>
                    <p className="text-xs text-muted">{r.paid ? `paid ${rupees(r.paid)} · ` : ""}{r.net > 0 ? <span className="text-good">gets back {rupees(r.net)}</span> : r.net < 0 ? <span>owes {rupees(-r.net)}</span> : "even"}</p>
                  </div>
                  <p className="num text-lg font-medium">{rupees(r.owed)}</p>
                </button>
                {open === r.id && (
                  <div className="pop border-t border-ink/10 px-4 py-3 text-sm">
                    {r.lines.map((l, i) => (
                      <div key={i} className="flex justify-between gap-3 py-0.5">
                        <span className={l.kind === "rounding" ? "text-muted" : ""}>{l.label} <span className="text-xs text-muted">— {l.note}</span></span>
                        <span className="num">{rupees(l.paise)}</span>
                      </div>
                    ))}
                    <div className="mt-1 flex justify-between border-t border-line pt-1 font-medium"><span>{p.name}&rsquo;s share</span><span className="num">{rupees(r.owed)}</span></div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        <p className="mt-3 text-center text-xs text-muted">
          Shares add up to <span className="num font-medium text-ink">{rupees(result.people.reduce((s, r) => s + r.owed, 0))}</span> of <span className="num">{rupees(result.grandTotal)}</span> {result.people.reduce((s, r) => s + r.owed, 0) === result.grandTotal ? "✓" : ""}
        </p>
      </Card>

      <Card title="Settle up" hint={result.transfers.length ? `${result.transfers.length} payment${result.transfers.length > 1 ? "s clear" : " clears"} everything. Nothing is paid automatically.` : undefined}
        action={<button onClick={share} className="text-sm font-medium text-accent">{copied ? "Copied!" : "Share"}</button>}>
        {!result.transfers.length ? <p className="py-2 text-center font-medium text-good">{result.issues.length ? "Fix the items above first." : "Everyone's square. 🎉"}</p> : (
          <ul className="space-y-2">
            {result.transfers.map((t) => (
              <li key={t.from + t.to} className="flex items-center gap-2 rounded-3xl bg-accent-soft/50 p-3">
                <Avatar p={person(t.from)} size={28} />
                <span className="text-sm"><b>{person(t.from).name}</b> pays <b>{person(t.to).name}</b></span>
                <span className="num ml-auto font-medium">{rupees(t.paise)}</span>
                <button disabled={result.issues.length > 0}
                  onClick={() => edit(`${person(t.from).name} paid ${person(t.to).name} ${rupees(t.paise)}`, (d) => { d.settled.push({ ...t, at: new Date().toISOString() }); })}
                  className="sunfill rounded-full px-3 py-1 text-xs disabled:opacity-40">Mark paid</button>
              </li>
            ))}
          </ul>
        )}
        {doc.settled.length > 0 && <p className="mt-2 text-xs text-muted">Recorded: {doc.settled.map((s) => `${person(s.from)?.name} → ${person(s.to)?.name} ${rupees(s.paise)}`).join(", ")}</p>}
      </Card>
    </div>
  );
}

function Inline({ value, onSave, className, label }: { value: string; onSave: (v: string) => void; className?: string; label: string }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return <input aria-label={label} value={v} onChange={(e) => setV(e.target.value)} onBlur={() => v.trim() !== value && onSave(v.trim())} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} className={`rounded outline-none focus:bg-paper/40 ${className}`} />;
}

function Money({ value, onSave, label, allowNegative }: { value: number; onSave: (p: number) => void; label: string; allowNegative?: boolean }) {
  const fmt = (p: number) => (p / 100).toFixed(p % 100 ? 2 : 0);
  const [v, setV] = useState(fmt(value));
  useEffect(() => setV(fmt(value)), [value]);
  return (
    <label className="num flex shrink-0 items-center rounded-lg px-1 font-medium focus-within:bg-paper">
      ₹<input aria-label={label} inputMode="decimal" value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
        onBlur={() => { const p = toPaise(v); if (!Number.isFinite(p) || (!allowNegative && p < 0) || Math.abs(p) > 1e9) return setV(fmt(value)); if (p !== value) onSave(p); }}
        className="w-20 bg-transparent text-right outline-none" />
    </label>
  );
}
