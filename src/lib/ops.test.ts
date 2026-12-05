import { describe, expect, it } from "vitest";
import { applyOps } from "./ops";
import { compute } from "./engine";
import type { Expense } from "./types";

const doc = (): Expense => ({
  id: "x", title: "Dinner", merchant: "", date: "", category: "food", currency: "INR",
  people: ["A", "B", "C"].map((n, i) => ({ id: "p" + n, name: n, color: i })),
  items: [
    { id: "i1", name: "Pizza", qty: 1, paise: 60000, split: null },
    { id: "i2", name: "Paneer Tikka", qty: 1, paise: 30000, split: null },
    { id: "i3", name: "Drinks", qty: 1, paise: 30000, split: null },
  ],
  charges: [], extras: [], printedTotal: 120000, payer: "pA", source: "sample", readBy: "", warnings: [], settled: [], receipt: null,
});

describe("applyOps", () => {
  it("demo script: paneer A+B, tip all, cab A+C", () => {
    const r = applyOps(doc(), [
      { op: "set_split", item_id: "i2", split: { kind: "equal", people: ["pA", "B"] } }, // id or name both work
      { op: "add_extra", title: "Tip", category: "food", rupees: 100, payer: null, split: null },
      { op: "add_extra", title: "Cab", category: "travel", rupees: 300, payer: null, split: { kind: "equal", people: ["pA", "pC"] } },
    ]);
    expect(r.errors).toEqual([]);
    const owed = compute(r.doc).people.map((p) => p.owed);
    expect(owed).toEqual([63333, 48334, 48333]);
    expect(owed.reduce((a, b) => a + b, 0)).toBe(160000);
  });

  it("is all-or-nothing on a bad reference", () => {
    const r = applyOps(doc(), [
      { op: "set_split", item_id: "i1", split: { kind: "equal", people: ["pA"] } },
      { op: "set_split", item_id: "i2", split: { kind: "equal", people: ["Zed"] } },
    ]);
    expect(r.errors[0]).toMatch(/Zed/);
    expect(r.doc.items[0].split).toBeNull();
  });

  it("adds a person and uses them in the same command", () => {
    const r = applyOps(doc(), [
      { op: "add_person", name: "Dev" },
      { op: "set_split", item_id: "i3", split: { kind: "shares", shares: { "new:Dev": 2, pA: 1 } } },
    ]);
    expect(r.errors).toEqual([]);
    expect(r.doc.people).toHaveLength(4);
    expect(compute(r.doc).people[3].owed).toBe(20000 + 15000 + 7500); // pizza/4 + paneer/4 + drinks 2/3
  });

  it("rejects custom amounts that don't add up", () => {
    const r = applyOps(doc(), [{ op: "set_split", item_id: "i1", split: { kind: "amount", rupees: { pA: 100, pB: 100 } } }]);
    expect(r.errors[0]).toMatch(/add up to ₹200/);
  });

  it("blocks a duplicate tip and refuses to remove someone still on an item", () => {
    const d = doc();
    d.charges.push({ id: "c", kind: "tip", label: "Tip", paise: 5000, method: "equal" });
    expect(applyOps(d, [{ op: "add_extra", title: "Tip", category: "food", rupees: 100, payer: null, split: null }]).errors[0]).toMatch(/already includes a tip/);
    const e = applyOps(doc(), [{ op: "set_split", item_id: "i1", split: { kind: "equal", people: ["pC"] } }]).doc;
    expect(applyOps(e, [{ op: "remove_person", person: "pC" }]).errors[0]).toMatch(/still on Pizza/);
  });
});
