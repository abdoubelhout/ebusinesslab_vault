import { redirect } from "next/navigation";
import { getSession } from "@/lib/server/session";
import { AccessScreen } from "@/components/access";
export default async function Page() {
  const s = await getSession();
  if (s) redirect(s.role === "admin" ? "/admin" : "/vault");
  return <AccessScreen />;
}
