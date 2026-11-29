import type { ReactNode } from "react";
import "./teaser.css";

export default function SiteLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" data-scroll-behavior="smooth">
      <body>{children}</body>
    </html>
  );
}
