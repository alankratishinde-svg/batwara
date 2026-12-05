import { z } from "zod";

// All money is integer paise. ₹1 = 100.
export const Paise = z.number().int();

export const Split = z.discriminatedUnion("kind", [
  // equal split among listed people
  z.object({ kind: z.literal("equal"), people: z.array(z.string()).min(1) }),
  // weighted split: quantities ("A had 2 coffees, B had 1") or percentages (weights summing to 100)
  z.object({ kind: z.literal("shares"), shares: z.record(z.string(), z.number().positive()), percent: z.boolean().optional() }),
  // exact amounts in paise; must add up to the line total
  z.object({ kind: z.literal("amount"), paise: z.record(z.string(), Paise.nonnegative()) }),
]);
export type Split = z.infer<typeof Split>;

export const Person = z.object({ id: z.string(), name: z.string().min(1).max(40), color: z.number().int() });
export type Person = z.infer<typeof Person>;

export const Item = z.object({
  id: z.string(),
  name: z.string().max(80),
  qty: z.number().positive().default(1),
  paise: Paise, // line total; negative allowed for refunds/returns
  split: Split.nullable(), // null = everyone (shown as a default, never hidden)
  unsure: z.boolean().optional(), // the model was not confident reading this line
});
export type Item = z.infer<typeof Item>;

export const CHARGE_KINDS = ["tax", "service", "discount", "delivery", "tip", "other"] as const;
export const Charge = z.object({
  id: z.string(),
  kind: z.enum(CHARGE_KINDS),
  label: z.string().max(60),
  paise: Paise, // discounts are negative
  method: z.enum(["proportional", "equal"]), // proportional to each person's item subtotal, or equal
});
export type Charge = z.infer<typeof Charge>;

export const CATEGORIES = ["food", "grocery", "shopping", "travel", "entertainment", "accommodation", "other"] as const;
export type Category = (typeof CATEGORIES)[number];

export const Extra = z.object({
  id: z.string(),
  title: z.string().min(1).max(60),
  category: z.enum(CATEGORIES),
  paise: Paise.positive(),
  payer: z.string().nullable(), // null = same person who paid the bill
  split: Split.nullable(), // null = everyone
});
export type Extra = z.infer<typeof Extra>;

export const Settled = z.object({ from: z.string(), to: z.string(), paise: Paise.positive(), at: z.string() });

export const Expense = z.object({
  id: z.string(),
  title: z.string().max(80),
  merchant: z.string().max(80).default(""),
  date: z.string().default(""),
  category: z.enum(CATEGORIES),
  currency: z.literal("INR").default("INR"),
  people: z.array(Person).max(20),
  items: z.array(Item).max(200),
  charges: z.array(Charge).max(30),
  extras: z.array(Extra).max(50),
  printedTotal: Paise.nullable(), // what the bill says, used only to flag mismatches
  payer: z.string().nullable(), // who paid the bill
  source: z.enum(["scan", "sample", "manual"]),
  readBy: z.string().default(""), // which model read the bill
  warnings: z.array(z.string()).default([]),
  settled: z.array(Settled).default([]),
  receipt: z.string().uuid().nullable().default(null), // stored bill photo, served by /api/receipts/[id]
});
export type Expense = z.infer<typeof Expense>;
