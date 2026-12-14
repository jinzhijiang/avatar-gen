/**
 * xmur3 string hash -> 32-bit seed generator.
 */
function xmur3(str: string): () => number {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return function () {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return h >>> 0;
  };
}

/**
 * mulberry32 deterministic PRNG returning floats in [0, 1).
 */
export function createRng(seed: string): () => number {
  const seedFn = xmur3(seed);
  let a = seedFn();
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Deterministically pick an item from an array using its `weight` property.
 */
export function pickWeighted<T extends Record<string, any>>(
  arr: T[],
  rng: () => number,
  weightKey = 'weight'
): T {
  if (arr.length === 0) {
    throw new Error('Cannot pick from an empty array');
  }

  let totalWeight = 0;
  for (const item of arr) {
    const w = Number(item[weightKey]);
    if (Number.isFinite(w) && w > 0) {
      totalWeight += w;
    }
  }

  if (totalWeight <= 0) {
    const idx = Math.floor(rng() * arr.length) % arr.length;
    return arr[idx];
  }

  let target = rng() * totalWeight;
  for (const item of arr) {
    const w = Number(item[weightKey]);
    if (!Number.isFinite(w) || w <= 0) continue;
    target -= w;
    if (target < 0) {
      return item;
    }
  }

  return arr[arr.length - 1];
}
