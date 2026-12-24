import type { ProfileSummary } from "./storage";

export type { ProfileSummary };

/** ISO country code (e.g. "IN") → flag emoji. Returns "" for unknown codes. */
export function flagEmoji(code?: string | null): string {
  if (!code || code.length !== 2) return "";
  const upper = code.toUpperCase();
  if (!/^[A-Z]{2}$/.test(upper)) return "";
  return String.fromCodePoint(
    ...[...upper].map((c) => 127397 + c.charCodeAt(0)),
  );
}

function countryCodeFromUrl(url: string): string {
  const m = url.match(/\/country\/([A-Za-z]{2})/);
  return m ? m[1].toUpperCase() : "";
}

interface RatingEntry { label: string; rating: number; games?: number }

export async function fetchChessComProfile(username: string): Promise<ProfileSummary> {
  const user = username.trim().toLowerCase();
  if (!user) throw new Error("Enter your Chess.com username.");
  const res = await fetch(`https://api.chess.com/pub/player/${encodeURIComponent(user)}`);
  if (res.status === 404) throw new Error(`Chess.com player "${user}" not found.`);
  if (!res.ok) throw new Error(`Chess.com API error (${res.status}).`);
  const p = (await res.json()) as {
    username?: string; name?: string; avatar?: string; country?: string;
    title?: string; url?: string; followers?: number; location?: string;
  };
  const countryCode = p.country ? countryCodeFromUrl(p.country) : "";

  const ratings: RatingEntry[] = [];
  try {
    const sres = await fetch(`https://api.chess.com/pub/player/${encodeURIComponent(user)}/stats`);
    if (sres.ok) {
      const s = (await sres.json()) as Record<string, { last?: { rating?: number }; record?: { win?: number; loss?: number; draw?: number } } | undefined>;
      const pick = (key: string, label: string) => {
        const entry = s[key];
        const rating = entry?.last?.rating;
        if (rating) ratings.push({ label, rating });
      };
      pick("chess_rapid", "Rapid");
      pick("chess_blitz", "Blitz");
      pick("chess_bullet", "Bullet");
      pick("chess_daily", "Daily");
    }
  } catch { /* ratings are optional */ }

  let countryName = "";
  if (countryCode) {
    try {
      const cres = await fetch(`https://api.chess.com/pub/country/${countryCode}`);
      if (cres.ok) countryName = String(((await cres.json()) as { name?: string }).name ?? "");
    } catch { /* optional */ }
  }

  return {
    source: "chess.com",
    username: p.username ?? user,
    displayName: p.name ?? p.username ?? user,
    avatarUrl: p.avatar ?? "",
    countryCode,
    countryName,
    title: p.title ?? "",
    url: p.url ?? `https://www.chess.com/member/${user}`,
    followers: p.followers,
    location: p.location ?? "",
    ratings,
    fetchedAt: new Date().toISOString(),
  };
}

export async function fetchLichessProfile(username: string): Promise<ProfileSummary> {
  const user = username.trim();
  if (!user) throw new Error("Enter your Lichess username.");
  const res = await fetch(`https://lichess.org/api/user/${encodeURIComponent(user)}`);
  if (res.status === 404) throw new Error(`Lichess player "${user}" not found.`);
  if (!res.ok) throw new Error(`Lichess API error (${res.status}).`);
  const u = (await res.json()) as {
    id?: string; username?: string; title?: string;
    perfs?: Record<string, { rating?: number; games?: number } | undefined>;
    profile?: { country?: string; bio?: string; links?: string };
  };
  const ratings: RatingEntry[] = [];
  const perf = (key: string, label: string) => {
    const entry = u.perfs?.[key];
    if (entry?.rating) ratings.push({ label, rating: entry.rating, games: entry.games });
  };
  perf("rapid", "Rapid");
  perf("blitz", "Blitz");
  perf("bullet", "Bullet");
  perf("classical", "Classical");

  const name = u.username ?? user;
  return {
    source: "lichess",
    username: name,
    displayName: name,
    // Lichess serves avatars at /avatar/<username> (redirects to the image, or a blank default).
    avatarUrl: `https://lichess.org/avatar/${encodeURIComponent(name)}`,
    countryCode: (u.profile?.country ?? "").toUpperCase(),
    countryName: "",
    title: u.title ?? "",
    url: `https://lichess.org/@/${name}`,
    bio: u.profile?.bio ?? "",
    ratings,
    fetchedAt: new Date().toISOString(),
  };
}
