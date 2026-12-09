import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Investree — Simulate today. Invest smarter tomorrow.",
  description:
    "Educational stock-market portfolio simulator with a Random Forest direction model. No real trades.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
