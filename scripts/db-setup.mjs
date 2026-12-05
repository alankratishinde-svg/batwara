// Usage: node --env-file=.env.local scripts/db-setup.mjs
import { neon } from "@neondatabase/serverless";
import { readFileSync } from "node:fs";
const sql = neon(process.env.DATABASE_URL);
const text = readFileSync(new URL("../db/schema.sql", import.meta.url), "utf8").replace(/--.*$/gm, "");
for (const stmt of text.split(";").map((s) => s.trim()).filter(Boolean)) await sql.query(stmt);
console.log("schema ok");
