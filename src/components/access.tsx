"use client";
import { useCallback, useRef, useState } from "react";
import { Button, Modal, ErrorBox, buttonClass } from "./ui";
import { MouseButton, PassInput } from "./mouse";

export function AccessScreen() {
  const [mode, setMode] = useState<"viewer" | "admin" | null>(null);
  const pointer = useRef("");
  const close = useCallback(() => setMode(null), []);
  return <main className="flex min-h-screen flex-col items-center justify-center gap-10 p-6">
    {/* Intentionally a bare image: no button, role, tab stop, title or hover style.
        This is only a discreet entrance. Real protection is the server-side admin check. */}
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src="/brand/logo.png" alt="EBusinessLab" draggable={false} className="static-logo max-h-40 w-auto max-w-[280px]"
      onPointerDown={(e) => { pointer.current = e.button === 0 ? e.pointerType : ""; }}
      onClick={(e) => { if (pointer.current === "mouse" && e.detail > 0) setMode("admin"); }} />
    <button type="button" className={buttonClass("primary") + " px-6 py-2.5"} onClick={() => setMode("viewer")}>Access the Vault</button>
    {mode && <LoginModal key={mode} mode={mode} onClose={close} />}
  </main>;
}

function LoginModal({ mode, onClose }: { mode: "viewer" | "admin"; onClose: () => void }) {
  const [pass, setPass] = useState(""); const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  async function submit() {
    setBusy(true); setErr("");
    try {
      const res = await fetch(`/api/auth/${mode}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ passphrase: pass }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      window.location.assign(data.redirect);
    } catch (e) { setErr((e as Error).message || "Unable to sign in."); setBusy(false); setPass(""); }
  }
  return <Modal title={mode === "admin" ? "Administrator access" : "Access the Vault"} onClose={onClose}>
    <div className="space-y-4">
      <PassInput label="Passphrase" value={pass} onChange={setPass} autoFocus />
      <ErrorBox message={err} />
      <div className="flex justify-end gap-2"><Button variant="outline" onClick={onClose}>Cancel</Button>
        <MouseButton disabled={!pass || busy} onMouseConfirm={submit}>{busy ? "Checking…" : "Confirm"}</MouseButton></div>
    </div>
  </Modal>;
}
