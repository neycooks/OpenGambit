"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { IconBoltFilled, IconSettingsFilled } from "@tabler/icons-react";
import { loadProfiles, loadSettings, type ProfileSummary } from "@/lib/storage";
import { flagEmoji } from "@/lib/profiles";

const NAV = [
  { href: "/", label: "Dashboard", icon: "/chess-svgs/color-icons/rating-stats.svg" },
  { href: "/analysis", label: "Analysis Board", icon: "/chess-svgs/color-icons/magnifier-analysis.svg" },
  { href: "/import", label: "Import Game", icon: "/chess-svgs/color-icons/board-stack-green.svg" },
  { href: "/database", label: "Game Database", icon: "/chess-svgs/color-icons/board-archive.svg" },
  { href: "/openings", label: "Opening Library", icon: "/chess-svgs/color-icons/explorer.svg" },
  { href: "/learn", label: "Learn from Mistakes", icon: "/chess-svgs/color-icons/puzzle-piece.svg" },
];

function Avatar({ profile }: { profile: ProfileSummary }) {
  const [failed, setFailed] = useState(false);
  if (!profile.avatarUrl || failed) {
    return <span className="og-avatar-fallback" aria-hidden>{profile.username.slice(0, 1).toUpperCase()}</span>;
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img className="og-avatar" src={profile.avatarUrl} alt="" onError={() => setFailed(true)} referrerPolicy="no-referrer" />
  );
}

export default function Sidebar() {
  const pathname = usePathname();
  const [hasKey, setHasKey] = useState(false);
  const [profile, setProfile] = useState<ProfileSummary | null>(null);

  useEffect(() => {
    const check = () => {
      setHasKey(!!loadSettings().nimApiKey);
      const profiles = loadProfiles();
      // Prefer Chess.com as the headline profile, fall back to Lichess.
      setProfile(profiles.find((p) => p.source === "chess.com") ?? profiles[0] ?? null);
    };
    check();
    window.addEventListener("storage", check);
    return () => window.removeEventListener("storage", check);
  }, [pathname]);

  const topRating = profile?.ratings?.[0];
  const flag = profile ? flagEmoji(profile.countryCode) : "";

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
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className="og-nav-color-icon" src={item.icon} alt="" aria-hidden />
              <span className="og-nav-label">{item.label}</span>
            </Link>
          );
        })}
      </nav>

      <div className="og-sidebar-foot">
        {profile ? (
          <Link href="/settings" className="og-profile-card" title={`${profile.displayName} on ${profile.source} — manage in Settings`}>
            <Avatar profile={profile} />
            <span className="og-profile-meta">
              <span className="og-profile-name">
                {flag ? `${flag} ` : ""}{profile.title ? `${profile.title} ` : ""}{profile.username}
              </span>
              <span className="og-profile-sub" style={{ display: "block" }}>
                {profile.source}
                {topRating ? ` • ${topRating.label} ${topRating.rating}` : ""}
                {profile.ratings.length > 1 ? ` • +${profile.ratings.length - 1} more` : ""}
              </span>
            </span>
          </Link>
        ) : (
          <Link href="/settings" className="og-profile-card" title="Connect your Chess.com or Lichess profile in Settings">
            <span className="og-avatar-fallback" aria-hidden>?</span>
            <span className="og-profile-meta">
              <span className="og-profile-name">Connect profile</span>
              <span className="og-profile-sub" style={{ display: "block" }}>Chess.com / Lichess → Settings</span>
            </span>
          </Link>
        )}

        <Link href="/settings" className={`og-foot-item${pathname?.startsWith("/settings") ? " og-active" : ""}`}>
          <IconSettingsFilled size={22} color="#939291" aria-hidden />
          <span className="og-foot-label">Settings</span>
        </Link>
        <Link href="/settings" className="og-nim-status" title="NVIDIA NIM coach — manage your API key in Settings">
          <IconBoltFilled size={18} color="#939291" aria-hidden />
          <span className={`og-dot-status${hasKey ? " og-on" : ""}`} />
          <span className="og-nim-label">{hasKey ? "AI coach connected" : "Add NIM key for AI coach"}</span>
        </Link>
        <p className="og-sidebar-note">
          Engine analysis runs in your browser. Your API key is only sent to NVIDIA when you ask the coach.
        </p>
      </div>
    </aside>
  );
}
