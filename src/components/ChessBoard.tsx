"use client";

import { useMemo } from "react";
import { Chess } from "chess.js";

const GLYPHS: Record<string, string> = {
  wk: "♚", wq: "♛", wr: "♜", wb: "♝", wn: "♞", wp: "♟",
  bk: "♚", bq: "♛", br: "♜", bb: "♝", bn: "♞", bp: "♟",
};

export interface BoardProps {
  fen: string;
  orientation?: "w" | "b";
  /** Squares to highlight as last move. */
  lastMove?: { from: string; to: string } | null;
  /** Best-move arrow source→target (rendered as a highlighted target + ring on source). */
  arrow?: { from: string; to: string } | null;
  selected?: string | null;
  legalTargets?: string[];
  /** King square in check. */
  checkSquare?: string | null;
  onSquareClick?: (square: string) => void;
  interactive?: boolean;
}

const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"];

export function squareToCoords(sq: string): { file: number; rank: number } {
  return { file: FILES.indexOf(sq[0]), rank: parseInt(sq[1], 10) - 1 };
}

export default function ChessBoard({
  fen,
  orientation = "w",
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
        // find the king of the side to move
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
      <div className="og-board">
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
                {file === files[0] && <span className="og-coord og-coord-rank">{rank}</span>}
                {rank === ranks[7] && <span className="og-coord og-coord-file">{file}</span>}
                {isArrowFrom && <span className="og-arrow-ring" />}
                {piece && (
                  <span className={`og-piece og-piece-${piece.color}`}>{GLYPHS[piece.color + piece.type]}</span>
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
