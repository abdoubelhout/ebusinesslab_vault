"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Copy, ExternalLink, Eye, EyeOff, Pencil } from "lucide-react";
import type { Account, Field } from "@/lib/types";
import type { Section } from "@/lib/platforms";
import { useApp, useData } from "./app";
import { FavoriteButton } from "./cards";
import { Badge, CATEGORY_TONE, ErrorBox, Loading, PlatformIcon, SectionCard, StatusBadge, buttonClass, fmtDate, fmtDateTime } from "./ui";

const IconBtn = (p: React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) => {
  const { label, ...rest } = p;
  return <button type="button" aria-label={label} title={label} {...rest} className="rounded-md p-1.5 text-muted hover:bg-soft hover:text-navy" />;
};

function useCopy() {
  const { toast } = useApp();
  // ClipboardItem with a promise keeps the browser's "user gesture" while a secret is fetched (needed by Safari).
  return async (label: string, get: () => Promise<string> | string) => {
    try {
      const value = Promise.resolve(get());
      if (typeof ClipboardItem !== "undefined" && navigator.clipboard.write)
        await navigator.clipboard.write([new ClipboardItem({ "text/plain": value.then((v) => new Blob([v], { type: "text/plain" })) })]);
      else await navigator.clipboard.writeText(await value);
      toast(`${label} copied`);
    } catch (e) { toast((e as Error).message || "Copy failed", true); }
  };
}

function SecretView({ label, reveal, multiline }: { label: string; reveal: (purpose: "view" | "copy") => Promise<string>; multiline?: boolean }) {
  const [shown, setShown] = useState<string | null>(null);
  const { toast } = useApp(); const copy = useCopy();
  useEffect(() => { if (shown === null) return; const t = setTimeout(() => setShown(null), 30000); return () => clearTimeout(t); }, [shown]);
  return <div className="flex items-start gap-1">
    <span className={`min-w-0 flex-1 break-all font-mono text-sm ${multiline ? "whitespace-pre-wrap" : ""}`}>{shown ?? "••••••••••"}</span>
    <IconBtn label={`${shown === null ? "Show" : "Hide"} ${label}`} onClick={() => shown === null ? reveal("view").then(setShown, (e) => toast(e.message, true)) : setShown(null)}>{shown === null ? <Eye size={15} /> : <EyeOff size={15} />}</IconBtn>
    <IconBtn label={`Copy ${label}`} onClick={() => copy(label, () => reveal("copy"))}><Copy size={15} /></IconBtn>
  </div>;
}

function FieldRow({ f }: { f: Field }) {
  const { api } = useApp(); const copy = useCopy();
  const empty = f.is_secret ? !f.has_secret : !f.value;
  return <div className="grid gap-1 border-b border-line py-3 last:border-0 sm:grid-cols-[200px_1fr]">
    <div><p className="text-sm text-muted">{f.label}</p>{f.description && <p className="text-xs text-muted/70">{f.description}</p>}{!f.viewer_visible && <Badge tone="red">Admin only</Badge>}</div>
    {empty ? <p className="text-sm text-muted">—</p> : f.is_secret
      ? <SecretView label={f.label} multiline={f.field_type === "multiline"} reveal={(purpose) => api<{ value: string }>(`fields/${f.id}/reveal`, { method: "POST", body: { purpose } }).then((r) => r.value)} />
      : <div className="flex items-start gap-1">
        <span className="min-w-0 flex-1 whitespace-pre-wrap break-all text-sm">{f.field_type === "date" ? fmtDate(f.value) : f.value}</span>
        {f.field_type === "url" && <a aria-label={`Open ${f.label}`} href={f.value!} target="_blank" rel="noopener noreferrer" className="rounded-md p-1.5 text-muted hover:bg-soft"><ExternalLink size={15} /></a>}
        <IconBtn label={`Copy ${f.label}`} onClick={() => copy(f.label, () => f.value!)}><Copy size={15} /></IconBtn></div>}
  </div>;
}

export function AccountDetail({ id }: { id: string }) {
  const { api, me } = useApp();
  const { data: a, error } = useData<Account>(`accounts/${id}`);
  useEffect(() => { api("recents", { method: "POST", body: { kind: "account", id } }).catch(() => {}); }, [api, id]);
  if (error) return <ErrorBox message={error} />;
  if (!a || a.id !== id) return <Loading />;
  const section = (title: string, key: Section, extra?: React.ReactNode) => {
    const fields = a.fields.filter((f) => f.section === key);
    if (!fields.length && !extra) return null;
    return <SectionCard title={title}>{extra}{fields.map((f) => <FieldRow key={f.id} f={f} />)}</SectionCard>;
  };
  const info: [string, React.ReactNode][] = [
    ["Brand", a.brand_id ? <Link className="text-brand-dark" href={`/vault/brands/${a.brand_id}`}>{a.brand_name}</Link> : null],
    ["Platform", a.platform], ["Category", a.category], ["Account type", a.account_type], ["Owner", a.owner], ["Description", a.description],
    ["Tags", a.tags.length ? <span className="flex flex-wrap gap-1">{a.tags.map((t) => <Badge key={t}>{t}</Badge>)}</span> : null],
    ["Created", a.account_created_on ? fmtDate(a.account_created_on) : null], ["Added to vault", fmtDate(a.created_at)], ["Last updated", fmtDate(a.updated_at)],
  ];
  return <>
    <div className="card flex flex-wrap items-center gap-4 p-5"><PlatformIcon platform={a.platform} category={a.category} />
      <div className="min-w-0 flex-1 basis-48"><h1 className="break-words sm:truncate text-xl font-bold">{a.name}</h1><div className="mt-1 flex flex-wrap gap-1.5"><Badge tone={CATEGORY_TONE[a.category]}>{a.platform}</Badge><StatusBadge status={a.status} />{a.archived_at && <Badge tone="amber">Archived</Badge>}</div></div>
      <FavoriteButton id={a.id} initial={a.favorite} />
      {a.account_url && <a className={buttonClass("outline")} href={a.account_url} target="_blank" rel="noopener noreferrer"><ExternalLink size={15} />Open account</a>}
      {a.login_url && <a className={buttonClass("outline")} href={a.login_url} target="_blank" rel="noopener noreferrer"><ExternalLink size={15} />Open login page</a>}
      {me.role === "admin" && <Link className={buttonClass()} href={`/admin/accounts/${a.id}`}><Pencil size={15} />Manage</Link>}</div>
    <div className="grid items-start gap-6 lg:grid-cols-[1fr_320px]">
      <div className="space-y-6">
        <SectionCard title="General information"><dl>{info.filter(([, v]) => v).map(([k, v]) => <div key={k} className="grid gap-1 border-b border-line py-2.5 text-sm last:border-0 sm:grid-cols-[200px_1fr]"><dt className="text-muted">{k}</dt><dd className="break-words">{v}</dd></div>)}</dl>
          {a.fields.filter((f) => f.section === "general").map((f) => <FieldRow key={f.id} f={f} />)}</SectionCard>
        {section("Login credentials", "login")}
        {section("Identification methods", "identification", a.auth_methods.length ? <div className="flex flex-wrap gap-1.5 pb-2">{a.auth_methods.map((m) => <Badge key={m} tone="blue">{m}</Badge>)}</div> : null)}
        {section("Recovery methods", "recovery")}
        {section("Custom fields", "custom")}
        {a.has_notes && <SectionCard title="Notes"><SecretView label="Notes" multiline reveal={() => api<{ value: string }>(`accounts/${id}/notes`, { method: "POST" }).then((r) => r.value)} /></SectionCard>}
      </div>
      <div className="space-y-6">
        <SectionCard title="Connected accounts">{a.links.length ? <ul className="space-y-3">{a.links.map((l) => <li key={l.link_id}><Link href={`/vault/accounts/${l.id}`} className="flex items-center gap-3"><PlatformIcon platform={l.platform} size="sm" />
          <span className="min-w-0"><span className="block truncate text-sm font-medium">{l.name}</span><span className="block truncate text-xs text-muted">{l.relation}{l.brand_name ? ` · ${l.brand_name}` : ""}</span></span></Link></li>)}</ul> : <p className="text-sm text-muted">No connected accounts.</p>}</SectionCard>
        <SectionCard title="Update history">{a.history.length ? <ul className="space-y-3">{a.history.map((h, i) => <li key={i} className="text-sm"><p className="break-words">{h.message}</p><p className="text-xs text-muted">{fmtDateTime(h.at)}</p></li>)}</ul> : <p className="text-sm text-muted">No history yet.</p>}</SectionCard>
      </div>
    </div>
  </>;
}
