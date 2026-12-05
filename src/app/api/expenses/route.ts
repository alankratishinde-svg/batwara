import { db, ipOf, limited, NoDB } from "@/lib/db";
import { Expense } from "@/lib/types";

export async function POST(req: Request) {
  if (await limited(`new:${ipOf(req)}`, 60, 3600)) return Response.json({ error: "Too many new tabs. Try later." }, { status: 429 });
  const body = await req.json().catch(() => null);
  const parsed = Expense.safeParse({ ...body?.doc, id: crypto.randomUUID() });
  if (!parsed.success) return Response.json({ error: "That tab is not valid." }, { status: 400 });
  const doc = parsed.data;
  try {
    const sql = db();
    await sql.transaction([
      sql`insert into bw_expenses (id, doc) values (${doc.id}, ${JSON.stringify(doc)})`,
      sql`insert into bw_activity (expense_id, version, source, summary, doc) values (${doc.id}, 1, ${doc.source}, ${"Created"}, ${JSON.stringify(doc)})`,
      // claim the scanned photo; only an unclaimed one, so a tab can't attach someone else's receipt
      sql`update bw_receipts set expense_id = ${doc.id} where id = ${doc.receipt} and expense_id is null`,
    ]);
    return Response.json({ doc, version: 1 });
  } catch (e) {
    return Response.json({ error: e instanceof NoDB ? e.message : "Could not save. Nothing was stored." }, { status: 503 });
  }
}

// GET /api/expenses?ids=a,b,c — summaries for the home screen (ids live in the browser; the data lives here)
export async function GET(req: Request) {
  const ids = (new URL(req.url).searchParams.get("ids") || "").split(",").filter((s) => /^[0-9a-f-]{36}$/.test(s)).slice(0, 200);
  if (!ids.length) return Response.json({ docs: [] });
  try {
    const rows = await db()`select doc, version, created_at, updated_at from bw_expenses where id = any(${ids}::uuid[]) order by created_at desc`;
    return Response.json({ docs: rows });
  } catch (e) {
    return Response.json({ error: e instanceof NoDB ? e.message : "Could not load." }, { status: 503 });
  }
}
