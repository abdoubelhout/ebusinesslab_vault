"use client";
// Mouse-only confirmation, used for sign-in and every passphrase confirmation.
// There is deliberately no <form>, so the browser has nothing to submit on Enter.
import { useRef } from "react";
import { buttonClass, cx } from "./ui";

export function MouseButton({ onMouseConfirm, className, disabled, children }: { onMouseConfirm: () => void; className?: string; disabled?: boolean; children: React.ReactNode }) {
  const pointer = useRef("");
  return <button type="button" disabled={disabled} className={cx(buttonClass("primary"), className)}
    onPointerDown={(e) => { pointer.current = e.button === 0 ? e.pointerType : ""; }}
    onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") e.preventDefault(); }}
    onClick={(e) => {
      const used = pointer.current; pointer.current = "";
      // detail === 0 means the click came from a keyboard or a script
      if (used === "mouse" && e.detail > 0) onMouseConfirm();
    }}>{children}</button>;
}

export function PassInput({ label, value, onChange, autoFocus }: { label: string; value: string; onChange: (v: string) => void; autoFocus?: boolean }) {
  return <label className="block"><span className="mb-1 block text-xs font-medium text-muted">{label}</span>
    <input className="input" type="password" autoComplete="off" spellCheck={false} maxLength={256} autoFocus={autoFocus} value={value}
      onChange={(e) => onChange(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} /></label>;
}
