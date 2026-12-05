import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const display = Bricolage_Grotesque({ variable: "--nf-display", subsets: ["latin"], weight: ["500", "700", "800"] });
const body = Geist({ variable: "--nf-body", subsets: ["latin"] });
const mono = Geist_Mono({ variable: "--nf-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Batwara — split the bill by saying who had what",
  description: "Snap the bill, say who had what, and see exactly who owes whom. Every rupee explained.",
};
export const viewport: Viewport = { themeColor: "#f4efe4", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en-IN" className={`${display.variable} ${body.variable} ${mono.variable} antialiased`}>
      <body className="min-h-dvh grain">{children}</body>
    </html>
  );
}
