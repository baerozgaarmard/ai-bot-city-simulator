import type { Location, Pos } from './types'
export const GRID_W = 22, GRID_H = 16
// Each location's `actions` are the activity states that actually
// happen at its entrance, printed by the Locations view. They used
// to claim things that never happen there — Central Park listed
// 'Resting' (Rest always goes to the Residential District) and the
// Bus Stop listed 'Waiting', a state live operation never sets —
// while omitting Working from five of the seven workplaces, where
// it is the most common state at the cafe, park and bus stop in a
// 30,000-minute probe. Conversing belongs wherever Socializing
// does (park and cafe, pickGoal's two Socialize locations), and
// Working belongs at every seed workplace — all but residential.
export const LOCATIONS: Location[] = [
  { id: 'cafe', name: 'Neural Cafe', type: 'cafe', entrance: { x: 6, y: 3 }, tiles: [{ x: 3, y: 3 }, { x: 4, y: 3 }, { x: 5, y: 3 }, { x: 3, y: 4 }, { x: 4, y: 4 }, { x: 5, y: 4 }], actions: ['Eating', 'Socializing', 'Conversing', 'Working'] },
  { id: 'park', name: 'Central Park', type: 'park', entrance: { x: 10, y: 8 }, tiles: [{ x: 8, y: 8 }, { x: 9, y: 8 }, { x: 10, y: 8 }, { x: 11, y: 8 }, { x: 8, y: 9 }, { x: 9, y: 9 }, { x: 10, y: 9 }, { x: 11, y: 9 }], actions: ['Socializing', 'Conversing', 'Working'] },
  { id: 'residential', name: 'Residential District', type: 'home', entrance: { x: 6, y: 12 }, tiles: [{ x: 3, y: 11 }, { x: 4, y: 11 }, { x: 5, y: 11 }, { x: 3, y: 12 }, { x: 4, y: 12 }, { x: 5, y: 12 }], actions: ['Resting', 'Sleeping'] },
  // The entrance sits on the front (south) side of the footprint, like
  // every other building's. It used to be (15,9), on the north side:
  // iso depth grows with x+y, so an agent there (depth 466) rendered
  // behind the building sprite (depth 505, centred on the footprint)
  // with its whole 55x74 rect inside the building's — Hannah, Jack,
  // Leo, Olivia and Wendy vanished for every 90-minute shift
  // (~39k Working agent-minutes per 30k-minute run on three seeds),
  // name label and selection ring included, while office workers
  // stood visibly in front of their building. At (16,12) the agent
  // depth (530) clears the building's, so townhall shifts read the
  // same way office shifts do. Old saves still load: restore()
  // canonicalizes the target location by id and snaps a Working
  // agent onto the current entrance.
  { id: 'townhall', name: 'Town Hall', type: 'civic', entrance: { x: 16, y: 12 }, tiles: [{ x: 15, y: 10 }, { x: 16, y: 10 }, { x: 17, y: 10 }, { x: 15, y: 11 }, { x: 16, y: 11 }, { x: 17, y: 11 }], actions: ['Working'] },
  // The entrance sits one spur tile east of the old (3,9), clear of
  // the residential buildings' screen footprint. At (3,9) an agent
  // rendered at depth 274 behind the houses and apartment centred
  // on the residential footprint south-east of it (depths 313-353,
  // sprites 144px wide at screen x 168-328): every opaque pixel of
  // a lone shopper fell inside a house or apartment sprite, so
  // shoppers and the shop's own staff vanished for every 25-minute
  // trip and 90-minute shift (~53k stationary agent-minutes per
  // 30k-minute run on two seeds, 100% of the sprite covered). The
  // townhall and bus entrances were moved in front of their own
  // buildings for the same reason; the shop's occluders are the
  // neighbouring houses, so the entrance moves east along its spur
  // road and the houses move west on their footprint (see
  // PhaserScene), putting every slot's screen x clear of them.
  // Old saves still load: restore() canonicalizes the target
  // location by id and snaps a Shopping/Working agent onto the
  // current entrance.
  { id: 'shop', name: 'Corner Shop', type: 'shop', entrance: { x: 4, y: 9 }, tiles: [{ x: 1, y: 9 }, { x: 2, y: 9 }, { x: 1, y: 10 }, { x: 2, y: 10 }], actions: ['Shopping', 'Working'] },
  { id: 'office', name: 'Office Building', type: 'office', entrance: { x: 14, y: 5 }, tiles: [{ x: 14, y: 2 }, { x: 15, y: 2 }, { x: 16, y: 2 }, { x: 14, y: 3 }, { x: 15, y: 3 }, { x: 16, y: 3 }, { x: 14, y: 4 }, { x: 15, y: 4 }, { x: 16, y: 4 }], actions: ['Working'] },
  { id: 'restaurant', name: 'Restaurant', type: 'restaurant', entrance: { x: 18, y: 5 }, tiles: [{ x: 18, y: 2 }, { x: 19, y: 2 }, { x: 18, y: 3 }, { x: 19, y: 3 }], actions: ['Eating', 'Working'] },
  // The entrance sits south-east of the shelter tile, in front of the
  // shelter. It used to be (11,13), on the road north of the shelter
  // tile (11,14): iso depth grows with x+y, so a waiting agent there
  // rendered at depth 466 behind the shelter sprite at depth 480.5,
  // and the shelter's opaque glass panel covered the lower 32px
  // (43%) of every waiting sprite — the rush-hour queue read as
  // heads and shoulders poking over the shelter roof (~31k
  // Commuting/Working/Idle agent-minutes per 30k-minute run on
  // three seeds; slot rows hid 29-58% of each sprite). At (12,14)
  // the shallowest slot row still renders at depth 482, in front of
  // the shelter, so the queue stands visibly in front of the glass
  // the way townhall workers stand in front of their building. The
  // south road extends to (12,13) to serve it. Old saves still
  // load: restore() canonicalizes the target location by id and
  // snaps a Commuting/Working agent onto the current entrance.
  { id: 'bus', name: 'Bus Stop', type: 'transit', entrance: { x: 12, y: 14 }, tiles: [{ x: 11, y: 14 }], actions: ['Commuting', 'Working'] },
]
// Road network (tile-based, grid coordinates, not screen coordinates).
// Before this fix the city had only a single cross: y=7 and x=10, with no
// road reaching any entrance except the park's. Every location entrance
// is now on a road tile (park entrance on its paved path, bus entrance
// on the sidewalk tile in front of its shelter, adjacent to the road),
// and every road tile has a graph neighbour — no isolated tiles, no
// mid-ground dead ends.
// Segments: main cross (y=7, x=10), north road (y=5), west road (x=6),
// shop spur (x=3, y=9), townhall spur (x=15, y=9, then down the west
// side at x=14 to the front entrance at (16,12)), south road (y=13,
// extended to x=12 to serve the bus entrance at (12,14)).
// The vertical main road is split by the park (y=8,9): those two tiles
// stay park paving (the park path), and act as graph connectors, not asphalt.
const RAW_ROADS: Array<[number, number]> = [
  ...Array.from({ length: 22 }, (_, x) => [x, 7] as [number, number]),
  ...Array.from({ length: 8 }, (_, i) => [10, i] as [number, number]),
  ...Array.from({ length: 6 }, (_, i) => [10, 10 + i] as [number, number]),
  ...Array.from({ length: 13 }, (_, i) => [6 + i, 5] as [number, number]),
  ...Array.from({ length: 11 }, (_, i) => [6, 3 + i] as [number, number]),
  ...Array.from({ length: 3 }, (_, i) => [3, 7 + i] as [number, number]),
  ...Array.from({ length: 4 }, (_, i) => [3 + i, 9] as [number, number]),
  ...Array.from({ length: 3 }, (_, i) => [15, 7 + i] as [number, number]),
  ...Array.from({ length: 4 }, (_, i) => [12 + i, 9] as [number, number]),
  // Around the townhall's west side to its front entrance (16,12):
  // the building tiles (15-17,10-11) block the direct southward road.
  ...Array.from({ length: 3 }, (_, i) => [14, 10 + i] as [number, number]),
  [15, 12] as [number, number], [16, 12] as [number, number],
  ...Array.from({ length: 7 }, (_, i) => [6 + i, 13] as [number, number]),
]
export const ROAD_TILES: Array<[number, number]> = [...new Set(RAW_ROADS.map(([x, y]) => `${x},${y}`))].map(k => k.split(',').map(Number) as [number, number])
const ROAD_SET = new Set(ROAD_TILES.map(([x, y]) => `${x},${y}`))
export const PARK_PATH: Array<[number, number]> = [[10, 8], [10, 9], [11, 9]] // x=10 column + east exit to the townhall road at (12,9)
export const CROSSWALKS = new Set(['10,7', '6,7', '10,13'])
export function roadAt(x: number, y: number) { return ROAD_SET.has(`${x},${y}`) }
export function connectorAt(x: number, y: number) { return PARK_PATH.some(([px, py]) => px === x && py === y) }
export function graphAt(x: number, y: number) { return roadAt(x, y) || connectorAt(x, y) }
export function graphNeighbours(x: number, y: number) {
  return [{ x: x + 1, y }, { x: x - 1, y }, { x, y: y + 1 }, { x, y: y - 1 }].filter(p => graphAt(p.x, p.y))
}
// Road direction from grid neighbours, not screen eyeballing: a tile with
// east/west neighbours runs along x, north/south along y, both = intersection.
export function roadKind(x: number, y: number): 'asphalt-x' | 'asphalt-y' | 'asphalt-cross' {
  const dx = roadAt(x + 1, y) || roadAt(x - 1, y)
  const dy = roadAt(x, y + 1) || roadAt(x, y - 1)
  if (dx && dy) return 'asphalt-cross'
  if (dx) return 'asphalt-x'
  return 'asphalt-y'
}
// Sidewalk = non-road, non-park ground tile orthogonally adjacent to a road.
// Entrance tiles are roads themselves (the bus entrance is the sidewalk
// tile in front of its shelter), so a sidewalk never covers a doorway.
export function sidewalkAt(x: number, y: number) {
  if (roadAt(x, y)) return false
  if (LOCATIONS.some(l => l.tiles.some(t => t.x === x && t.y === y))) return false
  return roadAt(x + 1, y) || roadAt(x - 1, y) || roadAt(x, y + 1) || roadAt(x, y - 1)
}
// Solid props drawn on a tile in PhaserScene (park and street trees,
// parked cars, lamps, bins, planters, the park flowerbed, the two
// decorative apartment blocks). walkableGrid used to block only
// building tiles, so A* routed agents straight through these props:
// the blue car at (17,6) sits directly south of the restaurant
// entrance and the blossom tree at (12,12) on the straight route to
// the townhall, and in a 30k-minute probe agents spent 1,937 sampled
// agent-minutes on the car tile and 1,873 on the tree tile (samples
// catch roughly every third crossing, so the true crossing counts
// are higher) — walking through a parked car to reach the
// restaurant door. Moving the cars onto sidewalk tiles (the V3 fix)
// never kept agents out of them, because agents path over the whole
// open grid, not just the roads. Blocking the tiles routes A*
// around each prop the way it already routes around buildings. Low
// or ground-level decoration stays walkable: park benches (the park
// path runs over the (10,9) bench tile), manhole decals, and the
// fractional/offset props (fountain, cafe tables, signs) that sit
// between tiles. No entrance or road tile is in this list, so every
// entrance stays reachable; old saves still load, since restore()
// snaps a position on a newly blocked tile to the nearest walkable
// tile and re-routes a saved path that crosses one.
export const SOLID_PROP_TILES: Array<[number, number]> = [
  [8, 8], [9, 8], [8, 9], [9, 9], [11, 8], // park trees + flowerbed (west of the entrance path, so no canopy renders in front of agents at the (10,8) entrance; the (10,9)/(11,9) benches stay walkable path tiles)
  [1, 6], [20, 8], [12, 12], [19, 12], [1, 5], [19, 10], // street trees
  [2, 6], [17, 6], [11, 3], [11, 12], // parked cars / van (the blue car one tile west of the restaurant entrance's screen column, so diners' legs clear it)
  [0, 6], [21, 8], [9, 0], [11, 15], [5, 6], [16, 6], // lamps (the office lamp east of the entrance's screen column, not on it)
  [7, 6], [13, 6], [2, 8], [18, 12], // bins + planters (the office bin west of its entrance and the townhall planter east of its entrance's slot columns, not south of them)
  [1, 1], [21, 13], // decorative apartment blocks (the south-east block clear of the townhall entrance's screen x)
]
export function walkableGrid(): boolean[][] {
  const g = Array.from({ length: GRID_H }, () => Array(GRID_W).fill(true))
  for (const loc of LOCATIONS) for (const t of loc.tiles) if (loc.id !== 'park') g[t.y][t.x] = false
  for (const [x, y] of SOLID_PROP_TILES) g[y][x] = false
  return g
}
export function locationAt(pos: Pos): Location | undefined { return LOCATIONS.find(l => l.entrance.x === Math.round(pos.x) && l.entrance.y === Math.round(pos.y)) }
