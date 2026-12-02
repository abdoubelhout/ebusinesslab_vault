// One-time initialisation: hashes the two starter passphrases and creates the wrapped vault data key.
import { randomBytes, createCipheriv, hkdfSync } from "node:crypto";
import { hash } from "@node-rs/argon2";
import { client, key } from "./lib.mjs";
const master = key("VAULT_MASTER_KEY"), pepper = key("PASSWORD_PEPPER");
if (master.equals(pepper)) { console.error("VAULT_MASTER_KEY and PASSWORD_PEPPER must differ"); process.exit(1); }
const db = client(); await db.connect();
if ((await db.query("SELECT 1 FROM vault.security")).rowCount) {
  console.log("Vault already initialised; nothing changed.");
} else {
  const admin = process.env.INITIAL_ADMIN_PASSPHRASE, viewer = process.env.INITIAL_VIEWER_PASSPHRASE;
  if (!admin || !viewer) { console.error("INITIAL_ADMIN_PASSPHRASE and INITIAL_VIEWER_PASSPHRASE are required (see .env.example)"); process.exit(1); }
  if (admin === viewer) { console.error("The admin and viewer passphrases must be different"); process.exit(1); }
  const h = (p) => hash(p, { algorithm: 2, memoryCost: 65536, timeCost: 3, parallelism: 1, secret: pepper });
  const kek = Buffer.from(hkdfSync("sha256", master, Buffer.alloc(0), "ebl-vault:kek:v1", 32));
  const iv = randomBytes(12), c = createCipheriv("aes-256-gcm", kek, iv);
  c.setAAD(Buffer.from("data-key"));
  const ct = Buffer.concat([c.update(randomBytes(32)), c.final()]);
  // Anything shorter than 12 characters counts as a starter passphrase: the app asks you to replace it.
  await db.query(`INSERT INTO vault.security(viewer_passphrase_hash, viewer_passphrase_is_initial, admin_passphrase_hash, admin_passphrase_is_initial, wrapped_data_key) VALUES($1,$2,$3,$4,$5)`,
    [await h(viewer), viewer.length < 12, await h(admin), admin.length < 12, Buffer.concat([Buffer.from([1]), iv, c.getAuthTag(), ct])]);
  console.log("Vault initialised. Open the app, click the logo and sign in with the admin passphrase.");
}
await db.end();
