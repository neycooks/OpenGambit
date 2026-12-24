"use client";

import { scoreLabel, winPercent } from "@/lib/chess";

interface Props {
  scoreWhite: number | null;
  orientation?: "w" | "b";
  height?: number;
}

export default function EvalBar({ scoreWhite, orientation = "w" }: Props) {
  if (scoreWhite === null || scoreWhite === undefined || Number.isNaN(scoreWhite)) {
    return (
      <div className="og-evalbar" aria-hidden>
        <div className="og-eval-fill" style={{ height: "50%" }} />
      </div>
    );
  }
  const whitePct = winPercent(scoreWhite);
  const displayWhiteOnTop = orientation === "b";
  const whiteHeight = displayWhiteOnTop ? 100 - whitePct : whitePct;
  const blackHeight = 100 - whiteHeight;
  return (
    <div className="og-evalbar" title={`Evaluation ${scoreLabel(scoreWhite)} • White wins ${Math.round(whitePct)}%`}>
      <div className="og-eval-black" style={{ height: `${blackHeight}%` }}>
        {blackHeight > 9 && <span className="og-eval-label og-eval-label-dark">{scoreLabel(-scoreWhite)}</span>}
      </div>
      <div className="og-eval-white" style={{ height: `${whiteHeight}%` }}>
        {whiteHeight > 9 && <span className="og-eval-label">{scoreLabel(scoreWhite)}</span>}
      </div>
    </div>
  );
}
