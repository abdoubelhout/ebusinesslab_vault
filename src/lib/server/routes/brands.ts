import "server-only";
import { z } from "zod";
import { HttpError, notFound } from "../http";
import { actorRef, audit } from "../session";
import type { Route, Ctx } from "./types";

export const text = (max: number) => z.string().trim().max(max).default("");
const brand = z.object({
  name: z.string().trim().min(1, "Brand name is required.").max(120),
  description: text(2000), category: text(60), status: text(40),
  hidden_from_viewers: z.boolean().default(false),
  logo: z.object({ mime: z.enum(["image/png", "image/jpeg", "image/webp"]), data: z.string().max(1_500_000) }).nullable().optional(),
});

function decodeLogo(l: { mime: string; data: string }) {
  const b = Buffer.from(l.data, "base64");
  const ok = l.mime === "image/png" ? b.subarray(1, 4).toString() === "PNG"
    : l.mime === "image/jpeg" ? b[0] === 0xff && b[1] === 0xd8
    : b.subarray(8, 12).toString() === "WEBP";
  if (!ok || b.length > 1_000_000) throw new HttpError(400, "Logo must be a PNG, JPEG or WebP image under 1 MB.");
  return b;
}

export const BRAND_COLS = `b.id,b.name,b.description,b.category,b.status,b.archived_at,b.hidden_from_viewers,b.updated_at,(b.logo IS NOT NULL) AS has_logo,
 (SELECT count(*)::int FROM vault.accounts a WHERE a.brand_id=b.id AND a.archived_at IS NULL) AS account_count,
 COALESCE((SELECT array_agg(DISTINCT a.platform) FROM vault.accounts a WHERE a.brand_id=b.id AND a.archived_at IS NULL),'{}') AS platforms`;

async function save({ db, session, body, params }: Ctx) {
  const v = brand.parse(body);
  const values = [v.name, v.description, v.category, v.status, v.hidden_from_viewers];
  let id = params[0];
  if (id) {
    const r = await db.query("UPDATE vault.brands SET name=$1,description=$2,category=$3,status=$4,hidden_from_viewers=$5,updated_at=now() WHERE id=$6", [...values, id]);
    if (!r.rowCount) throw notFound();
  } else {
    id = (await db.query("INSERT INTO vault.brands(name,description,category,status,hidden_from_viewers) VALUES($1,$2,$3,$4,$5) RETURNING id", values)).rows[0].id;
  }
  if (v.logo !== undefined) {
    await db.query("UPDATE vault.brands SET logo=$1, logo_mime=$2 WHERE id=$3", [v.logo ? decodeLogo(v.logo) : null, v.logo?.mime ?? null, id]);
  }
  await audit(db, "admin", actorRef(session), params[0] ? "brand.update" : "brand.create", "brand", id, v.name);
  return { id };
}

export const brandRoutes: Route[] = [
  { method: "GET", path: "brands", access: "any", handler: async ({ db, session, query }) => {
    const archived = session.role === "admin" && query.get("archived") === "1";
    return (await db.query(`SELECT ${BRAND_COLS} FROM vault.brands b WHERE (b.archived_at IS NOT NULL)=$1 ORDER BY lower(b.name)`, [archived])).rows;
  } },
  { method: "GET", path: "brands/:", access: "any", handler: async ({ db, params }) => {
    const r = (await db.query(`SELECT ${BRAND_COLS} FROM vault.brands b WHERE b.id=$1`, [params[0]])).rows[0];
    if (!r) throw notFound();
    return r;
  } },
  { method: "POST", path: "brands", access: "admin", handler: async (c) => {
    const out = await save(c);
    await c.db.query("INSERT INTO vault.notifications(kind,message,admin_only) VALUES('brand',$1,true)", [`New brand created: ${brand.parse(c.body).name}`]);
    return out;
  } },
  { method: "PUT", path: "brands/:", access: "admin", handler: save },
  { method: "POST", path: "brands/:/archive", access: "admin", handler: async ({ db, session, body, params }) => {
    const { archived } = z.object({ archived: z.boolean() }).parse(body);
    const r = await db.query("UPDATE vault.brands SET archived_at=CASE WHEN $1 THEN now() END, updated_at=now() WHERE id=$2 RETURNING name", [archived, params[0]]);
    if (!r.rowCount) throw notFound();
    await audit(db, "admin", actorRef(session), archived ? "brand.archive" : "brand.restore", "brand", params[0], r.rows[0].name);
    return { ok: true };
  } },
  { method: "DELETE", path: "brands/:", access: "admin", reauth: true, handler: async ({ db, session, params }) => {
    const r = await db.query("DELETE FROM vault.brands WHERE id=$1 RETURNING name", [params[0]]);
    if (!r.rowCount) throw notFound();
    await audit(db, "admin", actorRef(session), "brand.delete", "brand", params[0], r.rows[0].name);
    return { ok: true };
  } },
];
