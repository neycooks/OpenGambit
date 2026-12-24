"use client";

import type { AnalyzedMove } from "./chess";

export interface Settings {
  nimApiKey: string;
  nimModel: string;
  coachStyle: "strict" | "friendly" | "socratic" | "concise";
  depth: number;
  chesscomUsername: string;
  lichessUsername: string;
  siteUrl: string;
}

const SETTINGS_KEY = "opengambit.settings.v1";
const SAVED_KEY = "opengambit.savedGames.v1";

export const DEFAULT_SETTINGS: Settings = {
  nimApiKey: "",
  nimModel: "meta/llama-3.3-70b-instruct",
  coachStyle: "friendly",
  depth: 14,
  chesscomUsername: "",
  lichessUsername: "",
  siteUrl: "",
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
  return saved;
}

export function clearSavedData() {
  localStorage.removeItem(SAVED_KEY);
}

export function gameIdFromPgn(pgn: string): string {
  let hash = 0;
  for (let i = 0; i < pgn.length; i++) hash = (hash * 31 + pgn.charCodeAt(i)) | 0;
  return `g${Math.abs(hash).toString(36)}-${pgn.length}`;
}
