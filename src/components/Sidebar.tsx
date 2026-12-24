"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { loadSettings } from "@/lib/storage";

const NAV = [
  { href: "/", label: "Dashboard", icon: "⌂" },
  { href: "/analysis", label: "Analysis Board", icon: "♞" },
  { href: "/import", label: "Import Game", icon: "⇓" },
  { href: "/database", label: "Game Database", icon: "▦" },
  { href: "/openings", label: "Opening Library", icon: "▤" },
  { href: "/learn", label: "Learn from Mistakes", icon: "✎" },
  { href: "/settings", label: "Settings", icon: "⚙" },
];

export default function Sidebar() {
  const pathname = usePathname();
  const [hasKey, setHasKey] = useState(false);
  useEffect(() => {
    const check = () => setHasKey(!!loadSettings().nimApiKey);
    check();
    window.addEventListener("storage", check);
    return () => window.removeEventListener("storage", check);
  }, [pathname]);

  return (
    <aside className="og-sidebar">
      <Link href="/" className="og-logo" aria-label="OpenGambit home">
        <span className="og-logo-knight">♞</span>
        <span className="og-logo-text">
          Open<strong>Gambit</strong>
        </span>
      </Link>
      <nav className="og-nav" aria-label="Main">
        {NAV.map((item) => {
          const active = item.href === "/" ? pathname === "/" : pathname?.startsWith(item.href);
          return (
            <Link key={item.href} href={item.href} className={`og-nav-item${active ? " og-active" : ""}`}>
              <span className="og-nav-icon" aria-hidden>{item.icon}</span>
              {item.label}
            </Link>
          );
        })}
      </nav>
      <div className="og-sidebar-foot">
        <Link href="/settings" className="og-nim-status">
          <span className={`og-dot-status${hasKey ? " og-on" : ""}`} />
          {hasKey ? "AI coach connected" : "Add NIM key for AI coach"}
        </Link>
        <p className="og-sidebar-note">
          Engine analysis in your browser. Your API key never leaves this device except to talk to NVIDIA.
        </p>
      </div>
    </aside>
  );
}
