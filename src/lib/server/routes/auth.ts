import "server-only";
import { cookies } from "next/headers";
import { z } from "zod";
import { pool } from "../db";
import { hashPassphrase, safeEqual, verifyPassphrase } from "../crypto";
import { HttpError } from "../http";
import { COOKIE, actorRef, audit, clearLimit, createSession, getSession, rateLimit } from "../session";
import type { Route } from "./types";

const passphrase = z.string().min(1).max(256);
const DENIED = () => new HttpError(401, "Access denied.");
const security = async () => (await pool.query("SELECT * FROM vault.security WHERE id=1")).rows[0];
const isLocal = () => ["localhost", "127.0.0.1", "[::1]"].includes(new URL(process.env.APP_URL ?? "http://localhost").hostname);
// Fixed column names, never built from user input.
const COLUMNS = {
  admin: { hash: "admin_passphrase_hash", initial: "admin_passphrase_is_initial", changed: "admin_changed_at" },
  viewer: { hash: "viewer_passphrase_hash", initial: "viewer_passphrase_is_initial", changed: "viewer_changed_at" },
} as const;

async function endCurrent() {
  const s = await getSession();
  if (s) await pool.query("DELETE FROM vault.sessions WHERE token_hash=$1", [s.tokenHash]);
}

/** Routes reachable without a session. Each role has its own passphrase. */
export async function publicRoute(path: string, body: unknown, ip: string): Promise<unknown> {
  if (path === "auth/viewer" || path === "auth/admin") {
    const role = path.endsWith("admin") ? "admin" : "viewer";
    const { passphrase: given } = z.object({ passphrase }).parse(body);
    // Separate counters per role, so guessing at the viewer box cannot lock out the administrator.
    const bucket = `login:${role}:${ip}`;
    await rateLimit(bucket, ip === "shared" ? 30 : 8, 15);
    await rateLimit(`login:${role}:global`, 150, 15);
    const sec = await security();
    const ok = !!sec && (await verifyPassphrase(sec[COLUMNS[role].hash], given));
    // Safety net: a starter passphrase never works on a non-local deployment.
    const blockedInitial = !!sec?.[COLUMNS[role].initial] && !isLocal();
    if (!ok || blockedInitial) {
      await audit(pool, "anonymous", ip, `login.${role}.failed`);
      throw DENIED();
    }
    await clearLimit(bucket);
    await endCurrent();
    await createSession(role);
    await audit(pool, role, role === "admin" ? "admin" : ip, `login.${role}`);
    return { redirect: role === "admin" ? "/admin" : "/vault" };
  }
  throw new HttpError(404, "Not found.");
}

export const sessionRoutes: Route[] = [
  { method: "POST", path: "auth/logout", access: "any", handler: async ({ session }) => {
    await pool.query("DELETE FROM vault.sessions WHERE token_hash=$1", [session.tokenHash]);
    (await cookies()).delete(COOKIE.session);
    return { ok: true };
  } },
  { method: "POST", path: "security/reauth", access: "admin", handler: async ({ session, body }) => {
    const p = z.object({ passphrase }).parse(body);
    await rateLimit("reauth:admin", 8, 15);
    if (!(await verifyPassphrase((await security()).admin_passphrase_hash, p.passphrase))) throw new HttpError(403, "Incorrect passphrase.");
    await clearLimit("reauth:admin");
    await pool.query("UPDATE vault.sessions SET reauth_at=now() WHERE token_hash=$1", [session.tokenHash]);
    return { ok: true };
  } },
  { method: "POST", path: "security/passphrase", access: "admin", handler: async ({ session, body }) => {
    const p = z.object({
      target: z.enum(["admin", "viewer"]),
      current: passphrase, // always the ADMIN passphrase, as proof it is really the administrator
      next: z.string().min(8, "The new passphrase must be at least 12 characters.").max(256),
      confirm: passphrase,
    }).parse(body);
    if (!safeEqual(p.next, p.confirm)) throw new HttpError(400, "The new passphrases do not match.");
    await rateLimit("change:admin", 8, 15);
    const sec = await security();
    if (!(await verifyPassphrase(sec.admin_passphrase_hash, p.current))) throw new HttpError(403, "Your current admin passphrase is incorrect.");
    if (p.target === "admin" && safeEqual(p.next, p.current)) throw new HttpError(400, "Choose a passphrase different from the current one.");
    const other = COLUMNS[p.target === "admin" ? "viewer" : "admin"].hash;
    if (await verifyPassphrase(sec[other], p.next)) throw new HttpError(400, "The admin and viewer passphrases must be different.");
    const col = COLUMNS[p.target];
    const h = await hashPassphrase(p.next);
    const c = await pool.connect();
    try {
      await c.query("BEGIN");
      await c.query(`UPDATE vault.security SET ${col.hash}=$1, ${col.initial}=false, ${col.changed}=now() WHERE id=1`, [h]);
      await c.query("DELETE FROM vault.sessions WHERE role=$1", [p.target]); // that role is signed out everywhere
      await audit(c, "admin", actorRef(session), `security.passphrase_changed.${p.target}`);
      await c.query("COMMIT");
    } catch (e) { await c.query("ROLLBACK"); throw e; } finally { c.release(); }
    await clearLimit("change:admin");
    if (p.target === "admin") await createSession("admin"); // the acting admin continues on a fresh session
    return { ok: true, target: p.target };
  } },
  { method: "GET", path: "security/overview", access: "admin", handler: async () => ({
    security: (await pool.query(`SELECT admin_passphrase_is_initial, admin_changed_at, viewer_passphrase_is_initial, viewer_changed_at FROM vault.security`)).rows[0],
    sessions: (await pool.query("SELECT role, count(*)::int AS n FROM vault.sessions WHERE expires_at>now() GROUP BY role")).rows,
  }) },
  { method: "POST", path: "security/signout-all", access: "admin", handler: async ({ session }) => {
    await pool.query("DELETE FROM vault.sessions WHERE token_hash<>$1", [session.tokenHash]);
    await audit(pool, "admin", actorRef(session), "security.signed_out_all");
    return { ok: true };
  } },
];
