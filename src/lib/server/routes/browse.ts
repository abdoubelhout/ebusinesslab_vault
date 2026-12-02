import "server-only";
import { z } from "zod";
import type { DB } from "../db";
import { notFound } from "../http";
import type { Route } from "./types";
import { ACCOUNT_SELECT } from "./accounts";
import { BRAND_COLS } from "./brands";

const like = (t: string) => `%${t.replace(/[\\%_]/g, "\\$&")}%`;
const criteria = z.object({
  q: z.string().max(200).default(""),
  brand: z.uuid().optional(), platform: z.string().max(60).optional(), category: z.string().max(60).optional(),
  status: z.string().max(40).optional(), tag: z.string().max(40).optional(),
  updatedDays: z.number().int().positive().max(3650).optional(),
  favorites: z.boolean().optional(), archived: z.boolean().optional(),
  limit: z.number().int().min(1).max(1000).default(500),
});

// Only non-secret columns are searchable. Encrypted values and notes are never part of this text.
const HAYSTACK = `concat_ws(' ', a.name,a.platform,a.category,a.account_type,a.status,a.account_url,a.login_url,a.owner,a.description,
  array_to_string(a.tags,' '), a.id::text, b.name, b.category,
  (SELECT string_agg(concat_ws(' ', f.label, f.value_plain), ' ') FROM vault.account_fields f WHERE f.account_id=a.id))`;
const NOLABEL = `concat_ws(' ', a.name,a.platform,a.category,a.account_type,a.status,a.account_url,a.login_url,a.owner,a.description,
  array_to_string(a.tags,' '), b.name, b.category,
  (SELECT string_agg(f.value_plain, ' ') FROM vault.account_fields f WHERE f.account_id=a.id))`;

async function searchAccounts(db: DB, profile: string, c: z.infer<typeof criteria>, isAdmin: boolean) {
  const args: unknown[] = [profile, isAdmin && !!c.archived];
  const where = ["(a.archived_at IS NOT NULL)=$2"];
  const add = (sql: string, v: unknown) => { args.push(v); where.push(sql.replace("?", `$${args.length}`)); };
  // Generic words such as "email" skip field labels, otherwise they would match almost every account.
  for (const t of c.q.trim().split(/\s+/).filter(Boolean).slice(0, 8)) add(`${/^(email|username|password|phone|url)$/i.test(t) ? NOLABEL : HAYSTACK} ILIKE ?`, like(t));
  if (c.brand) add("a.brand_id=?", c.brand);
  if (c.platform) add("a.platform=?", c.platform);
  if (c.category) add("a.category=?", c.category);
  if (c.status) add("a.status=?", c.status);
  if (c.tag) add("? = ANY(a.tags)", c.tag);
  if (c.updatedDays) add("a.updated_at > now() - make_interval(days => ?)", c.updatedDays);
  if (c.favorites) where.push("EXISTS (SELECT 1 FROM vault.favorites x WHERE x.account_id=a.id AND x.profile_id=$1)");
  args.push(c.limit);
  return (await db.query(`${ACCOUNT_SELECT} WHERE ${where.join(" AND ")} ORDER BY lower(b.name) NULLS LAST, lower(a.name) LIMIT $${args.length}`, args)).rows;
}

async function expirations(db: DB) {
  return (await db.query(`SELECT f.id, f.label, f.value_plain AS due, a.id AS account_id, a.name AS account_name, (f.value_plain::date - current_date) AS days
    FROM vault.account_fields f JOIN vault.accounts a ON a.id=f.account_id, vault.settings s
    WHERE f.remind AND f.value_plain IS NOT NULL AND a.archived_at IS NULL AND f.value_plain::date <= current_date + s.reminder_days
    ORDER BY f.value_plain LIMIT 50`)).rows;
}

export const browseRoutes: Route[] = [
  // POST so that search text (often an email address) never appears in URLs or access logs.
  { method: "POST", path: "search", access: "any", handler: async ({ db, session, body }) => {
    const c = criteria.parse(body);
    const accounts = await searchAccounts(db, session.profileId, c, session.role === "admin");
    const terms = c.q.trim().split(/\s+/).filter(Boolean).slice(0, 8);
    const brands = terms.length ? (await db.query(`SELECT ${BRAND_COLS} FROM vault.brands b WHERE b.archived_at IS NULL AND ${terms.map((_, i) => `concat_ws(' ',b.name,b.description,b.category) ILIKE $${i + 1}`).join(" AND ")} ORDER BY b.name LIMIT 20`, terms.map(like))).rows : [];
    return { accounts, brands };
  } },
  { method: "GET", path: "facets", access: "any", handler: async ({ db }) => ({
    platforms: (await db.query("SELECT platform AS v, count(*)::int n FROM vault.accounts WHERE archived_at IS NULL GROUP BY 1 ORDER BY 2 DESC,1")).rows,
    statuses: (await db.query("SELECT DISTINCT status AS v FROM vault.accounts WHERE status<>'' ORDER BY 1")).rows.map((r) => r.v),
    tags: (await db.query("SELECT DISTINCT unnest(tags) AS v FROM vault.accounts WHERE archived_at IS NULL ORDER BY 1")).rows.map((r) => r.v),
    categories: (await db.query("SELECT id,name,scope FROM vault.categories ORDER BY name")).rows,
  }) },
  { method: "POST", path: "favorites/:", access: "any", handler: async ({ db, session, params, body }) => {
    const { favorite } = z.object({ favorite: z.boolean() }).parse(body);
    if (!(await db.query("SELECT 1 FROM vault.accounts WHERE id=$1", [params[0]])).rowCount) throw notFound();
    await db.query(favorite ? "INSERT INTO vault.favorites(profile_id,account_id) VALUES($1,$2) ON CONFLICT DO NOTHING" : "DELETE FROM vault.favorites WHERE profile_id=$1 AND account_id=$2", [session.profileId, params[0]]);
    return { ok: true };
  } },
  { method: "POST", path: "recents", access: "any", handler: async ({ db, session, body }) => {
    const v = z.object({ kind: z.enum(["brand", "account"]), id: z.uuid() }).parse(body);
    await db.query(`INSERT INTO vault.recents(profile_id,kind,item_id) VALUES($1,$2,$3) ON CONFLICT (profile_id,kind,item_id) DO UPDATE SET viewed_at=now()`, [session.profileId, v.kind, v.id]);
    return { ok: true };
  } },
  { method: "GET", path: "recents", access: "any", handler: async ({ db, session }) => (await db.query(
    `SELECT r.kind, r.item_id AS id, r.viewed_at, COALESCE(a.name,b.name) AS name, a.platform, ab.name AS brand_name
     FROM vault.recents r
     LEFT JOIN vault.accounts a ON r.kind='account' AND a.id=r.item_id
     LEFT JOIN vault.brands ab ON ab.id=a.brand_id
     LEFT JOIN vault.brands b ON r.kind='brand' AND b.id=r.item_id
     WHERE r.profile_id=$1 AND (a.id IS NOT NULL OR b.id IS NOT NULL) ORDER BY r.viewed_at DESC LIMIT 30`, [session.profileId])).rows },
  { method: "DELETE", path: "recents", access: "any", handler: async ({ db, session }) => {
    await db.query("DELETE FROM vault.recents WHERE profile_id=$1", [session.profileId]); return { ok: true };
  } },
  { method: "GET", path: "notifications", access: "any", handler: async ({ db }) => ({
    items: (await db.query("SELECT id,kind,message,account_id,update_id,created_at FROM vault.notifications ORDER BY created_at DESC LIMIT 100")).rows,
    expirations: await expirations(db),
  }) },
  { method: "GET", path: "dashboard", access: "admin", handler: async ({ db }) => ({
    stats: (await db.query(`SELECT
      (SELECT count(*)::int FROM vault.brands WHERE archived_at IS NULL) AS brands,
      count(*)::int AS accounts,
      count(*) FILTER (WHERE category='Social media')::int AS social,
      count(*) FILTER (WHERE category='Email')::int AS email,
      count(*) FILTER (WHERE category='Advertising')::int AS advertising,
      count(*) FILTER (WHERE category='Website & domain')::int AS web,
      count(*) FILTER (WHERE created_at > now() - interval '30 days')::int AS recently_added,
      (SELECT count(DISTINCT f.account_id)::int FROM vault.account_fields f JOIN vault.accounts x ON x.id=f.account_id
        WHERE f.is_secret AND x.archived_at IS NULL AND f.updated_at > now() - interval '30 days') AS recent_credentials
      FROM vault.accounts WHERE archived_at IS NULL`)).rows[0],
    activity: (await db.query("SELECT at,actor_role,actor_ref,action,detail FROM vault.audit_log WHERE action !~ '^(secret|notes|login)' ORDER BY id DESC LIMIT 12")).rows,
    recent: (await db.query(`SELECT a.id,a.name,a.platform,b.name AS brand_name,a.created_at FROM vault.accounts a LEFT JOIN vault.brands b ON b.id=a.brand_id WHERE a.archived_at IS NULL ORDER BY a.created_at DESC LIMIT 6`)).rows,
    expirations: await expirations(db),
  }) },
];
