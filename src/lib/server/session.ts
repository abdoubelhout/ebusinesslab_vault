import "server-only";
import { cookies } from "next/headers";
import { pool, type Role, type DB } from "./db";
import { sha256, token } from "./crypto";
import { HttpError } from "./http";

const secure = () => (process.env.APP_URL ?? "").startsWith("https://");
export const COOKIE = { session: "ebl_session", profile: "ebl_profile" };

export type Session = {
  tokenHash: string; role: Role; csrf: string;
  reauthAt: Date; profileId: string;
};

export async function setCookie(name: string, value: string, maxAge?: number) {
  (await cookies()).set(name, value, { httpOnly: true, sameSite: "strict", secure: secure(), path: "/", ...(maxAge ? { maxAge } : {}) });
}

export async function getSession(): Promise<Session | null> {
  const jar = await cookies();
  const raw = jar.get(COOKIE.session)?.value;
  const profile = jar.get(COOKIE.profile)?.value;
  if (!raw || !profile || !/^[0-9a-f-]{36}$/.test(profile)) return null;
  const h = sha256(raw);
  // Expiry, idle timeout and device revocation are all decided in one statement.
  const { rows } = await pool.query(
    `UPDATE vault.sessions s SET last_seen_at = now()
       FROM vault.settings st
      WHERE s.token_hash = $1 AND s.expires_at > now()
        AND s.last_seen_at > now() - make_interval(mins => st.idle_minutes)
      RETURNING s.role, s.csrf_token, s.reauth_at`, [h]);
  const r = rows[0];
  return r ? { tokenHash: h, role: r.role, csrf: r.csrf_token, reauthAt: r.reauth_at, profileId: profile } : null;
}

export async function createSession(role: Role) {
  const raw = token();
  await pool.query("DELETE FROM vault.sessions WHERE expires_at < now()");
  await pool.query(
    `INSERT INTO vault.sessions(token_hash, role, csrf_token, expires_at)
     SELECT $1, $2, $3, now() + make_interval(hours => session_hours) FROM vault.settings`,
    [sha256(raw), role, token()]);
  await setCookie(COOKIE.session, raw);
  const jar = await cookies();
  if (!jar.get(COOKIE.profile)) await setCookie(COOKIE.profile, crypto.randomUUID(), 60 * 60 * 24 * 365);
}

export async function rateLimit(bucket: string, max: number, windowMinutes: number) {
  const { rows } = await pool.query(
    `INSERT INTO vault.rate_limits AS r (bucket, count, window_start) VALUES ($1, 1, now())
     ON CONFLICT (bucket) DO UPDATE SET
       count = CASE WHEN r.window_start < now() - make_interval(mins => $2) THEN 1 ELSE r.count + 1 END,
       window_start = CASE WHEN r.window_start < now() - make_interval(mins => $2) THEN now() ELSE r.window_start END
     RETURNING count`, [bucket, windowMinutes]);
  if (rows[0].count > max) throw new HttpError(429, `Too many attempts. Try again in ${windowMinutes} minutes.`);
}
export const clearLimit = (bucket: string) => pool.query("DELETE FROM vault.rate_limits WHERE bucket=$1", [bucket]);

export const actorRef = (s: Session) => (s.role === "admin" ? "admin" : `viewer ${s.profileId.slice(0, 8)}`);

/** Never pass a secret value into `detail`. */
export async function audit(db: DB | typeof pool, role: string, ref: string, action: string, type = "", id = "", detail = "") {
  await db.query("INSERT INTO vault.audit_log(actor_role,actor_ref,action,target_type,target_id,detail) VALUES($1,$2,$3,$4,$5,$6)",
    [role, ref, action, type, id, detail.slice(0, 500)]);
}
