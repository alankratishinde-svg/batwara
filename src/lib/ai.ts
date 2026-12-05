import "server-only";
import { z } from "zod";
import { log } from "./db";

// Free, open-weight models on OpenRouter. First one that answers with valid JSON wins.
const MODELS = (process.env.AI_MODELS || "google/gemma-4-31b-it:free,nvidia/nemotron-3.5-super-vl:free").split(",");

type Msg = { role: "system" | "user" | "assistant"; content: string | object[] };

export class AIError extends Error {}

export async function askJSON<T>(kind: string, messages: Msg[], schema: z.ZodType<T>): Promise<{ data: T; model: string }> {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) throw new AIError("AI is not configured on this server (OPENROUTER_API_KEY missing).");
  let last = "";
  for (const model of MODELS) {
    const t0 = Date.now();
    try {
      const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "X-Title": "Batwara" },
        body: JSON.stringify({ model, messages, temperature: 0, response_format: { type: "json_object" } }),
        signal: AbortSignal.timeout(45_000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = await res.json();
      const text: string = body.choices?.[0]?.message?.content ?? "";
      const json = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, ""));
      const data = schema.parse(json);
      void log(kind, model, Date.now() - t0, true, null);
      return { data, model };
    } catch (e) {
      last = e instanceof Error ? e.message.slice(0, 200) : "unknown";
      void log(kind, model, Date.now() - t0, false, last);
    }
  }
  throw new AIError(`The AI could not read that right now (${last}). Try again, or enter it by hand.`);
}
