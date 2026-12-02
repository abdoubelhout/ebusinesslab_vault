// End-to-end security tests. Creates a throw-away database "ebl_vault_test"; your data is not touched.
// Run:  npm run build && npm run test:security
import { spawn, execFileSync } from "node:child_process";
import pg from "pg";

const base = new URL(process.env.DATABASE_URL);
const testUrl = new URL(base); testUrl.pathname = "/ebl_vault_test";
const root = new pg.Client({ connectionString: base.href }); await root.connect();
await root.query("DROP DATABASE IF EXISTS ebl_vault_test WITH (FORCE)");
await root.query("CREATE DATABASE ebl_vault_test");
const env = { ...process.env, DATABASE_URL: testUrl.href, INITIAL_ADMIN_PASSPHRASE: "admin", INITIAL_VIEWER_PASSPHRASE: "viewer", APP_URL: "http://localhost:3100", TRUST_PROXY: "false" };
const run = (s) => execFileSync("node", [`scripts/${s}.mjs`], { env }).toString();
run("migrate"); run("setup");
const servers = [];
async function serve(port, extra = {}) {
  const p = spawn("node_modules/.bin/next", ["start", "-p", String(port)], { env: { ...env, ...extra }, stdio: "ignore", detached: true });
  servers.push(p);
  for (let i = 0; i < 80; i++) { try { await fetch(`http://localhost:${port}/`); return; } catch { await new Promise((r) => setTimeout(r, 250)); } }
  throw new Error("server did not start");
}
const db = new pg.Client({ connectionString: testUrl.href }); await db.connect();

let passed = 0, failed = 0;
const check = (name, ok, info = "") => { ok ? passed++ : failed++; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : "  " + info}`); };

class Browser {
  jar = {}; csrf = "";
  constructor(url = "http://localhost:3100", origin = url) { this.url = url; this.origin = origin; }
  async req(method, path, body, headers = {}) {
    const res = await fetch(this.url + path, { method, redirect: "manual",
      headers: { Origin: this.origin, "Content-Type": "application/json", "X-CSRF-Token": this.csrf, Cookie: Object.entries(this.jar).map((c) => c.join("=")).join("; "), ...headers },
      body: method === "GET" || method === "DELETE" ? undefined : JSON.stringify(body ?? {}) });
    for (const c of res.headers.getSetCookie()) { const [k, v] = c.split(";")[0].split("="); if (v) this.jar[k] = v; else delete this.jar[k]; }
    const text = await res.text(); let data; try { data = JSON.parse(text); } catch {}
    return { status: res.status, data, text, headers: res.headers };
  }
  api(method, path, body, headers) { return this.req(method, `/api/${path}`, body, headers); }
  async login(role, passphrase) {
    const r = await this.api("POST", `auth/${role}`, { passphrase });
    if (r.status === 200) {
      const { rows } = await db.query("SELECT csrf_token FROM vault.sessions WHERE token_hash = encode(sha256($1::bytea),'hex')", [this.jar.ebl_session]);
      this.csrf = rows[0].csrf_token;
    }
    return r;
  }
}

try {
  await serve(3100);
  const anon = new Browser(), viewer = new Browser(), admin = new Browser();
  check("anonymous API access is rejected", (await anon.api("GET", "brands")).status === 401);
  check("anonymous /admin gives no content", [307, 303].includes((await anon.req("GET", "/admin")).status));
  const home = await anon.req("GET", "/");
  check("CSP and anti-framing headers set", /script-src 'self' 'nonce-/.test(home.headers.get("content-security-policy") ?? "") && home.headers.get("x-frame-options") === "DENY");
  check("access screen has exactly one visible button", (home.text.match(/<button/g) ?? []).length === 1 && home.text.includes("Access the Vault"));
  check("wrong passphrase denied", (await anon.api("POST", "auth/viewer", { passphrase: "nope" })).status === 401);
  const asAdmin = await anon.api("POST", "auth/admin", { passphrase: "viewer" });
  check("VIEWER passphrase does NOT give admin access", asAdmin.status === 401 && !anon.jar.ebl_session);
  const asViewer = await anon.api("POST", "auth/viewer", { passphrase: "admin" });
  check("ADMIN passphrase does not open the viewer door", asViewer.status === 401 && !anon.jar.ebl_session);
  check("foreign origin rejected", (await anon.api("POST", "auth/viewer", { passphrase: "viewer" }, { Origin: "https://evil.example" })).status === 403);
  const v = await viewer.login("viewer", "viewer");
  check("viewer sign-in works", v.status === 200 && v.data.redirect === "/vault");

  const a = await admin.login("admin", "admin");
  check("admin passphrase gives admin", a.status === 200 && a.data.redirect === "/admin");
  check("admin write without CSRF token rejected", (await admin.api("POST", "brands", { name: "x" }, { "X-CSRF-Token": "bad" })).status === 403);

  const SECRET = "S3cret-PW-4471!", NOTE = "note-secret-9921", HIDDEN = "adminonly-value-777", CODES = "backup-code-111222";
  const brand = (await admin.api("POST", "brands", { name: "PURE", category: "Client" })).data.id;
  const fld = (label, value, extra = {}) => ({ section: "login", label, field_type: "text", is_secret: false, value, ...extra });
  const mk = async (body) => (await admin.api("POST", "accounts", { brand_id: brand, ...body })).data.id;
  const tiktok = await mk({ name: "PURE TikTok", platform: "TikTok", category: "Social media", notes: NOTE, tags: ["launch"], fields: [
    fld("Email", "social@pure.example", { field_type: "email" }), fld("Account ID", "ACC-883311"), fld("Password", SECRET, { field_type: "password" }),
    fld("Backup codes", CODES, { section: "identification", field_type: "multiline", is_secret: true }),
    fld("Internal", HIDDEN, { section: "custom", is_secret: true, viewer_visible: false }),
    fld("Renewal date", new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10), { field_type: "date", remind: true })] });
  const gmail = await mk({ name: "PURE Gmail", platform: "Gmail", category: "Email" });
  const hidden = await mk({ name: "Hidden Hosting", platform: "Hosting", category: "Technical", hidden_from_viewers: true, fields: [fld("Password", "hidden-pw-5566", { field_type: "password" })] });
  check("admin creates brand and accounts", !!(brand && tiktok && gmail && hidden));
  check("admin links two accounts", (await admin.api("POST", "links", { from_id: tiktok, to_id: gmail, relation: "Recovery email" })).status === 200);
  check("duplicate link (reverse direction) rejected", (await admin.api("POST", "links", { from_id: gmail, to_id: tiktok })).status === 409);
  await admin.api("POST", "links", { from_id: tiktok, to_id: hidden });
  check("javascript: URL rejected", (await admin.api("POST", "accounts", { name: "bad", account_url: "javascript:alert(1)" })).status === 400);
  check("admin publishes update with attachment", (await admin.api("POST", "updates", { title: "TikTok password updated", update_date: "2026-11-30", attachment: { name: "a.txt", data: Buffer.from("attached-secret-31").toString("base64") } })).status === 200);

  // encryption at rest
  let dump = "";
  for (const { t } of (await db.query("SELECT tablename t FROM pg_tables WHERE schemaname='vault'")).rows)
    dump += (await db.query(`SELECT * FROM vault.${t}`)).rows.map((r) => Object.values(r).map((x) => Buffer.isBuffer(x) ? x.toString("latin1") : JSON.stringify(x)).join()).join("\n");
  check("no secret, note, attachment or passphrase hash input appears in plaintext in the database", ![SECRET, NOTE, HIDDEN, CODES, "hidden-pw-5566", "attached-secret-31"].some((s) => dump.includes(s)));
  check("both passphrases stored as different Argon2id hashes", (await db.query("SELECT viewer_passphrase_hash v, admin_passphrase_hash a FROM vault.security")).rows.every((r) => r.v.startsWith("$argon2id$") && r.a.startsWith("$argon2id$") && r.v !== r.a));
  let refused = false;
  try { await db.query("UPDATE vault.account_fields SET value_plain='x' WHERE is_secret"); } catch { refused = true; }
  check("database constraint refuses plaintext secrets", refused);

  // viewer reads
  const detail = await viewer.api("GET", `accounts/${tiktok}`);
  check("viewer reads account; response contains no secret values", detail.status === 200 && ![SECRET, NOTE, CODES, HIDDEN].some((s) => detail.text.includes(s)));
  check("viewer does not receive admin-only field", !detail.data.fields.some((f) => f.label === "Internal"));
  check("viewer does not see links to hidden accounts", detail.data.links.length === 1);
  const pw = detail.data.fields.find((f) => f.label === "Password").id;
  const reveal = await viewer.api("POST", `fields/${pw}/reveal`, { purpose: "copy" });
  check("viewer can reveal an authorised password", reveal.data?.value === SECRET);
  const internalId = (await db.query("SELECT id FROM vault.account_fields WHERE label='Internal'")).rows[0].id;
  check("viewer cannot reveal admin-only field by ID", (await viewer.api("POST", `fields/${internalId}/reveal`, { purpose: "view" })).status === 404);
  check("viewer cannot open hidden account by ID", (await viewer.api("GET", `accounts/${hidden}`)).status === 404);
  check("viewer cannot favorite hidden account", (await viewer.api("POST", `favorites/${hidden}`, { favorite: true })).status === 404);
  check("viewer reads notes through the notes endpoint", (await viewer.api("POST", `accounts/${tiktok}/notes`)).data?.value === NOTE);

  // search
  const search = async (q, who = viewer) => (await who.api("POST", "search", { q })).data.accounts.map((x) => x.name).sort().join("|");
  check("search brand name", (await search("PURE")) === "PURE Gmail|PURE TikTok");
  check("search platform", (await search("Gmail")) === "PURE Gmail");
  check("search 'TikTok PURE'", (await search("TikTok PURE")) === "PURE TikTok");
  check("search email", (await search("social@pure.example")) === "PURE TikTok");
  check("search account ID", (await search("ACC-883311")) === "PURE TikTok");
  check("search tag", (await search("launch")) === "PURE TikTok");
  check("secrets and notes are not searchable", (await search(SECRET)) === "" && (await search(NOTE)) === "" && (await search(CODES)) === "");
  check("hidden accounts absent from viewer search, present for admin", (await search("Hosting")) === "" && (await search("Hidden Hosting", admin)) === "Hidden Hosting");
  check("wildcard characters are literal", (await search("%")) === "");
  check("SQL injection text is harmless", (await search("' OR 1=1 --")) === "");
  const notes = (await viewer.api("GET", "notifications")).data;
  check("expiry reminder and notifications visible", notes.expirations.length === 1 && notes.items.length > 0 && !JSON.stringify(notes).includes("Hidden Hosting"));

  // viewer forbidden actions: every admin operation
  const id = tiktok;
  const attempts = [
    ["POST", "brands"], ["PUT", `brands/${brand}`], ["DELETE", `brands/${brand}`], ["POST", `brands/${brand}/archive`],
    ["POST", "accounts"], ["PUT", `accounts/${id}`], ["DELETE", `accounts/${id}`], ["POST", `accounts/${id}/archive`], ["POST", `accounts/${id}/move`], ["POST", `accounts/${id}/duplicate`],
    ["POST", "links"], ["DELETE", `links/${id}`], ["GET", "custom-fields"], ["GET", "dashboard"], ["POST", "updates"], ["PUT", `updates/${id}`], ["DELETE", `updates/${id}`],
    ["POST", "categories"], ["DELETE", `categories/${id}`], ["GET", "settings"], ["PUT", "settings"], ["GET", "audit"],
    ["GET", "security/overview"], ["POST", "security/passphrase"], ["POST", "security/reauth"], ["POST", "security/signout-all"],
  ];
  const leaks = [];
  for (const [m, p] of attempts) { const r = await viewer.api(m, p, { name: "x" }); if (r.status !== 403) leaks.push(`${m} ${p}=${r.status}`); }
  check(`viewer blocked from all ${attempts.length} admin API operations`, !leaks.length, leaks.join(", "));
  const pages = ["", "/brands", "/brands/new", "/accounts", "/accounts/new", "/relationships", "/fields", "/updates", "/security", "/security/passphrase", "/audit", "/settings"];
  const open = [];
  for (const p of pages) { const r = await viewer.req("GET", `/admin${p}`); if (r.status === 200) open.push(p || "/"); }
  check("viewer redirected away from every admin page", !open.length, open.join(","));

  // database-level enforcement, independent of the API
  async function denied(sql) {
    await db.query("BEGIN"); await db.query("SET LOCAL ROLE ebl_viewer");
    try { const r = await db.query(sql); return r.rowCount === 0; } catch (e) { return e.code === "42501"; } finally { await db.query("ROLLBACK"); }
  }
  check("DB: viewer role cannot update", await denied("UPDATE vault.accounts SET name='x'"));
  check("DB: viewer role cannot delete", await denied("DELETE FROM vault.brands"));
  check("DB: viewer role cannot read security table", await denied("SELECT * FROM vault.security"));
  check("DB: viewer role cannot read sessions", await denied("SELECT * FROM vault.sessions"));
  check("DB: viewer role cannot read audit log", await denied("SELECT * FROM vault.audit_log"));
  check("DB: row-level security hides hidden account", await denied(`SELECT * FROM vault.accounts WHERE id='${hidden}'`));

  // editing and duplication keep secrets intact
  const full = (await admin.api("GET", `accounts/${tiktok}`)).data;
  const keep = full.fields.map((f) => ({ id: f.id, section: f.section, label: f.label, field_type: f.field_type, is_secret: f.is_secret, description: f.description, viewer_visible: f.viewer_visible, remind: f.remind }));
  const body = { brand_id: brand, name: "PURE TikTok", platform: "TikTok", category: "Social media", tags: ["launch"], fields: [...keep].reverse() };
  check("edit and reorder without resending secrets", (await admin.api("PUT", `accounts/${tiktok}`, body)).status === 200 && (await admin.api("POST", `fields/${pw}/reveal`, { purpose: "view" })).data.value === SECRET);
  check("omitted notes are preserved", (await admin.api("POST", `accounts/${tiktok}/notes`)).data.value === NOTE);
  check("secret cannot be silently turned into plaintext", (await admin.api("PUT", `accounts/${tiktok}`, { ...body, fields: keep.map((f) => f.label === "Backup codes" ? { ...f, is_secret: false } : f) })).status === 400);
  const copy = (await admin.api("POST", `accounts/${tiktok}/duplicate`)).data.id;
  const copyPw = (await admin.api("GET", `accounts/${copy}`)).data.fields.find((f) => f.label === "Password").id;
  check("duplicate is re-encrypted and readable", (await admin.api("POST", `fields/${copyPw}/reveal`, { purpose: "view" })).data.value === SECRET);
  await db.query("UPDATE vault.account_fields SET value_enc=(SELECT value_enc FROM vault.account_fields WHERE id=$1) WHERE id=$2", [pw, copyPw]);
  check("ciphertext moved to another record fails to decrypt", (await admin.api("POST", `fields/${copyPw}/reveal`, { purpose: "view" })).status === 500);

  // archive + reauthentication
  await admin.api("POST", `accounts/${copy}/archive`, { archived: true });
  check("archived account hidden from viewer", (await viewer.api("GET", `accounts/${copy}`)).status === 404);
  await db.query("UPDATE vault.sessions SET reauth_at = now() - interval '1 hour'");
  const stale = await admin.api("DELETE", `accounts/${copy}`);
  check("permanent delete demands recent re-authentication", stale.status === 403 && stale.data.code === "reauth");
  await admin.api("POST", "security/reauth", { passphrase: "admin" });
  check("delete succeeds after re-authentication", (await admin.api("DELETE", `accounts/${copy}`)).status === 200);

  // idle expiry
  const idle = new Browser(); await idle.login("viewer", "viewer");
  await db.query("UPDATE vault.sessions SET last_seen_at = now() - interval '2 hours' WHERE token_hash = encode(sha256($1::bytea),'hex')", [idle.jar.ebl_session]);
  check("idle session expires", (await idle.api("GET", "brands")).status === 401);

  // safety net on a public deployment
  await serve(3101, { APP_URL: "https://vault.example.com" });
  const remote = new Browser("http://localhost:3101", "https://vault.example.com");
  check("starter passphrases refused on a non-local deployment (viewer and admin)", (await remote.api("POST", "auth/viewer", { passphrase: "viewer" })).status === 401 && (await remote.api("POST", "auth/admin", { passphrase: "admin" })).status === 401);

  // passphrase changes
  const NEWV = "orbit-lantern-maple-47", NEWA = "granite-comet-willow-92";
  const change = (target, next, current = "admin", confirm = next) => admin.api("POST", "security/passphrase", { target, current, next, confirm });
  check("short new passphrase rejected", (await change("viewer", "short")).status === 400);
  check("mismatched confirmation rejected", (await change("viewer", NEWV, "admin", NEWV + "x")).status === 400);
  check("wrong current admin passphrase rejected", (await change("viewer", NEWV, "wrong")).status === 403);
  check("viewer cannot change any passphrase", (await viewer.api("POST", "security/passphrase", { target: "viewer", current: "viewer", next: NEWV, confirm: NEWV })).status === 403);
  const oldAdmin = { ...admin.jar };
  check("changing the VIEWER passphrase succeeds", (await change("viewer", NEWV)).status === 200);
  check("viewer session invalidated", (await viewer.api("GET", "brands")).status === 401);
  check("admin session survives a viewer-passphrase change", (await admin.api("GET", "dashboard")).status === 200);
  check("old viewer passphrase fails", (await new Browser().login("viewer", "viewer")).status === 401);
  check("new viewer passphrase works", (await viewer.login("viewer", NEWV)).status === 200);
  check("admin passphrase unchanged by that", (await new Browser().login("admin", "admin")).status === 200);
  check("cannot set the admin passphrase equal to the viewer passphrase", (await change("admin", NEWV)).status === 400);
  check("changing the ADMIN passphrase succeeds", (await change("admin", NEWA)).status === 200);
  const replay = new Browser(); replay.jar = oldAdmin;
  check("old admin session token invalidated", (await replay.api("GET", "brands")).status === 401);
  check("viewers stay signed in after an admin-passphrase change", (await viewer.api("GET", "brands")).status === 200);
  check("old admin passphrase fails", (await new Browser().login("admin", "admin")).status === 401);
  check("new admin passphrase works", (await admin.login("admin", NEWA)).status === 200);
  check("viewer passphrase does not give admin", (await new Browser().login("admin", NEWV)).status === 401);
  check("vault data still decrypts after changes", (await viewer.api("POST", `fields/${pw}/reveal`, { purpose: "view" })).data.value === SECRET);

  const log = JSON.stringify((await db.query("SELECT * FROM vault.audit_log")).rows);
  check("audit log records changes and contains no secrets", log.includes("security.passphrase_changed.admin") && log.includes("account.delete") && ![SECRET, NOTE, HIDDEN, CODES, NEWV, NEWA].some((s) => log.includes(s)));


  let limited = false;
  check("guessing at the VIEWER box leaves the ADMIN box usable", (await new Browser().login("admin", NEWA)).status === 200);
  for (let i = 0; i < 40 && !limited; i++) limited = (await new Browser().api("POST", "auth/viewer", { passphrase: "guess" + i })).status === 429;
  check("brute force is rate limited", limited);
} catch (e) {
  failed++; console.error(e);
} finally {
  for (const s of servers) try { process.kill(-s.pid); } catch {}
  await db.end(); await root.query("DROP DATABASE ebl_vault_test WITH (FORCE)"); await root.end();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
