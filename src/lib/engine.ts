// Deterministic split engine. Integer paise in, integer paise out. No AI anywhere in here.
// Each line is split exactly (as fractions); each person's total is rounded ONCE at the end,
// so nobody loses more than 1 paisa and the shares always add up to the bill.
import type { Expense, Split } from "./types";

type Q = { n: bigint; d: bigint }; // exact fraction, d > 0
const gcd = (a: bigint, b: bigint): bigint => (b === 0n ? (a < 0n ? -a : a) : gcd(b, a % b));
const q = (n: bigint, d = 1n): Q => {
  if (d < 0n) (n = -n), (d = -d);
  const g = gcd(n, d) || 1n;
  return { n: n / g, d: d / g };
};
const add = (a: Q, b: Q) => q(a.n * b.d + b.n * a.d, a.d * b.d);
const mul = (a: Q, b: Q) => q(a.n * b.n, a.d * b.d);
const div = (a: Q, b: Q) => q(a.n * b.d, a.d * b.n);
const ZERO = q(0n);
const floorDiv = (n: bigint, d: bigint) => (n >= 0n ? n / d : -((-n + d - 1n) / d));
const roundQ = (a: Q) => Number(floorDiv(2n * a.n + a.d, 2n * a.d)); // half up
const cmp = (a: Q, b: Q) => (a.n * b.d < b.n * a.d ? -1 : a.n * b.d > b.n * a.d ? 1 : 0);
const fromNum = (x: number) => q(BigInt(Math.round(x * 1e6)), 1_000_000n);

export type Line = { label: string; kind: "item" | "charge" | "extra" | "rounding"; paise: number; note: string };
export type PersonResult = { id: string; owed: number; paid: number; net: number; lines: Line[] };
export type Transfer = { from: string; to: string; paise: number };
export type Result = {
  itemsTotal: number;
  chargesTotal: number;
  billTotal: number;
  extrasTotal: number;
  grandTotal: number;
  people: PersonResult[];
  transfers: Transfer[];
  issues: string[]; // blocking problems the user must fix before settling
};

const rupees = (p: number) => "₹" + (p / 100).toLocaleString("en-IN", { minimumFractionDigits: p % 100 ? 2 : 0, maximumFractionDigits: 2 });

/** Split `paise` across people by `split`. Returns exact fractions per person id plus a human note. */
export function splitLine(paise: number, split: Split | null, allIds: string[], label: string, issues: string[]) {
  const out = new Map<string, Q>();
  const known = new Set(allIds);
  const amount = q(BigInt(paise));
  const weights = new Map<string, Q>();
  let note = "";
  const everyone = () => {
    allIds.forEach((id) => weights.set(id, q(1n)));
    note = `split equally by ${allIds.length}`;
  };

  if (!split) everyone();
  else if (split.kind === "equal") {
    const ids = [...new Set(split.people)].filter((id) => known.has(id));
    if (!ids.length) {
      issues.push(`Nobody left on "${label}". Pick who shared it.`);
      everyone();
    } else {
      ids.forEach((id) => weights.set(id, q(1n)));
      note = ids.length === 1 ? "all theirs" : `split equally by ${ids.length}`;
    }
  } else if (split.kind === "shares") {
    const entries = Object.entries(split.shares).filter(([id, w]) => known.has(id) && w > 0);
    if (!entries.length) {
      issues.push(`Nobody left on "${label}". Pick who shared it.`);
      everyone();
    } else {
      const sum = entries.reduce((s, [, w]) => s + w, 0);
      if (split.percent && Math.abs(sum - 100) > 0.001) issues.push(`Percentages on "${label}" add up to ${+sum.toFixed(2)}%, not 100%.`);
      entries.forEach(([id, w]) => weights.set(id, fromNum(w)));
      note = split.percent ? "by percentage" : "by quantity";
    }
  } else {
    const entries = Object.entries(split.paise).filter(([id]) => known.has(id));
    const sum = entries.reduce((s, [, p]) => s + p, 0);
    if (sum !== paise) issues.push(`Amounts on "${label}" add up to ${rupees(sum)}, but it costs ${rupees(paise)}.`);
    if (!sum) everyone();
    else {
      entries.forEach(([id, p]) => p > 0 && weights.set(id, q(BigInt(p))));
      note = "custom amounts";
    }
  }

  let total = ZERO;
  weights.forEach((w) => (total = add(total, w)));
  weights.forEach((w, id) => out.set(id, mul(amount, div(w, total))));
  return { shares: out, note };
}

/** Greedy settle-up: biggest debtor pays biggest creditor. At most n-1 transfers. */
export function settle(net: Map<string, number>): Transfer[] {
  const cred = [...net].filter(([, v]) => v > 0).map(([id, v]) => ({ id, v }));
  const debt = [...net].filter(([, v]) => v < 0).map(([id, v]) => ({ id, v: -v }));
  const out: Transfer[] = [];
  const order = [...net.keys()];
  const sort = (a: { id: string; v: number }, b: { id: string; v: number }) => b.v - a.v || order.indexOf(a.id) - order.indexOf(b.id);
  while (cred.length && debt.length) {
    cred.sort(sort);
    debt.sort(sort);
    const c = cred[0], d = debt[0];
    const p = Math.min(c.v, d.v);
    out.push({ from: d.id, to: c.id, paise: p });
    c.v -= p;
    d.v -= p;
    if (!c.v) cred.shift();
    if (!d.v) debt.shift();
  }
  return out;
}

export function compute(e: Expense): Result {
  const ids = e.people.map((p) => p.id);
  const issues: string[] = [];
  const exact = new Map<string, Q>(ids.map((id) => [id, ZERO]));
  const lines = new Map<string, { label: string; kind: Line["kind"]; q: Q; note: string }[]>(ids.map((id) => [id, []]));
  const credit = (id: string, label: string, kind: Line["kind"], v: Q, note: string) => {
    exact.set(id, add(exact.get(id)!, v));
    if (v.n !== 0n) lines.get(id)!.push({ label, kind, q: v, note });
  };

  const itemsTotal = e.items.reduce((s, i) => s + i.paise, 0);
  const chargesTotal = e.charges.reduce((s, c) => s + c.paise, 0);
  const extrasTotal = e.extras.reduce((s, x) => s + x.paise, 0);
  const billTotal = itemsTotal + chargesTotal;
  const empty = (): Result => ({ itemsTotal, chargesTotal, billTotal, extrasTotal, grandTotal: billTotal + extrasTotal, people: [], transfers: [], issues: ["Add the people who were there."] });
  if (!ids.length) return empty();

  // 1. items
  const itemBase = new Map<string, Q>(ids.map((id) => [id, ZERO]));
  for (const it of e.items) {
    if (!it.paise) continue;
    const { shares, note } = splitLine(it.paise, it.split, ids, it.name, issues);
    shares.forEach((v, id) => {
      itemBase.set(id, add(itemBase.get(id)!, v));
      credit(id, it.qty > 1 ? `${it.name} ×${it.qty}` : it.name, "item", v, note);
    });
  }

  // 2. bill-level charges: tax/service/discount follow what you ate; tips default to equal
  let baseTotal = ZERO;
  itemBase.forEach((v) => (baseTotal = add(baseTotal, v)));
  for (const c of e.charges) {
    if (!c.paise) continue;
    if (c.method === "equal" || baseTotal.n === 0n) {
      const { shares } = splitLine(c.paise, null, ids, c.label, issues);
      shares.forEach((v, id) => credit(id, c.label, "charge", v, `split equally by ${ids.length}`));
    } else {
      itemBase.forEach((b, id) => credit(id, c.label, "charge", mul(q(BigInt(c.paise)), div(b, baseTotal)), "in proportion to what you had"));
    }
  }

  // 3. extras outside the bill (cab, parking, ...)
  for (const x of e.extras) {
    const { shares, note } = splitLine(x.paise, x.split, ids, x.title, issues);
    shares.forEach((v, id) => credit(id, x.title, "extra", v, note));
  }

  // 4. round each person once; leftover paise go to the largest remainders, ties to whoever owes least
  const grandTotal = billTotal + extrasTotal;
  const floors = new Map(ids.map((id) => [id, Number(floorDiv(exact.get(id)!.n, exact.get(id)!.d))]));
  let left = grandTotal - [...floors.values()].reduce((s, v) => s + v, 0);
  const rank = [...ids].sort((a, b) => {
    const ra = add(exact.get(a)!, q(BigInt(-floors.get(a)!)));
    const rb = add(exact.get(b)!, q(BigInt(-floors.get(b)!)));
    return cmp(rb, ra) || cmp(exact.get(a)!, exact.get(b)!) || ids.indexOf(a) - ids.indexOf(b);
  });
  const owed = new Map(floors);
  for (const id of rank) if (left-- > 0) owed.set(id, owed.get(id)! + 1);

  // 5. who paid
  const paid = new Map<string, number>(ids.map((id) => [id, 0]));
  const known = new Set(ids);
  if (billTotal) {
    if (e.payer && known.has(e.payer)) paid.set(e.payer, paid.get(e.payer)! + billTotal);
    else issues.push("Who paid the bill?");
  }
  for (const x of e.extras) {
    const payer = x.payer ?? e.payer;
    if (payer && known.has(payer)) paid.set(payer, paid.get(payer)! + x.paise);
    else issues.push(`Who paid for "${x.title}"?`);
  }

  const people: PersonResult[] = ids.map((id) => {
    const ls: Line[] = lines.get(id)!.map((l) => ({ label: l.label, kind: l.kind, paise: roundQ(l.q), note: l.note }));
    const diff = owed.get(id)! - ls.reduce((s, l) => s + l.paise, 0);
    if (diff) ls.push({ label: "Rounding", kind: "rounding", paise: diff, note: "so the shares add up to the exact total" });
    return { id, owed: owed.get(id)!, paid: paid.get(id)!, net: paid.get(id)! - owed.get(id)!, lines: ls };
  });

  // already-settled payments reduce what is left to pay
  const net = new Map(people.map((p) => [p.id, p.net]));
  for (const s of e.settled) {
    if (net.has(s.from) && net.has(s.to)) {
      net.set(s.from, net.get(s.from)! + s.paise);
      net.set(s.to, net.get(s.to)! - s.paise);
    }
  }

  return { itemsTotal, chargesTotal, billTotal, extrasTotal, grandTotal, people, transfers: settle(net), issues: [...new Set(issues)] };
}

export { rupees };
