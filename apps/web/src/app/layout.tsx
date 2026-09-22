import React from "react";
import "./globals.css";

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
      <body suppressHydrationWarning>{children}</body>
    </html>
  );
}
