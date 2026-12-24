# OpenGambit

Chess coach, game analysis and learning — not just another board to play on.

Import a game from **Chess.com** or **Lichess** (or paste any PGN/FEN), get every
move rated, the best move and alternatives for every position, your accuracy,
turning points, and a coach that explains your mistakes. Add an
[NVIDIA NIM](https://build.nvidia.com) API key in Settings and the coach answers
with a real LLM using the engine's analysis of *your* game.

## Stack

- **Web:** Next.js (App Router) + TypeScript. Dependencies are declared in
  `package.json` and installed by Vercel / your host — nothing is vendored.
- **Engine:** Stockfish (UCI, MultiPV=3) running in a Web Worker in the browser.
  The loader tries, in order: a local copy at `public/stockfish/stockfish.js`
  (drop the `stockfish` npm package's single-thread build there if you want it
  fully offline), then the jsDelivr CDN build of stockfish.js, then a built-in
  lightweight evaluator so analysis still works if the CDN is unreachable.
- **Chess logic:** `chess.js` (move generation, PGN parsing, SAN/UCI).
- **Browser extension:** Manifest V3 in `extension/` — injects an
  "Analyse with OpenGambit" button on Chess.com (below the Analysis button in
  the right panel) and on Lichess (below the analysis/game controls), fetches
  the game's PGN and opens it here for full analysis.

## Run locally

```bash
npm install   # on your machine / Vercel handles this in production
npm run dev   # http://localhost:3000
```

## Install the extension

1. Open `chrome://extensions` (or `edge://extensions`), enable **Developer mode**.
2. **Load unpacked** → select the `extension/` folder in this repo.
3. Open the extension popup and set your OpenGambit site URL
   (default `http://localhost:3000`; use your deployed URL in production).
4. Finish a game on Chess.com or Lichess — the OpenGambit button appears under
   the native analysis controls. Click it to open the game here.

## NVIDIA NIM coach

Settings (`/settings`) stores your key **only in your browser's localStorage**.
When you ask the AI coach a question, the key is sent in a header to this app's
own `/api/coach` route, which forwards it to
`https://integrate.api.nvidia.com/v1/chat/completions`. Model lists are fetched
from `https://integrate.api.nvidia.com/v1/models` via `/api/nim/models`.
No key? The built-in coach still explains every move from the engine lines.

## Layout

```
src/app/            pages: dashboard, analysis, openings, learn, import, settings
src/app/api/        coach + NIM model-list proxy routes
src/components/     board, eval bar, sidebar
src/lib/            chess logic, engine, openings book, sources, coach, storage
extension/          Manifest V3 extension for chess.com + lichess
public/stockfish/   optional local engine files
```
