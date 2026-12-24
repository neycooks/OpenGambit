# Local Stockfish (downloaded build, committed)

`stockfish-17.1-lite-single-03e3232.js` + `.wasm` — Stockfish 17.1 lite
single-thread WASM build from the `stockfish` npm package (unpkg), integrity
verified against the package hashes. The analysis page loads this first as a
same-origin Worker (no COOP/COEP needed for the single-thread build).

Fallback order in `src/lib/engine.ts`: local build → CDN asm.js build
(stockfish@17.1.0 asm, blob worker) → stockfish.js 10 CDN → built-in lite
evaluator.
