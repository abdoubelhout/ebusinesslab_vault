import "server-only";
import { z } from "zod";
import { decryptBytes, encrypt } from "../crypto";
import { HttpError, notFound } from "../http";
import { actorRef, audit } from "../session";
import type { Route, Ctx } from "./types";
import { text } from "./brands";

const update = z.object({
  title: z.string().trim().min(1, "Title is required.").max(200),
  description: text(10000), author: z.string().trim().max(80).default("Administrator"),
  update_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  category: text(60), priority: z.enum(["low", "normal", "high"]).default("normal"),
  brand_id: z.uuid().nullable().default(null), account_id: z.uuid().nullable().default(null),
  restricted: z.boolean().default(false), published: z.boolean().default(true),
  attachment: z.object({ name: z.string().min(1).max(150), data: z.string().max(2_900_000) }).nullable().optional(),
});
const U = ["title", "description", "author", "update_date", "category", "priority", "brand_id", "account_id", "restricted", "published"] as const;

async function saveUpdate({ db, session, body, params }: Ctx) {
  const v = update.parse(body);
  const isNew = !params[0];
  const id = params[0] ?? crypto.randomUUID();
  const values = U.map((c) => v[c]);
  if (isNew) await db.query(`INSERT INTO vault.updates(${U.join(",")},id) VALUES(${U.map((_, i) => `$${i + 1}`)},$${U.length + 1})`, [...values, id]);
  else if (!(await db.query(`UPDATE vault.updates SET ${U.map((c, i) => `${c}=$${i + 1}`)} WHERE id=$${U.length + 1}`, [...values, id])).rowCount) throw notFound();
  if (v.attachment !== undefined) {
    const bytes = v.attachment ? Buffer.from(v.attachment.data, "base64") : null;
    if (bytes && bytes.length > 2_000_000) throw new HttpError(400, "Attachments are limited to 2 MB.");
    await db.query("UPDATE vault.updates SET attachment_enc=$1, attachment_name=$2 WHERE id=$3",
      [bytes ? await encrypt(bytes, `attachment:${id}`) : null, v.attachment?.name.replace(/[^\w.\- ()]/g, "_") ?? null, id]);
  }
  const had = (await db.query("SELECT 1 FROM vault.notifications WHERE update_id=$1", [id])).rowCount;
  if (v.published && !had) await db.query("INSERT INTO vault.notifications(kind,message,update_id,account_id) VALUES('announcement',$1,$2,$3)", [`Announcement: ${v.title}`, id, v.account_id]);
  await audit(db, "admin", actorRef(session), isNew ? "update.create" : "update.edit", "update", id, v.title);
  return { id };
}

export const adminRoutes: Route[] = [
  { method: "GET", path: "updates", access: "any", handler: async ({ db }) => (await db.query(
    `SELECT u.id,u.title,u.description,u.update_date,u.author,u.category,u.priority,u.brand_id,u.account_id,u.restricted,u.published,u.attachment_name,b.name AS brand_name,a.name AS account_name
     FROM vault.updates u LEFT JOIN vault.brands b ON b.id=u.brand_id LEFT JOIN vault.accounts a ON a.id=u.account_id ORDER BY u.update_date DESC,u.created_at DESC LIMIT 300`)).rows },
  { method: "POST", path: "updates", access: "admin", handler: saveUpdate },
  { method: "PUT", path: "updates/:", access: "admin", handler: saveUpdate },
  { method: "DELETE", path: "updates/:", access: "admin", handler: async ({ db, session, params }) => {
    const r = await db.query("DELETE FROM vault.updates WHERE id=$1 RETURNING title", [params[0]]);
    if (!r.rowCount) throw notFound();
    await audit(db, "admin", actorRef(session), "update.delete", "update", params[0], r.rows[0].title);
    return { ok: true };
  } },
  { method: "GET", path: "updates/:/attachment", access: "any", handler: async ({ db, params }) => {
    const r = (await db.query("SELECT attachment_enc,attachment_name FROM vault.updates WHERE id=$1", [params[0]])).rows[0];
    if (!r?.attachment_enc) throw notFound();
    return new Response(new Uint8Array(await decryptBytes(r.attachment_enc, `attachment:${params[0]}`)), { headers: {
      "Content-Type": "application/octet-stream", "Content-Disposition": `attachment; filename="${r.attachment_name}"`,
      "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
  } },
  { method: "GET", path: "brands/:/logo", access: "any", handler: async ({ db, params }) => {
    const r = (await db.query("SELECT logo,logo_mime FROM vault.brands WHERE id=$1", [params[0]])).rows[0];
    if (!r?.logo) throw notFound();
    return new Response(new Uint8Array(r.logo), { headers: { "Content-Type": r.logo_mime, "Cache-Control": "private, no-cache", "X-Content-Type-Options": "nosniff" } });
  } },
  { method: "POST", path: "categories", access: "admin", handler: async ({ db, session, body }) => {
    const v = z.object({ name: z.string().trim().min(1).max(60), scope: z.enum(["brand", "account"]) }).parse(body);
    await db.query("INSERT INTO vault.categories(name,scope) VALUES($1,$2)", [v.name, v.scope]);
    await audit(db, "admin", actorRef(session), "category.create", "category", "", v.name);
    return { ok: true };
  } },
  { method: "DELETE", path: "categories/:", access: "admin", handler: async ({ db, session, params }) => {
    await db.query("DELETE FROM vault.categories WHERE id=$1", [params[0]]);
    await audit(db, "admin", actorRef(session), "category.delete", "category", params[0]);
    return { ok: true };
  } },
  { method: "GET", path: "settings", access: "admin", handler: async ({ db }) => (await db.query("SELECT idle_minutes,session_hours,reminder_days FROM vault.settings")).rows[0] },
  { method: "PUT", path: "settings", access: "admin", handler: async ({ db, session, body }) => {
    const v = z.object({ idle_minutes: z.number().int().min(5).max(240), session_hours: z.number().int().min(1).max(24), reminder_days: z.number().int().min(1).max(365) }).parse(body);
    await db.query("UPDATE vault.settings SET idle_minutes=$1,session_hours=$2,reminder_days=$3", [v.idle_minutes, v.session_hours, v.reminder_days]);
    await audit(db, "admin", actorRef(session), "settings.update");
    return { ok: true };
  } },
  { method: "GET", path: "audit", access: "admin", handler: async ({ db, query }) => {
    const before = Number(query.get("before")) || null;
    const kind = ["login", "secret", "account", "brand", "credential", "security", "admin_device", "update", "link"].includes(query.get("kind") ?? "") ? query.get("kind") : null;
    return (await db.query(`SELECT id,at,actor_role,actor_ref,action,target_type,detail FROM vault.audit_log
      WHERE ($1::bigint IS NULL OR id<$1) AND ($2::text IS NULL OR action LIKE $2 || '%') ORDER BY id DESC LIMIT 100`, [before, kind])).rows;
  } },
];
