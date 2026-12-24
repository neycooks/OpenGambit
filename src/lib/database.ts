import { parsePgn } from "./chess";

/**
 * En Croissant-style database helpers.
 *
 * En Croissant (the desktop chess-database GUI) is built around three ideas:
 * a browsable game database, an opening explorer fed by that database, and
 * puzzles harvested from engine analysis. OpenGambit ports those workflows to
 * the browser: games live in a localStorage database (see storage.ts), the
 * explorer aggregates your own games, and Learn turns analysed mistakes into
 * puzzles. Your database exports as plain .pgn, which En Croissant, ChessBase,
 * lichess studies, etc. can all open.
 */

/** Split a blob that may contain several PGN games into individual PGN strings. */
export function splitPgnGames(text: string): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  const parts = trimmed
    .split(/\n(?=\[Event\s)/)
    .map((p) => p.trim())
    .filter((p) => p.length > 20 && (p.includes("1.") || p.includes("*")));
  return parts.length ? parts : [trimmed];
}

export interface TrieNode {
  san: string;
  games: number;
  moverWins: number;
  moverDraws: number;
  moverLosses: number;
  children: Map<string, TrieNode>;
}

function newNode(san: string): TrieNode {
  return { san, games: 0, moverWins: 0, moverDraws: 0, moverLosses: 0, children: new Map() };
}

export interface TrieContinuation {
  san: string;
  games: number;
  scorePct: number; // from the mover's perspective
}

/** Build an opening trie (move tree with W/D/L stats) from a list of PGNs. */
export function buildOpeningTrie(pgns: string[]): TrieNode {
  const root = newNode("");
  const seen = new Set<string>();
  for (const pgn of pgns) {
    if (seen.has(pgn)) continue;
    seen.add(pgn);
    let game;
    try {
      game = parsePgn(pgn);
    } catch {
      continue;
    }
    const result = game.result.trim();
    let node = root;
    for (const ply of game.plies) {
      let child = node.children.get(ply.san);
      if (!child) {
        child = newNode(ply.san);
        node.children.set(ply.san, child);
      }
      child.games += 1;
      const moverWon =
        (ply.color === "w" && result === "1-0") || (ply.color === "b" && result === "0-1");
      const moverLost =
        (ply.color === "w" && result === "0-1") || (ply.color === "b" && result === "1-0");
      if (moverWon) child.moverWins += 1;
      else if (moverLost) child.moverLosses += 1;
      else if (result === "1/2-1/2") child.moverDraws += 1;
      node = child;
    }
  }
  return root;
}

export function trieNodeAt(root: TrieNode, sans: string[]): TrieNode | null {
  let node: TrieNode = root;
  for (const san of sans) {
    const next = node.children.get(san);
    if (!next) return null;
    node = next;
  }
  return node;
}

export function trieContinuations(node: TrieNode | null): TrieContinuation[] {
  if (!node) return [];
  return [...node.children.values()]
    .map((c) => ({
      san: c.san,
      games: c.games,
      scorePct: c.games ? Math.round(((c.moverWins + c.moverDraws * 0.5) / c.games) * 100) : 0,
    }))
    .sort((a, b) => b.games - a.games || b.scorePct - a.scorePct);
}
