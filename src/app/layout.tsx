import "./globals.css";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "EBusinessLab Private Vault", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic"; // every page gets a fresh CSP nonce

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
