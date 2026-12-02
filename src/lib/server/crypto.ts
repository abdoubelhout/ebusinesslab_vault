import "server-only";
import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes, timingSafeEqual } from "node:crypto";
import { hash, verify } from "@node-rs/argon2";
import { pool } from "./db";

function envKey(name: string) {
  const k = Buffer.from(process.env[name] ?? "", "base64");
  if (k.length !== 32) throw new Error(`${name} is not configured`);
  return k;
}
const VERSION = 1;

/** AES-256-GCM. Layout: version | 12-byte random nonce | 16-byte tag | ciphertext. */
function seal(key: Buffer, data: Buffer, aad: string) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key, iv);
  c.setAAD(Buffer.from(aad));
  const ct = Buffer.concat([c.update(data), c.final()]);
  return Buffer.concat([Buffer.from([VERSION]), iv, c.getAuthTag(), ct]);
}
function open(key: Buffer, blob: Buffer, aad: string) {
  if (blob[0] !== VERSION) throw new Error("Unknown ciphertext version");
  const d = createDecipheriv("aes-256-gcm", key, blob.subarray(1, 13), { authTagLength: 16 });
  d.setAAD(Buffer.from(aad));
  d.setAuthTag(blob.subarray(13, 29));
  return Buffer.concat([d.update(blob.subarray(29)), d.final()]);
}

let dataKey: Buffer | null = null;
async function getDataKey() {
  if (!dataKey) {
    const { rows } = await pool.query("SELECT wrapped_data_key FROM vault.security WHERE id=1");
    if (!rows[0]) throw new Error("Vault is not initialised (npm run setup)");
    const kek = Buffer.from(hkdfSync("sha256", envKey("VAULT_MASTER_KEY"), Buffer.alloc(0), "ebl-vault:kek:v1", 32));
    dataKey = open(kek, rows[0].wrapped_data_key, "data-key");
  }
  return dataKey;
}
// The AAD binds a ciphertext to its row: copying it onto another record makes decryption fail.
export const encrypt = async (text: string | Buffer, aad: string) => seal(await getDataKey(), Buffer.from(text), aad);
export const decryptBytes = async (blob: Buffer, aad: string) => open(await getDataKey(), blob, aad);
export const decrypt = async (blob: Buffer, aad: string) => (await decryptBytes(blob, aad)).toString("utf8");

export const hashPassphrase = (p: string) =>
  hash(p, { algorithm: 2 /* Argon2id */, memoryCost: 65536, timeCost: 3, parallelism: 1, secret: envKey("PASSWORD_PEPPER") });
export const verifyPassphrase = (h: string, p: string) => verify(h, p, { secret: envKey("PASSWORD_PEPPER") });

export const token = () => randomBytes(32).toString("base64url");
export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
export const safeEqual = (a: string, b: string) => timingSafeEqual(Buffer.from(sha256(a)), Buffer.from(sha256(b)));
