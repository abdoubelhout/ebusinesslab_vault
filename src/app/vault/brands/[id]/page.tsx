import { BrandDetail } from "@/components/browse";
export default async function Page({ params }: { params: Promise<{ id: string }> }) { return <BrandDetail id={(await params).id} />; }
