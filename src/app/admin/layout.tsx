import { redirect } from "next/navigation";
import { requireMe } from "@/lib/server/me";
import { AppProvider } from "@/components/app";
import { Shell } from "@/components/shell";
export default async function Layout({ children }: { children: React.ReactNode }) {
  const me = await requireMe();
  if (me.role !== "admin") redirect("/vault"); // server-side: no admin markup or data is produced for viewers
  return <AppProvider me={me}><Shell>{children}</Shell></AppProvider>;
}
