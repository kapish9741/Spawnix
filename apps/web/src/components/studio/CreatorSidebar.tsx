"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Film,
  BarChart3,
  Shield,
  Radio,
  ArrowLeft,
  Settings as SettingsIcon,
  User as UserIcon,
  Menu,
  X,
  ExternalLink,
} from "lucide-react";

interface CreatorSidebarProps {
  user?: any;
  onOpenSettings?: () => void;
}

export function CreatorSidebar({ user, onOpenSettings }: CreatorSidebarProps) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems = [
    {
      label: "Dashboard",
      href: "/studio",
      icon: LayoutDashboard,
      isActive: pathname === "/studio",
    },
    {
      label: "Previous Streams",
      href: "/studio/streams",
      icon: Film,
      isActive: pathname.startsWith("/studio/streams"),
    },
    {
      label: "Analytics",
      href: "/studio/analytics",
      icon: BarChart3,
      isActive: pathname.startsWith("/studio/analytics"),
    },
    {
      label: "Moderation",
      href: "/studio/moderation",
      icon: Shield,
      isActive: pathname.startsWith("/studio/moderation"),
    },
  ];

  const profileHref = user?.username ? `/profile/${user.username}` : "/browse";

  const sidebarContent = (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        height: "100%",
        padding: "1.25rem 1rem",
        gap: "1.5rem",
        color: "var(--label)",
        userSelect: "none",
      }}
    >
      {/* Brand Header */}
      <div>
        <div style={{ display: "flex", alignItems: "center", gap: "9px" }}>
          <div
            style={{
              width: "28px",
              height: "28px",
              borderRadius: "var(--radius-sm)",
              background: "var(--tint)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              boxShadow: "0 2px 8px color-mix(in srgb, var(--tint) 35%, transparent)",
            }}
          >
            <Radio size={15} color="#fff" />
          </div>
          <div>
            <div
              style={{
                fontSize: "1.05rem",
                fontWeight: 900,
                letterSpacing: "-0.03em",
                color: "var(--label)",
                lineHeight: 1.1,
              }}
            >
              SpawniX
            </div>
            <div
              style={{
                fontSize: "0.68rem",
                textTransform: "none",
                letterSpacing: "0.01em",
                color: "var(--accent-purple-bright, var(--tint-text))",
                fontWeight: 700,
              }}
            >
              Creator Studio
            </div>
          </div>
        </div>
      </div>

      {/* Main 3 Navigation Options */}
      <nav style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
        <div
          style={{
            fontSize: "0.65rem",
            textTransform: "none",
            letterSpacing: "0.01em",
            color: "var(--label-tertiary)",
            fontWeight: 700,
            padding: "0 0.5rem 0.4rem 0.5rem",
          }}
        >
          Management
        </div>
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = item.isActive;
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileOpen(false)}
              style={{
                display: "flex",
                alignItems: "center",
                gap: "10px",
                padding: "0.6rem 0.75rem",
                borderRadius: "var(--radius-sm)",
                textDecoration: "none",
                fontSize: "0.85rem",
                fontWeight: active ? 700 : 500,
                color: active ? "#ffffff" : "var(--label-secondary)",
                background: active ? "color-mix(in srgb, var(--tint) 14%, transparent)" : "transparent",
                borderLeft: active ? "3px solid var(--tint)" : "3px solid transparent",
                transition: "all 0.15s ease",
              }}
            >
              <Icon
                size={16}
                color={active ? "var(--tint-text)" : "var(--label-tertiary)"}
                style={{ flexShrink: 0 }}
              />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>

      {/* Broadcast Quick Link CTA */}
      <div style={{ marginTop: "auto" }}>
        <Link
          href="/studio/live"
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: "8px",
            width: "100%",
            padding: "0.65rem 0.9rem",
            borderRadius: "var(--radius-sm)",
            background: "var(--tint)",
            color: "#fff",
            fontWeight: 700,
            fontSize: "0.82rem",
            textDecoration: "none",
            letterSpacing: "0.02em",
            boxShadow: "0 4px 14px color-mix(in srgb, var(--tint) 30%, transparent)",
            transition: "all 0.15s ease",
          }}
        >
          <Radio size={14} />
          <span>Go to Live Studio</span>
        </Link>
      </div>

      {/* Divider */}
      <div
        style={{
          height: "1px",
          background: "var(--border-subtle, rgba(var(--fg-rgb), 0.08))",
          margin: "0.25rem 0",
        }}
      />

      {/* Secondary Bottom Links */}
      <div style={{ display: "flex", flexDirection: "column", gap: "2px" }}>
        <Link
          href="/"
          onClick={() => setMobileOpen(false)}
          style={{
            display: "flex",
            alignItems: "center",
            gap: "9px",
            padding: "0.5rem 0.75rem",
            borderRadius: "var(--radius-sm)",
            textDecoration: "none",
            fontSize: "0.8rem",
            color: "var(--label-secondary)",
            transition: "color 0.15s ease",
          }}
        >
          <ArrowLeft size={14} color="var(--label-tertiary)" />
          <span>Back to SpawniX</span>
        </Link>

        {onOpenSettings && (
          <button
            onClick={() => {
              setMobileOpen(false);
              onOpenSettings();
            }}
            style={{
              display: "flex",
              alignItems: "center",
              gap: "9px",
              padding: "0.5rem 0.75rem",
              borderRadius: "var(--radius-sm)",
              background: "transparent",
              border: "none",
              cursor: "pointer",
              fontSize: "0.8rem",
              color: "var(--label-secondary)",
              textAlign: "left",
              width: "100%",
              transition: "color 0.15s ease",
            }}
          >
            <SettingsIcon size={14} color="var(--label-tertiary)" />
            <span>Settings</span>
          </button>
        )}

        <Link
          href={profileHref}
          onClick={() => setMobileOpen(false)}
          style={{
            display: "flex",
            alignItems: "center",
            gap: "9px",
            padding: "0.5rem 0.75rem",
            borderRadius: "var(--radius-sm)",
            textDecoration: "none",
            fontSize: "0.8rem",
            color: "var(--label-secondary)",
            transition: "color 0.15s ease",
          }}
        >
          <UserIcon size={14} color="var(--label-tertiary)" />
          <span>Profile</span>
          <ExternalLink size={11} color="#52525b" style={{ marginLeft: "auto" }} />
        </Link>
      </div>
    </div>
  );

  return (
    <>
      {/* Mobile Top Bar with Hamburger */}
      <div
        className="creator-sidebar-mobile-toggle"
        style={{
          display: "none",
          padding: "0.75rem 1rem",
          background: "var(--bg-glass-card, rgba(18, 18, 22, 0.8))",
          borderBottom: "1px solid var(--border-subtle, rgba(var(--fg-rgb), 0.08))",
          alignItems: "center",
          justifyContent: "space-between",
          position: "sticky",
          top: 0,
          zIndex: 40,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <Radio size={16} color="var(--accent-purple-bright, var(--tint-text))" />
          <span style={{ fontWeight: 800, fontSize: "0.95rem", color: "var(--label)" }}>
            Creator Studio
          </span>
        </div>
        <button
          onClick={() => setMobileOpen(!mobileOpen)}
          style={{
            background: "rgba(var(--fg-rgb), 0.06)",
            border: "1px solid rgba(var(--fg-rgb), 0.1)",
            color: "var(--label)",
            padding: "6px",
            borderRadius: "var(--radius-sm)",
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
          }}
        >
          {mobileOpen ? <X size={18} /> : <Menu size={18} />}
        </button>
      </div>

      {/* Desktop Persistent Sidebar */}
      <aside
        className="creator-sidebar-desktop lg-glass"
        style={{
          width: "240px",
          minWidth: "240px",
          height: "calc(100vh - 88px)",
          position: "sticky",
          top: "76px",
          margin: "10px 0 10px 12px",
          borderRadius: "var(--radius-xl)",
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
          zIndex: 30,
        }}
      >
        {sidebarContent}
      </aside>

      {/* Mobile Drawer Overlay */}
      {mobileOpen && (
        <div
          style={{
            WebkitBackdropFilter: "blur(8px)",
            position: "fixed",
            inset: 0,
            background: "rgba(0, 0, 0, 0.45)",
            backdropFilter: "blur(8px)",
            zIndex: 999,
            display: "flex",
          }}
          onClick={() => setMobileOpen(false)}
        >
          <div
            style={{
              width: "280px",
              height: "100%",
              background: "#0c0c10",
              borderRight: "1px solid rgba(var(--fg-rgb), 0.1)",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {sidebarContent}
          </div>
        </div>
      )}

      <style jsx global>{`
        @media (max-width: 860px) {
          .creator-sidebar-desktop {
            display: none !important;
          }
          .creator-sidebar-mobile-toggle {
            display: flex !important;
          }
        }
      `}</style>
    </>
  );
}
