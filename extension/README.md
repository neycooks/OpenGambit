# OpenGambit extension

Manifest V3 extension. After a finished game it injects an
**“Analyse with OpenGambit”** button:

- **Chess.com** — below the native **Analysis** button in the right-hand panel.
  Captures the PGN (embedded page data first, then the public Chess.com archive
  API matched by game id) and opens it in OpenGambit.
- **Lichess** — below the game/analysis controls container. Fetches the PGN from
  `https://lichess.org/game/export/{id}` and opens it in OpenGambit.

## Install (Chrome / Edge / Brave)

1. Open `chrome://extensions` (Edge: `edge://extensions`).
2. Enable **Developer mode** (top-right).
3. **Load unpacked** → select this `extension/` folder.
4. Click the OpenGambit toolbar icon → set your **site URL**
   (default `https://open-gambit.vercel.app` — the live site; change only for
   local dev) → **Save site URL**.

## Use

Finish a game on Chess.com or Lichess, find the green
**♞ Analyse with OpenGambit** button, click it. The game opens in OpenGambit
with Stockfish analysing every move: ratings (brilliant → blunder), best line,
alternatives, accuracy, turning points, and — with your NVIDIA NIM key in the
site's Settings — AI coaching.

## Notes

- The button only appears on game/review surfaces (not the homepage/news).
- Lichess is an SPA: the injector watches for route/DOM changes and re-inserts
  the button when you navigate between games.
- Chess.com right-rail markup changes often; if PGN capture ever fails, the
  button opens OpenGambit’s Import page so you can paste the PGN manually
  (Chess.com game → Download → PGN). Tell us the page layout and we’ll adjust
  the selectors in `content-chesscom.js`.
- No tracking, no server: the PGN travels from the game page directly to your
  OpenGambit tab via the URL.
