import { parsePgn, type ParsedGame } from "./chess";

export interface RemoteGame {
  id: string;
  source: "chess.com" | "lichess";
  title: string;
  white: string;
  black: string;
  whiteRating?: number;
  blackRating?: number;
  result: string;
  date: string;
  timeClass?: string;
  url: string;
  pgn: string;
}

function titleOf(headers: Record<string, string>, white: string, black: string): string {
  const wr = headers["WhiteElo"] ? ` (${headers["WhiteElo"]})` : "";
  const br = headers["BlackElo"] ? ` (${headers["BlackElo"]})` : "";
  return `${white}${wr} vs ${black}${br}`;
}

function safeParse(pgn: string): ParsedGame | null {
  try {
    return parsePgn(pgn);
  } catch {
    return null;
  }
}

interface HydratedGameEntry {
  game: {
    key: string;
    legacyId?: string;
    timeClass?: string;
    result?: string;
    endedAt?: string;
    chessGame?: {
      whitePlayer?: { finalRating?: number };
      blackPlayer?: { finalRating?: number };
    };
  };
  playerMetadata?: {
    whitePlayerMetadata?: { username?: string };
    blackPlayerMetadata?: { username?: string };
  };
}

interface HydratedGamesResponse {
  hydratedGames?: HydratedGameEntry[];
}

async function fetchChessComHydratedGames(username: string): Promise<HydratedGameEntry[]> {
  const res = await fetch("https://www.chess.com/service/player-game-archive-v2/chesscom.game_gateway.v2.GameGatewayService/HydrateGamesByCriteria", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      criteria: {
        username,
        timeClasses: ["TIME_CLASS_RAPID", "TIME_CLASS_BLITZ"],
        variants: ["VARIANT_CHESS"],
      },
      gameProvider: "GAME_PROVIDER_CHESS_COM",
      page: 1,
      pageSize: 25,
      sortDirection: "SORT_DIRECTION_DESC",
      sortFields: ["SORT_FIELD_GAME_END_TIME"],
      fieldMask: "game,playerMetadata,botMetadata,coachMetadata",
    }),
  });
  if (!res.ok) throw new Error(`Chess.com API error (${res.status})`);
  const data = (await res.json()) as HydratedGamesResponse;
  return data.hydratedGames ?? [];
}

function resultToScore(result?: string): string {
  switch (result) {
    case "GAME_RESULT_WIN_LOSE_BY_CHECKMATE":
    case "GAME_RESULT_WIN_LOSE_BY_RESIGNATION":
    case "GAME_RESULT_WIN_LOSE_BY_TIMEOUT":
      return "1-0";
    case "GAME_RESULT_LOSS_WIN_BY_CHECKMATE":
    case "GAME_RESULT_LOSS_WIN_BY_RESIGNATION":
    case "GAME_RESULT_LOSS_WIN_BY_TIMEOUT":
      return "0-1";
    default:
      return "*";
  }
}

function timeClassToString(t?: string): string | undefined {
  if (!t) return undefined;
  switch (t) {
    case "TIME_CLASS_RAPID": return "rapid";
    case "TIME_CLASS_BLITZ": return "blitz";
    case "TIME_CLASS_LONG": return "long";
    case "TIME_CLASS_DAY": return "daily";
    default: return t;
  }
}

export async function fetchChessComGames(username: string): Promise<RemoteGame[]> {
  const user = username.trim().toLowerCase();
  if (!user) throw new Error("Enter a Chess.com username.");
  const entries = await fetchChessComHydratedGames(user);
  const games: RemoteGame[] = [];
  for (const e of entries) {
    const g = e.game;
    const white = e.playerMetadata?.whitePlayerMetadata?.username ?? "White";
    const black = e.playerMetadata?.blackPlayerMetadata?.username ?? "Black";
    games.push({
      id: String(g.legacyId ?? g.key),
      source: "chess.com",
      title: `${white} vs ${black}`,
      white,
      black,
      whiteRating: g.chessGame?.whitePlayer?.finalRating,
      blackRating: g.chessGame?.blackPlayer?.finalRating,
      result: resultToScore(g.result),
      date: g.endedAt ?? "",
      timeClass: timeClassToString(g.timeClass),
      url: `https://www.chess.com/@${user}`,
      pgn: "",
    });
  }
  return games.slice(0, 40);
}

export async function fetchChessComGameByUrlOrId(input: string, usernameHint?: string): Promise<RemoteGame> {
  const idMatch = input.match(/(\d{6,})/);
  const id = idMatch?.[1];
  const usernameFromUrl = input.match(/\/member\/([^/?#]+)/i)?.[1];
  const user = (usernameHint ?? usernameFromUrl ?? "").trim().toLowerCase();
  if (user) {
    const games = await fetchChessComGames(user);
    const found = games.find((g) => (id ? g.url.includes(`/${id}`) || g.id.includes(id) : true));
    if (found) return found;
  }
  throw new Error(
    "Couldn't fetch that Chess.com game automatically. Open the game on Chess.com, copy its PGN (Download → PGN), and paste it in Import — or use the OpenGambit extension button, which captures the PGN for you.",
  );
}

export async function fetchLichessGames(username: string, max = 30): Promise<RemoteGame[]> {
  const user = username.trim();
  if (!user) throw new Error("Enter a Lichess username.");
  const res = await fetch(`https://lichess.org/api/games/user/${encodeURIComponent(user)}?max=${max}&pgnInJson=true`, {
    headers: { Accept: "application/x-ndjson" },
  });
  if (res.status === 404) throw new Error(`Lichess player "${user}" not found.`);
  if (!res.ok) throw new Error(`Lichess API error (${res.status}).`);
  const text = await res.text();
  const games: RemoteGame[] = [];
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    try {
      const g = JSON.parse(line) as Record<string, unknown>;
      const pgn = String(g.pgn ?? "");
      if (!pgn) continue;
      const parsed = safeParse(pgn);
      const headers = parsed?.headers ?? {};
      games.push({
        id: String(g.id ?? headers["Site"] ?? `lichess-${games.length}`),
        source: "lichess",
        title: titleOf(headers, String(headers["White"] ?? "White"), String(headers["Black"] ?? "Black")),
        white: String(headers["White"] ?? "White"),
        black: String(headers["Black"] ?? "Black"),
        whiteRating: Number(headers["WhiteElo"] ?? 0) || undefined,
        blackRating: Number(headers["BlackElo"] ?? 0) || undefined,
        result: headers["Result"] ?? "*",
        date: headers["Date"] ?? "",
        timeClass: String(g.speed ?? headers["TimeControl"] ?? ""),
        url: `https://lichess.org/${String(g.id ?? "")}`,
        pgn,
      });
    } catch { /* skip malformed line */ }
  }
  return games;
}

export async function fetchLichessGameByIdOrUrl(input: string): Promise<RemoteGame> {
  const idMatch = input.trim().match(/(?:lichess\.org\/(?:@\/)?)?([A-Za-z0-9]{8})(?:[?#/]|$)/);
  const id = idMatch?.[1] ?? input.trim();
  const res = await fetch(`https://lichess.org/game/export/${encodeURIComponent(id)}`, {
    headers: { Accept: "application/x-chess-pgn" },
  });
  if (!res.ok) throw new Error(`Lichess game "${id}" not found (${res.status}).`);
  const pgn = await res.text();
  const parsed = safeParse(pgn);
  if (!parsed) throw new Error("Lichess returned an unparsable PGN.");
  const h = parsed.headers;
  return {
    id,
    source: "lichess",
    title: titleOf(h, String(h["White"] ?? "White"), String(h["Black"] ?? "Black")),
    white: String(h["White"] ?? "White"),
    black: String(h["Black"] ?? "Black"),
    whiteRating: Number(h["WhiteElo"] ?? 0) || undefined,
    blackRating: Number(h["BlackElo"] ?? 0) || undefined,
    result: h["Result"] ?? "*",
    date: h["Date"] ?? "",
    timeClass: h["TimeControl"],
    url: `https://lichess.org/${id}`,
    pgn,
  };
}

export const SAMPLE_GAMES: { label: string; pgn: string }[] = [
  {
    label: "Morphy — Opera Mate (1858)",
    pgn: `[Event "Opera Game"]\n[Site "Paris"]\n[Date "1858.??.??"]\n[White "Paul Morphy"]\n[Black "Duke Karl / Count Isouard"]\n[Result "1-0"]\n\n1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0`,
  },
  {
    label: "Immortal Game — Anderssen vs Kieseritzky (1851)",
    pgn: `[Event "Immortal Game"]\n[Site "London"]\n[Date "1851.06.21"]\n[White "Adolf Anderssen"]\n[Black "Lionel Kieseritzky"]\n[Result "1-0"]\n\n1. e4 e5 2. f4 exf4 3. Bc4 Qh4+ 4. Kf1 b5 5. Bxb5 Nf6 6. Nf3 Qh6 7. d3 Nh5 8. Nh4 Qg5 9. Nf5 c6 10. g4 Nf6 11. Rg1 cxb5 12. h4 Qg6 13. h5 Qg5 14. Qf3 Ng8 15. Bxf4 Qf6 16. Nc3 Bc5 17. Nd5 Qxb2 18. Bd6 Bxg1 19. e5 Qxa1+ 20. Ke2 Na6 21. Nxg7+ Kd8 22. Qf6+ Nxf6 23. Be7# 1-0`,
  },
  {
    label: "Fischer — Game of the Century (1956)",
    pgn: `[Event "Third Rosenwald Trophy"]\n[Site "New York"]\n[Date "1956.10.17"]\n[White "Donald Byrne"]\n[Black "Robert James Fischer"]\n[Result "0-1"]\n\n1. Nf3 Nf6 2. c4 g6 3. Nc3 Bg7 4. d4 O-O 5. Bf4 d5 6. Qb3 dxc4 7. Qxc4 c6 8. e3 Nbd7 9. Rd1 Nb6 10. Qa4 Bf5 11. h3 a6 12. Be2 Rc8 13. O-O h6 14. Bh2 e6 15. Bb3 Bxc2 16. Bxc2 Rc8 17. Rc1 Qa5 18. Qxa5 Nxa5 19. e4 Nc4 20. Rcd1 Rfd8 21. g4 Nxe3 22. fxe3 Nc4 23. Bf4 Nxe3 24. Bh6 Bxd4+ 25. Kh1 Nxd1+ 0-1`,
  },
];
