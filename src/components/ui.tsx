"use client";
// Small shadcn-style primitives, owned by this project.
import { useEffect } from "react";
import { X, Loader2 } from "lucide-react";
import { platformInfo } from "@/lib/platforms";

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");
const VARIANTS = {
  primary: "bg-brand text-white hover:bg-brand-dark border-transparent",
  outline: "bg-white border-line text-navy hover:bg-soft",
  ghost: "border-transparent text-muted hover:bg-soft hover:text-navy",
  danger: "bg-white border-red-200 text-red-700 hover:bg-red-50",
};
export const buttonClass = (v: keyof typeof VARIANTS = "primary") =>
  cx("inline-flex items-center justify-center gap-1.5 rounded-lg border px-3.5 py-2 text-sm font-medium disabled:opacity-50", VARIANTS[v]);

export function Button({ variant = "primary", className, ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof VARIANTS }) {
  return <button type="button" {...p} className={cx(buttonClass(variant), className)} />;
}
const TONES: Record<string, string> = {
  gray: "bg-slate-100 text-slate-600", orange: "bg-orange-50 text-orange-700", blue: "bg-blue-50 text-blue-700",
  green: "bg-emerald-50 text-emerald-700", violet: "bg-violet-50 text-violet-700", red: "bg-red-50 text-red-700", amber: "bg-amber-50 text-amber-700",
};
export const CATEGORY_TONE: Record<string, string> = { "Social media": "violet", Email: "blue", Advertising: "orange", "Website & domain": "green", Technical: "amber" };
export const Badge = ({ tone = "gray", children }: { tone?: string; children: React.ReactNode }) =>
  <span className={cx("inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium", TONES[tone] ?? TONES.gray)}>{children}</span>;
export const StatusBadge = ({ status }: { status: string }) =>
  status ? <Badge tone={/^active$/i.test(status) ? "green" : /expired|disabled|suspended|compromised/i.test(status) ? "red" : "gray"}>{status}</Badge> : null;

export function PlatformIcon({ platform, category, size = "md" }: { platform: string; category?: string; size?: "sm" | "md" }) {
  const tone = TONES[CATEGORY_TONE[category || platformInfo(platform)?.category || ""] ?? "gray"];
  const words = platform.replace(/[^\p{L}\p{N} ]/gu, "").split(" ").filter(Boolean);
  const mono = words.length > 1 ? words[0][0] + words[1][0] : platform.slice(0, 2);
  return <span aria-hidden className={cx("inline-flex shrink-0 items-center justify-center rounded-lg font-semibold uppercase", tone, size === "sm" ? "h-7 w-7 text-[10px]" : "h-10 w-10 text-xs")}>{mono}</span>;
}

export const Label = ({ label, hint, children, className }: { label: string; hint?: string; children: React.ReactNode; className?: string }) =>
  <label className={cx("block", className)}><span className="mb-1 block text-xs font-medium text-muted">{label}</span>{children}{hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}</label>;
export const Check = ({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: React.ReactNode }) =>
  <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-[#f26b1d]" checked={checked} onChange={(e) => onChange(e.target.checked)} />{children}</label>;

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy/25 p-4">
    <div role="dialog" aria-modal="true" aria-label={title} className={cx("card max-h-[90vh] w-full overflow-y-auto p-6 shadow-xl", wide ? "max-w-2xl" : "max-w-sm")}>
      <div className="mb-4 flex items-center justify-between gap-4">
        <h2 className="text-base font-semibold">{title}</h2>
        <button type="button" onClick={onClose} aria-label="Close" className="rounded p-1 text-muted hover:bg-soft"><X size={18} /></button>
      </div>
      {children}
    </div>
  </div>;
}
export const Loading = () => <div role="status" className="flex justify-center py-16 text-muted"><Loader2 className="animate-spin" /><span className="sr-only">Loading</span></div>;
export const ErrorBox = ({ message }: { message: string }) => message ? <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{message}</p> : null;
export const Empty = ({ title, children }: { title: string; children?: React.ReactNode }) =>
  <div className="rounded-xl border border-dashed border-line px-6 py-12 text-center"><p className="text-sm font-medium">{title}</p><div className="mt-1 text-sm text-muted">{children}</div></div>;
export const SectionCard = ({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) =>
  <section className="card"><header className="flex items-center justify-between gap-3 border-b border-line px-5 py-3"><h2 className="text-sm font-semibold">{title}</h2>{action}</header><div className="p-5">{children}</div></section>;

export const fmtDate = (v?: string | null) => v ? new Date(v.length === 10 ? v + "T12:00:00" : v).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "—";
export const fmtDateTime = (v: string) => new Date(v).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
