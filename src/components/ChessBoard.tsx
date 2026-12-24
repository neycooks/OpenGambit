"use client";

import { useMemo } from "react";
import { Chess } from "chess.js";
import type { BoardTheme } from "@/lib/storage";

const PIECE_FILE: Record<string, string> = {
  k: "king",
  q: "queen",
  r: "rook",
  b: "bishop",
  n: "knight",
  p: "pawn",
};

export interface BoardProps {
  fen: string;
  orientation?: "w" | "b";
  theme?: BoardTheme;
  /** Squares to highlight as last move. */
  lastMove?: { from: string; to: string } | null;
  /** Best-move arrow source→target (rendered as a highlighted target + ring on source). */
  arrow?: { from: string; to: string } | null;
  selected?: string | null;
  legalTargets?: string[];
  onSquareClick?: (square: string) => void;
  interactive?: boolean;
}

const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"];

export default function ChessBoard({
  fen,
  orientation = "w",
  theme = "brown",
  lastMove,
  arrow,
  selected,
  legalTargets = [],
  onSquareClick,
  interactive = false,
}: BoardProps) {
  const { board, checkSquare } = useMemo(() => {
    const chess = new Chess(fen);
    let check: string | null = null;
    try {
      if (chess.inCheck()) {
        const turn = chess.turn();
        const b = chess.board();
        for (let r = 0; r < 8; r++)
          for (let f = 0; f < 8; f++) {
            const sq = b[r][f];
            if (sq && sq.type === "k" && sq.color === turn) check = `${FILES[f]}${8 - r}`;
          }
      }
    } catch { /* ignore */ }
    return { board: chess.board(), checkSquare: check };
  }, [fen]);

  const ranks = orientation === "w" ? [8, 7, 6, 5, 4, 3, 2, 1] : [1, 2, 3, 4, 5, 6, 7, 8];
  const files = orientation === "w" ? FILES : [...FILES].reverse();
  const targetSet = useMemo(() => new Set(legalTargets), [legalTargets]);

  // Chess.com-style arrow: bold line, and for knights an L-path that goes two
  // squares in the long direction then turns 90° into the target square.
  const arrowGeom = useMemo(() => {
    if (!arrow) return null;
    const center = (sq: string) => ({
      col: files.indexOf(sq[0]),
      row: ranks.indexOf(parseInt(sq[1], 10)),
    });
    const from = center(arrow.from);
    const to = center(arrow.to);
    const pt = (col: number, row: number) => ({ x: col * 100 + 50, y: row * 100 + 50 });
    const dc = to.col - from.col;
    const dr = to.row - from.row;
    const isKnight = (Math.abs(dc) === 2 && Math.abs(dr) === 1) || (Math.abs(dc) === 1 && Math.abs(dr) === 2);
    let points: { x: number; y: number }[];
    if (isKnight && Math.abs(dc) === 2) {
      points = [pt(from.col, from.row), pt(from.col + 2 * Math.sign(dc), from.row), pt(to.col, to.row)];
    } else if (isKnight) {
      points = [pt(from.col, from.row), pt(from.col, from.row + 2 * Math.sign(dr)), pt(to.col, to.row)];
    } else {
      points = [pt(from.col, from.row), pt(to.col, to.row)];
    }
    const last = points[points.length - 1];
    const prev = points[points.length - 2];
    const dx = last.x - prev.x;
    const dy = last.y - prev.y;
    const len = Math.hypot(dx, dy) || 1;
    const endPt = { x: last.x - (dx / len) * 66, y: last.y - (dy / len) * 66 };
    const tip = { x: last.x - (dx / len) * 12, y: last.y - (dy / len) * 12 };
    const ang = Math.atan2(dy, dx);
    const base = { x: tip.x - Math.cos(ang) * 80, y: tip.y - Math.sin(ang) * 80 };
    const perp = { x: (-Math.sin(ang) * 60) / 2, y: (Math.cos(ang) * 60) / 2 };
    const head = `${tip.x},${tip.y} ${base.x + perp.x},${base.y + perp.y} ${base.x - perp.x},${base.y - perp.y}`;
    const linePoints = [...points.slice(0, -1), endPt];
    return { linePoints, head };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arrow, orientation]);

  return (
    <div className="og-board-wrap" role="grid" aria-label={`Chess board, ${fen}`}>
      <div className={`og-board og-board-${theme}`}>
        {ranks.map((rank) =>
          files.map((file) => {
            const square = `${file}${rank}`;
            const r = 8 - rank;
            const f = FILES.indexOf(file);
            const piece = board[r]?.[f];
            const isLight = (f + (rank - 1)) % 2 === 1;
            const isLast = lastMove && (lastMove.from === square || lastMove.to === square);
            const isSelected = selected === square;
            const isArrowFrom = arrow && arrow.from === square;
            const isArrowTo = arrow && arrow.to === square;
            const isCheck = checkSquare === square;
            const isTarget = targetSet.has(square);
            const hasPiece = !!piece;
            const cls = [
              "og-square",
              isLight ? "og-light" : "og-dark",
              isLast ? "og-lastmove" : "",
              isSelected ? "og-selected" : "",
              isCheck ? "og-check" : "",
              interactive ? "og-clickable" : "",
            ].join(" ");
            return (
              <button
                key={square}
                type="button"
                className={cls}
                aria-label={square}
                onClick={interactive && onSquareClick ? () => onSquareClick(square) : undefined}
                tabIndex={interactive ? 0 : -1}
              >
                {/* Rank number: top-left of each square in the left file, in the opposite shade. */}
                {file === files[0] && <span className="og-coord og-coord-rank">{rank}</span>}
                {/* File letter: bottom-right of each square in the bottom rank, opposite shade. */}
                {rank === ranks[7] && <span className="og-coord og-coord-file">{file}</span>}
                {(isArrowFrom || isArrowTo) && <span className="og-arrow-sq" />}
                {piece && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    className="og-piece-img"
                    src={`/pieces/${piece.color === "w" ? "white" : "black"}/${PIECE_FILE[piece.type]}.png`}
                    alt={`${piece.color === "w" ? "White" : "Black"} ${PIECE_FILE[piece.type]}`}
                    draggable={false}
                  />
                )}
                {isTarget && !hasPiece && <span className="og-dot" />}
                {isTarget && hasPiece && <span className="og-ring" />}
              </button>
            );
          }),
        )}
        {arrowGeom && (
          <svg className="og-arrow-overlay" viewBox="0 0 800 800" preserveAspectRatio="none" aria-hidden>
            <polyline
              points={arrowGeom.linePoints.map((p) => `${p.x},${p.y}`).join(" ")}
              fill="none"
              stroke="rgba(21,101,192,0.88)"
              strokeWidth="24"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <polygon points={arrowGeom.head} fill="rgba(21,101,192,0.9)" />
          </svg>
        )}
      </div>
    </div>
  );
}
