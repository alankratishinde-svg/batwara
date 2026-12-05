import { describe, expect, it } from "vitest";
import { compute, settle } from "./engine";
import type { Expense } from "./types";

const people = ["A", "B", "C"].map((n, i) => ({ id: n, name: n, color: i }));
const base = (over: Partial<Expense> = {}): Expense => ({
  id: "x", title: "t", merchant: "", date: "", category: "food", currency: "INR",
  people, items: [], charges: [], extras: [], printedTotal: null, payer: "A",
  source: "manual", readBy: "", warnings: [], settled: [], receipt: null, ...over,
});
const owed = (e: Expense) => Object.fromEntries(compute(e).people.map((p) => [p.id, p.owed]));
const sum = (e: Expense) => compute(e).people.reduce((s, p) => s + p.owed, 0);
const all = { kind: "equal" as const, people: ["A", "B", "C"] };

describe("engine", () => {
  it("brief example: pizza/paneer/drinks/tip → 483.33 / 483.33 / 333.34", () => {
    const e = base({
      items: [
        { id: "1", name: "Pizza", qty: 1, paise: 60000, split: all },
        { id: "2", name: "Paneer Tikka", qty: 1, paise: 30000, split: { kind: "equal", people: ["A", "B"] } },
        { id: "3", name: "Drinks", qty: 1, paise: 30000, split: all },
      ],
      extras: [{ id: "t", title: "Tip", category: "food", paise: 10000, payer: null, split: all }],
    });
    expect(owed(e)).toEqual({ A: 48333, B: 48333, C: 33334 });
    expect(sum(e)).toBe(130000);
    const c = compute(e).people.find((p) => p.id === "C")!;
    expect(c.lines.map((l) => l.label)).toEqual(["Pizza", "Drinks", "Tip", "Rounding"]);
    expect(c.lines.reduce((s, l) => s + l.paise, 0)).toBe(33334);
  });

  it("one person takes whole item; unassigned item means everyone", () => {
    const e = base({ items: [
      { id: "1", name: "Steak", qty: 1, paise: 99900, split: { kind: "equal", people: ["B"] } },
      { id: "2", name: "Water", qty: 1, paise: 3000, split: null },
    ] });
    expect(owed(e)).toEqual({ A: 1000, B: 100900, C: 1000 });
  });

  it("quantity split: A had 2 coffees, B had 1", () => {
    const e = base({ items: [{ id: "1", name: "Coffee", qty: 3, paise: 45000, split: { kind: "shares", shares: { A: 2, B: 1 } } }] });
    expect(owed(e)).toEqual({ A: 30000, B: 15000, C: 0 });
  });

  it("percent and amount splits, with mismatch flagged", () => {
    const pct = base({ items: [{ id: "1", name: "Cake", qty: 1, paise: 10000, split: { kind: "shares", percent: true, shares: { A: 50, B: 30, C: 20 } } }] });
    expect(owed(pct)).toEqual({ A: 5000, B: 3000, C: 2000 });
    const bad = base({ items: [{ id: "1", name: "Cake", qty: 1, paise: 10000, split: { kind: "amount", paise: { A: 5000, B: 4000 } } }] });
    expect(compute(bad).issues[0]).toMatch(/add up to ₹90/);
    expect(sum(bad)).toBe(10000); // still reconciles
  });

  it("GST + discount follow consumption; totals reconcile to the paisa", () => {
    const e = base({
      items: [
        { id: "1", name: "Thali", qty: 1, paise: 33300, split: { kind: "equal", people: ["A"] } },
        { id: "2", name: "Naan", qty: 1, paise: 10100, split: all },
      ],
      charges: [
        { id: "g1", kind: "tax", label: "CGST 2.5%", paise: 1085, method: "proportional" },
        { id: "g2", kind: "tax", label: "SGST 2.5%", paise: 1085, method: "proportional" },
        { id: "d", kind: "discount", label: "Discount", paise: -4340, method: "proportional" },
      ],
    });
    const r = compute(e);
    expect(r.billTotal).toBe(41230);
    expect(sum(e)).toBe(41230);
    for (const p of r.people) expect(p.lines.reduce((s, l) => s + l.paise, 0)).toBe(p.owed);
  });

  it("zero-value and refund items", () => {
    const e = base({ items: [
      { id: "1", name: "Free papad", qty: 1, paise: 0, split: all },
      { id: "2", name: "Shirt", qty: 1, paise: 100000, split: { kind: "equal", people: ["A"] } },
      { id: "3", name: "Shirt return", qty: 1, paise: -100000, split: { kind: "equal", people: ["A"] } },
      { id: "4", name: "Socks", qty: 1, paise: 1000, split: all },
    ] });
    expect(owed(e)).toEqual({ A: 334, B: 333, C: 333 }); // exact tie: first person takes the paisa
  });

  it("removed person on an item is flagged, not silently dropped", () => {
    const e = base({ items: [{ id: "1", name: "Fries", qty: 1, paise: 3000, split: { kind: "equal", people: ["Z"] } }] });
    expect(compute(e).issues[0]).toMatch(/Nobody left/);
    expect(sum(e)).toBe(3000);
  });

  it("multiple payers: A pays dinner, B pays cab, C pays groceries → minimal transfers", () => {
    const e = base({
      items: [{ id: "1", name: "Dinner", qty: 1, paise: 90000, split: all }],
      extras: [
        { id: "c", title: "Cab", category: "travel", paise: 30000, payer: "B", split: all },
        { id: "g", title: "Groceries", category: "grocery", paise: 60000, payer: "C", split: all },
      ],
    });
    const r = compute(e);
    expect(r.people.map((p) => p.net)).toEqual([30000, -30000, 0]);
    expect(r.transfers).toEqual([{ from: "B", to: "A", paise: 30000 }]);
  });

  it("settle-up reduces after a recorded payment and flags unknown payer", () => {
    const e = base({ items: [{ id: "1", name: "Dinner", qty: 1, paise: 30000, split: all }], settled: [{ from: "B", to: "A", paise: 10000, at: "" }] });
    expect(compute(e).transfers).toEqual([{ from: "C", to: "A", paise: 10000 }]);
    expect(compute(base({ payer: null, items: [{ id: "1", name: "x", qty: 1, paise: 100, split: null }] })).issues).toContain("Who paid the bill?");
  });

  it("settle uses at most n-1 transfers", () => {
    const t = settle(new Map([["A", 500], ["B", 300], ["C", -200], ["D", -600]]));
    expect(t.length).toBeLessThanOrEqual(3);
    expect(t.reduce((s, x) => s + x.paise, 0)).toBe(800);
  });
});
