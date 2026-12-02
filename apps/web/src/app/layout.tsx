import React from "react";
import "./globals.css";
import { THEME_BOOT_SCRIPT } from "../lib/theme";
import { MobileTabBar } from "../components/MobileTabBar";

export const metadata = {
  title: "SpawniX — Live Streaming & Creator Platform",
  description: "Next.js frontend connecting to SpawniX Express backend & WebSocket real-time gateway",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <meta name="theme-color" media="(prefers-color-scheme: dark)" content="#000000" />
        <meta name="theme-color" media="(prefers-color-scheme: light)" content="#f2f2f7" />
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
      </head>
      <body suppressHydrationWarning style={{ position: "relative", minHeight: "100vh", backgroundColor: "var(--bg-main)" }}>
        <div className="app-backdrop" aria-hidden="true" />
        <div style={{ position: "relative", zIndex: 1, minHeight: "100vh" }}>
          {children}
        </div>
        <MobileTabBar />
      </body>
    </html>
  );
}
