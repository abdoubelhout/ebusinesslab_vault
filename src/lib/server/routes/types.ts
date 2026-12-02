import "server-only";
import type { DB } from "../db";
import type { Session } from "../session";

export type Ctx = { db: DB; session: Session; params: string[]; body: unknown; query: URLSearchParams };
export type Route = {
  method: "GET" | "POST" | "PUT" | "DELETE";
  path: string; // ":" marks a UUID segment
  access: "any" | "admin"; // "any" = any signed-in role
  reauth?: boolean; // requires a passphrase confirmation in the last 10 minutes
  handler: (c: Ctx) => Promise<unknown>;
};
