"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Bell, CalendarClock, Download, Search } from "lucide-react";
import type { AccountSummary, Brand, Expiry, Facets, Update } from "@/lib/types";
import { useApp, useData } from "./app";
import { AccountGrid, BrandGrid, BrandLogo } from "./cards";
import { Badge, Button, Empty, ErrorBox, Loading, PlatformIcon, SectionCard, cx, fmtDate, fmtDateTime } from "./ui";

type Results = { accounts: AccountSummary[]; brands: Brand[] };
export type Recent = { kind: "brand" | "account"; id: string; viewed_at: string; name: string; platform: string | null; brand_name: string | null };
const remember = (q: string) => { try { sessionStorage.setItem("ebl:q", q); } catch {} };
const recall = () => { try { return sessionStorage.getItem("ebl:q") ?? ""; } catch { return ""; } };
function useDebounced<T>(v: T, ms = 200) { const [d, setD] = useState(v); useEffect(() => { const t = setTimeout(() => setD(v), ms); return () => clearTimeout(t); }, [v, ms]); return d; }

/** Large search box with suggestions. Suggestions contain names only, never secrets. */
export function SearchBox({ value, onChange, onSubmit, suggest = true }: { value: string; onChange: (v: string) => void; onSubmit?: () => void; suggest?: boolean }) {
  const router = useRouter();
  const q = useDebounced(value.trim());
  const [open, setOpen] = useState(false); const [index, setIndex] = useState(-1);
  const { data } = useData<Results>(suggest && q ? "search" : null, { method: "POST", body: { q, limit: 6 } });
  const items = !q || !data ? [] : [
    ...data.brands.slice(0, 3).map((b) => ({ href: `/vault/brands/${b.id}`, name: b.name, sub: "Brand", platform: b.name, category: "" })),
    ...data.accounts.slice(0, 6).map((a) => ({ href: `/vault/accounts/${a.id}`, name: a.name, sub: [a.platform, a.brand_name].filter(Boolean).join(" · "), platform: a.platform, category: a.category })),
  ];
  useEffect(() => setIndex(-1), [q]);
  return <div className="relative">
    <Search size={20} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted" />
    <input className="input !rounded-xl !py-3.5 !pl-12 !text-base shadow-card" placeholder="Search for a brand, account, platform, email or ID..." aria-label="Search the vault"
      value={value} autoFocus autoComplete="off" maxLength={200}
      onChange={(e) => { onChange(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)}
      onKeyDown={(e) => {
        if (e.key === "ArrowDown") { e.preventDefault(); setIndex((i) => Math.min(i + 1, items.length - 1)); }
        if (e.key === "ArrowUp") { e.preventDefault(); setIndex((i) => Math.max(i - 1, -1)); }
        if (e.key === "Escape") setOpen(false);
        if (e.key === "Enter") { if (open && items[index]) router.push(items[index].href); else { setOpen(false); onSubmit?.(); } }
      }} />
    {open && items.length > 0 && <ul className="card absolute z-30 mt-2 w-full overflow-hidden py-1 shadow-lg">{items.map((s, i) =>
      <li key={s.href}><Link href={s.href} className={cx("flex items-center gap-3 px-4 py-2 hover:bg-soft", i === index && "bg-soft")}>
        <PlatformIcon platform={s.platform} category={s.category} size="sm" /><span className="truncate text-sm font-medium">{s.name}</span><span className="ml-auto truncate text-xs text-muted">{s.sub}</span></Link></li>)}</ul>}
  </div>;
}

const Chips = ({ facets, value, onChange }: { facets?: Facets; value: string; onChange: (v: string) => void }) =>
  <div className="flex flex-wrap gap-2">{facets?.platforms.slice(0, 12).map((p) =>
    <button type="button" key={p.v} aria-pressed={value === p.v} onClick={() => onChange(value === p.v ? "" : p.v)}
      className={cx("rounded-full border px-3 py-1 text-xs font-medium", value === p.v ? "border-orange-200 bg-brand-soft text-brand-dark" : "border-line text-muted hover:bg-soft")}>{p.v} <span className="opacity-60">{p.n}</span></button>)}</div>;

export function Home() {
  const router = useRouter();
  const [q, setQ] = useState(""); const [platform, setPlatform] = useState("");
  const dq = useDebounced(q.trim());
  const searching = !!(dq || platform);
  const { data: facets } = useData<Facets>("facets");
  const { data: results, error } = useData<Results>(searching ? "search" : null, { method: "POST", body: { q: dq, platform: platform || undefined } });
  const { data: brands } = useData<Brand[]>("brands");
  const { data: recents } = useData<Recent[]>("recents");
  return <>
    <div className="pt-2"><h1 className="text-2xl font-bold">My Digital Assets</h1><p className="mt-1 text-sm text-muted">Every brand, account and credential of the agency in one searchable library.</p></div>
    <SearchBox value={q} onChange={setQ} onSubmit={() => { remember(q); router.push("/vault/search"); }} />
    <Chips facets={facets} value={platform} onChange={setPlatform} />
    <ErrorBox message={error} />
    {searching ? (!results ? <Loading /> : <ResultList results={results} />) : <>
      {!!recents?.length && <section><h2 className="mb-3 text-sm font-semibold">Recently accessed</h2><RecentList items={recents.slice(0, 6)} /></section>}
      <section><h2 className="mb-3 text-sm font-semibold">Brands</h2>
        {!brands ? <Loading /> : brands.length ? <BrandGrid brands={brands} /> : <Empty title="No brands yet">Brands added by the administrator will appear here.</Empty>}</section>
    </>}
  </>;
}

const ResultList = ({ results }: { results: Results }) => !results.accounts.length && !results.brands.length
  ? <Empty title="No matching assets">Try a brand name, platform, email or ID.</Empty>
  : <div className="space-y-6">
    {results.brands.length > 0 && <section><h2 className="mb-3 text-sm font-semibold">Brands ({results.brands.length})</h2><BrandGrid brands={results.brands} /></section>}
    {results.accounts.length > 0 && <section><h2 className="mb-3 text-sm font-semibold">Accounts ({results.accounts.length})</h2><AccountGrid accounts={results.accounts} /></section>}
  </div>;

export function SearchResults() {
  const [q, setQ] = useState(""); const [ready, setReady] = useState(false);
  useEffect(() => { setQ(recall()); setReady(true); }, []);
  const dq = useDebounced(q.trim());
  useEffect(() => { if (ready) remember(q); }, [q, ready]);
  const { data, error } = useData<Results>(dq ? "search" : null, { method: "POST", body: { q: dq } });
  return <><SearchBox value={q} onChange={setQ} suggest={false} /><ErrorBox message={error} />
    {!dq ? <Empty title="Type to search">Search names, platforms, usernames, emails, IDs, websites, categories and tags.</Empty> : !data ? <Loading /> : <ResultList results={data} />}</>;
}

export function AccountBrowser({ favorites = false }: { favorites?: boolean }) {
  const [f, setF] = useState({ q: "", brand: "", platform: "", category: "", status: "", tag: "", updatedDays: "" });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLSelectElement | HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  const q = useDebounced(f.q);
  const body = { ...Object.fromEntries(Object.entries({ ...f, q }).filter(([, v]) => v)), updatedDays: f.updatedDays ? Number(f.updatedDays) : undefined, favorites: favorites || undefined };
  const { data, error } = useData<Results>("search", { method: "POST", body });
  const { data: facets } = useData<Facets>("facets");
  const { data: brands } = useData<Brand[]>("brands");
  const select = (k: keyof typeof f, all: string, options: [string, string][]) =>
    <select className="input" aria-label={all} value={f[k]} onChange={set(k)}><option value="">{all}</option>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>;
  return <>
    <div className="card grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
      <input className="input" placeholder="Filter by text…" aria-label="Filter by text" value={f.q} onChange={set("q")} />
      {select("brand", "All brands", brands?.map((b) => [b.id, b.name]) ?? [])}
      {select("platform", "All platforms", facets?.platforms.map((p) => [p.v, p.v]) ?? [])}
      {select("category", "All categories", facets?.categories.filter((c) => c.scope === "account").map((c) => [c.name, c.name]) ?? [])}
      {select("status", "Any status", facets?.statuses.map((s) => [s, s]) ?? [])}
      {select("tag", "All tags", facets?.tags.map((s) => [s, s]) ?? [])}
      {select("updatedDays", "Updated any time", [["7", "Updated in 7 days"], ["30", "Updated in 30 days"], ["90", "Updated in 90 days"]])}
    </div>
    <ErrorBox message={error} />
    {!data ? <Loading /> : data.accounts.length ? <AccountGrid accounts={data.accounts} /> : <Empty title={favorites ? "No favorites found" : "No accounts found"}>{favorites ? "Use the star on an account card to keep it here." : "Adjust the filters."}</Empty>}
  </>;
}

export function BrandBrowser() {
  const { data, error } = useData<Brand[]>("brands");
  const [q, setQ] = useState("");
  const list = data?.filter((b) => `${b.name} ${b.category} ${b.description}`.toLowerCase().includes(q.toLowerCase()));
  return <><input className="input max-w-sm" placeholder="Find a brand…" aria-label="Find a brand" value={q} onChange={(e) => setQ(e.target.value)} />
    <ErrorBox message={error} />{!list ? <Loading /> : list.length ? <BrandGrid brands={list} /> : <Empty title="No brands found" />}</>;
}

export function BrandDetail({ id }: { id: string }) {
  const { api, me } = useApp();
  const { data: brand, error } = useData<Brand>(`brands/${id}`);
  const { data } = useData<Results>("search", { method: "POST", body: { brand: id } });
  useEffect(() => { api("recents", { method: "POST", body: { kind: "brand", id } }).catch(() => {}); }, [api, id]);
  if (error) return <ErrorBox message={error} />;
  if (!brand || !data) return <Loading />;
  return <>
    <div className="card flex flex-wrap items-center gap-4 p-5"><BrandLogo brand={brand} className="h-16 w-16" />
      <div className="min-w-0 flex-1"><h1 className="text-xl font-bold">{brand.name}</h1><p className="text-sm text-muted">{brand.description}</p></div>
      {brand.category && <Badge tone="orange">{brand.category}</Badge>}
      {me.role === "admin" && <><Link className="text-sm font-semibold text-brand-dark" href={`/admin/brands/${id}`}>Edit brand</Link><Link className="text-sm font-semibold text-brand-dark" href={`/admin/accounts/new?brand=${id}`}>Add account</Link></>}</div>
    {data.accounts.length ? <AccountGrid accounts={data.accounts} showBrand={false} /> : <Empty title="No accounts in this brand yet" />}
  </>;
}

const RecentList = ({ items }: { items: Recent[] }) => <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{items.map((r) =>
  <Link key={r.kind + r.id} href={`/vault/${r.kind}s/${r.id}`} className="card flex items-center gap-3 p-3 hover:border-orange-200">
    <PlatformIcon platform={r.platform ?? r.name} size="sm" /><span className="min-w-0"><span className="block truncate text-sm font-medium">{r.name}</span>
      <span className="block truncate text-xs text-muted">{r.kind === "brand" ? "Brand" : [r.platform, r.brand_name].filter(Boolean).join(" · ")}</span></span></Link>)}</div>;

export function RecentPage() {
  const { api } = useApp();
  const { data, error, reload } = useData<Recent[]>("recents");
  return <><ErrorBox message={error} />{!data ? <Loading /> : !data.length ? <Empty title="Nothing viewed yet" /> : <>
    <div className="flex justify-end"><Button variant="outline" onClick={() => api("recents", { method: "DELETE" }).then(reload)}>Clear history</Button></div><RecentList items={data} /></>}</>;
}

export const ExpiryList = ({ items }: { items: Expiry[] }) => !items.length ? <p className="text-sm text-muted">No upcoming expirations or renewals.</p> :
  <ul className="divide-y divide-line">{items.map((e) => <li key={e.id}><Link href={`/vault/accounts/${e.account_id}`} className="flex items-center gap-3 py-2.5 text-sm hover:text-brand-dark">
    <CalendarClock size={16} className="text-muted" /><span className="min-w-0 flex-1 truncate">{e.account_name} · {e.label}</span><span className="text-xs text-muted">{fmtDate(e.due)}</span>
    <Badge tone={e.days < 0 ? "red" : e.days <= 14 ? "amber" : "gray"}>{e.days < 0 ? "Expired" : e.days === 0 ? "Today" : `${e.days} days`}</Badge></Link></li>)}</ul>;

export function NotificationsPage() {
  const { data, error } = useData<{ items: { id: string; message: string; account_id: string | null; update_id: string | null; created_at: string }[]; expirations: Expiry[] }>("notifications");
  useEffect(() => { if (data?.items[0]) try { localStorage.setItem("ebl:seen", data.items[0].created_at); } catch {} }, [data]);
  if (!data) return error ? <ErrorBox message={error} /> : <Loading />;
  return <><SectionCard title="Expirations and renewals"><ExpiryList items={data.expirations} /></SectionCard>
    <SectionCard title="Activity">{!data.items.length ? <p className="text-sm text-muted">No notifications yet.</p> : <ul className="divide-y divide-line">{data.items.map((n) =>
      <li key={n.id}><Link href={n.account_id ? `/vault/accounts/${n.account_id}` : n.update_id ? "/vault/updates" : "/vault/brands"} className="flex items-center gap-3 py-2.5 text-sm hover:text-brand-dark">
        <Bell size={15} className="text-muted" /><span className="flex-1">{n.message}</span><span className="text-xs text-muted">{fmtDateTime(n.created_at)}</span></Link></li>)}</ul>}</SectionCard></>;
}

export function UpdateCard({ u, actions }: { u: Update; actions?: React.ReactNode }) {
  return <article className="card p-5"><div className="flex flex-wrap items-center gap-2"><h2 className="mr-auto font-semibold">{u.title}</h2>
    {u.priority === "high" && <Badge tone="red">High priority</Badge>}{u.category && <Badge tone="orange">{u.category}</Badge>}
    {!u.published && <Badge tone="amber">Draft</Badge>}{u.restricted && <Badge tone="red">Admin only</Badge>}{actions}</div>
    <p className="mt-1 text-xs text-muted">{fmtDate(u.update_date)} · {u.author}</p>
    {u.description && <p className="mt-3 whitespace-pre-wrap text-sm">{u.description}</p>}
    <div className="mt-3 flex flex-wrap gap-4 text-xs font-medium text-brand-dark">
      {u.brand_id && <Link href={`/vault/brands/${u.brand_id}`}>{u.brand_name}</Link>}
      {u.account_id && <Link href={`/vault/accounts/${u.account_id}`}>{u.account_name}</Link>}
      {u.attachment_name && <a href={`/api/updates/${u.id}/attachment`} className="inline-flex items-center gap-1"><Download size={13} />{u.attachment_name}</a>}</div></article>;
}
export function UpdatesPage() {
  const { data, error } = useData<Update[]>("updates");
  const list = data?.filter((u) => u.published);
  return <><ErrorBox message={error} />{!list ? <Loading /> : list.length ? <div className="space-y-4">{list.map((u) => <UpdateCard key={u.id} u={u} />)}</div> : <Empty title="No updates published yet" />}</>;
}

export function ProfilePage() {
  const { me, api } = useApp();
  return <SectionCard title="Your session"><dl className="space-y-2 text-sm">
    <div className="flex gap-3"><dt className="w-32 text-muted">Role</dt><dd>{me.role === "admin" ? "Administrator" : "Viewer (read only)"}</dd></div>
  </dl><p className="mt-4 text-sm text-muted">Sessions end automatically after a period of inactivity. Favorites and recent items belong to this browser. Sign out when using a shared computer.</p>
    <div className="mt-4 flex gap-2"><Button onClick={() => api("auth/logout", { method: "POST" }).finally(() => window.location.replace("/"))}>Sign out</Button>
      <Button variant="outline" onClick={() => { try { localStorage.clear(); sessionStorage.clear(); } catch {} window.location.reload(); }}>Clear local preferences</Button></div></SectionCard>;
}
