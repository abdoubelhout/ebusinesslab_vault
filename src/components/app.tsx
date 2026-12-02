"use client";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { CheckCircle2, AlertCircle } from "lucide-react";
import { Button, Modal, ErrorBox } from "./ui";
import { MouseButton, PassInput } from "./mouse";

export type Me = { role: "admin" | "viewer"; csrf: string; label: string; initialPassphrase: boolean };
type Api = <T = unknown>(path: string, opts?: { method?: string; body?: unknown }) => Promise<T>;
type App = { me: Me; api: Api; toast: (m: string, bad?: boolean) => void; setCsrf: () => void };
const Ctx = createContext<App>(null!);
export const useApp = () => useContext(Ctx);

export function AppProvider({ me, children }: { me: Me; children: React.ReactNode }) {
  const [note, setNote] = useState<{ m: string; bad?: boolean } | null>(null);
  const [reauth, setReauth] = useState<((ok: boolean) => void) | null>(null);
  const csrf = useRef(me.csrf);
  useEffect(() => { csrf.current = me.csrf; }, [me.csrf]);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const toast = useCallback((m: string, bad?: boolean) => {
    clearTimeout(timer.current); setNote({ m, bad }); timer.current = setTimeout(() => setNote(null), 4500);
  }, []);

  const api = useCallback(async function call<T>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
    const method = opts.method ?? "GET";
    const res = await fetch(`/api/${path}`, {
      method, cache: "no-store",
      headers: method === "GET" ? {} : { "Content-Type": "application/json", "X-CSRF-Token": csrf.current },
      body: method === "GET" || method === "DELETE" ? undefined : JSON.stringify(opts.body ?? {}),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) return data as T;
    if (res.status === 401) { window.location.replace("/"); }
    if (data.code === "reauth") {
      const ok = await new Promise<boolean>((resolve) => setReauth(() => resolve));
      setReauth(null);
      if (ok) return call<T>(path, opts);
      throw new Error("Action cancelled.");
    }
    throw new Error(data.error ?? "Request failed.");
  }, []) as Api;

  const setCsrf = useCallback(() => window.location.reload(), []);
  return <Ctx.Provider value={{ me, api, toast, setCsrf }}>
    {children}
    {reauth && <Reauth api={api} done={reauth} />}
    {note && <div role="status" className="card fixed bottom-5 right-5 z-[60] flex max-w-sm items-center gap-2 px-4 py-3 text-sm shadow-lg">
      {note.bad ? <AlertCircle size={18} className="text-red-600" /> : <CheckCircle2 size={18} className="text-emerald-600" />}{note.m}</div>}
  </Ctx.Provider>;
}

function Reauth({ api, done }: { api: Api; done: (ok: boolean) => void }) {
  const [p, setP] = useState(""); const [err, setErr] = useState("");
  return <Modal title="Confirm it's you" onClose={() => done(false)}>
    <div className="space-y-3">
      <p className="text-sm text-muted">This sensitive action needs your passphrase again.</p>
      <PassInput label="Passphrase" value={p} onChange={setP} autoFocus />
      <ErrorBox message={err} />
      <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => done(false)}>Cancel</Button>
        <MouseButton disabled={!p} onMouseConfirm={() => api("security/reauth", { method: "POST", body: { passphrase: p } }).then(() => done(true), (e) => setErr(e.message))}>Confirm</MouseButton></div>
    </div>
  </Modal>;
}

/** Load data from the API, with loading and error state. */
export function useData<T>(path: string | null, opts?: { method?: string; body?: unknown }) {
  const { api } = useApp();
  const [data, setData] = useState<T>(); const [error, setError] = useState(""); const [tick, setTick] = useState(0);
  const key = JSON.stringify(opts ?? null);
  useEffect(() => {
    if (!path) return;
    let live = true;
    api<T>(path, JSON.parse(key) ?? undefined).then((d) => { if (live) { setData(d); setError(""); } }, (e) => live && setError(e.message));
    return () => { live = false; };
  }, [path, key, tick, api]);
  return { data, error, reload: useCallback(() => setTick((t) => t + 1), []) };
}
