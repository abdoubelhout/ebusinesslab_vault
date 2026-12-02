// Re-checked on every client-side navigation inside /admin.
import { redirect } from "next/navigation";
import { getSession } from "@/lib/server/session";
export default async function Template({ children }: { children: React.ReactNode }) {
  if ((await getSession())?.role !== "admin") redirect("/");
  return children;
}
