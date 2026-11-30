import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import Script from "next/script";
import { Inter } from "next/font/google";
import "./app.css";
import "./forms.css";
import "./mobile.css";

// The dashboard design is set in Inter. next/font serves it from this site.
const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });

export const metadata: Metadata = {
  title: "Doc2Postdoc",
  description: "Where the next step has already been taken.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1 };

// Applies a manual light or dark choice before the page paints; otherwise the device decides.
const THEME = "try{var t=localStorage.getItem('d2p-theme');if(t)document.documentElement.dataset.theme=t}catch(e){}";

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={inter.variable} suppressHydrationWarning>
      <body>
        <Script id="d2p-theme" strategy="beforeInteractive">{THEME}</Script>
        {children}
      </body>
    </html>
  );
}
