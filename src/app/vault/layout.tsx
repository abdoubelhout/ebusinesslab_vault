import { requireMe } from "@/lib/server/me";
import { AppProvider } from "@/components/app";
import { Shell } from "@/components/shell";
export default async function Layout({ children }: { children: React.ReactNode }) {
  return <AppProvider me={await requireMe()}><Shell>{children}</Shell></AppProvider>;
}
