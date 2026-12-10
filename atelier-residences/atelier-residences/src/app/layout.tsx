import "./globals.css";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Atelier Residences — Architectural Monograph",
  description: "Interactive 3D showcase of bespoke three-bedroom residences.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="bg-alabaster text-charcoal">{children}</body>
    </html>
  );
}
