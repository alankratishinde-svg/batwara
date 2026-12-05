import type { Metadata, Viewport } from "next";
import { DM_Sans } from "next/font/google";
import "./globals.css";

// One typeface, 400–500 only: size and tight leading carry the hierarchy, not boldness.
const body = DM_Sans({ variable: "--nf-body", subsets: ["latin"], weight: ["400", "500"] });

export const metadata: Metadata = {
  title: "Batwara — split the bill by saying who had what",
  description: "Snap the bill, say who had what, and see exactly who owes whom. Every rupee explained.",
};
export const viewport: Viewport = { themeColor: "#dce2db", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en-IN" className={`${body.variable} antialiased`}>
      <body className="min-h-dvh">{children}</body>
    </html>
  );
}
