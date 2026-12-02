"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Star } from "lucide-react";
import type { AccountSummary, Brand } from "@/lib/types";
import { Badge, CATEGORY_TONE, PlatformIcon, StatusBadge, cx, fmtDate } from "./ui";
import { useApp } from "./app";
import { platformInfo } from "@/lib/platforms";

export function BrandLogo({ brand, className = "h-11 w-11" }: { brand: Pick<Brand, "id" | "name" | "has_logo" | "updated_at">; className?: string }) {
  return brand.has_logo
    // eslint-disable-next-line @next/next/no-img-element
    ? <img src={`/api/brands/${brand.id}/logo?v=${encodeURIComponent(brand.updated_at)}`} alt="" className={cx("shrink-0 rounded-xl border border-line object-contain", className)} />
    : <span aria-hidden className={cx("flex shrink-0 items-center justify-center rounded-xl bg-brand-soft text-sm font-bold text-brand-dark", className)}>{brand.name.slice(0, 2).toUpperCase()}</span>;
}

export const BrandGrid = ({ brands, href = "/vault/brands/" }: { brands: Brand[]; href?: string }) =>
  <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{brands.map((b) =>
    <Link key={b.id} href={href + b.id} className="card block p-5 hover:border-orange-200">
      <div className="flex items-start gap-3"><BrandLogo brand={b} />
        <div className="min-w-0 flex-1"><p className="truncate font-semibold">{b.name}</p><p className="text-xs text-muted">{b.account_count} account{b.account_count === 1 ? "" : "s"}</p></div>
        <StatusBadge status={b.status} /></div>
      {b.description && <p className="mt-3 line-clamp-2 text-sm text-muted">{b.description}</p>}
      <div className="mt-3 flex flex-wrap gap-1.5">{b.category && <Badge tone="orange">{b.category}</Badge>}
        {b.platforms.slice(0, 5).map((p) => <Badge key={p} tone={CATEGORY_TONE[platformInfo(p)?.category ?? ""]}>{p}</Badge>)}
        {b.platforms.length > 5 && <Badge>+{b.platforms.length - 5}</Badge>}
        {b.hidden_from_viewers && <Badge tone="red">Hidden from viewers</Badge>}</div>
    </Link>)}</div>;

export function FavoriteButton({ id, initial }: { id: string; initial: boolean }) {
  const { api, toast } = useApp();
  const [on, setOn] = useState(initial);
  useEffect(() => setOn(initial), [initial]);
  return <button type="button" aria-pressed={on} aria-label={on ? "Remove from favorites" : "Add to favorites"} className="relative z-10 rounded-md p-1.5 hover:bg-soft"
    onClick={() => api(`favorites/${id}`, { method: "POST", body: { favorite: !on } }).then(() => setOn(!on), (e) => toast(e.message, true))}>
    <Star size={16} className={on ? "fill-brand text-brand" : "text-slate-300"} /></button>;
}

export const AccountGrid = ({ accounts, showBrand = true }: { accounts: AccountSummary[]; showBrand?: boolean }) =>
  <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{accounts.map((a) =>
    <article key={a.id} className="card relative flex flex-col p-4 hover:border-orange-200">
      <div className="flex items-start gap-3"><PlatformIcon platform={a.platform} category={a.category} />
        <div className="min-w-0 flex-1">
          <Link href={`/vault/accounts/${a.id}`} className="block truncate text-sm font-semibold after:absolute after:inset-0">{a.name}</Link>
          <p className="truncate text-xs text-muted">{a.platform}{showBrand && a.brand_name ? ` · ${a.brand_name}` : ""}</p></div>
        <FavoriteButton id={a.id} initial={a.favorite} /></div>
      <p className="mt-3 truncate text-sm text-muted">{a.identity ?? "—"}</p>
      <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-line pt-3">
        <Badge tone={CATEGORY_TONE[a.category]}>{a.account_type || a.category}</Badge><StatusBadge status={a.status} />
        {a.hidden_from_viewers && <Badge tone="red">Hidden</Badge>}
        <span className="ml-auto text-xs text-muted">Updated {fmtDate(a.updated_at)}</span></div>
    </article>)}</div>;
