"use client";

import { parsePgn, gameTitle, type AnalyzedMove } from "./chess";
import { findOpening } from "./openings";

export type BoardTheme = "brown" | "green";

export interface Settings {
  nimApiKey: string;
  nimModel: string;
  coachProvider: "nvidia" | "deepseek";
  deepseekToken: string;
  deepseekCookie: string;
  deepseekDeviceId: string;
  deepseekSessionId: string;
  deepseekParentMessageId: number | null;
  /** Game/analysis key the current DeepSeek session belongs to (fresh session per new analysis). */
  deepseekSessionKey: string;
  coachStyle: "strict" | "friendly" | "socratic" | "concise";
  depth: number;
  boardTheme: BoardTheme;
  chesscomUsername: string;
  lichessUsername: string;
  siteUrl: string;
}

const SETTINGS_KEY = "opengambit.settings.v1";
const SAVED_KEY = "opengambit.savedGames.v1";

export const DEFAULT_SETTINGS: Settings = {
  nimApiKey: "",
  nimModel: "meta/llama-3.3-70b-instruct",
  coachProvider: "nvidia",
  deepseekToken: "",
  deepseekCookie: "",
  deepseekDeviceId: "",
  deepseekSessionId: "",
  deepseekParentMessageId: null,
  deepseekSessionKey: "",
  coachStyle: "friendly",
  depth: 14,
  boardTheme: "brown",
  chesscomUsername: "",
  lichessUsername: "",
  siteUrl: "https://open-gambit.vercel.app",
};

export function loadSettings(): Settings {
  if (typeof window === "undefined") return DEFAULT_SETTINGS;
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<Settings>) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(s: Settings) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch { /* private mode */ }
}

export interface SavedGame {
  id: string;
  title: string;
  pgn: string;
  source?: string;
  date: string;
  accuracyWhite: number;
  accuracyBlack: number;
  mistakes: SavedMistake[];
  openingName?: string;
}

export interface SavedMistake {
  san: string;
  rating: string;
  fenBefore: string;
  bestUci: string;
  bestSan: string;
  bestLineSan: string[];
  cpLoss: number;
  color: "w" | "b";
  moveNumber: number;
  openingName?: string;
  alternatives: { uci: string; san: string }[];
}

export function loadSavedGames(): SavedGame[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(SAVED_KEY);
    return raw ? (JSON.parse(raw) as SavedGame[]) : [];
  } catch {
    return [];
  }
}

export function saveAnalyzedGame(game: {
  id: string;
  title: string;
  pgn: string;
  source?: string;
  accuracyWhite: number;
  accuracyBlack: number;
  moves: AnalyzedMove[];
  openingName?: string;
}): SavedGame {
  const mistakes: SavedMistake[] = game.moves
    .filter((m) => ["mistake", "blunder", "inaccuracy"].includes(m.rating))
    .map((m) => ({
      san: m.san,
      rating: m.rating,
      fenBefore: m.fenBefore,
      bestUci: m.bestUci,
      bestSan: m.bestSan,
      bestLineSan: m.bestLineSan,
      cpLoss: Math.round(m.cpLoss),
      color: m.color,
      moveNumber: m.moveNumber,
      openingName: m.openingName,
      alternatives: m.alternatives.map((a) => ({ uci: a.uci, san: a.san })),
    }));
  const saved: SavedGame = {
    id: game.id,
    title: game.title,
    pgn: game.pgn,
    source: game.source,
    date: new Date().toISOString(),
    accuracyWhite: game.accuracyWhite,
    accuracyBlack: game.accuracyBlack,
    mistakes,
    openingName: game.openingName,
  };
  const existing = loadSavedGames().filter((g) => g.id !== saved.id);
  const next = [saved, ...existing].slice(0, 30);
  try {
    localStorage.setItem(SAVED_KEY, JSON.stringify(next));
  } catch { /* quota */ }
  // Keep the En Croissant-style database in sync: analysed games land there too.
  try {
    const parsed = parsePgn(saved.pgn);
    upsertDbGame({
      id: saved.id,
      title: saved.title,
      white: parsed.headers["White"] ?? "White",
      black: parsed.headers["Black"] ?? "Black",
      result: parsed.result,
      date: parsed.headers["Date"] ?? "",
      event: parsed.headers["Event"] ?? "",
      openingName: saved.openingName,
      pgn: saved.pgn,
      source: saved.source,
      analysed: true,
      accuracyWhite: saved.accuracyWhite,
      accuracyBlack: saved.accuracyBlack,
      mistakeCount: mistakes.length,
    });
  } catch { /* database sync is best-effort */ }
  return saved;
}

export function clearSavedData() {
  localStorage.removeItem(SAVED_KEY);
  localStorage.removeItem(DB_KEY);
}

/* ---------------- Connected profiles (Chess.com / Lichess) ---------------- */

const PROFILES_KEY = "opengambit.profiles.v1";

export interface ProfileSummary {
  source: "chess.com" | "lichess";
  username: string;
  displayName: string;
  avatarUrl: string;
  countryCode: string;
  countryName: string;
  title: string;
  url: string;
  followers?: number;
  location?: string;
  bio?: string;
  ratings: { label: string; rating: number; games?: number }[];
  fetchedAt: string;
}

export function loadProfiles(): ProfileSummary[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(PROFILES_KEY);
    return raw ? (JSON.parse(raw) as ProfileSummary[]) : [];
  } catch {
    return [];
  }
}

export function saveProfile(profile: ProfileSummary): ProfileSummary[] {
  const existing = loadProfiles().filter((p) => p.source !== profile.source);
  const next = [profile, ...existing];
  try {
    localStorage.setItem(PROFILES_KEY, JSON.stringify(next));
  } catch { /* quota */ }
  return next;
}

export function removeProfile(source: ProfileSummary["source"]): ProfileSummary[] {
  const next = loadProfiles().filter((p) => p.source !== source);
  try {
    localStorage.setItem(PROFILES_KEY, JSON.stringify(next));
  } catch { /* ignore */ }
  return next;
}

/* ---------------- Game database (En Croissant-style) ---------------- */

const DB_KEY = "opengambit.database.v1";

export interface DbGame {
  id: string;
  title: string;
  white: string;
  black: string;
  result: string;
  date: string;
  event: string;
  openingName?: string;
  pgn: string;
  source?: string;
  analysed: boolean;
  accuracyWhite?: number;
  accuracyBlack?: number;
  mistakeCount: number;
}

export function loadDbGames(): DbGame[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(DB_KEY);
    return raw ? (JSON.parse(raw) as DbGame[]) : [];
  } catch {
    return [];
  }
}

function persistDbGames(games: DbGame[]) {
  try {
    localStorage.setItem(DB_KEY, JSON.stringify(games.slice(0, 500)));
  } catch { /* quota — keep what fits in memory only */ }
}

export function upsertDbGame(game: DbGame): DbGame[] {
  const existing = loadDbGames().filter((g) => g.id !== game.id);
  const next = [game, ...existing];
  persistDbGames(next);
  return next;
}

export function removeDbGame(id: string): DbGame[] {
  const next = loadDbGames().filter((g) => g.id !== id);
  persistDbGames(next);
  return next;
}

export function exportDatabasePgn(): string {
  return loadDbGames().map((g) => g.pgn.trim()).join("\n\n");
}

/** Add raw PGNs (analysed or not) to the database. Returns how many were added. */
export function addPgnsToDatabase(pgns: string[], source?: string): number {
  const games = loadDbGames();
  const knownIds = new Set(games.map((g) => g.id));
  let added = 0;
  for (const pgn of pgns) {
    try {
      const parsed = parsePgn(pgn);
      const id = `${gameIdFromPgn(pgn)}-${added}`;
      if (knownIds.has(id)) continue;
      const sans = parsed.plies.map((p) => p.san);
      games.unshift({
        id,
        title: gameTitle(parsed),
        white: parsed.headers["White"] ?? "White",
        black: parsed.headers["Black"] ?? "Black",
        result: parsed.result,
        date: parsed.headers["Date"] ?? "",
        event: parsed.headers["Event"] ?? "",
        openingName: findOpening(sans)?.name,
        pgn: parsed.pgn,
        source,
        analysed: false,
        mistakeCount: 0,
      });
      knownIds.add(id);
      added += 1;
    } catch { /* skip unparsable entries */ }
  }
  if (added) persistDbGames(games);
  return added;
}

export function gameIdFromPgn(pgn: string): string {
  let hash = 0;
  for (let i = 0; i < pgn.length; i++) hash = (hash * 31 + pgn.charCodeAt(i)) | 0;
  return `g${Math.abs(hash).toString(36)}-${pgn.length}`;
}
