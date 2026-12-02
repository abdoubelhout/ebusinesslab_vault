import { BrandForm } from "@/components/editors";
export default async function Page({ params }: { params: Promise<{ id: string }> }) { return <BrandForm id={(await params).id} />; }
