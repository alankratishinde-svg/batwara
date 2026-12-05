import { ipOf, limited, log } from "@/lib/db";

export const maxDuration = 30;

// Speech → text with Deepgram Nova-3. language=multi handles English/Hindi code-switching (Hinglish).
// Names and item names from the tab go in as keyterms so "Bilal" isn't heard as "Balal".
export async function POST(req: Request) {
  const key = process.env.DEEPGRAM_API_KEY;
  if (!key) return Response.json({ error: "Voice transcription is not configured." }, { status: 503 });
  if (await limited(`listen:${ipOf(req)}`, 120, 3600)) return Response.json({ error: "Too many voice requests. Try typing." }, { status: 429 });

  const type = req.headers.get("content-type") || "";
  if (!/^audio\//.test(type)) return Response.json({ error: "Send audio." }, { status: 400 });
  const audio = await req.arrayBuffer();
  if (audio.byteLength < 500) return Response.json({ error: "I didn't hear anything. Hold the mic a bit longer." }, { status: 422 });
  if (audio.byteLength > 5_000_000) return Response.json({ error: "That recording is too long. Keep it under a minute." }, { status: 413 });

  const terms = (new URL(req.url).searchParams.get("terms") || "").split("|").map((t) => t.trim().slice(0, 40)).filter(Boolean).slice(0, 40);
  const qs = new URLSearchParams({ model: "nova-3", language: "multi", smart_format: "true", punctuate: "true" });
  terms.forEach((t) => qs.append("keyterm", t));

  const t0 = Date.now();
  try {
    const res = await fetch(`https://api.deepgram.com/v1/listen?${qs}`, {
      method: "POST",
      headers: { Authorization: `Token ${key}`, "Content-Type": type.split(";")[0] },
      body: audio,
      signal: AbortSignal.timeout(25_000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const body = await res.json();
    const text: string = body.results?.channels?.[0]?.alternatives?.[0]?.transcript ?? "";
    void log("listen", "deepgram/nova-3", Date.now() - t0, true, null);
    if (!text.trim()) return Response.json({ error: "I couldn't make out any words. Try again, a little closer to the mic." }, { status: 422 });
    return Response.json({ text });
  } catch (e) {
    void log("listen", "deepgram/nova-3", Date.now() - t0, false, (e as Error).message.slice(0, 200));
    return Response.json({ error: "Couldn't transcribe that. Try again or type it." }, { status: 502 });
  }
}
