import "server-only";
import { z } from "zod";
import { decrypt, encrypt } from "../crypto";
import { HttpError, notFound } from "../http";
import { actorRef, audit, rateLimit } from "../session";
import type { DB } from "../db";
import type { Route, Ctx } from "./types";
import { text } from "./brands";

const url = z.string().trim().max(2000).default("").refine((v) => !v || /^https?:\/\/[^\s]+$/i.test(v), "Links must start with http:// or https://")
  .refine((v) => !/^https?:\/\/[^/?#]*@/i.test(v), "Do not put credentials inside a link.");
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().default(null);

const field = z.object({
  id: z.uuid().optional(),
  section: z.enum(["general", "login", "identification", "recovery", "custom"]),
  label: z.string().trim().min(1, "Every field needs a label.").max(80),
  field_type: z.enum(["text", "password", "email", "url", "phone", "number", "date", "multiline"]),
  is_secret: z.boolean(),
  value: z.string().max(20000).optional(), // omitted = keep the stored value
  description: text(300),
  viewer_visible: z.boolean().default(true),
  remind: z.boolean().default(false),
});
const account = z.object({
  brand_id: z.uuid().nullable().default(null),
  name: z.string().trim().min(1, "Account name is required.").max(160),
  platform: z.string().trim().min(1).max(60).default("Other"),
  category: z.string().trim().min(1).max(60).default("Other"),
  account_type: text(80), status: text(40), account_url: url, login_url: url, owner: text(120), description: text(4000),
  notes: z.string().max(20000).optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(30).default([]),
  auth_methods: z.array(z.string().trim().min(1).max(60)).max(30).default([]),
  account_created_on: date,
  hidden_from_viewers: z.boolean().default(false),
  fields: z.array(field).max(500).default([]),
});

const COLS = ["brand_id", "name", "platform", "category", "account_type", "status", "account_url", "login_url", "owner", "description", "tags", "auth_methods", "account_created_on", "hidden_from_viewers"] as const;

async function notify(db: DB, kind: string, message: string, accountId: string) {
  await db.query("INSERT INTO vault.notifications(kind,message,account_id) VALUES($1,$2,$3)", [kind, message, accountId]);
}

async function save({ db, session, body, params }: Ctx) {
  const v = account.parse(body);
  const isNew = !params[0];
  const id: string = params[0] ?? crypto.randomUUID();
  const values = COLS.map((c) => v[c]);
  if (isNew) {
    await db.query(`INSERT INTO vault.accounts(${COLS.join(",")},id) VALUES(${COLS.map((_, i) => `$${i + 1}`).join(",")},$${COLS.length + 1})`, [...values, id]);
  } else {
    const r = await db.query(`UPDATE vault.accounts SET ${COLS.map((c, i) => `${c}=$${i + 1}`).join(",")}, updated_at=now() WHERE id=$${COLS.length + 1}`, [...values, id]);
    if (!r.rowCount) throw notFound();
  }
  if (v.notes !== undefined) {
    await db.query("UPDATE vault.accounts SET notes_enc=$1 WHERE id=$2", [v.notes ? await encrypt(v.notes, `notes:${id}`) : null, id]);
  }

  const existing = new Map((await db.query("SELECT * FROM vault.account_fields WHERE account_id=$1", [id])).rows.map((r) => [r.id, r]));
  const kept = new Set<string>();
  const changedSecrets: string[] = [];
  for (const [position, f] of v.fields.entries()) {
    const old = f.id ? existing.get(f.id) : undefined;
    if (f.id && !old) throw new HttpError(400, "A field does not belong to this account. Reload and try again.");
    const fid: string = old?.id ?? crypto.randomUUID();
    kept.add(fid);
    const secret = f.is_secret || f.field_type === "password";
    let plain: string | null = old?.value_plain ?? null;
    let enc: Buffer | null = old?.value_enc ?? null;
    let valueChanged = false;
    if (f.value !== undefined) {
      valueChanged = true;
      plain = !secret && f.value ? f.value : null;
      enc = secret && f.value ? await encrypt(f.value, `field:${fid}`) : null;
    } else if (old && secret !== old.is_secret) {
      if (!secret) throw new HttpError(400, `To make "${f.label}" non-secret, type its value again.`);
      enc = plain ? await encrypt(plain, `field:${fid}`) : null;
      plain = null;
    }
    if (f.field_type === "url" && plain && !/^https?:\/\//i.test(plain)) throw new HttpError(400, `"${f.label}" must start with http:// or https://`);
    if (f.field_type === "date" && plain && !/^\d{4}-\d{2}-\d{2}$/.test(plain)) throw new HttpError(400, `"${f.label}" must be a date.`);
    const remind = f.remind && f.field_type === "date" && !secret;
    const row = [f.section, f.label, f.field_type, secret, plain, enc, f.description, f.viewer_visible, remind, position];
    if (old) {
      await db.query(`UPDATE vault.account_fields SET section=$1,label=$2,field_type=$3,is_secret=$4,value_plain=$5,value_enc=$6,description=$7,viewer_visible=$8,remind=$9,position=$10,
        updated_at=CASE WHEN $11 THEN now() ELSE updated_at END WHERE id=$12`, [...row, valueChanged, fid]);
    } else {
      await db.query(`INSERT INTO vault.account_fields(section,label,field_type,is_secret,value_plain,value_enc,description,viewer_visible,remind,position,account_id,id)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`, [...row, id, fid]);
    }
    if (secret && valueChanged && !isNew) changedSecrets.push(f.label);
  }
  for (const [fid, old] of existing) if (!kept.has(fid)) {
    await db.query("DELETE FROM vault.account_fields WHERE id=$1", [fid]);
    if (old.is_secret) changedSecrets.push(`${old.label} (removed)`);
  }

  const who = actorRef(session);
  await audit(db, "admin", who, isNew ? "account.create" : "account.update", "account", id, v.name);
  if (isNew) await notify(db, "new_account", `New account added: ${v.name}`, id);
  else if (changedSecrets.length) {
    await audit(db, "admin", who, "credential.update", "account", id, `${v.name}: ${changedSecrets.join(", ")}`);
    await notify(db, "credential", `Credentials updated: ${v.name}`, id);
  } else await notify(db, "change", `Account updated: ${v.name}`, id);
  return { id };
}

export const ACCOUNT_SELECT = `SELECT a.id,a.brand_id,b.name AS brand_name,a.name,a.platform,a.category,a.account_type,a.status,a.tags,a.updated_at,a.created_at,a.archived_at,a.hidden_from_viewers,
 (SELECT f.value_plain FROM vault.account_fields f WHERE f.account_id=a.id AND NOT f.is_secret AND f.value_plain IS NOT NULL AND (f.field_type='email' OR f.label ILIKE '%username%')
   ORDER BY f.position LIMIT 1) AS identity,
 EXISTS (SELECT 1 FROM vault.favorites fv WHERE fv.account_id=a.id AND fv.profile_id=$1) AS favorite
 FROM vault.accounts a LEFT JOIN vault.brands b ON b.id=a.brand_id`;

export const accountRoutes: Route[] = [
  { method: "GET", path: "accounts/:", access: "any", handler: async ({ db, session, params }) => {
    const a = (await db.query(`SELECT a.*, b.name AS brand_name, EXISTS(SELECT 1 FROM vault.favorites fv WHERE fv.account_id=a.id AND fv.profile_id=$2) AS favorite
      FROM vault.accounts a LEFT JOIN vault.brands b ON b.id=a.brand_id WHERE a.id=$1`, [params[0], session.profileId])).rows[0];
    if (!a) throw notFound();
    const { notes_enc, ...rest } = a;
    // Secret values are never part of this response; they are fetched one at a time through /reveal.
    const fields = (await db.query(`SELECT id,section,label,field_type,is_secret,value_plain AS value,description,viewer_visible,remind,position,updated_at,
      (value_enc IS NOT NULL) AS has_secret FROM vault.account_fields WHERE account_id=$1 ORDER BY position`, [params[0]])).rows;
    const links = (await db.query(`SELECT l.id AS link_id, l.relation, o.id, o.name, o.platform, b.name AS brand_name
      FROM vault.account_links l JOIN vault.accounts o ON o.id = CASE WHEN l.from_id=$1 THEN l.to_id ELSE l.from_id END
      LEFT JOIN vault.brands b ON b.id=o.brand_id WHERE l.from_id=$1 OR l.to_id=$1 ORDER BY o.name`, [params[0]])).rows;
    const history = session.role === "admin"
      ? (await db.query("SELECT at, action || ' by ' || actor_ref AS message FROM vault.audit_log WHERE target_type='account' AND target_id=$1 ORDER BY at DESC LIMIT 30", [params[0]])).rows
      : (await db.query("SELECT created_at AS at, message FROM vault.notifications WHERE account_id=$1 ORDER BY created_at DESC LIMIT 30", [params[0]])).rows;
    return { ...rest, has_notes: !!notes_enc, fields, links, history };
  } },
  { method: "POST", path: "accounts", access: "admin", handler: save },
  { method: "PUT", path: "accounts/:", access: "admin", handler: save },

  { method: "POST", path: "fields/:/reveal", access: "any", handler: async ({ db, session, params, body }) => {
    const { purpose } = z.object({ purpose: z.enum(["view", "copy", "edit"]) }).parse(body);
    await rateLimit(`reveal:${session.tokenHash.slice(0, 24)}`, 120, 10);
    // Row-level security decides whether this role can even see the row.
    const f = (await db.query("SELECT label,value_enc,account_id FROM vault.account_fields WHERE id=$1 AND is_secret", [params[0]])).rows[0];
    if (!f?.value_enc) throw notFound();
    await audit(db, session.role, actorRef(session), `secret.${purpose}`, "account", f.account_id, f.label);
    return { value: await decrypt(f.value_enc, `field:${params[0]}`) };
  } },
  { method: "POST", path: "accounts/:/notes", access: "any", handler: async ({ db, session, params }) => {
    await rateLimit(`reveal:${session.tokenHash.slice(0, 24)}`, 120, 10);
    const a = (await db.query("SELECT notes_enc FROM vault.accounts WHERE id=$1", [params[0]])).rows[0];
    if (!a) throw notFound();
    await audit(db, session.role, actorRef(session), "notes.view", "account", params[0]);
    return { value: a.notes_enc ? await decrypt(a.notes_enc, `notes:${params[0]}`) : "" };
  } },

  { method: "POST", path: "accounts/:/archive", access: "admin", handler: async ({ db, session, body, params }) => {
    const { archived } = z.object({ archived: z.boolean() }).parse(body);
    const r = await db.query("UPDATE vault.accounts SET archived_at=CASE WHEN $1 THEN now() END, updated_at=now() WHERE id=$2 RETURNING name", [archived, params[0]]);
    if (!r.rowCount) throw notFound();
    await audit(db, "admin", actorRef(session), archived ? "account.archive" : "account.restore", "account", params[0], r.rows[0].name);
    return { ok: true };
  } },
  { method: "POST", path: "accounts/:/move", access: "admin", handler: async ({ db, session, body, params }) => {
    const { brand_id } = z.object({ brand_id: z.uuid().nullable() }).parse(body);
    const r = await db.query("UPDATE vault.accounts SET brand_id=$1, updated_at=now() WHERE id=$2 RETURNING name", [brand_id, params[0]]);
    if (!r.rowCount) throw notFound();
    await audit(db, "admin", actorRef(session), "account.move", "account", params[0], r.rows[0].name);
    await notify(db, "change", `Account moved to another brand: ${r.rows[0].name}`, params[0]);
    return { ok: true };
  } },
  { method: "POST", path: "accounts/:/duplicate", access: "admin", handler: async ({ db, session, params }) => {
    const id = crypto.randomUUID();
    const r = await db.query(`INSERT INTO vault.accounts(id,${COLS.join(",")})
      SELECT $1,${COLS.map((c) => (c === "name" ? "left(name,150) || ' (copy)'" : c)).join(",")} FROM vault.accounts WHERE id=$2 RETURNING name`, [id, params[0]]);
    if (!r.rowCount) throw notFound();
    const src = (await db.query("SELECT notes_enc FROM vault.accounts WHERE id=$1", [params[0]])).rows[0];
    if (src.notes_enc) await db.query("UPDATE vault.accounts SET notes_enc=$1 WHERE id=$2", [await encrypt(await decrypt(src.notes_enc, `notes:${params[0]}`), `notes:${id}`), id]);
    for (const f of (await db.query("SELECT * FROM vault.account_fields WHERE account_id=$1", [params[0]])).rows) {
      const fid = crypto.randomUUID(); // ciphertext is bound to its row, so re-encrypt
      const enc = f.value_enc ? await encrypt(await decrypt(f.value_enc, `field:${f.id}`), `field:${fid}`) : null;
      await db.query(`INSERT INTO vault.account_fields(id,account_id,section,label,field_type,is_secret,value_plain,value_enc,description,viewer_visible,remind,position)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`, [fid, id, f.section, f.label, f.field_type, f.is_secret, f.value_plain, enc, f.description, f.viewer_visible, f.remind, f.position]);
    }
    await audit(db, "admin", actorRef(session), "account.duplicate", "account", id, r.rows[0].name);
    return { id };
  } },
  { method: "DELETE", path: "accounts/:", access: "admin", reauth: true, handler: async ({ db, session, params }) => {
    const r = await db.query("DELETE FROM vault.accounts WHERE id=$1 RETURNING name", [params[0]]);
    if (!r.rowCount) throw notFound();
    await audit(db, "admin", actorRef(session), "account.delete", "account", params[0], r.rows[0].name);
    return { ok: true };
  } },

  { method: "GET", path: "links", access: "any", handler: async ({ db }) => (await db.query(
    `SELECT l.id,l.relation,f.id AS from_id,f.name AS from_name,f.platform AS from_platform,t.id AS to_id,t.name AS to_name,t.platform AS to_platform
     FROM vault.account_links l JOIN vault.accounts f ON f.id=l.from_id JOIN vault.accounts t ON t.id=l.to_id ORDER BY f.name`)).rows },
  { method: "POST", path: "links", access: "admin", handler: async ({ db, session, body }) => {
    const v = z.object({ from_id: z.uuid(), to_id: z.uuid(), relation: z.string().trim().min(1).max(80).default("Linked to") }).parse(body);
    if (v.from_id === v.to_id) throw new HttpError(400, "Choose two different accounts.");
    await db.query("INSERT INTO vault.account_links(from_id,to_id,relation) VALUES($1,$2,$3)", [v.from_id, v.to_id, v.relation]);
    const names = (await db.query("SELECT (SELECT name FROM vault.accounts WHERE id=$1) AS a, (SELECT name FROM vault.accounts WHERE id=$2) AS b", [v.from_id, v.to_id])).rows[0];
    await audit(db, "admin", actorRef(session), "link.create", "account", v.from_id, `${names.a} → ${names.b} (${v.relation})`);
    return { ok: true };
  } },
  { method: "DELETE", path: "links/:", access: "admin", handler: async ({ db, session, params }) => {
    const r = await db.query("DELETE FROM vault.account_links WHERE id=$1 RETURNING from_id", [params[0]]);
    if (!r.rowCount) throw notFound();
    await audit(db, "admin", actorRef(session), "link.delete", "account", r.rows[0].from_id);
    return { ok: true };
  } },
  { method: "GET", path: "custom-fields", access: "admin", handler: async ({ db }) => (await db.query(
    `SELECT f.id,f.label,f.field_type,f.is_secret,f.viewer_visible,f.description,a.id AS account_id,a.name AS account_name,b.name AS brand_name
     FROM vault.account_fields f JOIN vault.accounts a ON a.id=f.account_id LEFT JOIN vault.brands b ON b.id=a.brand_id
     WHERE f.section='custom' ORDER BY a.name, f.position`)).rows },
];
