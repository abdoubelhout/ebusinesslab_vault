// Creates .env with fresh random keys. Never overwrites an existing file.
import { readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
const env = readFileSync(".env.example", "utf8").replace(/^(VAULT_MASTER_KEY|PASSWORD_PEPPER|BACKUP_KEY)=$/gm, (_, k) => `${k}=${randomBytes(32).toString("base64")}`);
try { writeFileSync(".env", env, { flag: "wx", mode: 0o600 }); console.log(".env created with new random keys. Keep a safe offline copy of VAULT_MASTER_KEY and PASSWORD_PEPPER."); }
catch { console.log(".env already exists; left unchanged."); }
