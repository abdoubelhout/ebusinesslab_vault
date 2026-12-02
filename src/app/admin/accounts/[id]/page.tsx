import { AccountForm } from "@/components/editors";
export default async function Page({ params }: { params: Promise<{ id: string }> }) { return <AccountForm id={(await params).id} />; }
