import "server-only";
import { neon } from "@neondatabase/serverless";
import { createHash } from "node:crypto";

const url = process.env.DATABASE_URL;
export const sql = url ? neon(url) : null;

export class NoDB extends Error {
  constructor() {
    super("Database is not configured (DATABASE_URL missing). Nothing was saved.");
  }
}
export const db = () => {
  if (!sql) throw new NoDB();
  return sql;
};

/** AI call log: model, latency, outcome only. Never the receipt or the user's words. */
export async function log(kind: string, model: string, ms: number, ok: boolean, error: string | null) {
  if (!sql) return;
  try {
    await sql`insert into bw_ai_log (kind, model, ms, ok, error) values (${kind}, ${model}, ${ms}, ${ok}, ${error})`;
  } catch {}
}

/** Fixed-window limiter in Postgres, so it holds across serverless instances. Fails open if the DB is down. */
export async function limited(key: string, max: number, windowSec: number): Promise<boolean> {
  if (!sql) return false;
  try {
    const win = Math.floor(Date.now() / 1000 / windowSec);
    const rows = await sql`insert into bw_rate (key, win, n) values (${key}, ${win}, 1)
      on conflict (key, win) do update set n = bw_rate.n + 1 returning n`;
    return (rows[0]?.n as number) > max;
  } catch {
    return false;
  }
}

// hashed so the rate table never holds raw IP addresses
export const ipOf = (req: Request) =>
  createHash("sha256").update(req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local").digest("hex").slice(0, 24);
