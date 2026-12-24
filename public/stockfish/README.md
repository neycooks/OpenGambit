# Optional local Stockfish

The site loads Stockfish in this order:

1. `/stockfish/stockfish.js` — **drop a single-file Stockfish build here** if you
   want fully offline analysis (e.g. the single-thread build from the
   `stockfish` npm package in `package.json`, or stockfish.js 10).
2. CDN: `stockfish.js@10.0.2` from jsDelivr / cdnjs (fetched as text, run from a
   same-origin blob worker).
3. Built-in lite evaluator fallback, so analysis still produces move ratings.

For Vercel deploys you normally don't need anything here — leave this README only.
