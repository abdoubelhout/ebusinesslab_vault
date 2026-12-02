import pg from "pg";
export function client() {
  if (!process.env.DATABASE_URL) { console.error("DATABASE_URL is missing (copy .env.example to .env)"); process.exit(1); }
  return new pg.Client({ connectionString: process.env.DATABASE_URL, ssl: process.env.DATABASE_SSL === "require" ? { rejectUnauthorized: true } : undefined });
}
export function key(name) {
  const k = Buffer.from(process.env[name] ?? "", "base64");
  if (k.length !== 32) { console.error(`${name} must be 32 random bytes in base64 (openssl rand -base64 32)`); process.exit(1); }
  return k;
}
