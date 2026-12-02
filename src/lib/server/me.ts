import "server-only";
import { redirect } from "next/navigation";
import { getSession } from "./session";
import { pool } from "./db";

export async function requireMe() {
  const s = await getSession();
  if (!s) redirect("/");
  const row = s.role === "admin" ? (await pool.query("SELECT admin_passphrase_is_initial a, viewer_passphrase_is_initial v FROM vault.security")).rows[0] : null;
  const initial = !!row && (row.a || row.v);
  return { role: s.role, csrf: s.csrf, label: s.role === "admin" ? "Administrator" : "Viewer", initialPassphrase: !!initial };
}
