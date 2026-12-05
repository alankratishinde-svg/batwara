import { z } from "zod";
import { askJSON, AIError } from "@/lib/ai";
import { ipOf, limited } from "@/lib/db";
import { CommandReply } from "@/lib/ops";
import { Expense } from "@/lib/types";

export const maxDuration = 60;

const Body = z.object({
  doc: Expense,
  message: z.string().min(1).max(600),
  history: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(800) })).max(12).default([]),
});

const SYSTEM = `You turn what someone says about a shared bill into edit operations. You never do arithmetic on shares; the app does.
Input: the current tab as JSON (people with ids, items with ids and current split, bill charges, extra expenses) and the user's message (English or Hinglish, maybe from speech-to-text with typos).
Return ONLY JSON: {"ops": [...], "clarify": string|null, "reply": string}

Operations:
{"op":"set_split","item_id":ID,"split":SPLIT}         who shared a bill item (give the FULL new split, not a change)
{"op":"add_extra","title":str,"category":"food"|"grocery"|"shopping"|"travel"|"entertainment"|"accommodation"|"other","rupees":num,"payer":PERSON|null,"split":SPLIT|null}
{"op":"set_extra_split","extra_id":ID,"split":SPLIT}
{"op":"set_extra_payer","extra_id":ID,"person":PERSON}
{"op":"remove_extra","extra_id":ID}
{"op":"set_payer","person":PERSON}                      who paid the bill
{"op":"add_person","name":str}  {"op":"rename_person","person":PERSON,"name":str}  {"op":"remove_person","person":PERSON}
SPLIT is one of:
 {"kind":"equal","people":[PERSON,...]}
 {"kind":"shares","shares":{PERSON:number}}             quantities, e.g. "A had 2 coffees, B had 1" -> {A:2,B:1}
 {"kind":"shares","percent":true,"shares":{PERSON:pct}} percentages adding to 100
 {"kind":"amount","rupees":{PERSON:number}}             exact rupee amounts adding to the item price
PERSON = a person id from the tab, or "new:Name" for someone added by add_person in this same reply.
split null on add_extra means everyone. payer null means whoever paid the bill.

Rules:
- "everyone"/"all"/"sabne" = all people in the tab. "X didn't have Y" = Y split among everyone except X.
- "Actually B also had the dessert" = add B to dessert's CURRENT people (read them from the tab).
- Match items loosely: "the paneer" -> "Paneer Tikka", "drinks" -> every drink line (lime soda, cola, beer...). If several items match a word like "starters", apply to all of them.
- Never set "payer" unless the user says who paid; otherwise payer is null. Words like "baant do"/"split between" name who SHARES it, not who paid.
- Tip / cab / parking / delivery said by the user is an add_extra (tips: category "food"). If the bill already has a tip charge, do not add another; ask instead.
- If a name, item or amount is unclear or could mean two things, return ops [] and ask ONE short question in "clarify". Never guess money or people.
- "reply": one short friendly sentence confirming what you did (or empty if clarifying). No numbers you computed yourself.`;

export async function POST(req: Request) {
  if (await limited(`cmd:${ipOf(req)}`, 60, 3600)) return Response.json({ error: "Too many requests. Give it a few minutes." }, { status: 429 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Bad request." }, { status: 400 });
  const { doc, message, history } = parsed.data;

  const tab = {
    people: doc.people.map((p) => ({ id: p.id, name: p.name })),
    payer: doc.payer,
    items: doc.items.map((i) => ({ id: i.id, name: i.name, qty: i.qty, rupees: i.paise / 100, split: i.split ?? "everyone" })),
    charges: doc.charges.map((c) => ({ kind: c.kind, label: c.label, rupees: c.paise / 100 })),
    extras: doc.extras.map((x) => ({ id: x.id, title: x.title, rupees: x.paise / 100, payer: x.payer, split: x.split ?? "everyone" })),
  };

  try {
    const { data } = await askJSON("command", [
      { role: "system", content: SYSTEM },
      ...history,
      { role: "user", content: `TAB:\n${JSON.stringify(tab)}\n\nMESSAGE: ${message}` },
    ], CommandReply);
    if (data.clarify) data.ops = [];
    // guard: a payer the user never mentioned is the model guessing, so drop it
    if (!/\b(paid|pay|pays|paying|diya|diye|di thi|bhara|bhare|chukaya)\b/i.test(message)) {
      data.ops = data.ops
        .filter((o) => o.op !== "set_payer" && o.op !== "set_extra_payer")
        .map((o) => (o.op === "add_extra" ? { ...o, payer: null } : o));
    }
    return Response.json(data);
  } catch (e) {
    return Response.json({ error: e instanceof AIError ? e.message : "Something went wrong." }, { status: 502 });
  }
}
