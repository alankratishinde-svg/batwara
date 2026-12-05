import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";

// Thin light sans for words, thin monospace for money (like card digits).
const body = Inter({ variable: "--nf-body", subsets: ["latin"], weight: ["300", "400", "500"] });
const mono = JetBrains_Mono({ variable: "--nf-mono", subsets: ["latin"], weight: ["300", "400"] });

export const metadata: Metadata = {
  title: "Batwara — split the bill by saying who had what",
  description: "Snap the bill, say who had what, and see exactly who owes whom. Every rupee explained.",
};
export const viewport: Viewport = { themeColor: "#141113", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en-IN" className={`${body.variable} ${mono.variable} antialiased`}>
      <body className="min-h-dvh">{children}</body>
    </html>
  );
}
