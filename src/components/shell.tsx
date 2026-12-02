"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Bell, Clock, Compass, FolderKanban, History, KeyRound, LayoutDashboard, Link2, LogOut, Megaphone, Menu, Search, Settings, Shield, Star, Tags, UserRound, Layers, ListPlus } from "lucide-react";
import { useApp, useData } from "./app";
import { cx } from "./ui";

type Item = [string, string, React.ElementType];
const BROWSE: Item[] = [
  ["/vault", "My Digital Assets", Compass], ["/vault/brands", "Brands", FolderKanban], ["/vault/accounts", "Accounts", Layers],
  ["/vault/favorites", "Favorites", Star], ["/vault/recent", "Recently accessed", Clock], ["/vault/updates", "Updates", Megaphone],
  ["/vault/notifications", "Notifications", Bell], ["/vault/profile", "Profile & session", UserRound],
];
const ADMIN: Item[] = [
  ["/admin", "Dashboard", LayoutDashboard], ["/admin/brands", "Brand management", FolderKanban], ["/admin/accounts", "Account management", Layers],
  ["/admin/relationships", "Relationships", Link2], ["/admin/fields", "Custom fields", ListPlus], ["/admin/updates", "Announcements", Megaphone],
  ["/admin/security", "Security", Shield], ["/admin/security/passphrase", "Change passphrase", KeyRound], ["/admin/audit", "Audit history", History],
  ["/admin/settings", "Configuration", Settings],
];

export function Shell({ children }: { children: React.ReactNode }) {
  const { me, api } = useApp();
  const path = usePathname(); const router = useRouter();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [path]);
  const admin = me.role === "admin";
  const all = [...(admin ? ADMIN : []), ...BROWSE];
  const active = all.filter(([h]) => path === h || (h !== "/vault" && h !== "/admin" && path.startsWith(h + "/")))
    .sort((a, b) => b[0].length - a[0].length)[0];
  const title = active?.[1] ?? (path === "/vault/search" ? "Search results" : "Private Vault");

  const { data: n } = useData<{ items: { created_at: string }[]; expirations: unknown[] }>("notifications");
  const [seen, setSeen] = useState("");
  useEffect(() => { try { setSeen(localStorage.getItem("ebl:seen") ?? ""); } catch {} }, [path]);
  const unread = (n?.items.filter((i) => i.created_at > seen).length ?? 0);

  const group = (label: string, items: Item[]) => <div className="mb-4">
    <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted/70">{label}</p>
    {items.map(([href, text, Icon]) => <Link key={href} href={href} aria-current={active?.[0] === href ? "page" : undefined}
      className={cx("flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm", active?.[0] === href ? "bg-brand-soft font-medium text-brand-dark" : "text-muted hover:bg-soft hover:text-navy")}>
      <Icon size={16} />{text}</Link>)}
  </div>;

  return <div className="min-h-screen lg:pl-60">
    {open && <div className="fixed inset-0 z-30 bg-navy/20 lg:hidden" onClick={() => setOpen(false)} />}
    <aside className={cx("fixed inset-y-0 left-0 z-40 w-60 overflow-y-auto border-r border-line bg-white p-3 transition-transform lg:translate-x-0", open ? "translate-x-0" : "-translate-x-full")}>
      <div className="mb-5 flex h-16 items-center px-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/logo.png" alt="EBusinessLab" className="max-h-12 max-w-full object-contain" />
      </div>
      <nav>{admin && group("Administration", ADMIN)}{group(admin ? "Browse" : "Library", BROWSE)}</nav>
    </aside>
    <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-line bg-white px-4 sm:px-6">
      <button type="button" className="rounded p-1.5 lg:hidden" aria-label="Open menu" onClick={() => setOpen(true)}><Menu size={20} /></button>
      <p className="truncate text-base font-semibold">{title}</p>
      <div className="ml-auto flex items-center gap-2">
        {path !== "/vault" && <button type="button" onClick={() => router.push("/vault/search")} className="input hidden !w-56 items-center gap-2 text-muted md:flex"><Search size={15} />Search the vault…</button>}
        <button type="button" onClick={() => router.push("/vault/search")} className="rounded-lg p-2 md:hidden" aria-label="Search"><Search size={18} /></button>
        <Link href="/vault/notifications" aria-label={`Notifications, ${unread} unread`} className="relative rounded-lg p-2 text-muted hover:bg-soft"><Bell size={18} />
          {unread > 0 && <span className="absolute right-0.5 top-0.5 min-w-4 rounded-full bg-brand px-1 text-center text-[10px] font-semibold text-white">{unread > 99 ? "99+" : unread}</span>}</Link>
        <span className="hidden items-center gap-2 rounded-full border border-line py-1 pl-1 pr-3 text-xs sm:flex">
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand-soft text-brand-dark"><UserRound size={13} /></span>
          {admin ? "Administrator" : "Viewer · read only"}</span>
        <button type="button" aria-label="Sign out" title="Sign out" className="rounded-lg p-2 text-muted hover:bg-soft" onClick={() => api("auth/logout", { method: "POST" }).finally(() => window.location.replace("/"))}><LogOut size={18} /></button>
      </div>
    </header>
    {admin && me.initialPassphrase && <div className="border-b border-amber-200 bg-amber-50 px-6 py-2.5 text-sm text-amber-900">
      <strong>A starter passphrase is still in use.</strong> Change the admin and viewer passphrases before saving real client credentials. <Link className="font-semibold underline" href="/admin/security/passphrase">Change them now</Link></div>}
    <main className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">{children}</main>
  </div>;
}
