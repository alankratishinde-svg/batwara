import { db, NoDB } from "@/lib/db";

// A bill photo, by its unguessable id (only someone with the tab link sees it).
export async function GET(_req: Request, ctx: RouteContext<"/api/receipts/[id]">) {
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return new Response(null, { status: 404 });
  try {
    const [row] = await db()`select mime, encode(data, 'base64') b64 from bw_receipts where id = ${id} and expense_id is not null`;
    if (!row) return new Response(null, { status: 404 });
    return new Response(Buffer.from(row.b64 as string, "base64"), {
      headers: { "Content-Type": row.mime as string, "Cache-Control": "private, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff" },
    });
  } catch (e) {
    return new Response(null, { status: e instanceof NoDB ? 503 : 500 });
  }
}
