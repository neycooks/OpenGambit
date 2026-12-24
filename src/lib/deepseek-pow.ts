// DeepSeekHashV1 proof-of-work solver.
//
// The challenge (from POST /api/v0/chat/create_pow_challenge) gives
// {challenge, salt, difficulty, expire_at, signature}. The answer is the
// first nonce w in [0, difficulty] such that
//   keccak_variant(`${salt}_${expire_at}_` + w) == challenge (bytes)
// where keccak_variant is the 23-round Keccak-f1600 used by DeepSeek's WASM
// (round constants start at index 1, pad byte 0x06, rate 136) — verified
// against a real browser-captured x-ds-pow-response header.
// The signature is server-provided in the challenge response; the client
// just echoes it into the base64 payload.

// BigInt() calls instead of literals: tsconfig targets ES2017, where `1n` is a syntax error.
const RC64 = [
  "0x0000000000000001", "0x0000000000008082", "0x800000000000808a", "0x8000000080008000",
  "0x000000000000808b", "0x0000000080000001", "0x8000000080008081", "0x8000000000008009",
  "0x000000000000008a", "0x0000000000000088", "0x0000000080008009", "0x000000008000000a",
  "0x000000008000808b", "0x800000000000008b", "0x8000000000008089", "0x8000000000008003",
  "0x8000000000008002", "0x8000000000000080", "0x000000000000800a", "0x800000008000000a",
  "0x8000000080008081", "0x8000000000008080", "0x0000000080000001", "0x8000000080008008",
].map((s) => BigInt(s));
const RC_LO = RC64.map((v) => Number(v & BigInt("0xffffffff")));
const RC_HI = RC64.map((v) => Number(v >> BigInt(32)));
const ROT = [
  [0, 36, 3, 41, 18],
  [1, 44, 10, 45, 2],
  [62, 6, 43, 15, 61],
  [28, 55, 25, 21, 56],
  [27, 20, 39, 8, 14],
];

/** Keccak-f1600, DeepSeek variant: rounds use RC[1..23], pad 0x06, rate 136, 32-byte output. Lane pairs in Uint32Array (lo,hi). */
export function keccakDeepSeek(data: Uint8Array): Uint8Array {
  const rate = 136;
  const state = new Uint32Array(50);
  const buf: number[] = Array.from(data);
  buf.push(0x06);
  while (buf.length % rate !== 0) buf.push(0);
  buf[buf.length - 1] ^= 0x80;

  const A = new Uint32Array(50);
  const B = new Uint32Array(50);
  const C = new Uint32Array(10);
  const D = new Uint32Array(10);

  for (let off = 0; off < buf.length; off += rate) {
    for (let i = 0; i < rate / 8; i++) {
      let lo = 0;
      let hi = 0;
      for (let j = 0; j < 4; j++) lo |= buf[off + i * 8 + j] << (8 * j);
      for (let j = 4; j < 8; j++) hi |= buf[off + i * 8 + j] << (8 * (j - 4));
      state[2 * i] ^= lo >>> 0;
      state[2 * i + 1] ^= hi >>> 0;
    }
    A.set(state);
    for (let r = 1; r < 24; r++) {
      for (let x = 0; x < 5; x++) {
        let lo = 0;
        let hi = 0;
        for (let y = 0; y < 5; y++) {
          const idx = 2 * (x + 5 * y);
          lo ^= A[idx];
          hi ^= A[idx + 1];
        }
        C[2 * x] = lo;
        C[2 * x + 1] = hi;
      }
      for (let x = 0; x < 5; x++) {
        const xl = C[2 * ((x + 4) % 5)];
        const xh = C[2 * ((x + 4) % 5) + 1];
        const yl = C[2 * ((x + 1) % 5)];
        const yh = C[2 * ((x + 1) % 5) + 1];
        const ryl = ((yl << 1) | (yh >>> 31)) >>> 0;
        const ryh = ((yh << 1) | (yl >>> 31)) >>> 0;
        D[2 * x] = (xl ^ ryl) >>> 0;
        D[2 * x + 1] = (xh ^ ryh) >>> 0;
      }
      for (let x = 0; x < 5; x++) {
        for (let y = 0; y < 5; y++) {
          const idx = 2 * (x + 5 * y);
          A[idx] ^= D[2 * x];
          A[idx + 1] ^= D[2 * x + 1];
        }
      }
      B.fill(0);
      for (let x = 0; x < 5; x++) {
        for (let y = 0; y < 5; y++) {
          const src = 2 * (x + 5 * y);
          const lo = A[src];
          const hi = A[src + 1];
          const n = ROT[x][y];
          let nlo: number;
          let nhi: number;
          if (n === 0) {
            nlo = lo;
            nhi = hi;
          } else if (n < 32) {
            nlo = ((lo << n) | (hi >>> (32 - n))) >>> 0;
            nhi = ((hi << n) | (lo >>> (32 - n))) >>> 0;
          } else if (n === 32) {
            nlo = hi;
            nhi = lo;
          } else {
            const m = n - 32;
            nlo = ((hi << m) | (lo >>> (32 - m))) >>> 0;
            nhi = ((lo << m) | (hi >>> (32 - m))) >>> 0;
          }
          const dst = 2 * (y + 5 * ((2 * x + 3 * y) % 5));
          B[dst] = nlo;
          B[dst + 1] = nhi;
        }
      }
      for (let x = 0; x < 5; x++) {
        for (let y = 0; y < 5; y++) {
          const idx = 2 * (x + 5 * y);
          const i1 = 2 * (((x + 1) % 5) + 5 * y);
          const i2 = 2 * (((x + 2) % 5) + 5 * y);
          A[idx] = (B[idx] ^ (~B[i1] & B[i2])) >>> 0;
          A[idx + 1] = (B[idx + 1] ^ (~B[i1 + 1] & B[i2 + 1])) >>> 0;
        }
      }
      A[0] ^= RC_LO[r];
      A[1] ^= RC_HI[r];
    }
    state.set(A);
  }

  const out = new Uint8Array(32);
  let p = 0;
  for (let i = 0; p < 32; i++) {
    const lo = state[2 * i];
    const hi = state[2 * i + 1];
    for (let j = 0; j < 4 && p < 32; j++) out[p++] = (lo >>> (8 * j)) & 0xff;
    for (let j = 0; j < 4 && p < 32; j++) out[p++] = (hi >>> (8 * j)) & 0xff;
  }
  return out;
}

export interface PowChallenge {
  algorithm: string;
  challenge: string;
  salt: string;
  difficulty: number;
  expire_at: number;
  signature: string;
  target_path: string;
}

function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

/** Find the nonce and build the base64 x-ds-pow-response header value. */
export function solvePowHeader(ch: PowChallenge): string {
  const target = hexToBytes(ch.challenge);
  const prefix = `${ch.salt}_${ch.expire_at}_`;
  const maxTries = Number.isFinite(ch.difficulty) && ch.difficulty > 0 ? ch.difficulty : 200000;
  const encoder = new TextEncoder();
  for (let w = 0; w <= maxTries; w++) {
    const digest = keccakDeepSeek(encoder.encode(prefix + w));
    let equal = true;
    for (let i = 0; i < 32; i++) {
      if (digest[i] !== target[i]) {
        equal = false;
        break;
      }
    }
    if (equal) {
      const payload = {
        algorithm: ch.algorithm || "DeepSeekHashV1",
        challenge: ch.challenge,
        salt: ch.salt,
        answer: w,
        signature: ch.signature,
        target_path: ch.target_path || "/api/v0/chat/completion",
      };
      return Buffer.from(JSON.stringify(payload)).toString("base64");
    }
  }
  throw new Error(`DeepSeek PoW: no nonce found within difficulty=${maxTries}`);
}
