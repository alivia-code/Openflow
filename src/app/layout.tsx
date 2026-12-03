import type { Metadata } from "next";
import type { ReactNode } from "react";
import "@fontsource/dm-sans/latin-400.css";
import "@fontsource/dm-sans/latin-500.css";
import "@fontsource/geist/latin-600.css";
import "@fontsource/geist/latin-700.css";
import "@fontsource/geist-mono/latin-400.css";
import "./globals.css";
import "../ui/marketing.css";
import "../ui/cinema.css";
import { MotionSystem } from "../ui/motion-system";

export const metadata: Metadata = {
  title: "OpenFlow",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en-IN" data-scroll-behavior="smooth">
      <body><MotionSystem />{children}</body>
    </html>
  );
}
