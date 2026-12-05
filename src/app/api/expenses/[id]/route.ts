import { z } from "zod";
import { db, NoDB } from "@/lib/db";
import { Expense } from "@/lib/types";

const isId = (s: string) => /^[0-9a-f-]{36}$/.test(s);

export async function GET(_req: Request, ctx: RouteContext<"/api/expenses/[id]">) {
  const { id } = await ctx.params;
  if (!isId(id)) return Response.json({ error: "Not found." }, { status: 404 });
  try {
    const sql = db();
    const [row] = await sql`select doc, version from bw_expenses where id = ${id}`;
    if (!row) return Response.json({ error: "This tab doesn't exist." }, { status: 404 });
    const activity = await sql`select version, source, summary, created_at from bw_activity where expense_id = ${id} order by version desc limit 30`;
    return Response.json({ doc: row.doc, version: row.version, activity });
  } catch (e) {
    return Response.json({ error: e instanceof NoDB ? e.message : "Could not load." }, { status: 503 });
  }
}

const Put = z.object({
  doc: Expense,
  version: z.number().int().positive(), // the version this edit was based on
  source: z.enum(["manual", "voice", "text", "undo", "settle", "scan"]),
  summary: z.string().min(1).max(300),
});

// Optimistic concurrency: an edit based on a stale version is refused, never silently merged.
export async function PUT(req: Request, ctx: RouteContext<"/api/expenses/[id]">) {
  const { id } = await ctx.params;
  const p = Put.safeParse(await req.json().catch(() => null));
  if (!isId(id) || !p.success || p.data.doc.id !== id) return Response.json({ error: "Bad request." }, { status: 400 });
  const { doc, version, source, summary } = p.data;
  try {
    const sql = db();
    const json = JSON.stringify(doc);
    const [res] = await sql.transaction([
      sql`update bw_expenses set doc = ${json}, version = version + 1, updated_at = now() where id = ${id} and version = ${version} returning version`,
      sql`insert into bw_activity (expense_id, version, source, summary, doc)
          select ${id}, ${version + 1}, ${source}, ${summary}, ${json} where exists (select 1 from bw_expenses where id = ${id} and version = ${version + 1})`,
    ]);
    if (!res.length) return Response.json({ error: "Someone else changed this tab. Reload to see the latest." }, { status: 409 });
    return Response.json({ version: res[0].version });
  } catch (e) {
    return Response.json({ error: e instanceof NoDB ? e.message : "Could not save. Your change was not stored." }, { status: 503 });
  }
}
