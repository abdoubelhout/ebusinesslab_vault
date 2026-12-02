import { NextRequest, NextResponse } from "next/server";
import { ZodError } from "zod";
import { withRole } from "@/lib/server/db";
import { HttpError } from "@/lib/server/http";
import { getSession } from "@/lib/server/session";
import { safeEqual } from "@/lib/server/crypto";
import { publicRoute, sessionRoutes } from "@/lib/server/routes/auth";
import { brandRoutes } from "@/lib/server/routes/brands";
import { accountRoutes } from "@/lib/server/routes/accounts";
import { browseRoutes } from "@/lib/server/routes/browse";
import { adminRoutes } from "@/lib/server/routes/admin";
import type { Route } from "@/lib/server/routes/types";

export const dynamic = "force-dynamic";
const ROUTES: Route[] = [...sessionRoutes, ...brandRoutes, ...accountRoutes, ...browseRoutes, ...adminRoutes];
const PUBLIC = new Set(["auth/viewer", "auth/admin"]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function match(method: string, segments: string[]) {
  for (const r of ROUTES) {
    const parts = r.path.split("/");
    if (r.method !== method || parts.length !== segments.length) continue;
    if (parts.every((p, i) => (p === ":" ? UUID.test(segments[i]) : p === segments[i])))
      return { route: r, params: segments.filter((_, i) => parts[i] === ":") };
  }
  return null;
}

const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

async function readBody(req: NextRequest) {
  if (!req.headers.get("content-type")?.startsWith("application/json")) throw new HttpError(415, "Expected JSON.");
  const raw = await req.text();
  if (raw.length > 3_200_000) throw new HttpError(413, "The request is too large.");
  try { return JSON.parse(raw || "{}"); } catch { throw new HttpError(400, "Invalid JSON."); }
}

async function handle(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  try {
    const segments = (await ctx.params).path;
    const path = segments.join("/");
    const mutating = req.method !== "GET";
    // CSRF layer 1: state-changing requests must come from our own origin.
    if (mutating && req.headers.get("origin") !== new URL(process.env.APP_URL ?? "http://localhost:3000").origin)
      throw new HttpError(403, "Request origin rejected. Check that APP_URL matches the address in your browser.");

    if (req.method === "POST" && PUBLIC.has(path)) {
      const ip = process.env.TRUST_PROXY === "true" ? req.headers.get("x-forwarded-for")?.split(",").pop()?.trim() || "shared" : "shared";
      return json(await publicRoute(path, await readBody(req), ip));
    }
    const session = await getSession();
    if (!session) throw new HttpError(401, "Your session has ended.", "session");
    const found = match(req.method, segments);
    if (!found) throw new HttpError(404, "Not found.");
    // Authorisation is enforced here on the server, then again by PostgreSQL roles and row-level security.
    if (found.route.access === "admin" && session.role !== "admin") throw new HttpError(403, "Administrator access required.");
    // CSRF layer 2: per-session token.
    if (mutating && !safeEqual(req.headers.get("x-csrf-token") ?? "", session.csrf)) throw new HttpError(403, "Security token mismatch. Reload the page.");
    if (found.route.reauth && Date.now() - session.reauthAt.getTime() > 10 * 60_000) throw new HttpError(403, "Please confirm your passphrase.", "reauth");
    const body = mutating && req.method !== "DELETE" ? await readBody(req) : undefined;
    const out = await withRole(session.role, (db) => found.route.handler({ db, session, params: found.params, body, query: req.nextUrl.searchParams }));
    return out instanceof Response ? out : json(out);
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message, code: e.code }, e.status);
    if (e instanceof ZodError) return json({ error: e.issues[0]?.message ?? "Invalid input." }, 400);
    const code = (e as { code?: string }).code;
    if (code === "42501") return json({ error: "Permission denied." }, 403);
    if (code === "23505") return json({ error: "That already exists." }, 409);
    if (code === "23503") return json({ error: "A linked item no longer exists." }, 400);
    if (code === "22007" || code === "22008") return json({ error: "Invalid date." }, 400);
    // Log the type of failure only: request bodies and values must never reach the logs.
    console.error("API error", (e as Error).name, code ?? "");
    return json({ error: "Something went wrong on the server." }, 500);
  }
}
export { handle as GET, handle as POST, handle as PUT, handle as DELETE };
