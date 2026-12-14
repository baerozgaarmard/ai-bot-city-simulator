// Deterministic seeded RNG (mulberry32) so a world can be reproduced from its seed.
// state()/setState() expose the internal counter so snapshot()/restore()
// can carry the sequence position with the world: the seed alone only
// reproduces a world from its start, not from a mid-run save.
export function mulberry32(seed: number) {
  let a = seed >>> 0
  const rng = () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
  rng.state = () => a >>> 0
  rng.setState = (s: number) => { a = s >>> 0 }
  return rng
}
export function pick<T>(rng: () => number, arr: T[]): T { return arr[Math.floor(rng() * arr.length)] }
