// What the assistant is allowed to do. The model only proposes these operations;
// applyOps validates every reference and applies them deterministically, all or nothing.
import { z } from "zod";
import { CATEGORIES, type Expense, type Split } from "./types";
import { rupees } from "./engine";

const Rs = z.number().finite();
// people refs are existing ids, or "new:Name" for someone added in the same command
const AISplit = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("equal"), people: z.array(z.string()).min(1) }),
  z.object({ kind: z.literal("shares"), shares: z.record(z.string(), z.number().positive()), percent: z.boolean().optional() }),
  z.object({ kind: z.literal("amount"), rupees: z.record(z.string(), Rs.nonnegative()) }),
]);

export const Op = z.discriminatedUnion("op", [
  z.object({ op: z.literal("set_split"), item_id: z.string(), split: AISplit }),
  z.object({ op: z.literal("add_extra"), title: z.string().min(1).max(60), category: z.enum(CATEGORIES), rupees: Rs.positive(), payer: z.string().nullable(), split: AISplit.nullable() }),
  z.object({ op: z.literal("set_extra_split"), extra_id: z.string(), split: AISplit }),
  z.object({ op: z.literal("set_extra_payer"), extra_id: z.string(), person: z.string() }),
  z.object({ op: z.literal("remove_extra"), extra_id: z.string() }),
  z.object({ op: z.literal("set_payer"), person: z.string() }),
  z.object({ op: z.literal("add_person"), name: z.string().min(1).max(40) }),
  z.object({ op: z.literal("rename_person"), person: z.string(), name: z.string().min(1).max(40) }),
  z.object({ op: z.literal("remove_person"), person: z.string() }),
]);
export type Op = z.infer<typeof Op>;

export const CommandReply = z.object({
  ops: z.array(Op).max(40),
  clarify: z.string().nullable(), // set when the instruction is ambiguous; ops must then be empty
  reply: z.string().max(400),
});
export type CommandReply = z.infer<typeof CommandReply>;

const uid = () => (globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2)).slice(0, 8);

export function applyOps(src: Expense, ops: Op[]): { doc: Expense; changes: string[]; errors: string[] } {
  const e: Expense = structuredClone(src);
  const changes: string[] = [];
  const errors: string[] = [];
  const name = (id: string | null) => e.people.find((p) => p.id === id)?.name ?? "?";
  const pid = (ref: string): string | null => {
    if (ref.startsWith("new:")) ref = ref.slice(4);
    const byId = e.people.find((p) => p.id === ref);
    if (byId) return byId.id;
    const byName = e.people.filter((p) => p.name.toLowerCase() === ref.trim().toLowerCase());
    if (byName.length === 1) return byName[0].id;
    errors.push(`I don't know who "${ref}" is.`);
    return null;
  };
  const toSplit = (s: z.infer<typeof AISplit>, total: number, label: string): Split | null => {
    if (s.kind === "equal") {
      const ids = s.people.map(pid);
      return ids.includes(null) ? null : { kind: "equal", people: [...new Set(ids as string[])] };
    }
    if (s.kind === "shares") {
      const shares: Record<string, number> = {};
      for (const [k, v] of Object.entries(s.shares)) {
        const id = pid(k);
        if (!id) return null;
        shares[id] = (shares[id] ?? 0) + v;
      }
      return { kind: "shares", shares, percent: s.percent };
    }
    const paise: Record<string, number> = {};
    for (const [k, v] of Object.entries(s.rupees)) {
      const id = pid(k);
      if (!id) return null;
      paise[id] = (paise[id] ?? 0) + Math.round(v * 100);
    }
    const sum = Object.values(paise).reduce((a, b) => a + b, 0);
    if (sum !== total) {
      errors.push(`Those amounts add up to ${rupees(sum)}, but ${label} costs ${rupees(total)}.`);
      return null;
    }
    return { kind: "amount", paise };
  };
  const who = (s: Split | null) =>
    !s ? "everyone"
    : s.kind === "equal" ? s.people.map(name).join(", ")
    : s.kind === "shares" ? Object.entries(s.shares).map(([id, w]) => `${name(id)} ${w}${s.percent ? "%" : "×"}`).join(", ")
    : Object.entries(s.paise).map(([id, p]) => `${name(id)} ${rupees(p)}`).join(", ");

  // people first, so later ops in the same command can refer to new names
  for (const op of ops) {
    if (op.op !== "add_person") continue;
    if (e.people.some((p) => p.name.toLowerCase() === op.name.trim().toLowerCase())) continue;
    if (e.people.length >= 20) { errors.push("A tab can have at most 20 people."); continue; }
    const used = new Set(e.people.map((p) => p.color));
    e.people.push({ id: uid(), name: op.name.trim(), color: [...Array(20).keys()].find((c) => !used.has(c)) ?? 0 });
    changes.push(`Added ${op.name.trim()}`);
  }

  for (const op of ops) {
    switch (op.op) {
      case "set_split": {
        const it = e.items.find((i) => i.id === op.item_id);
        if (!it) { errors.push(`There is no item "${op.item_id}" on this bill.`); break; }
        const s = toSplit(op.split, it.paise, it.name);
        if (s) { it.split = s; changes.push(`${it.name}: ${who(s)}`); }
        break;
      }
      case "add_extra": {
        if (op.category === "food" && /tip/i.test(op.title) && e.charges.some((c) => c.kind === "tip"))
          { errors.push("The bill already includes a tip. Remove that first if you want to change it."); break; }
        const paise = Math.round(op.rupees * 100);
        const payer = op.payer ? pid(op.payer) : null;
        const s = op.split ? toSplit(op.split, paise, op.title) : null;
        if ((op.payer && !payer) || (op.split && !s)) break;
        e.extras.push({ id: uid(), title: op.title, category: op.category, paise, payer, split: s });
        changes.push(`Added ${op.title} ${rupees(paise)} — ${who(s)}${payer ? `, paid by ${name(payer)}` : ""}`);
        break;
      }
      case "set_extra_split":
      case "set_extra_payer":
      case "remove_extra": {
        const x = e.extras.find((x) => x.id === op.extra_id);
        if (!x) { errors.push(`There is no extra expense "${op.extra_id}".`); break; }
        if (op.op === "remove_extra") { e.extras = e.extras.filter((y) => y !== x); changes.push(`Removed ${x.title}`); }
        else if (op.op === "set_extra_payer") { const id = pid(op.person); if (id) { x.payer = id; changes.push(`${x.title} paid by ${name(id)}`); } }
        else { const s = toSplit(op.split, x.paise, x.title); if (s) { x.split = s; changes.push(`${x.title}: ${who(s)}`); } }
        break;
      }
      case "set_payer": {
        const id = pid(op.person);
        if (id) { e.payer = id; changes.push(`Bill paid by ${name(id)}`); }
        break;
      }
      case "rename_person": {
        const id = pid(op.person);
        if (id) { const old = name(id); e.people.find((p) => p.id === id)!.name = op.name.trim(); changes.push(`Renamed ${old} to ${op.name.trim()}`); }
        break;
      }
      case "remove_person": {
        const id = pid(op.person);
        if (!id) break;
        const onItems = [...e.items, ...e.extras].filter((i) => i.split && JSON.stringify(i.split).includes(`"${id}"`));
        if (onItems.length || e.payer === id || e.extras.some((x) => x.payer === id))
          { errors.push(`${name(id)} is still on ${onItems.map((i) => ("name" in i ? i.name : i.title)).join(", ") || "a payment"}. Move those first.`); break; }
        changes.push(`Removed ${name(id)}`);
        e.people = e.people.filter((p) => p.id !== id);
        break;
      }
    }
  }
  return errors.length ? { doc: src, changes: [], errors } : { doc: e, changes, errors };
}
