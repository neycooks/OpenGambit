export interface OpeningLine {
  eco: string;
  name: string;
  /** SAN moves from the starting position, space separated. */
  moves: string;
  ideas: string;
  plans: string;
}

/** Hand-checked common lines. Used for book detection + the openings explorer. */
export const OPENINGS: OpeningLine[] = [
  { eco: "B00", name: "King's Pawn Opening", moves: "e4", ideas: "The most popular first move. Fight for the centre with the king's pawn.", plans: "Develop pieces toward the centre, castle, and fight for e5/d5." },
  { eco: "C50", name: "Italian Game", moves: "e4 e5 Nf3 Nc6 Bc4", ideas: "Quiet pressure on f7, the weakest square in Black's camp.", plans: "Play c3 and d4 to build a pawn centre, or go for the Giuoco Piano grind." },
  { eco: "A00", name: "Ruy López (Spanish Opening)", moves: "e4 e5 Nf3 Nc6 Bb5", ideas: "The Spanish tortures Black for a long time. Pressure the e5 pawn via the bishop pin.", plans: "a4, Ba4, c3, d4 — build slowly, keep the tension, target the queenside majority." },
  { eco: "C44", name: "King's Pawn — Knight's Defence", moves: "e4 e5 Nf3 Nc6", ideas: "Black develops a knight and protects e5, the most natural reply to 1.e4.", plans: "White chooses between Bb5 (Ruy) and Bc4 (Italian)." },
  { eco: "B20", name: "Sicilian Defence", moves: "e4 c5", ideas: "Black fights for the centre from the side and gets a half-open c-file.", plans: "Aim for ...d6, ...Nf6, ...a6 and queenside counterplay. Watch out for White's big centre." },
  { eco: "B30", name: "Sicilian — Rossolimo", moves: "e4 c5 Nf3 Nc6 Bb5", ideas: "Instead of the main 3.d4 lines, pin the knight and keep it simple.", plans: "c3, d4 — a delayed pawn break with a healthy structure." },
  { eco: "B22", name: "Sicilian — Alapin", moves: "e4 c5 c3", ideas: "Build a pawn chain against the Sicilian instead of opening the position.", plans: "d4 next, then Nf3, Bc4 or Be3. Solid and annoying." },
  { eco: "B01", name: "Scandinavian Defence", moves: "e4 d5", ideas: "Challenge the centre immediately, at the cost of time regaining the queen.", plans: "Retreat ...Qd6 or ...Qd8, develop quickly, don't fear the tempo loss." },
  { eco: "C42", name: "Petrov's Defence (Russian Game)", moves: "e4 e5 Nf3 Nf6", ideas: "Counter-punch instead of defending: strikes e4 right away.", plans: "Equalise quickly; know the main lines through 3.Nxe5 d6." },
  { eco: "C40", name: "Philidor Defence", moves: "e4 e5 Nf3 d6", ideas: "Solid, passive defence of e5. Black accepts a cramped game.", plans: "White expands with c3/d4; Black breaks with ...Nf6, ...c6, ...d5 later." },
  { eco: "A45", name: "Queen's Pawn Opening", moves: "d4 Nf6", ideas: "White takes the centre with the queen's pawn and flexibility.", plans: "Central pawn duo d4/e3 vs ...d5, or support with c4." },
  { eco: "D00", name: "Queen's Pawn — Classical", moves: "d4 d5", ideas: "The classical confrontation in the centre.", plans: "c4 challenges d5; Nf3, Bf4 and e3 build behind it." },
  { eco: "D06", name: "Queen's Gambit", moves: "d4 d5 c4", ideas: "Offer the c-pawn to deflect the d5 defender.", plans: "After ...dxc4, regain it with e3/Qa4+ ideas. Long-term queenside pressure." },
  { eco: "A48", name: "Queen's Gambit Declined", moves: "d4 d5 c4 e6", ideas: "Defend d5 with the e-pawn. Solid, classical structure.", plans: "Develop ...Nf6, ...c6 or ...c5; fight for the e4 outpost." },
  { eco: "D27", name: "Queen's Gambit Accepted", moves: "d4 d5 c4 dxc4", ideas: "Accept the gambit and build a clean centre with ...e5.", plans: "e3, Nf3, Bxc4 — simple development, hunt the c4 pawn." },
  { eco: "D85", name: "Grünfeld Defence", moves: "d4 Nf6 c4 g6 Nc3 d5", ideas: "Provoke White's centre, then undermine it with ...c5 and ...dxc4.", plans: "Classic Grünfeld: pressure d4, trade into an endgame you like." },
  { eco: "E60", name: "King's Indian Defence", moves: "d4 Nf6 c4 g6", ideas: "Let White build the centre, then blast it with ...e5.", plans: "Fianchetto, ...d6, castle, ...e5 break. Mate attacks on the kingside." },
  { eco: "A07", name: "King's Indian Attack", moves: "Nf3 d5 g3", ideas: "A system, not an opening: e4 coming, bishop fianchettoed.", plans: "e4, d3, Nbd2, e5 — mirror-system kingside aggression." },
  { eco: "A10", name: "English Opening", moves: "c4", ideas: "Claim the centre from the flank; flexible transpositions everywhere.", plans: "Nc3, g3 or e3 systems; fight for d4/d5." },
  { eco: "A13", name: "English — Agincourt", moves: "c4 e6 g3 d5", ideas: "Symmetrical English with a solid French-like structure.", plans: "Bg2, Nf3, O-O. Slow squeeze, queenside majority later." },
  { eco: "A46", name: "London System", moves: "d4 Nf6 Bf4", ideas: "The system that took chess by storm: develop, support e3/c3, push e4.", plans: "Bishop eyes c7; e4 break when ready. Solid but predictable — know the sidelines." },
  { eco: "B06", name: "Modern Defence", moves: "e4 g6 d4 Bg7", ideas: "Let White take the centre, then chip at it from afar.", plans: "...c6, ...d5 or ...e6 breaks; fianchetto kingside." },
  { eco: "A40", name: "Pirc Defence", moves: "e4 d6 d4 Nf6 Nc3 g6", ideas: "Dark-squared bishop battery against White's centre pawns.", plans: "Counter with ...c6/d5; watch the e4 pawn and the long diagonal." },
  { eco: "B07", name: "Pirc — Austrian Attack", moves: "e4 d6 d4 Nf6 Nc3 g6 f4", ideas: "White builds a huge centre to crush Black before counterplay starts.", plans: "Black must strike with ...c6, ...d5 or ...e5 quickly." },
  { eco: "C02", name: "French Defence", moves: "e4 e6 d4 d5", ideas: "Solid block with ...c5 counterplay against the centre.", plans: "Chain vs chain: attack with ...c5, ...Qb6, ...Bd7. Mind the bad bishop." },
  { eco: "C00", name: "French Defence — Advance", moves: "e4 e6 d4 d5 e5", ideas: "White gains space and fixes Black's structure.", plans: "Black plays ...c5, ...Nc6, ...Qb6; White attacks kingside with f4/g4." },
  { eco: "C11", name: "French Defence — Classical", moves: "e4 e6 d4 d5 Nc3 Nf6", ideas: "Pin the knight and build the typical French counterplay setup.", plans: "...Be7, O-O, ...c5. Steinitz/Winawer branches diverge here." },
  { eco: "B10", name: "Caro-Kann Defence", moves: "e4 c6 d4 d5", ideas: "Solid as a rock: challenge e4 with a pawn supported by another pawn.", plans: "Advance variation: e5, then c4 break. Classical: Nc3 dxe4, Nxe4 Bf5." },
  { eco: "B12", name: "Caro-Kann — Advance", moves: "e4 c6 d4 d5 e5", ideas: "White fixes the centre and gains space; Black seeks ...c5 breaks.", plans: "c4 is White's lever; ...cxd4, ...Nc6, ...Qb6 for Black." },
  { eco: "B19", name: "Caro-Kann — Classical", moves: "e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5", ideas: "The main line: development battle with safe Black structure.", plans: "Ng3, ...Bg6 — opposite-coloured tension, queenside play for Black." },
  { eco: "D02", name: "Queen's Pawn — Trompowsky", moves: "d4 Nf6 Bg5", ideas: "Provoke ...Ne4 with a pin instead of letting Black equalise easily.", plans: "Bxf6, e3, c4 — annoy the dark squares." },
  { eco: "A04", name: "Réti Opening", moves: "Nf3 d5 c4", ideas: "Flank attack on the centre from a distance.", plans: "g3, Bg2, O-O. Flexible, transposes everywhere." },
  { eco: "C25", name: "Vienna Game", moves: "e4 e5 Nc3 Nf6 f4", ideas: "The Vienna Gambit: open the f-file with tempo.", plans: "fxe5 or d4 push. Sharp and practical at club level." },
  { eco: "C45", name: "Scotch Game", moves: "e4 e5 Nf3 Nc6 d4", ideas: "Open the centre immediately instead of Bb5/Bc4 development.", plans: "Sharp open play; Schmidt/Göring lines diverge after ...exd4." },
  { eco: "C47", name: "Four Knights Game", moves: "e4 e5 Nf3 Nc6 Nc3 Nf6", ideas: "Classical development, deeply analysed.", plans: "Bb5 (Spanish Four Knights) or Bc4 — slow manoeuvring." },
  { eco: "E94", name: "King's Indian — Classical", moves: "d4 Nf6 c4 g6 Nc3 Bg7 e4 d6", ideas: "The Classical KID: full centre vs kingside counterplay.", plans: "White pushes Be3/f3/h3; Black ...e5 or ...c5 breaks ASAP." },
  { eco: "A34", name: "English — Symmetrical", moves: "c4 c5 Nc3 Nc6 g3 g6", ideas: "Mirror English; both sides fianchetto and fight for d4.", plans: "Bg2, Nf3, d3/e3. Whoever gets d5 first wins the pawn tension." },
  { eco: "D31", name: "Queen's Gambit Declined — Semi-Slav", moves: "d4 d5 c4 c6 Nf3 Nf6 Nc3 e6", ideas: "The Semi-Slav: rock-solid with sharp sidelines (Botvinnik!).", plans: "Know your branch: Meran, Anti-Meran or Botvinnik theory." },
  { eco: "E12", name: "Queen's Indian Defence", moves: "d4 Nf6 c4 e6 Nf3 b6", ideas: "Pressure e4 from distance with ...Bb4+ ideas.", plans: "Nbd2/Bd2 or g3 systems; fight for the centre with e3/a3." },
  { eco: "D70", name: "Neo-Grünfeld", moves: "d4 Nf6 c4 g6 Nc3 d5", ideas: "Grünfeld main tabiya — now what? cxd5 or Bg5.", plans: "Bg5 lines are the sharpest; cxd5 Nxd5 leads to Schiffmann variations." },
  { eco: "B23", name: "Sicilian — Closed", moves: "e4 c5 Nc3 Nc6 g3 g6 Bg2", ideas: "Closed Sicilian: build e3/d3/f4 against the Maroczy structure.", plans: "Kingside pawn storm f4-f5 vs queenside ...a6/...b5 counterplay." },
  { eco: "A80", name: "Dutch Defence", moves: "d4 f5", ideas: "Attack e4's support pawn, fight for the light squares.", plans: "...Nf6, ...e6/g6. Sharp, double-edged, fun at club level." },
  { eco: "A45", name: "Budapest Gambit", moves: "d4 Nf6 c4 e5", ideas: "Sacrifice a pawn for rapid development and open play.", plans: "dxe5 Ng4 — recover the pawn or keep the initiative." },
  { eco: "C20", name: "King's Pawn — Bishop's Opening", moves: "e4 e5 Bc4", ideas: "The oldest opening in recorded play; quick development, sights on f7.", plans: "Nf3 and d3/c3 — the Italian by another road." },
  { eco: "B01", name: "Scandinavian — Main Line", moves: "e4 d5 exd5 Qxd5 Nc3 Qa5", ideas: "The modern Scandinavian: queen retreats, Black develops with tempo.", plans: "d4 Nf6, Nf3 c6 — solid, forgiving, great for club play." },
];

const tokenized = OPENINGS.map((o) => ({ ...o, tokens: o.moves.split(/\s+/).filter(Boolean) }));

export function findOpening(sans: string[]): OpeningLine | null {
  let best: OpeningLine | null = null;
  let bestLen = 0;
  for (const o of tokenized) {
    let n = 0;
    while (n < o.tokens.length && n < sans.length && o.tokens[n] === sans[n]) n++;
    if (n === o.tokens.length && n > bestLen) {
      best = o;
      bestLen = n;
    }
  }
  return best;
}

export function openingAtPly(sans: string[], ply: number): OpeningLine | null {
  return findOpening(sans.slice(0, ply + 1));
}

/** All moves that continue `prefix` in the book, with the opening they lead to (if any). */
export function bookContinuations(prefix: string[]): { san: string; opening?: OpeningLine }[] {
  const map = new Map<string, OpeningLine | undefined>();
  for (const o of tokenized) {
    if (o.tokens.length > prefix.length && prefix.every((m, i) => o.tokens[i] === m)) {
      const next = o.tokens[prefix.length];
      if (!map.has(next) || o.tokens.length > (map.get(next)?.moves.split(/\s+/).length ?? 0)) {
        map.set(next, o.tokens.length === prefix.length + 1 ? o : map.get(next));
      }
    }
  }
  return [...map.entries()].map(([san, opening]) => ({ san, opening: opening ?? findOpening([...prefix, san]) ?? undefined }));
}
