import "server-only";
import pg from "pg";

const g = globalThis as unknown as { eblPool?: pg.Pool };
pg.types.setTypeParser(1082, (v) => v); // keep DATE as 'YYYY-MM-DD'
export const pool = g.eblPool ?? (g.eblPool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_SSL === "require" ? { rejectUnauthorized: true } : undefined,
  max: 10,
}));

export type Role = "admin" | "viewer";
export type DB = pg.PoolClient;

/** Every application query runs inside a transaction that has dropped to the caller's database role. */
export async function withRole<T>(role: Role, fn: (db: DB) => Promise<T>): Promise<T> {
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    await db.query(role === "admin" ? "SET LOCAL ROLE ebl_admin" : "SET LOCAL ROLE ebl_viewer");
    const out = await fn(db);
    await db.query("COMMIT");
    return out;
  } catch (e) {
    await db.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    db.release();
  }
}
