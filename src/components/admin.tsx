"use client";
import Link from "next/link";
import { useState } from "react";
import { AtSign, Clock, FolderKanban, Globe, KeyRound, Layers, Megaphone, Plus, Share2 } from "lucide-react";
import type { Brand, Expiry, Facets, Update, AccountSummary } from "@/lib/types";
import { useApp, useData } from "./app";
import { ExpiryList, UpdateCard } from "./browse";
import { MouseButton, PassInput } from "./mouse";
import { Badge, Button, Check, Empty, ErrorBox, Label, Loading, Modal, PlatformIcon, SectionCard, buttonClass, fmtDate, fmtDateTime } from "./ui";

export const fileToBase64 = (f: File) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1]); r.onerror = rej; r.readAsDataURL(f); });
const ACTIONS: Record<string, string> = { "account.create": "Account created", "account.update": "Account updated", "account.delete": "Account deleted", "account.archive": "Account archived", "account.restore": "Account restored", "account.move": "Account moved", "account.duplicate": "Account duplicated", "credential.update": "Credential changed", "brand.create": "Brand created", "brand.update": "Brand updated", "brand.delete": "Brand deleted", "brand.archive": "Brand archived", "brand.restore": "Brand restored", "security.passphrase_changed.admin": "Admin passphrase changed", "security.passphrase_changed.viewer": "Viewer passphrase changed", "link.create": "Accounts linked", "link.delete": "Accounts unlinked", "update.create": "Announcement created", "update.edit": "Announcement edited", "update.delete": "Announcement deleted", "settings.update": "Settings changed" };

export function Dashboard() {
  const { data, error } = useData<{ stats: Record<string, number>; activity: { at: string; actor_ref: string; action: string; detail: string }[]; recent: { id: string; name: string; platform: string; brand_name: string | null; created_at: string }[]; expirations: Expiry[] }>("dashboard");
  if (!data) return error ? <ErrorBox message={error} /> : <Loading />;
  const cards: [string, string, React.ElementType, string][] = [
    ["Total brands", "brands", FolderKanban, "bg-orange-50 text-orange-600"], ["Total accounts", "accounts", Layers, "bg-blue-50 text-blue-600"],
    ["Social media", "social", Share2, "bg-violet-50 text-violet-600"], ["Email accounts", "email", AtSign, "bg-sky-50 text-sky-600"],
    ["Advertising", "advertising", Megaphone, "bg-amber-50 text-amber-600"], ["Websites & domains", "web", Globe, "bg-emerald-50 text-emerald-600"],
    ["Added (30 days)", "recently_added", Clock, "bg-slate-100 text-slate-600"], ["Credentials updated (30 days)", "recent_credentials", KeyRound, "bg-rose-50 text-rose-600"],
  ];
  return <>
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h1 className="text-2xl font-bold">Dashboard</h1><p className="text-sm text-muted">Overview of the agency's digital assets.</p></div>
      <div className="flex gap-2"><Link href="/admin/brands/new" className={buttonClass("outline")}><Plus size={15} />New brand</Link><Link href="/admin/accounts/new" className={buttonClass()}><Plus size={15} />New account</Link></div></div>
    <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">{cards.map(([label, key, Icon, tone]) => <div key={key} className="card p-4">
      <div className="flex items-start justify-between gap-2"><p className="text-xs font-medium text-muted">{label}</p><span className={`rounded-lg p-2 ${tone}`}><Icon size={16} /></span></div>
      <p className="mt-1 text-2xl font-bold">{data.stats[key]}</p></div>)}</div>
    <div className="grid items-start gap-6 lg:grid-cols-2">
      <SectionCard title="Recent activity">{!data.activity.length ? <p className="text-sm text-muted">Nothing yet.</p> : <ul className="divide-y divide-line">{data.activity.map((a, i) => <li key={i} className="py-2.5 text-sm">
        <div className="flex justify-between gap-3"><span className="font-medium">{ACTIONS[a.action] ?? a.action}</span><span className="shrink-0 text-xs text-muted">{fmtDateTime(a.at)}</span></div><p className="truncate text-xs text-muted">{[a.detail, a.actor_ref].filter(Boolean).join(" · ")}</p></li>)}</ul>}</SectionCard>
      <div className="space-y-6"><SectionCard title="Expirations and renewals"><ExpiryList items={data.expirations} /></SectionCard>
        <SectionCard title="Recently added accounts">{!data.recent.length ? <p className="text-sm text-muted">No accounts yet. Start by creating a brand.</p> : <ul className="space-y-3">{data.recent.map((a) => <li key={a.id}><Link href={`/vault/accounts/${a.id}`} className="flex items-center gap-3"><PlatformIcon platform={a.platform} size="sm" /><span className="flex-1 truncate text-sm font-medium">{a.name}</span><span className="text-xs text-muted">{a.brand_name} · {fmtDate(a.created_at)}</span></Link></li>)}</ul>}</SectionCard></div>
    </div></>;
}

export function ConfirmDelete({ what, onConfirm, onClose }: { what: string; onConfirm: () => void; onClose: () => void }) {
  return <Modal title="Delete permanently?" onClose={onClose}><p className="text-sm text-muted">{what} This cannot be undone. Archive it instead if you may need it again.</p>
    <div className="mt-5 flex justify-end gap-2"><Button variant="outline" onClick={onClose}>Cancel</Button><Button variant="danger" onClick={() => { onClose(); onConfirm(); }}>Delete permanently</Button></div></Modal>;
}

export function ManageBrands() {
  const { api, toast } = useApp();
  const [archived, setArchived] = useState(false); const [del, setDel] = useState<Brand | null>(null);
  const { data, error, reload } = useData<Brand[]>(`brands${archived ? "?archived=1" : ""}`);
  const run = (p: Promise<unknown>, ok: string) => p.then(() => { toast(ok); reload(); }, (e) => toast(e.message, true));
  return <><div className="flex flex-wrap items-center justify-between gap-3"><Check checked={archived} onChange={setArchived}>Show archived brands</Check><Link href="/admin/brands/new" className={buttonClass()}><Plus size={15} />New brand</Link></div>
    <ErrorBox message={error} />{!data ? <Loading /> : !data.length ? <Empty title={archived ? "No archived brands" : "No brands yet"} /> :
      <div className="card overflow-x-auto"><table className="w-full text-sm"><thead className="bg-soft text-left text-xs text-muted"><tr><th className="p-3">Brand</th><th className="p-3">Category</th><th className="p-3">Accounts</th><th className="p-3 text-right">Actions</th></tr></thead>
        <tbody className="divide-y divide-line">{data.map((b) => <tr key={b.id}><td className="p-3"><Link className="font-medium hover:text-brand-dark" href={`/vault/brands/${b.id}`}>{b.name}</Link> {b.hidden_from_viewers && <Badge tone="red">Hidden</Badge>}</td><td className="p-3 text-muted">{b.category || "—"}</td><td className="p-3">{b.account_count}</td>
          <td className="p-3"><div className="flex justify-end gap-2"><Link className={buttonClass("outline")} href={`/admin/brands/${b.id}`}>Edit</Link>
            <Button variant="outline" onClick={() => run(api(`brands/${b.id}/archive`, { method: "POST", body: { archived: !archived } }), archived ? "Brand restored" : "Brand archived")}>{archived ? "Restore" : "Archive"}</Button>
            <Button variant="danger" onClick={() => setDel(b)}>Delete</Button></div></td></tr>)}</tbody></table></div>}
    {del && <ConfirmDelete what={`"${del.name}" and every account inside it will be erased.`} onClose={() => setDel(null)} onConfirm={() => run(api(`brands/${del.id}`, { method: "DELETE" }), "Brand deleted")} />}</>;
}

export function ManageAccounts() {
  const { api, toast } = useApp();
  const [archived, setArchived] = useState(false); const [q, setQ] = useState(""); const [del, setDel] = useState<AccountSummary | null>(null);
  const { data, error, reload } = useData<{ accounts: AccountSummary[] }>("search", { method: "POST", body: { q, archived } });
  const { data: brands } = useData<Brand[]>("brands");
  const run = (p: Promise<unknown>, ok: string) => p.then(() => { toast(ok); reload(); }, (e) => toast(e.message, true));
  return <><div className="flex flex-wrap items-center gap-3"><input className="input max-w-xs" placeholder="Search accounts…" aria-label="Search accounts" value={q} onChange={(e) => setQ(e.target.value)} />
    <Check checked={archived} onChange={setArchived}>Show archived</Check><Link href="/admin/accounts/new" className={buttonClass() + " ml-auto"}><Plus size={15} />New account</Link></div>
    <ErrorBox message={error} />{!data ? <Loading /> : !data.accounts.length ? <Empty title="No accounts" /> :
      <div className="card overflow-x-auto"><table className="w-full text-sm"><thead className="bg-soft text-left text-xs text-muted"><tr><th className="p-3">Account</th><th className="p-3">Brand (move)</th><th className="p-3">Updated</th><th className="p-3 text-right">Actions</th></tr></thead>
        <tbody className="divide-y divide-line">{data.accounts.map((a) => <tr key={a.id}><td className="p-3"><Link href={`/vault/accounts/${a.id}`} className="flex items-center gap-3"><PlatformIcon platform={a.platform} category={a.category} size="sm" /><span><span className="block font-medium">{a.name}</span><span className="text-xs text-muted">{a.platform}</span></span></Link></td>
          <td className="p-3"><select className="input !w-40" aria-label={`Move ${a.name} to brand`} value={a.brand_id ?? ""} onChange={(e) => run(api(`accounts/${a.id}/move`, { method: "POST", body: { brand_id: e.target.value || null } }), "Account moved")}><option value="">No brand</option>{brands?.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></td>
          <td className="whitespace-nowrap p-3 text-muted">{fmtDate(a.updated_at)}</td>
          <td className="p-3"><div className="flex justify-end gap-2"><Link className={buttonClass("outline")} href={`/admin/accounts/${a.id}`}>Edit</Link>
            <Button variant="outline" onClick={() => run(api(`accounts/${a.id}/duplicate`, { method: "POST" }), "Account duplicated")}>Duplicate</Button>
            <Button variant="outline" onClick={() => run(api(`accounts/${a.id}/archive`, { method: "POST", body: { archived: !archived } }), archived ? "Account restored" : "Account archived")}>{archived ? "Restore" : "Archive"}</Button>
            <Button variant="danger" onClick={() => setDel(a)}>Delete</Button></div></td></tr>)}</tbody></table></div>}
    {del && <ConfirmDelete what={`"${del.name}" and its credentials will be erased.`} onClose={() => setDel(null)} onConfirm={() => run(api(`accounts/${del.id}`, { method: "DELETE" }), "Account deleted")} />}</>;
}

type LinkRow = { id: string; relation: string; from_id: string; from_name: string; from_platform: string; to_id: string; to_name: string; to_platform: string };
export function LinkEditor({ fixed }: { fixed?: string }) {
  const { api, toast } = useApp();
  const { data: links, reload } = useData<LinkRow[]>("links");
  const { data: all } = useData<{ accounts: AccountSummary[] }>("search", { method: "POST", body: { limit: 1000 } });
  const [from, setFrom] = useState(""); const [to, setTo] = useState(""); const [relation, setRelation] = useState("Linked to");
  const source = fixed ?? from;
  const options = all?.accounts.map((a) => <option key={a.id} value={a.id}>{a.brand_name ? `${a.brand_name} · ` : ""}{a.name} ({a.platform})</option>);
  const run = (p: Promise<unknown>, ok: string) => p.then(() => { toast(ok); setTo(""); reload(); }, (e) => toast(e.message, true));
  const shown = links?.filter((l) => !fixed || l.from_id === fixed || l.to_id === fixed);
  return <div className="space-y-4">
    <div className="grid items-end gap-3 md:grid-cols-[1fr_1fr_1fr_auto]">
      {!fixed && <Label label="Account"><select className="input" value={from} onChange={(e) => setFrom(e.target.value)}><option value="">Choose…</option>{options}</select></Label>}
      <Label label="Relationship"><input className="input" list="relations" value={relation} onChange={(e) => setRelation(e.target.value)} />
        <datalist id="relations">{["Linked to", "Recovery email", "Managed by Business Manager", "Hosted on", "Registered at", "Advertises for", "Signs in with"].map((r) => <option key={r} value={r} />)}</datalist></Label>
      <Label label="Connected account"><select className="input" value={to} onChange={(e) => setTo(e.target.value)}><option value="">Choose…</option>{options}</select></Label>
      <Button disabled={!source || !to || !relation.trim()} onClick={() => run(api("links", { method: "POST", body: { from_id: source, to_id: to, relation } }), "Accounts linked")}>Link</Button></div>
    {!shown?.length ? <p className="text-sm text-muted">No relationships yet.</p> : <ul className="divide-y divide-line">{shown.map((l) => <li key={l.id} className="flex flex-wrap items-center gap-2 py-2.5 text-sm">
      <Link className="font-medium" href={`/vault/accounts/${l.from_id}`}>{l.from_name}</Link><Badge tone="orange">{l.relation}</Badge><Link className="font-medium" href={`/vault/accounts/${l.to_id}`}>{l.to_name}</Link>
      <Button variant="ghost" className="ml-auto" onClick={() => run(api(`links/${l.id}`, { method: "DELETE" }), "Unlinked")}>Unlink</Button></li>)}</ul>}
  </div>;
}

export function CustomFieldsPage() {
  const { data, error } = useData<{ id: string; label: string; field_type: string; is_secret: boolean; viewer_visible: boolean; account_id: string; account_name: string; brand_name: string | null }[]>("custom-fields");
  if (!data) return error ? <ErrorBox message={error} /> : <Loading />;
  return <><p className="text-sm text-muted">All custom fields across accounts. Open an account to add, edit, delete or reorder its fields.</p>
    {!data.length ? <Empty title="No custom fields yet"><Link className="text-brand-dark underline" href="/admin/accounts">Open an account</Link> and add one.</Empty> :
      <div className="card overflow-x-auto"><table className="w-full text-sm"><thead className="bg-soft text-left text-xs text-muted"><tr><th className="p-3">Label</th><th className="p-3">Type</th><th className="p-3">Account</th><th className="p-3">Visibility</th><th /></tr></thead><tbody className="divide-y divide-line">{data.map((f) => <tr key={f.id}>
        <td className="p-3 font-medium">{f.label}</td><td className="p-3 text-muted">{f.field_type}{f.is_secret ? " · encrypted" : ""}</td><td className="p-3">{f.brand_name ? `${f.brand_name} · ` : ""}{f.account_name}</td><td className="p-3"><Badge tone={f.viewer_visible ? "green" : "red"}>{f.viewer_visible ? "Viewers" : "Admin only"}</Badge></td>
        <td className="p-3 text-right"><Link className="font-semibold text-brand-dark" href={`/admin/accounts/${f.account_id}`}>Edit</Link></td></tr>)}</tbody></table></div>}</>;
}

const emptyUpdate = () => ({ title: "", description: "", author: "Administrator", update_date: new Date().toISOString().slice(0, 10), category: "General", priority: "normal", brand_id: "", account_id: "", restricted: false, published: true });
export function ManageUpdates() {
  const { api, toast } = useApp();
  const { data, error, reload } = useData<Update[]>("updates");
  const { data: brands } = useData<Brand[]>("brands");
  const { data: accounts } = useData<{ accounts: AccountSummary[] }>("search", { method: "POST", body: { limit: 1000 } });
  const [form, setForm] = useState<(ReturnType<typeof emptyUpdate> & { id?: string; attachment?: { name: string; data: string } | null }) | null>(null);
  const [err, setErr] = useState(""); const [del, setDel] = useState<Update | null>(null);
  const set = (k: string, v: unknown) => setForm((f) => f && { ...f, [k]: v });
  const save = () => { const { id, ...body } = form!; api(id ? `updates/${id}` : "updates", { method: id ? "PUT" : "POST", body: { ...body, brand_id: body.brand_id || null, account_id: body.account_id || null } }).then(() => { setForm(null); toast("Update saved"); reload(); }, (e) => setErr(e.message)); };
  return <><div className="flex justify-end"><Button onClick={() => { setErr(""); setForm(emptyUpdate()); }}><Plus size={15} />New update</Button></div><ErrorBox message={error} />
    {!data ? <Loading /> : !data.length ? <Empty title="No updates yet" /> : <div className="space-y-4">{data.map((u) => <UpdateCard key={u.id} u={u} actions={<>
      <Button variant="outline" onClick={() => { setErr(""); setForm({ id: u.id, title: u.title, description: u.description, author: u.author, update_date: u.update_date, category: u.category, priority: u.priority, brand_id: u.brand_id ?? "", account_id: u.account_id ?? "", restricted: u.restricted, published: u.published }); }}>Edit</Button>
      <Button variant="danger" onClick={() => setDel(u)}>Delete</Button></>} />)}</div>}
    {del && <ConfirmDelete what={`The update "${del.title}" will be erased.`} onClose={() => setDel(null)} onConfirm={() => api(`updates/${del.id}`, { method: "DELETE" }).then(reload, (e) => toast(e.message, true))} />}
    {form && <Modal wide title={form.id ? "Edit update" : "New update"} onClose={() => setForm(null)}><div className="grid gap-3 sm:grid-cols-2">
      <Label label="Title" className="sm:col-span-2"><input className="input" value={form.title} onChange={(e) => set("title", e.target.value)} /></Label>
      <Label label="Description" className="sm:col-span-2" hint="Never paste passwords or codes here."><textarea className="input" rows={4} value={form.description} onChange={(e) => set("description", e.target.value)} /></Label>
      <Label label="Date"><input type="date" className="input" value={form.update_date} onChange={(e) => set("update_date", e.target.value)} /></Label>
      <Label label="Author"><input className="input" value={form.author} onChange={(e) => set("author", e.target.value)} /></Label>
      <Label label="Category"><input className="input" value={form.category} onChange={(e) => set("category", e.target.value)} /></Label>
      <Label label="Priority"><select className="input" value={form.priority} onChange={(e) => set("priority", e.target.value)}><option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option></select></Label>
      <Label label="Related brand"><select className="input" value={form.brand_id} onChange={(e) => set("brand_id", e.target.value)}><option value="">None</option>{brands?.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></Label>
      <Label label="Related account"><select className="input" value={form.account_id} onChange={(e) => set("account_id", e.target.value)}><option value="">None</option>{accounts?.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></Label>
      <Label label="Attachment (optional, max 2 MB)" className="sm:col-span-2"><input type="file" className="text-sm" onChange={async (e) => { const f = e.target.files?.[0]; if (!f) return; if (f.size > 2_000_000) return setErr("Attachments are limited to 2 MB."); set("attachment", { name: f.name, data: await fileToBase64(f) }); }} /></Label>
      {form.id && <Check checked={form.attachment === null} onChange={(v) => set("attachment", v ? null : undefined)}>Remove existing attachment</Check>}
      <Check checked={form.published} onChange={(v) => set("published", v)}>Published</Check><Check checked={form.restricted} onChange={(v) => set("restricted", v)}>Admin only</Check>
      <div className="sm:col-span-2"><ErrorBox message={err} /></div><div className="flex justify-end gap-2 sm:col-span-2"><Button variant="outline" onClick={() => setForm(null)}>Cancel</Button><Button onClick={save}>Save</Button></div></div></Modal>}</>;
}

export function SecurityPage() {
  const { api, toast } = useApp();
  const { data, error, reload } = useData<{ security: { admin_passphrase_is_initial: boolean; admin_changed_at: string; viewer_passphrase_is_initial: boolean; viewer_changed_at: string }; sessions: { role: string; n: number }[] }>("security/overview");
  if (!data) return error ? <ErrorBox message={error} /> : <Loading />;
  const run = (p: Promise<unknown>, ok: string) => p.then(() => { toast(ok); reload(); }, (e) => toast(e.message, true));
  const row = (label: string, initial: boolean, changed: string) => <li className="flex flex-wrap items-center gap-3 py-2.5 text-sm"><span className="w-40 font-medium">{label}</span>
    {initial ? <Badge tone="red">Starter passphrase still in use</Badge> : <span className="text-muted">Last changed {fmtDateTime(changed)}</span>}</li>;
  return <>
    <SectionCard title="Passphrases" action={<Link className={buttonClass()} href="/admin/security/passphrase">Change a passphrase</Link>}>
      <ul className="divide-y divide-line">{row("Administrator", data.security.admin_passphrase_is_initial, data.security.admin_changed_at)}{row("Viewer", data.security.viewer_passphrase_is_initial, data.security.viewer_changed_at)}</ul>
      <p className="mt-3 text-sm text-muted">Give the viewer passphrase to your team. Keep the administrator passphrase for yourself.</p></SectionCard>
    <SectionCard title="Active sessions" action={<Button variant="outline" onClick={() => run(api("security/signout-all", { method: "POST" }), "Other sessions signed out")}>Sign out all others</Button>}>
      <p className="text-sm text-muted">{data.sessions.map((s) => `${s.n} ${s.role}`).join(" · ") || "None"}</p></SectionCard></>;
}

export function PassphrasePage() {
  const { api, toast, setCsrf } = useApp();
  const [target, setTarget] = useState<"viewer" | "admin">("viewer");
  const [v, setV] = useState({ current: "", next: "", confirm: "" }); const [err, setErr] = useState(""); const [busy, setBusy] = useState(false); const [done, setDone] = useState("");
  const label = target === "admin" ? "administrator" : "viewer";
  const change = () => { setBusy(true); setErr(""); setDone("");
    api("security/passphrase", { method: "POST", body: { target, ...v } }).then(() => {
      setDone(`The ${label} passphrase was changed.`); setV({ current: "", next: "", confirm: "" });
      toast(`The ${label} passphrase was changed. ${target === "admin" ? "Other administrator sessions" : "All viewers"} were signed out.`);
      if (target === "admin") setTimeout(setCsrf, 2500);
    }, (e) => setErr(e.message)).finally(() => setBusy(false)); };
  return <div className="max-w-md"><SectionCard title="Change a passphrase"><div className="space-y-3">
    <Label label="Which passphrase?"><select className="input" value={target} onChange={(e) => { setTarget(e.target.value as "viewer" | "admin"); setDone(""); setErr(""); }}>
      <option value="viewer">Viewer passphrase (the one your team uses)</option><option value="admin">Administrator passphrase (yours)</option></select></Label>
    <p className="text-sm text-muted">The two passphrases must be different. Use at least 12 characters, ideally four or more random words. {target === "admin" ? "Other administrator sessions are signed out." : "All viewers are signed out and need the new passphrase."}</p>
    <PassInput label="Your current ADMIN passphrase" value={v.current} onChange={(current) => setV({ ...v, current })} />
    <PassInput label={`New ${label} passphrase`} value={v.next} onChange={(next) => setV({ ...v, next })} />
    <PassInput label={`Confirm new ${label} passphrase`} value={v.confirm} onChange={(confirm) => setV({ ...v, confirm })} />
    <ErrorBox message={err} />{done && <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{done}</p>}
    <MouseButton disabled={busy || !v.current || !v.next || !v.confirm} onMouseConfirm={change}>Save new passphrase</MouseButton></div></SectionCard></div>;
}

export function AuditPage() {
  const [kind, setKind] = useState(""); const [before, setBefore] = useState<number[]>([]);
  const qs = new URLSearchParams({ ...(kind && { kind }), ...(before.length && { before: String(before.at(-1)) }) } as Record<string, string>).toString();
  const { data, error } = useData<{ id: string; at: string; actor_role: string; actor_ref: string; action: string; detail: string }[]>(`audit?${qs}`);
  return <><select className="input !w-60" aria-label="Filter events" value={kind} onChange={(e) => { setKind(e.target.value); setBefore([]); }}><option value="">All events</option>{[["account", "Accounts"], ["credential", "Credential changes"], ["brand", "Brands"], ["secret", "Secret views and copies"], ["login", "Sign-ins"], ["security", "Security settings"], ["link", "Relationships"], ["update", "Announcements"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
    <ErrorBox message={error} />{!data ? <Loading /> : <div className="card overflow-x-auto"><table className="w-full text-sm"><thead className="bg-soft text-left text-xs text-muted"><tr><th className="p-3">When</th><th className="p-3">Who</th><th className="p-3">Action</th><th className="p-3">Detail</th></tr></thead><tbody className="divide-y divide-line">{data.map((r) => <tr key={r.id}><td className="whitespace-nowrap p-3 text-muted">{fmtDateTime(r.at)}</td><td className="p-3">{r.actor_role}<span className="block text-xs text-muted">{r.actor_ref}</span></td><td className="p-3 font-mono text-xs">{r.action}</td><td className="p-3 text-muted">{r.detail}</td></tr>)}</tbody></table></div>}
    <div className="flex gap-2"><Button variant="outline" disabled={!before.length} onClick={() => setBefore(before.slice(0, -1))}>Newer</Button><Button variant="outline" disabled={!data || data.length < 100} onClick={() => setBefore([...before, Number(data!.at(-1)!.id)])}>Older</Button></div></>;
}

export function SettingsPage() {
  const { api, toast } = useApp();
  const { data } = useData<{ idle_minutes: number; session_hours: number; reminder_days: number }>("settings");
  const { data: facets, reload } = useData<Facets>("facets");
  const [draft, setDraft] = useState<Record<string, string>>({}); const [cat, setCat] = useState({ name: "", scope: "account" });
  if (!data) return <Loading />;
  const val = (k: keyof typeof data) => draft[k] ?? String(data[k]);
  const run = (p: Promise<unknown>, ok: string) => p.then(() => { toast(ok); reload(); }, (e) => toast(e.message, true));
  return <><SectionCard title="Sessions and reminders"><div className="grid gap-3 sm:grid-cols-3">{([["idle_minutes", "Idle timeout (minutes)"], ["session_hours", "Maximum session (hours)"], ["reminder_days", "Expiry reminders (days ahead)"]] as const).map(([k, l]) => <Label key={k} label={l}><input type="number" className="input" value={val(k)} onChange={(e) => setDraft({ ...draft, [k]: e.target.value })} /></Label>)}</div>
    <Button className="mt-4" onClick={() => run(api("settings", { method: "PUT", body: { idle_minutes: +val("idle_minutes"), session_hours: +val("session_hours"), reminder_days: +val("reminder_days") } }), "Settings saved")}>Save settings</Button></SectionCard>
    <SectionCard title="Categories"><div className="flex flex-wrap items-end gap-3"><Label label="New category"><input className="input" value={cat.name} onChange={(e) => setCat({ ...cat, name: e.target.value })} /></Label><Label label="Used for"><select className="input" value={cat.scope} onChange={(e) => setCat({ ...cat, scope: e.target.value })}><option value="account">Accounts</option><option value="brand">Brands</option></select></Label><Button disabled={!cat.name.trim()} onClick={() => run(api("categories", { method: "POST", body: cat }).then(() => setCat({ ...cat, name: "" })), "Category added")}>Add</Button></div>
      {["account", "brand"].map((s) => <div key={s} className="mt-4"><p className="mb-2 text-xs font-medium text-muted">{s === "account" ? "Account" : "Brand"} categories</p><div className="flex flex-wrap gap-2">{facets?.categories.filter((c) => c.scope === s).map((c) => <span key={c.id} className="inline-flex items-center gap-1 rounded-full border border-line py-1 pl-3 pr-1 text-xs">{c.name}<button type="button" aria-label={`Delete category ${c.name}`} className="rounded-full px-1.5 text-muted hover:bg-soft" onClick={() => run(api(`categories/${c.id}`, { method: "DELETE" }), "Category removed")}>×</button></span>)}</div></div>)}</SectionCard></>;
}
