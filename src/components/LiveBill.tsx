"use client";
// The hero's working fragment: the sample dinner bill, split live by the real engine.
// Phrases apply the same operations the assistant produces, without calling the AI.
import { useMemo, useState } from "react";
import { compute, rupees } from "@/lib/engine";
import { applyOps, type Op } from "@/lib/ops";
import type { Expense } from "@/lib/types";
import { Avatar } from "./ui";

export const SAMPLE: Expense = {
  id: "sample", title: "The Tandoor House", merchant: "The Tandoor House", date: "2026-12-05", category: "food", currency: "INR",
  people: [{ id: "a", name: "Aditi", color: 0 }, { id: "b", name: "Bilal", color: 1 }, { id: "c", name: "Chirag", color: 2 }],
  items: [
    { id: "i1", name: "Margherita Pizza", qty: 1, paise: 60000, split: null },
    { id: "i2", name: "Paneer Tikka", qty: 1, paise: 30000, split: null },
    { id: "i3", name: "Fresh Lime Soda", qty: 3, paise: 30000, split: null },
  ],
  charges: [
    { id: "g1", kind: "tax", label: "CGST 2.5%", paise: 3000, method: "proportional" },
    { id: "g2", kind: "tax", label: "SGST 2.5%", paise: 3000, method: "proportional" },
  ],
  extras: [], printedTotal: 126000, payer: "a", source: "sample", readBy: "", warnings: [], settled: [], receipt: null,
};

export const PHRASES: { say: string; ops: Op[] }[] = [
  { say: "Chirag didn’t have the paneer", ops: [{ op: "set_split", item_id: "i2", split: { kind: "equal", people: ["a", "b"] } }] },
  { say: "Bilal had two sodas, Aditi one", ops: [{ op: "set_split", item_id: "i3", split: { kind: "shares", shares: { b: 2, a: 1 } } }] },
  { say: "Add ₹100 tip", ops: [{ op: "add_extra", title: "Tip", category: "food", rupees: 100, payer: null, split: null }] },
  { say: "Cab ₹300, Aditi and Chirag, Chirag paid", ops: [{ op: "add_extra", title: "Cab", category: "travel", rupees: 300, payer: "c", split: { kind: "equal", people: ["a", "c"] } }] },
];

export const withPhrases = (used: number[]) => used.reduce((d, i) => applyOps(d, PHRASES[i].ops).doc, SAMPLE);

export default function LiveBill() {
  const [used, setUsed] = useState<number[]>([]);
  const [manual, setManual] = useState<Record<string, string[]>>({});
  const doc = useMemo(() => {
    const d = structuredClone(withPhrases(used));
    for (const [id, people] of Object.entries(manual)) {
      const it = d.items.find((x) => x.id === id);
      if (it && people.length) it.split = { kind: "equal", people };
    }
    return d;
  }, [used, manual]);
  const r = useMemo(() => compute(doc), [doc]);
  const has = (split: Expense["items"][number]["split"], id: string) => !split || (split.kind === "equal" ? split.people.includes(id) : split.kind === "shares" ? id in split.shares : id in split.paise);

  const toggle = (itemId: string, pid: string) => {
    const it = doc.items.find((x) => x.id === itemId)!;
    const cur = doc.people.filter((p) => has(it.split, p.id)).map((p) => p.id);
    const next = cur.includes(pid) ? cur.filter((x) => x !== pid) : [...cur, pid];
    if (next.length) setManual((m) => ({ ...m, [itemId]: doc.people.map((p) => p.id).filter((x) => next.includes(x)) }));
  };

  return (
    <div data-ui className="w-full rounded-[20px] bg-surface p-3 md:p-4" aria-label="Try it: the sample dinner bill">
      <div className="grid gap-3 md:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
        <div className="rounded-[14px] bg-sheet p-4 text-sheet-ink">
          <div className="flex items-baseline justify-between">
            <p className="text-[15px] font-medium">The Tandoor House</p>
            <p className="text-[13px] text-[#6b6266]">Table 7 · 5 Dec</p>
          </div>
          <ul className="mt-3 space-y-3">
            {doc.items.map((it) => (
              <li key={it.id}>
                <div className="flex justify-between text-[15px]"><span>{it.name}{it.qty > 1 ? ` ×${it.qty}` : ""}</span><span className="num">{rupees(it.paise)}</span></div>
                <div className="mt-1.5 flex gap-1.5">
                  {doc.people.map((p) => {
                    const on = has(it.split, p.id);
                    const w = it.split?.kind === "shares" ? it.split.shares[p.id] : undefined;
                    return (
                      <button key={p.id} onClick={() => toggle(it.id, p.id)} aria-pressed={on} aria-label={`${p.name} had ${it.name}`}
                        className={`press flex items-center gap-1 rounded-full py-0.5 pl-0.5 pr-2 text-[13px] ${on ? "bg-[#e4ddd2]" : "opacity-40"}`}>
                        <Avatar p={p} size={20} dim={!on} />{p.name}{w && w > 1 ? ` ×${w}` : ""}
                      </button>
                    );
                  })}
                </div>
              </li>
            ))}
            {doc.charges.map((c) => <li key={c.id} className="flex justify-between text-[13px] text-[#6b6266]"><span>{c.label}</span><span className="num">{rupees(c.paise)}</span></li>)}
            {doc.extras.map((x) => <li key={x.id} className="pop flex justify-between text-[15px]"><span>{x.title} <span className="text-[13px] text-[#6b6266]">added</span></span><span className="num">{rupees(x.paise)}</span></li>)}
          </ul>
          <div className="mt-3 flex justify-between border-t-2 border-dotted border-[#cfc9c4] pt-2 text-[15px] font-medium"><span>Total</span><span className="num">{rupees(r.grandTotal)}</span></div>
        </div>

        <div className="flex flex-col gap-3">
          <div>
            <p className="text-[17px] leading-snug text-ink">Split the bill, not the friendship. Snap any bill, say who had what, and every share is worked out to the paisa.</p>
            <p className="mt-3 text-[13px] text-muted">Try it. Tap a phrase:</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {PHRASES.map((ph, i) => {
                const on = used.includes(i);
                return (
                  <button key={ph.say} onClick={() => setUsed((u) => (u.includes(i) ? u.filter((x) => x !== i) : [...u, i]))} aria-pressed={on}
                    className={`press rounded-full px-3 py-1.5 text-left text-[14px] ${on ? "bg-accent text-accent-ink" : "bg-raise text-ink hover:bg-[#263132]"}`}>
                    “{ph.say}”
                  </button>
                );
              })}
            </div>
          </div>
          <ul className="space-y-1.5" aria-live="polite">
            {r.people.map((p) => {
              const person = doc.people.find((x) => x.id === p.id)!;
              return (
                <li key={p.id} className="flex items-center gap-3 rounded-[12px] bg-raise px-3 py-2.5">
                  <Avatar p={person} size={28} />
                  <div className="min-w-0 flex-1">
                    <p className="text-[15px]">{person.name}</p>
                    <p className="text-[13px] text-muted">{p.net > 0 ? `gets back ${rupees(p.net)}` : p.net < 0 ? `pays ${rupees(-p.net)}` : "even"}</p>
                  </div>
                  <p className="figure text-[22px]">{rupees(p.owed)}</p>
                </li>
              );
            })}
          </ul>
          <div className="flex items-center justify-between text-[13px] text-muted">
            <span>Shares add up to <span className="num text-ink">{rupees(r.people.reduce((s, p) => s + p.owed, 0))}</span> exactly</span>
            {(used.length > 0 || Object.keys(manual).length > 0) && <button onClick={() => { setUsed([]); setManual({}); }} className="press text-ink underline underline-offset-4">Reset</button>}
          </div>
        </div>
      </div>
    </div>
  );
}
