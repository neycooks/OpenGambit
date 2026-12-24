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
                {isArrowFrom && <span className="og-arrow-ring" />}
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
                {isArrowTo && <span className="og-arrow-head">→</span>}
              </button>
            );
          }),
        )}
      </div>
    </div>
  );
}
