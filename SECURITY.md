# Security architecture

## Roles and sign-in
- **Two passphrases**, each stored only as an Argon2id hash (64 MiB, 3 passes) with a server-side pepper. One opens the viewer door, the other the admin door. Neither opens the other, and they are never allowed to be equal.
- Only the administrator can change either passphrase, and must type the current **admin** passphrase to do so. Changing the viewer passphrase signs out all viewers. Changing the admin passphrase signs out other admin sessions.
- The hidden logo is a convenience, **not** a security control. Anyone reading the page's code can find it. The admin passphrase is what protects the admin area.
- Admin sign-in has its own attempt counter, so guessing at the viewer box cannot lock the administrator out. With the default `TRUST_PROXY=false`, though, all visitors share one counter per role and a stranger can still temporarily block sign-in by guessing; set `TRUST_PROXY=true` behind a proxy.
- Mouse-only confirmation is an interface rule. A server cannot know which input device was used.

## Authorization (checked twice)
1. API: every route declares `any` or `admin`; unknown routes are rejected. Admin pages are also checked on the server.
2. PostgreSQL: each request runs under `ebl_viewer` or `ebl_admin`. The viewer role can write only favorites and recents and append audit entries. Row-level security hides archived, hidden and admin-only records. Neither role can read sessions, the passphrase hash, the wrapped key or device tokens. The audit log is append-only for both.

The server's own login can switch roles, so this protects against application bugs, not against an attacker who fully controls the server or its database credentials.

## Encryption
- A random 256-bit data key encrypts secret fields, notes and announcement attachments with AES-256-GCM and a random 96-bit nonce per encryption.
- Each ciphertext is bound to its record (AAD), so moving it to another row makes decryption fail.
- The data key is stored wrapped by a key derived (HKDF-SHA-256) from `VAULT_MASTER_KEY`, which lives outside the database.
- A database constraint rejects plaintext in any field marked secret.
- Changing the passphrase does not re-encrypt data and signs out all other sessions.

### Why server-side and not client-side encryption
With one passphrase shared by all users, browser-side encryption would make the data only as strong as that passphrase: anyone with a database copy could guess it offline, and the starter value `admin` would fall instantly. It also could not enforce admin-only fields between two groups that share the secret. The chosen design keeps a stolen database useless without the server key. **Trade-off:** this is not zero-knowledge. Whoever controls the running server and its environment can decrypt.

### Not encrypted (needed for search)
Names, platforms, URLs, descriptions, tags, usernames, emails, IDs, brand logos, announcement text, and any field **not** marked "Encrypted secret". Never put a secret in these.
Types other than Password are encrypted only if "Encrypted secret" is ticked (suggested secret fields tick it for you).

## Other protections
- Sessions: random token (hash stored), HttpOnly, SameSite=Strict, idle and absolute expiry, rotated on sign-in and passphrase change.
- CSRF: exact Origin check plus a per-session token.
- XSS: nonce-based Content-Security-Policy, React escaping, only http(s) links, no SVG uploads.
- SQL injection: parameterised values; column names come only from code constants.
- Brute force: database-backed limits on sign-in, reauthentication, passphrase change and secret reveals.
- Reauthentication with the admin passphrase (within 10 minutes) for permanent deletion of brands or accounts. Archiving, announcement deletion and unlinking do not ask.
- Secrets are sent to the browser one at a time, on request, and each view or copy is audited. Revealed values re-hide after 30 seconds. Copied values stay on the clipboard until you copy something else.
- API errors log only the error type, never request bodies.

## Known limits
- No individual identities: the audit shows "admin" for the administrator and an anonymous browser ID for viewers. Anyone who knows the passphrase is a viewer. **Change it whenever someone leaves the team**, and rotate the client passwords they could see.
- A viewer can copy anything they are allowed to see.
- Without `TRUST_PROXY=true`, strangers can temporarily exhaust the shared viewer sign-in limit. Authorized admin browsers have their own limit.
- No built-in key-rotation command for `VAULT_MASTER_KEY`. Changing `PASSWORD_PEPPER` invalidates the passphrase hash.
- Notifications are in-app only (no email or push).
- No independent penetration test has been done. Get one before relying on this for high-value client credentials. Consider putting the app behind a VPN or an IP allowlist.
