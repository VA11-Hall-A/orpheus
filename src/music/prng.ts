export function hashSeed(seed: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seed.length; i += 1) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function createPrng(seed: string): () => number {
  let a = hashSeed(seed) || 1;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SEED_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

export function generateReadableSeed(): string {
  let out = 'ORPH-';
  for (let i = 0; i < 5; i += 1) {
    const idx = Math.floor(Math.random() * SEED_ALPHABET.length);
    out += SEED_ALPHABET[idx];
  }
  return out;
}

export function pickWeighted<T>(items: readonly T[], weights: readonly number[], prng: () => number): T {
  let total = 0;
  for (let i = 0; i < weights.length; i += 1) {
    total += Math.max(0, weights[i]);
  }
  if (total <= 0) {
    return items[Math.floor(prng() * items.length) % items.length];
  }
  let r = prng() * total;
  for (let i = 0; i < items.length; i += 1) {
    r -= Math.max(0, weights[i]);
    if (r <= 0) {
      return items[i];
    }
  }
  return items[items.length - 1];
}
