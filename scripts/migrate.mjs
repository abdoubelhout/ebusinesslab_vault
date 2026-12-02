import { readdirSync, readFileSync } from "node:fs";
import { client } from "./lib.mjs";
const db = client(); await db.connect();
await db.query("CREATE TABLE IF NOT EXISTS public.ebl_migrations (name text PRIMARY KEY, applied_at timestamptz DEFAULT now())");
await db.query("ALTER TABLE public.ebl_migrations ENABLE ROW LEVEL SECURITY");
for (const f of readdirSync("db/migrations").sort()) {
  if ((await db.query("SELECT 1 FROM public.ebl_migrations WHERE name=$1", [f])).rowCount) continue;
  await db.query("BEGIN");
  try {
    await db.query(readFileSync(`db/migrations/${f}`, "utf8"));
    await db.query("INSERT INTO public.ebl_migrations(name) VALUES($1)", [f]);
    await db.query("COMMIT"); console.log("applied", f);
  } catch (e) { await db.query("ROLLBACK"); throw e; }
}
await db.end(); console.log("Database is up to date.");
