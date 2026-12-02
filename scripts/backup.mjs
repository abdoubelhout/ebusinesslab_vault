// Encrypted backup:   npm run backup
// Decrypt:            npm run backup -- --decrypt backups/file.enc out.sql
import { spawnSync } from "node:child_process";
import { randomBytes, createCipheriv, createDecipheriv } from "node:crypto";
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { key } from "./lib.mjs";
const k = key("BACKUP_KEY");
const [flag, input, output] = process.argv.slice(2);
if (flag === "--decrypt") {
  const b = readFileSync(input), d = createDecipheriv("aes-256-gcm", k, b.subarray(0, 12));
  d.setAuthTag(b.subarray(12, 28));
  writeFileSync(output, Buffer.concat([d.update(b.subarray(28)), d.final()]), { mode: 0o600 });
  console.log("Decrypted to", output);
} else {
  const u = new URL(process.env.DATABASE_URL);
  const env = { ...process.env, PGPASSWORD: decodeURIComponent(u.password) };
  const dump = spawnSync("pg_dump", ["-h", u.hostname, "-p", u.port || "5432", "-U", decodeURIComponent(u.username), "-n", "vault", "-n", "public", u.pathname.slice(1)], { env, maxBuffer: 1 << 29 });
  if (dump.status !== 0) { console.error(dump.stderr?.toString() || dump.error); process.exit(1); }
  const iv = randomBytes(12), c = createCipheriv("aes-256-gcm", k, iv);
  const ct = Buffer.concat([c.update(dump.stdout), c.final()]);
  mkdirSync("backups", { recursive: true });
  const file = `backups/vault-${new Date().toISOString().replace(/[:.]/g, "-")}.enc`;
  writeFileSync(file, Buffer.concat([iv, c.getAuthTag(), ct]), { mode: 0o600 });
  console.log("Encrypted backup written to", file);
}
