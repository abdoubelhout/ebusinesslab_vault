"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import type { Account, Brand, Facets, Field } from "@/lib/types";
import { AUTH_METHODS, AUTH_PRESETS, PLATFORMS, platformInfo, type FieldType, type Preset, type Section } from "@/lib/platforms";
import { useApp, useData } from "./app";
import { LinkEditor, fileToBase64 } from "./admin";
import { BrandLogo } from "./cards";
import { Button, Check, ErrorBox, Label, Loading, SectionCard, cx } from "./ui";

export function BrandForm({ id }: { id?: string }) {
  const { data, error } = useData<Brand>(id ? `brands/${id}` : null);
  if (id && !data) return error ? <ErrorBox message={error} /> : <Loading />;
  return <BrandFields key={id ?? "new"} brand={data} />;
}
function BrandFields({ brand }: { brand?: Brand }) {
  const { api, toast } = useApp(); const router = useRouter();
  const { data: facets } = useData<Facets>("facets");
  const [v, setV] = useState({ name: brand?.name ?? "", description: brand?.description ?? "", category: brand?.category ?? "", status: brand?.status ?? "", hidden_from_viewers: brand?.hidden_from_viewers ?? false });
  const [logo, setLogo] = useState<{ mime: string; data: string } | null | undefined>(undefined);
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  const save = () => { setBusy(true); api<{ id: string }>(brand ? `brands/${brand.id}` : "brands", { method: brand ? "PUT" : "POST", body: { ...v, logo } })
    .then((r) => { toast("Brand saved"); router.push(`/vault/brands/${r.id}`); }, (e) => { setErr(e.message); setBusy(false); }); };
  return <div className="max-w-2xl"><SectionCard title={brand ? "Edit brand" : "Create brand"}><div className="grid gap-4 sm:grid-cols-2">
    <Label label="Brand name (required)" className="sm:col-span-2"><input className="input" value={v.name} maxLength={120} onChange={(e) => setV({ ...v, name: e.target.value })} /></Label>
    <Label label="Description" className="sm:col-span-2"><textarea className="input" rows={3} value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} /></Label>
    <Label label="Category"><input className="input" list="brand-cats" value={v.category} onChange={(e) => setV({ ...v, category: e.target.value })} /><datalist id="brand-cats">{facets?.categories.filter((c) => c.scope === "brand").map((c) => <option key={c.id} value={c.name} />)}</datalist></Label>
    <Label label="Status"><input className="input" list="statuses" value={v.status} onChange={(e) => setV({ ...v, status: e.target.value })} /><datalist id="statuses"><option value="Active" /><option value="Paused" /><option value="Former client" /></datalist></Label>
    <div className="sm:col-span-2"><span className="mb-1 block text-xs font-medium text-muted">Logo (PNG, JPEG or WebP, max 1 MB)</span><div className="flex flex-wrap items-center gap-3">
      {brand?.has_logo && logo === undefined && <BrandLogo brand={brand} />}
      <input type="file" accept="image/png,image/jpeg,image/webp" aria-label="Brand logo" className="text-sm" onChange={async (e) => { const f = e.target.files?.[0]; if (!f) return; if (f.size > 1_000_000) return setErr("Logo must be under 1 MB."); setLogo({ mime: f.type, data: await fileToBase64(f) }); }} />
      {brand?.has_logo && <Button variant="ghost" onClick={() => setLogo(null)}>{logo === null ? "Logo will be removed" : "Remove logo"}</Button>}</div></div>
    <Check checked={v.hidden_from_viewers} onChange={(x) => setV({ ...v, hidden_from_viewers: x })}>Hide this brand from viewers</Check>
    <div className="sm:col-span-2"><ErrorBox message={err} /></div>
    <div className="flex gap-2 sm:col-span-2"><Button disabled={busy || !v.name.trim()} onClick={save}>Save brand</Button><Button variant="outline" onClick={() => router.back()}>Cancel</Button></div></div></SectionCard></div>;
}

type Draft = Omit<Field, "value" | "updated_at" | "id" | "has_secret"> & { id?: string; key: string; has_secret: boolean; value: string; touched: boolean };
const TYPES: FieldType[] = ["text", "password", "email", "url", "phone", "number", "date", "multiline"];
const SECTIONS: [Section, string, string][] = [
  ["login", "Login credentials", "Username, email, password, phone, keys."], ["identification", "Identification methods", "2FA, authenticator, backup codes, security keys."],
  ["recovery", "Recovery methods", "Recovery email, phone, codes and links."], ["general", "Platform details", "IDs, URLs, technical and expiry information."], ["custom", "Custom fields", "Anything else, with your own labels."],
];
let seq = 0;
const fromPreset = (p: Preset): Draft => ({ key: `n${++seq}`, section: p.section, label: p.label, field_type: p.type, is_secret: !!p.secret || p.type === "password", value: "", touched: true, has_secret: false, description: "", viewer_visible: true, remind: !!p.remind });

export function AccountForm({ id }: { id?: string }) {
  const { data, error, reload } = useData<Account>(id ? `accounts/${id}` : null);
  const [version, setVersion] = useState(0);
  useEffect(() => { setVersion((v) => v + 1); }, [data]);
  if (id && (!data || data.id !== id)) return error ? <ErrorBox message={error} /> : <Loading />;
  return <><AccountFields key={`${id ?? "new"}-${version}`} account={data} onSaved={reload} />
    {id && <SectionCard title="Linked accounts"><LinkEditor fixed={id} /></SectionCard>}</>;
}

function AccountFields({ account, onSaved }: { account?: Account; onSaved: () => void }) {
  const { api, toast } = useApp(); const router = useRouter();
  const { data: brands } = useData<Brand[]>("brands");
  const { data: facets } = useData<Facets>("facets");
  const [v, setV] = useState(() => ({
    brand_id: account?.brand_id ?? "", name: account?.name ?? "", platform: account?.platform ?? "Instagram", category: account?.category ?? "Social media",
    account_type: account?.account_type ?? "", status: account?.status ?? "", account_url: account?.account_url ?? "", login_url: account?.login_url ?? "",
    owner: account?.owner ?? "", description: account?.description ?? "", tags: account?.tags.join(", ") ?? "", auth_methods: account?.auth_methods ?? [] as string[],
    account_created_on: account?.account_created_on ?? "", hidden_from_viewers: account?.hidden_from_viewers ?? false,
  }));
  const [fields, setFields] = useState<Draft[]>(() => account?.fields.map((f) => ({ ...f, key: f.id, value: f.value ?? "", touched: false })) ?? []);
  const [notes, setNotes] = useState<string | undefined>(account?.has_notes ? undefined : "");
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  useEffect(() => { if (!account) { const b = new URLSearchParams(window.location.search).get("brand"); if (b) setV((x) => ({ ...x, brand_id: b })); } }, [account]);
  const set = (k: keyof typeof v, x: unknown) => setV((o) => ({ ...o, [k]: x }));
  const patch = (key: string, p: Partial<Draft>) => setFields((fs) => fs.map((f) => (f.key === key ? { ...f, ...p } : f)));
  const move = (key: string, dir: -1 | 1) => setFields((fs) => {
    const i = fs.findIndex((f) => f.key === key), same = fs.map((f, n) => [f, n] as const).filter(([f]) => f.section === fs[i].section);
    const target = same[same.findIndex(([, n]) => n === i) + dir]?.[1];
    if (target === undefined) return fs;
    const copy = [...fs]; [copy[i], copy[target]] = [copy[target], copy[i]]; return copy;
  });
  const presets = [...(platformInfo(v.platform)?.presets ?? PLATFORMS.at(-1)!.presets), ...AUTH_PRESETS];

  function save() {
    setBusy(true); setErr("");
    const payload = {
      ...v, brand_id: v.brand_id || null, account_created_on: v.account_created_on || null,
      tags: v.tags.split(",").map((t) => t.trim()).filter(Boolean), notes,
      // Untouched values are not sent, so stored secrets stay exactly as they are.
      fields: fields.map(({ key, has_secret, touched, value, ...f }) => ({ id: f.id, section: f.section, label: f.label, field_type: f.field_type, is_secret: f.is_secret, description: f.description, viewer_visible: f.viewer_visible, remind: f.remind, value: touched ? value : undefined })),
    };
    api<{ id: string }>(account ? `accounts/${account.id}` : "accounts", { method: account ? "PUT" : "POST", body: payload })
      .then((r) => { toast("Account saved"); if (account) onSaved(); else router.push(`/vault/accounts/${r.id}`); }, (e) => setErr(e.message))
      .finally(() => setBusy(false));
  }
  const input = (label: string, k: "name" | "account_type" | "owner" | "account_url" | "login_url", placeholder = "") =>
    <Label label={label}><input className="input" value={v[k]} placeholder={placeholder} onChange={(e) => set(k, e.target.value)} /></Label>;

  return <div className="space-y-6">
    <SectionCard title={account ? "Edit account" : "Create account"}><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {input("Account name (required)", "name")}
      <Label label="Brand"><select className="input" value={v.brand_id} onChange={(e) => set("brand_id", e.target.value)}><option value="">No brand</option>{brands?.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></Label>
      <Label label="Platform" hint="Pick one or type your own."><input className="input" list="platforms" value={v.platform} onChange={(e) => { const info = platformInfo(e.target.value); setV((o) => ({ ...o, platform: e.target.value, category: info?.category ?? o.category })); }} onFocus={(e) => e.target.select()} /><datalist id="platforms">{PLATFORMS.map((p) => <option key={p.name} value={p.name} />)}</datalist></Label>
      <Label label="Category"><select className="input" value={v.category} onChange={(e) => set("category", e.target.value)}>{[...new Set([v.category, ...(facets?.categories.filter((c) => c.scope === "account").map((c) => c.name) ?? [])])].map((c) => <option key={c}>{c}</option>)}</select></Label>
      {input("Account type", "account_type")}
      <Label label="Status"><input className="input" list="astatus" value={v.status} onChange={(e) => set("status", e.target.value)} /><datalist id="astatus">{["Active", "Inactive", "Pending", "Suspended", "Expired"].map((s) => <option key={s} value={s} />)}</datalist></Label>
      {input("Account URL", "account_url", "https://")}{input("Login URL", "login_url", "https://")}{input("Owner", "owner")}
      <Label label="Tags (comma separated)"><input className="input" value={v.tags} onChange={(e) => set("tags", e.target.value)} /></Label>
      <Label label="Account creation date"><input type="date" className="input" value={v.account_created_on} onChange={(e) => set("account_created_on", e.target.value)} /></Label>
      <Label label="Description" hint="Searchable. Do not put secrets here." className="sm:col-span-2 lg:col-span-3"><textarea className="input" rows={2} value={v.description} onChange={(e) => set("description", e.target.value)} /></Label>
      <Check checked={v.hidden_from_viewers} onChange={(x) => set("hidden_from_viewers", x)}>Hide this account from viewers</Check></div>
      <p className="mb-2 mt-5 text-xs font-medium text-muted">Sign-in methods (select all that apply)</p>
      <div className="flex flex-wrap gap-2">{AUTH_METHODS.map((m) => { const on = v.auth_methods.includes(m); return <button type="button" key={m} aria-pressed={on} onClick={() => set("auth_methods", on ? v.auth_methods.filter((x) => x !== m) : [...v.auth_methods, m])} className={cx("rounded-full border px-3 py-1 text-xs font-medium", on ? "border-orange-200 bg-brand-soft text-brand-dark" : "border-line text-muted")}>{m}</button>; })}</div></SectionCard>

    {SECTIONS.map(([section, title, hint]) => {
      const list = fields.filter((f) => f.section === section);
      const options = presets.filter((p) => p.section === section && !fields.some((f) => f.label === p.label && f.section === section));
      return <SectionCard key={section} title={title} action={<div className="flex gap-2">
        {options.length > 0 && <select className="input !w-44" aria-label={`Add suggested field to ${title}`} value="" onChange={(e) => { const p = options.find((o) => o.label === e.target.value); if (p) setFields((f) => [...f, fromPreset(p)]); }}><option value="">+ Suggested field</option>{options.map((o) => <option key={o.label}>{o.label}</option>)}</select>}
        <Button variant="outline" onClick={() => setFields((f) => [...f, fromPreset({ section, label: "", type: "text" })])}><Plus size={14} />Field</Button></div>}>
        {!list.length ? <p className="text-sm text-muted">{hint} All optional.</p> : <div className="space-y-3">{list.map((f) => <div key={f.key} className="rounded-xl border border-line p-3">
          <div className="grid gap-3 md:grid-cols-[1fr_140px_2fr]">
            <Label label="Label"><input className="input" value={f.label} maxLength={80} onChange={(e) => patch(f.key, { label: e.target.value })} /></Label>
            <Label label="Type"><select className="input" value={f.field_type} onChange={(e) => { const t = e.target.value as FieldType; patch(f.key, { field_type: t, ...(t === "password" && { is_secret: true }) }); }}>{TYPES.map((t) => <option key={t}>{t}</option>)}</select></Label>
            <Label label="Value"><ValueInput f={f} onChange={(value) => patch(f.key, { value, touched: true })} /></Label></div>
          <div className="mt-3 flex flex-wrap items-center gap-4">
            <input className="input !w-56" placeholder="Description (optional)" aria-label="Field description" value={f.description} onChange={(e) => patch(f.key, { description: e.target.value })} />
            <Check checked={f.is_secret} onChange={(x) => patch(f.key, { is_secret: f.field_type === "password" || x })}>Encrypted secret</Check>
            <Check checked={f.viewer_visible} onChange={(x) => patch(f.key, { viewer_visible: x })}>Visible to viewers</Check>
            {f.field_type === "date" && !f.is_secret && <Check checked={f.remind} onChange={(x) => patch(f.key, { remind: x })}>Expiry reminder</Check>}
            <span className="ml-auto flex gap-1">
              <Button variant="ghost" aria-label="Move field up" onClick={() => move(f.key, -1)}><ArrowUp size={14} /></Button>
              <Button variant="ghost" aria-label="Move field down" onClick={() => move(f.key, 1)}><ArrowDown size={14} /></Button>
              <Button variant="ghost" aria-label={`Delete field ${f.label}`} onClick={() => setFields((fs) => fs.filter((x) => x.key !== f.key))}><Trash2 size={14} /></Button></span>
          </div></div>)}</div>}
      </SectionCard>;
    })}
    <SectionCard title="Notes (encrypted)">{notes === undefined
      ? <Button variant="outline" onClick={() => api<{ value: string }>(`accounts/${account!.id}/notes`, { method: "POST" }).then((r) => setNotes(r.value), (e) => toast(e.message, true))}>Show and edit notes</Button>
      : <textarea className="input" rows={5} aria-label="Notes" value={notes} onChange={(e) => setNotes(e.target.value)} />}</SectionCard>
    <div className="card sticky bottom-3 flex flex-wrap items-center gap-3 p-3 shadow-lg"><Button disabled={busy || !v.name.trim() || !v.platform.trim()} onClick={save}>{busy ? "Saving…" : "Save account"}</Button><Button variant="outline" onClick={() => router.back()}>Cancel</Button><ErrorBox message={err} /></div>
  </div>;
}

function ValueInput({ f, onChange }: { f: Draft; onChange: (v: string) => void }) {
  const keep = f.is_secret && f.has_secret && !f.touched;
  const placeholder = keep ? "Stored and encrypted. Type to replace." : "";
  if (f.field_type === "multiline") return <textarea className="input" rows={2} placeholder={placeholder} value={f.value} onChange={(e) => onChange(e.target.value)} />;
  const type = f.is_secret ? "password" : ({ phone: "tel", multiline: "text" } as Record<string, string>)[f.field_type] ?? f.field_type;
  return <input className="input" type={type} autoComplete={f.is_secret ? "new-password" : "off"} placeholder={placeholder} value={f.value} onChange={(e) => onChange(e.target.value)} />;
}
