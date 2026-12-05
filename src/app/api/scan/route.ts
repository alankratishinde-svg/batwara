import { z } from "zod";
import { askJSON, AIError } from "@/lib/ai";
import { ipOf, limited, sql } from "@/lib/db";
import { CATEGORIES, CHARGE_KINDS, type Expense } from "@/lib/types";

export const maxDuration = 60;

const Read = z.object({
  readable: z.boolean(),
  quality_note: z.string().nullish(),
  merchant: z.string().nullish(),
  date: z.string().nullish(),
  category: z.enum(CATEGORIES).catch("other"),
  items: z.array(z.object({
    name: z.string(),
    qty: z.number().positive().nullish(),
    line_total: z.number().nullable(),
    unsure: z.boolean().nullish(),
  })).max(200),
  charges: z.array(z.object({ kind: z.enum(CHARGE_KINDS).catch("other"), label: z.string(), amount: z.number() })).max(30).default([]),
  printed_total: z.number().nullish(),
});

const PROMPT = `You read photos of Indian bills and receipts (restaurants, groceries, shopping, cabs, hotels, tickets).
Return ONLY JSON:
{"readable": bool, "quality_note": string|null, "merchant": string|null, "date": "YYYY-MM-DD"|null,
 "category": "food"|"grocery"|"shopping"|"travel"|"entertainment"|"accommodation"|"other",
 "items": [{"name": string, "qty": number, "line_total": number|null, "unsure": bool}],
 "charges": [{"kind": "tax"|"service"|"discount"|"delivery"|"tip"|"other", "label": string, "amount": number}],
 "printed_total": number|null}
Rules:
- Amounts in rupees as numbers (e.g. 1234.50). line_total = what that line costs in total (qty × rate), as printed.
- Copy item names as printed, tidy capitalisation, expand obvious abbreviations ("PNR TKA" -> "Paneer Tikka").
- Every tax line (CGST, SGST, IGST, VAT, cess) is its own charge with kind "tax". Discounts are NEGATIVE amounts.
- Service charge = "service", delivery/packing = "delivery", tip = "tip". Round-off goes in "other".
- Never invent a value. If a price is unreadable set line_total null and unsure true. If a line is hard to read set unsure true.
- Do not put subtotal or total lines in items or charges. printed_total = the final payable amount printed.
- If the image is not a bill or too blurry to read, set readable false and explain in quality_note.`;

const paise = (r: number) => Math.round(r * 100);
const uid = () => crypto.randomUUID().slice(0, 8);

export async function POST(req: Request) {
  if (await limited(`scan:${ipOf(req)}`, 20, 3600)) return Response.json({ error: "Too many scans from this network. Try again in an hour." }, { status: 429 });
  const { image } = await req.json().catch(() => ({}));
  if (typeof image !== "string" || !/^data:image\/(jpeg|png|webp);base64,/.test(image) || image.length > 6_000_000)
    return Response.json({ error: "Send a JPEG, PNG or WebP photo under 4 MB." }, { status: 400 });

  try {
    const { data, model } = await askJSON("scan", [
      { role: "system", content: PROMPT },
      { role: "user", content: [{ type: "text", text: "Read this bill." }, { type: "image_url", image_url: { url: image } }] },
    ], Read);

    if (!data.readable || !data.items.length)
      return Response.json({ error: data.quality_note || "I couldn't find a bill in that photo. Try a sharper, flatter shot in good light." }, { status: 422 });

    const items = data.items.map((i) => ({ id: uid(), name: i.name.slice(0, 80), qty: i.qty ?? 1, paise: paise(i.line_total ?? 0), split: null, unsure: !!i.unsure || i.line_total == null }));
    const charges = data.charges.map((c) => ({
      id: uid(), kind: c.kind, label: c.label.slice(0, 60),
      paise: c.kind === "discount" ? -Math.abs(paise(c.amount)) : paise(c.amount),
      method: (c.kind === "tip" ? "equal" : "proportional") as "equal" | "proportional",
    }));
    const printedTotal = data.printed_total != null ? paise(data.printed_total) : null;
    const computed = items.reduce((s, i) => s + i.paise, 0) + charges.reduce((s, c) => s + c.paise, 0);

    const warnings: string[] = [];
    if (data.quality_note) warnings.push(data.quality_note);
    const unsure = items.filter((i) => i.unsure).length;
    if (unsure) warnings.push(`${unsure} line${unsure > 1 ? "s were" : " was"} hard to read. Check the highlighted rows.`);
    if (printedTotal == null) warnings.push("No final total found on the bill, so I can't double-check the sum.");
    else if (Math.abs(printedTotal - computed) > 100)
      warnings.push(`The bill says ₹${(printedTotal / 100).toFixed(2)} but the lines add up to ₹${(computed / 100).toFixed(2)}. Check for a missed or misread line.`);

    // keep the photo for history; a failed save only means no thumbnail, never a failed scan
    let receipt: string | null = null;
    if (sql) {
      try {
        const id = crypto.randomUUID();
        const b64 = image.slice(image.indexOf(",") + 1);
        await sql`insert into bw_receipts (id, mime, data, bytes) values (${id}, ${image.slice(5, image.indexOf(";"))}, decode(${b64}, 'base64'), ${Math.floor((b64.length * 3) / 4)})`;
        receipt = id;
      } catch {}
    }

    const draft: Omit<Expense, "id" | "people" | "payer" | "source" | "settled"> = {
      title: data.merchant?.slice(0, 80) || "Scanned bill",
      merchant: data.merchant?.slice(0, 80) || "",
      date: /^\d{4}-\d{2}-\d{2}$/.test(data.date ?? "") ? data.date! : "",
      category: data.category, currency: "INR", items, charges, extras: [], printedTotal, readBy: model.replace(/:free$/, ""), warnings, receipt,
    };
    return Response.json({ draft });
  } catch (e) {
    return Response.json({ error: e instanceof AIError ? e.message : "Something went wrong reading the bill." }, { status: 502 });
  }
}
