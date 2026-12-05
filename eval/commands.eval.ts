// AI evaluation: real instructions sent to the live /api/command endpoint (free open models),
// applied with applyOps, and scored by comparing the resulting shares and payments with the
// shares produced by hand-written expected operations. Run: npx vitest run eval
import { afterAll, describe, expect, it } from "vitest";
import { writeFileSync } from "node:fs";
import { compute } from "../src/lib/engine";
import { applyOps, type Op } from "../src/lib/ops";
import { SAMPLE } from "../src/components/LiveBill";

const API = process.env.EVAL_API || "https://batwara-ruddy.vercel.app/api/command";

type Case = { say: string; lang: "en" | "hinglish"; expect: Op[] | "clarify" };
const CASES: Case[] = [
  { say: "Chirag didn't have the paneer", lang: "en", expect: [{ op: "set_split", item_id: "i2", split: { kind: "equal", people: ["a", "b"] } }] },
  { say: "Split the pizza between Aditi and Bilal only", lang: "en", expect: [{ op: "set_split", item_id: "i1", split: { kind: "equal", people: ["a", "b"] } }] },
  { say: "Bilal had two sodas and Aditi had one", lang: "en", expect: [{ op: "set_split", item_id: "i3", split: { kind: "shares", shares: { b: 2, a: 1 } } }] },
  { say: "Add a 100 rupee tip for everyone", lang: "en", expect: [{ op: "add_extra", title: "Tip", category: "food", rupees: 100, payer: null, split: null }] },
  { say: "Add 300 for the cab, only Aditi and Chirag shared it and Chirag paid", lang: "en", expect: [{ op: "add_extra", title: "Cab", category: "travel", rupees: 300, payer: "c", split: { kind: "equal", people: ["a", "c"] } }] },
  { say: "Actually Bilal paid the bill", lang: "en", expect: [{ op: "set_payer", person: "b" }] },
  { say: "Aditi had 60 percent of the soda and Bilal 40 percent", lang: "en", expect: [{ op: "set_split", item_id: "i3", split: { kind: "shares", percent: true, shares: { a: 60, b: 40 } } }] },
  { say: "Paneer only Aditi and Bilal had, and add a 150 rupee tip", lang: "en", expect: [{ op: "set_split", item_id: "i2", split: { kind: "equal", people: ["a", "b"] } }, { op: "add_extra", title: "Tip", category: "food", rupees: 150, payer: null, split: null }] },
  { say: "Chirag ne paneer nahi khaya", lang: "hinglish", expect: [{ op: "set_split", item_id: "i2", split: { kind: "equal", people: ["a", "b"] } }] },
  { say: "Pizza sirf Aditi ka tha", lang: "hinglish", expect: [{ op: "set_split", item_id: "i1", split: { kind: "equal", people: ["a"] } }] },
  { say: "Cab ke 200 rupaye Bilal aur Chirag mein baant do", lang: "hinglish", expect: [{ op: "add_extra", title: "Cab", category: "travel", rupees: 200, payer: null, split: { kind: "equal", people: ["b", "c"] } }] },
  { say: "Split the dessert with Rahul", lang: "en", expect: "clarify" },
  { say: "Give it to him", lang: "en", expect: "clarify" },
];

const rows: { say: string; lang: string; expected: string; got: string; pass: boolean; ms: number }[] = [];
const outcome = (ops: Op[]) => {
  const r = compute(applyOps(SAMPLE, ops).doc);
  return JSON.stringify({ owed: r.people.map((p) => p.owed), transfers: r.transfers });
};

describe("AI command evaluation (live)", () => {
  for (const c of CASES) {
    it(c.say, async () => {
      const t0 = Date.now();
      const res = await fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ doc: SAMPLE, message: c.say }) });
      const body = await res.json();
      const ms = Date.now() - t0;
      let pass: boolean, got: string;
      if (c.expect === "clarify") {
        pass = !!body.clarify && !(body.ops?.length);
        got = body.clarify ? `asked: ${body.clarify}` : `ops: ${JSON.stringify(body.ops ?? body.error)}`;
      } else {
        const applied = body.ops ? applyOps(SAMPLE, body.ops) : null;
        pass = !!applied && !applied.errors.length && outcome(body.ops) === outcome(c.expect);
        got = body.clarify ? `asked: ${body.clarify}` : applied?.errors.length ? `rejected: ${applied.errors.join(" ")}` : (applied?.changes.join("; ") ?? String(body.error));
      }
      rows.push({ say: c.say, lang: c.lang, expected: c.expect === "clarify" ? "ask a question" : applyOps(SAMPLE, c.expect).changes.join("; "), got, pass, ms });
      expect(true).toBe(true); // scored in the report, not failed here
    }, 90_000);
  }
  afterAll(() => {
    const passed = rows.filter((r) => r.pass).length;
    const md = [
      `| # | Instruction | Language | Expected | Model result | Pass | Time |`,
      `|---|---|---|---|---|---|---|`,
      ...rows.map((r, i) => `| ${i + 1} | ${r.say} | ${r.lang} | ${r.expected} | ${r.got.replace(/\|/g, "/")} | ${r.pass ? "✅" : "❌"} | ${(r.ms / 1000).toFixed(1)}s |`),
      ``,
      `**Score: ${passed}/${rows.length} (${Math.round((passed / rows.length) * 100)}%)**`,
    ].join("\n");
    writeFileSync("eval/results.md", md + "\n");
    console.log(md);
  });
});
