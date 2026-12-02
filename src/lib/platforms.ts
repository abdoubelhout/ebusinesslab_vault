export type FieldType = "text" | "password" | "email" | "url" | "phone" | "number" | "date" | "multiline";
export type Section = "general" | "login" | "identification" | "recovery" | "custom";
export type Preset = { label: string; type: FieldType; section: Section; secret?: boolean; remind?: boolean };

const f = (section: Section, type: FieldType, labels: string[], extra: Partial<Preset> = {}) => labels.map((label) => ({ label, type, section, ...extra }));

const LOGIN = [...f("login", "text", ["Username"]), ...f("login", "email", ["Email"]), ...f("login", "password", ["Password"], { secret: true }), ...f("login", "phone", ["Phone number"])];
const SOCIAL = [...LOGIN, ...f("general", "text", ["Account ID", "Profile ID", "Page ID", "Channel ID", "Business account ID", "Business Manager ID"])];
const ADS = [...LOGIN, ...f("general", "text", ["Business ID", "Advertising account ID", "Pixel ID", "Tracking ID", "Billing reference"])];
const TECH = [...LOGIN,
  ...f("general", "url", ["Website URL", "Admin URL"]), ...f("general", "text", ["Domain", "Hosting provider", "Server address", "Database name"]),
  ...f("general", "number", ["Port"]), ...f("login", "password", ["API key", "API secret"], { secret: true }),
  ...f("general", "date", ["Expiration date", "Renewal date"], { remind: true }), ...f("general", "multiline", ["Technical notes"])];

export const AUTH_PRESETS: Preset[] = [
  ...f("identification", "text", ["Authenticator app", "Security key"]),
  ...f("identification", "password", ["2FA secret", "Secondary password"], { secret: true }),
  ...f("identification", "multiline", ["Backup codes"], { secret: true }),
  ...f("recovery", "email", ["Recovery email"]), ...f("recovery", "phone", ["Recovery phone"]),
  ...f("recovery", "multiline", ["Recovery codes"], { secret: true }), ...f("recovery", "password", ["Recovery link"], { secret: true }),
];
export const AUTH_METHODS = ["Email and password", "Username and password", "Phone and password", "Google login", "Facebook login", "Apple login", "Microsoft login", "Two-factor authentication", "Authenticator app", "Security key", "Backup codes", "Other"];

const GROUPS: [string, string, Preset[]][] = [
  ["Social media", "Instagram|Facebook Page|Facebook Profile|TikTok|YouTube|LinkedIn|LinkedIn Company Page", SOCIAL],
  ["Email", "Gmail|Email|Google Account", LOGIN],
  ["Advertising", "Meta Business Manager|Meta Ads|TikTok Ads|Google Ads|Google Analytics|Google Search Console|LinkedIn Campaign Manager|Other Advertising", ADS],
  ["Website & domain", "Website|Domain|Hosting|WordPress", TECH],
  ["Technical", "cPanel|FTP / SFTP|Database|Cloud Service|API Credentials|SSL Certificate", TECH],
  ["Software", "Software|Subscription", TECH],
  ["Other", "Other", LOGIN],
];
export const PLATFORMS = GROUPS.flatMap(([category, names, presets]) => names.split("|").map((name) => ({ name, category, presets })));
export const platformInfo = (name: string) => PLATFORMS.find((p) => p.name === name);
