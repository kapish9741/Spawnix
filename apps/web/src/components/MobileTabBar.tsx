"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Compass, Home, Settings, Trophy, Video, type LucideIcon } from "lucide-react";

const TABS: Array<{ href: string; label: string; icon: LucideIcon; match: (p: string) => boolean }> = [
  { href: "/", label: "Home", icon: Home, match: (p) => p === "/" },
  { href: "/browse", label: "Browse", icon: Compass, match: (p) => p.startsWith("/browse") },
  { href: "/leaderboard", label: "Ranks", icon: Trophy, match: (p) => p.startsWith("/leaderboard") },
  { href: "/studio", label: "Studio", icon: Video, match: (p) => p.startsWith("/studio") },
  { href: "/settings", label: "Settings", icon: Settings, match: (p) => p.startsWith("/settings") },
];

/**
 * Floating Liquid Glass tab bar for small screens. Minimizes while scrolling down and expands on
 * scroll up. Hidden in the studio, which has its own navigation.
 */
export function MobileTabBar() {
  const pathname = usePathname() ?? "/";
  const [minimized, setMinimized] = useState(false);
  const lastY = useRef(0);

  useEffect(() => {
    const onScroll = () => {
      const y = window.scrollY;
      const delta = y - lastY.current;
      if (Math.abs(delta) > 8) {
        setMinimized(delta > 0 && y > 80);
        lastY.current = y;
      }
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  if (pathname.startsWith("/studio")) return null;

  return (
    <nav className="lg-glass mobile-tabbar" data-minimized={minimized} aria-label="Primary">
      {TABS.map(({ href, label, icon: Icon, match }) => {
        const active = match(pathname);
        return (
          <Link key={href} href={href} className="mobile-tab" aria-current={active ? "page" : undefined}>
            <Icon size={20} aria-hidden />
            <span className="mobile-tab-label">{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
