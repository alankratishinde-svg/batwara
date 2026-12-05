import { ipOf, limited } from "@/lib/db";

export const maxDuration = 30;

// Text → speech with Deepgram Aura, so the assistant answers out loud after a voice command.
export async function POST(req: Request) {
  const key = process.env.DEEPGRAM_API_KEY;
  if (!key) return new Response(null, { status: 503 });
  if (await limited(`speak:${ipOf(req)}`, 120, 3600)) return new Response(null, { status: 429 });
  const { text } = await req.json().catch(() => ({}));
  if (typeof text !== "string" || !text.trim()) return new Response(null, { status: 400 });

  const res = await fetch(`https://api.deepgram.com/v1/speak?model=${process.env.DEEPGRAM_VOICE || "aura-2-thalia-en"}`, {
    method: "POST",
    headers: { Authorization: `Token ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ text: text.replace(/₹/g, "rupees ").slice(0, 400) }),
    signal: AbortSignal.timeout(20_000),
  }).catch(() => null);
  if (!res?.ok || !res.body) return new Response(null, { status: 502 });
  return new Response(res.body, { headers: { "Content-Type": "audio/mpeg", "Cache-Control": "no-store" } });
}
