import { Chess } from "chess.js";
import type { BoardTheme } from "./storage";

const PIECE_FILE: Record<string, string> = {
  k: "king", q: "queen", r: "rook", b: "bishop", n: "knight", p: "pawn",
};
const PIECE_LETTER: Record<string, string> = {
  k: "K", q: "Q", r: "R", b: "B", n: "N", p: "P",
};

const THEME_COLORS: Record<BoardTheme, { light: string; dark: string }> = {
  brown: { light: "#EDD6B0", dark: "#B88762" },
  green: { light: "#EBECD0", dark: "#739552" },
};

/** Compact ASCII diagram of a position, from the given side's perspective. */
export function fenToAscii(fen: string, orientation: "w" | "b" = "w"): string {
  const chess = new Chess(fen);
  const board = chess.board();
  const files = "abcdefgh";
  const ranks = orientation === "w" ? [8, 7, 6, 5, 4, 3, 2, 1] : [1, 2, 3, 4, 5, 6, 7, 8];
  const orderedFiles = orientation === "w" ? files : [...files].reverse().join("");
  const lines: string[] = [];
  lines.push(`   ${orderedFiles.split("").join(" ")}`);
  for (const rank of ranks) {
    const r = 8 - rank;
    let row = `${rank}  `;
    for (const fChar of orderedFiles) {
      const f = files.indexOf(fChar);
      const piece = board[r][f];
      row += piece ? (piece.color === "w" ? PIECE_LETTER[piece.type] : PIECE_LETTER[piece.type].toLowerCase()) : ".";
      row += " ";
    }
    lines.push(row.trimEnd());
  }
  lines.push(`   ${orderedFiles.split("").join(" ")}`);
  lines.push(`Turn: ${chess.turn() === "w" ? "White" : "Black"}`);
  return lines.join("\n");
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

export interface BoardImageOptions {
  fen: string;
  orientation?: "w" | "b";
  theme?: BoardTheme;
  lastMove?: { from: string; to: string } | null;
  arrow?: { from: string; to: string } | null;
  size?: number;
}

/**
 * Render the board (squares, coordinates, piece PNGs, last-move highlight and
 * best-move arrow) to a JPEG data URL — the screenshot sent to the AI coach.
 */
export async function renderBoardImage(opts: BoardImageOptions): Promise<string> {
  const { fen, orientation = "w", theme = "brown", lastMove, arrow } = opts;
  const size = opts.size ?? 720;
  const sq = size / 8;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas unavailable");

  const chess = new Chess(fen);
  const board = chess.board();
  const colors = THEME_COLORS[theme];
  const files = ["a", "b", "c", "d", "e", "f", "g", "h"];
  const ranks = orientation === "w" ? [8, 7, 6, 5, 4, 3, 2, 1] : [1, 2, 3, 4, 5, 6, 7, 8];
  const orderedFiles = orientation === "w" ? files : [...files].reverse();
  const centerOf = (square: string) => {
    const col = orderedFiles.indexOf(square[0]);
    const row = ranks.indexOf(parseInt(square[1], 10));
    return { x: col * sq + sq / 2, y: row * sq + sq / 2, col, row };
  };

  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      const rank = ranks[row];
      const file = orderedFiles[col];
      const isLight = (files.indexOf(file) + (rank - 1)) % 2 === 1;
      ctx.fillStyle = isLight ? colors.light : colors.dark;
      ctx.fillRect(col * sq, row * sq, sq, sq);
      const square = `${file}${rank}`;
      if (lastMove && (lastMove.from === square || lastMove.to === square)) {
        ctx.fillStyle = "rgba(246,246,105,0.55)";
        ctx.fillRect(col * sq, row * sq, sq, sq);
      }
      // Coordinates: rank top-left on left file, file bottom-right on bottom rank (opposite shade).
      ctx.font = `700 ${Math.round(sq * 0.19)}px "Segoe UI", sans-serif`;
      ctx.fillStyle = isLight ? colors.dark : colors.light;
      if (col === 0) ctx.fillText(String(rank), col * sq + sq * 0.05, row * sq + sq * 0.22);
      if (row === 7) {
        const w = ctx.measureText(file).width;
        ctx.fillText(file, col * sq + sq * 0.95 - w, row * sq + sq * 0.97);
      }
      const piece = board[8 - rank][files.indexOf(file)];
      if (piece) {
        try {
          const img = await loadImage(`/pieces/${piece.color === "w" ? "white" : "black"}/${PIECE_FILE[piece.type]}.png`);
          ctx.drawImage(img, col * sq + sq * 0.03, row * sq + sq * 0.03, sq * 0.94, sq * 0.94);
        } catch { /* piece glyph fallback omitted */ }
      }
    }
  }

  if (arrow) {
    const from = centerOf(arrow.from);
    const to = centerOf(arrow.to);
    ctx.strokeStyle = "rgba(21,101,192,0.85)";
    ctx.fillStyle = "rgba(21,101,192,0.85)";
    ctx.lineWidth = sq * 0.16;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    const dc = to.col - from.col;
    const dr = to.row - from.row;
    const isKnight = Math.abs(dc) === 2 && Math.abs(dr) === 1 || (Math.abs(dc) === 1 && Math.abs(dr) === 2);
    let points: { x: number; y: number }[];
    if (isKnight && Math.abs(dc) === 2) {
      const midC = from.col + 2 * Math.sign(dc);
      points = [
        { x: from.x, y: from.y },
        { x: midC * sq + sq / 2, y: from.y },
        { x: to.x, y: to.y },
      ];
    } else if (isKnight) {
      const midR = from.row + 2 * Math.sign(dr);
      points = [
        { x: from.x, y: from.y },
        { x: from.x, y: midR * sq + sq / 2 },
        { x: to.x, y: to.y },
      ];
    } else {
      points = [
        { x: from.x, y: from.y },
        { x: to.x, y: to.y },
      ];
    }
    // Shorten the final segment so the arrowhead sits at the target edge.
    const last = points[points.length - 1];
    const prev = points[points.length - 2];
    const dx = last.x - prev.x;
    const dy = last.y - prev.y;
    const len = Math.hypot(dx, dy) || 1;
    const tipInset = sq * 0.42;
    const endPt = { x: last.x - (dx / len) * tipInset, y: last.y - (dy / len) * tipInset };
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length - 1; i++) ctx.lineTo(points[i].x, points[i].y);
    ctx.lineTo(endPt.x, endPt.y);
    ctx.stroke();
    // Arrowhead (filled triangle at the end, pointing along the last segment).
    const ang = Math.atan2(dy, dx);
    const headLen = sq * 0.52;
    const headWid = sq * 0.34;
    const tip = { x: last.x - (dx / len) * sq * 0.08, y: last.y - (dy / len) * sq * 0.08 };
    const base = { x: tip.x - Math.cos(ang) * headLen, y: tip.y - Math.sin(ang) * headLen };
    const perp = { x: -Math.sin(ang) * headWid / 2, y: Math.cos(ang) * headWid / 2 };
    ctx.beginPath();
    ctx.moveTo(tip.x, tip.y);
    ctx.lineTo(base.x + perp.x, base.y + perp.y);
    ctx.lineTo(base.x - perp.x, base.y - perp.y);
    ctx.closePath();
    ctx.fill();
  }

  return canvas.toDataURL("image/jpeg", 0.88);
}
