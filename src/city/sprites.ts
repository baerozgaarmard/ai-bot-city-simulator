// Pure, testable pixel-art specs. No Phaser import here, so Vitest can
// verify every role sprite and every building style without a canvas.
// A character is a 24x32 pixel grid; each cell is a palette key:
// '.' transparent, 'H' hair, 'S' skin, 'E' eye, 'O' mouth, 'T' top,
// 'D' darker top (shading, right side), 'L' lighter top (highlight, left),
// 'C' collar, 'B' belt, 'K' dark outline, 'P' pants/skirt, 'F' shoes,
// 'A' accessory (hat / cap / apron / coat stripe).
// 7 hair styles x accessory combinations give the base silhouettes;
// role colour, skin tone and accessory then vary them to 24+ agents.
// The same grid renders in Phaser (city sprites) and in React (registry/
// inspector thumbnails via AgentAvatar), so identity is stable everywhere.
// V5: collars, belts, torso shading/highlight, ears, eyebrows, noses in
// profile, skirt variant, ponytail + curly hair, and an idleB blink frame
// (eyes closed, arms raised 1px) for a subtle idle animation. Directions
// are genuine: down = front face, up = back of head (no face), left/right
// = profiles with a nose on the facing side and hair on the back side.
// Left/right bodies are NOT a flip of the front view.
export type Dir = 'down' | 'up' | 'left' | 'right'
export type Frame = 'idle' | 'idleB' | 'walkA' | 'walkB'
export interface RolePalette { top: string; pants: string; accessory: string; accessoryKind: 'hat' | 'cap' | 'apron' | 'coat' | 'none' }
export const ROLE_PALETTES: Record<string, RolePalette> = {
  'Software Developer': { top: '#3b82f6', pants: '#1e293b', accessory: '#3b82f6', accessoryKind: 'none' },
  Chef: { top: '#f8fafc', pants: '#1f2937', accessory: '#f8fafc', accessoryKind: 'hat' },
  Student: { top: '#f59e0b', pants: '#334155', accessory: '#f59e0b', accessoryKind: 'none' },
  Artist: { top: '#c026d3', pants: '#3f3f46', accessory: '#c026d3', accessoryKind: 'none' },
  Shopkeeper: { top: '#14b8a6', pants: '#134e4a', accessory: '#14b8a6', accessoryKind: 'apron' },
  'Office Worker': { top: '#475569', pants: '#0f172a', accessory: '#475569', accessoryKind: 'none' },
  'Retired Resident': { top: '#94a3b8', pants: '#57534e', accessory: '#94a3b8', accessoryKind: 'none' },
  Doctor: { top: '#e0f2fe', pants: '#1e3a5f', accessory: '#ffffff', accessoryKind: 'coat' },
  'Bus Driver': { top: '#1e40af', pants: '#111827', accessory: '#1e40af', accessoryKind: 'cap' },
  Teacher: { top: '#dc2626', pants: '#1f2937', accessory: '#dc2626', accessoryKind: 'none' },
  Designer: { top: '#ec4899', pants: '#27272a', accessory: '#ec4899', accessoryKind: 'none' },
  'Security Guard': { top: '#1f2937', pants: '#111827', accessory: '#facc15', accessoryKind: 'cap' },
  Barista: { top: '#78350f', pants: '#292524', accessory: '#065f46', accessoryKind: 'apron' },
  Engineer: { top: '#f97316', pants: '#1c1917', accessory: '#f97316', accessoryKind: 'cap' },
  Nurse: { top: '#38bdf8', pants: '#164e63', accessory: '#ffffff', accessoryKind: 'coat' },
  Baker: { top: '#fef3c7', pants: '#44403c', accessory: '#b45309', accessoryKind: 'apron' },
  Writer: { top: '#0f766e', pants: '#134e4a', accessory: '#0f766e', accessoryKind: 'none' },
  Florist: { top: '#22c55e', pants: '#365314', accessory: '#22c55e', accessoryKind: 'apron' },
  Courier: { top: '#eab308', pants: '#27272a', accessory: '#eab308', accessoryKind: 'cap' },
  Musician: { top: '#7c3aed', pants: '#18181b', accessory: '#7c3aed', accessoryKind: 'none' },
  Accountant: { top: '#334155', pants: '#0f172a', accessory: '#334155', accessoryKind: 'none' },
  Mechanic: { top: '#44403c', pants: '#1c1917', accessory: '#44403c', accessoryKind: 'none' },
  Librarian: { top: '#6d28d9', pants: '#1e1b4b', accessory: '#6d28d9', accessoryKind: 'none' },
}
export const SKIN_TONES = ['#ffdbac', '#f0c8a0', '#c68642', '#8d5524']
export const HAIR_COLORS = ['#111827', '#78350f', '#d97706', '#b91c1c', '#9ca3af']
export const HAIR_STYLES = ['short', 'bob', 'bun', 'bald', 'long', 'ponytail', 'curly'] as const
export function paletteFor(role: string): RolePalette {
  // Own-property check, not truthiness: roles are free text, and
  // ROLE_PALETTES['constructor'] is the inherited Object constructor
  // — truthy, but not a palette — so an agent whose occupation is
  // 'Constructor' crashed shadeHex on the function's undefined top
  // instead of getting the hashed fallback below.
  if (Object.prototype.hasOwnProperty.call(ROLE_PALETTES, role)) return ROLE_PALETTES[role]
  const keys = Object.keys(ROLE_PALETTES); let h = 0; for (const c of role) h = (h * 31 + c.charCodeAt(0)) % keys.length
  return ROLE_PALETTES[keys[h]]
}
const shadeHex = (hex: string, f: number) => {
  const n = parseInt(hex.replace('#', ''), 16)
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(v * f)))
  return `#${((ch((n >> 16) & 255) << 16) + (ch((n >> 8) & 255) << 8) + ch(n & 255)).toString(16).padStart(6, '0')}`
}
export function paletteColors(p: RolePalette, skin: string, hair: string): Record<string, string> {
  return { H: hair, S: skin, E: '#111827', O: '#7c2d12', T: p.top, D: shadeHex(p.top, 0.72), L: shadeHex(p.top, 1.22), C: '#f8fafc', B: '#292524', K: '#1f2937', P: p.pants, F: '#1f2937', A: p.accessory }
}
// 24 wide x 32 tall, chibi proportions so the face reads at city zoom.
// Rows 0-4 hair, 5-12 head/face, 13-21 torso+arms, 22-31 legs+shoes.
export function charPixels(dir: Dir, frame: Frame, hairStyle: string = 'short', skirt = false): string[] {
  const g: string[][] = Array.from({ length: 32 }, () => Array(24).fill('.'))
  const fill = (r0: number, r1: number, c0: number, c1: number, ch: string) => { for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) g[r][c] = ch }
  // Hair styles (back of head in 'up' view is all hair).
  // Side hair hangs down the BACK of the head only. In a profile view
  // the facing side is the face, so a side fill there hung in front of
  // the nose: long hair curtained the face (15 hair pixels on the facing
  // side, rows 5-12, with the nose poking through at row 10), a bob put
  // a column of hair in front of the forehead, and a ponytail tied at
  // the back hung in front of the face when the agent faced right.
  // Front and back views keep both sides — they frame the face / cover
  // the back of the head — and the ponytail keeps its one-sided design
  // there, mirrored to the back side in profile views.
  const sideL = dir !== 'left' // left side is the back when facing right
  const sideR = dir !== 'right' // right side is the back when facing left
  // Every hair fill must reach the head block (rows 5-12, cols 8-15):
  // three styles stopped short and their hair floated detached from
  // the head. Bald filled only the rows 0-1 strip, leaving rows 2-4
  // transparent — a hair strip hovering 3px above a sliced-off face
  // in every direction (Diana, Kayla and Rosa render bald). Curly
  // stopped at row 3 with only side pixels on row 4, so the whole
  // hair mass hung over a transparent row above the face. Bob's side
  // columns sat at cols 6/17 with a transparent column between them
  // and the face, bridged only by the row-9 ears in front view and
  // floating outright from behind and in profile. Bald now fills
  // rows 2-4 with skin (a scalp under the strip), curly gets a
  // row-4 hairline, and bob's side hair widens to meet the face the
  // way long hair already does — bob still ends at row 11, long at
  // row 14, so the styles stay distinct.
  if (hairStyle === 'bald') { fill(0, 1, 8, 15, 'H'); fill(2, 4, 8, 15, 'S') }
  else if (hairStyle === 'bob') { fill(0, 4, 7, 16, 'H'); if (sideL) fill(5, 11, 6, 7, 'H'); if (sideR) fill(5, 11, 16, 17, 'H') }
  else if (hairStyle === 'bun') { fill(0, 4, 8, 15, 'H'); fill(0, 2, 11, 13, 'H') }
  else if (hairStyle === 'long') { fill(0, 4, 7, 16, 'H'); if (sideL) fill(5, 14, 6, 7, 'H'); if (sideR) fill(5, 14, 16, 17, 'H') }
  else if (hairStyle === 'ponytail') { fill(0, 4, 8, 15, 'H'); if (dir === 'right') fill(5, 14, 6, 7, 'H'); else fill(5, 14, 16, 17, 'H') }
  else if (hairStyle === 'curly') { fill(0, 3, 6, 17, 'H'); fill(4, 4, 8, 15, 'H'); if (sideL) fill(4, 4, 6, 6, 'H'); if (sideR) fill(4, 4, 17, 17, 'H') }
  else { fill(0, 3, 8, 15, 'H'); fill(4, 4, 8, 10, 'H'); fill(4, 4, 13, 15, 'H') } // short, with fringe
  fill(5, 12, 8, 15, 'S')
  // Ears (front view only). A profile shows one ear at most, and at this
  // resolution it would sit on skin either way — but the old code drew
  // BOTH ears in left/right views too: one stacked directly above the
  // nose pixel (col 7 in the left view, col 16 in the right, row 9 over
  // the nose at row 10) reading as a two-pixel snout, and one floating
  // detached behind the hair on the back side of the head (col 16 left,
  // col 7 right). The back view draws no ears either.
  if (dir === 'down') { g[9][7] = 'S'; g[9][16] = 'S' }
  if (dir === 'up') {
    // A bald agent has no hair to show from behind: the old fill covered
    // rows 5-12 with hair for every style, so a bald agent — a thin
    // strip on top in front view — grew a full head of hair the moment
    // it turned around. Leave the skin fill for bald; the rows 0-1
    // strip stays hair, so the head still reads as a head.
    if (hairStyle !== 'bald') fill(5, 12, 8, 15, 'H')
    if (hairStyle === 'ponytail') fill(5, 14, 16, 17, 'H')
    if (hairStyle === 'long') { fill(5, 14, 6, 7, 'H'); fill(5, 14, 16, 17, 'H') }
  } else if (dir === 'down') {
    // Front face: eyebrows, two eyes, smile.
    g[8][9] = 'K'; g[8][13] = 'K'; g[9][9] = 'E'; g[9][13] = 'E'; g[11][10] = 'O'; g[11][11] = 'O'; g[11][12] = 'O'
  } else if (dir === 'left') {
    // Profile facing left: single eye, nose on the facing (left) side,
    // hair covering the back (right) side of the head.
    // A bald agent has no back-of-head hair to show in profile either:
    // the back fill ran for every style, so a bald agent — skin across
    // rows 5-12 in the front and back views — grew a 16-pixel hair
    // slab on the back of its head whenever it faced sideways (Diana,
    // Kayla and Rosa render bald, and walk ±x in profile constantly).
    // The same guard the 'up' view already applies to its back fill.
    g[9][9] = 'E'; g[10][7] = 'S'; if (hairStyle !== 'bald') fill(5, 12, 14, 15, 'H')
  } else {
    // Profile facing right: mirrored nose/hair, not a flip of the front.
    g[9][13] = 'E'; g[10][16] = 'S'; if (hairStyle !== 'bald') fill(5, 12, 8, 9, 'H')
  }
  // Torso: collar, shaded right side, highlighted left edge, belt.
  fill(13, 21, 8, 15, 'T')
  fill(14, 21, 15, 15, 'D'); fill(14, 21, 8, 8, 'L')
  g[13][10] = 'C'; g[13][11] = 'C'; g[13][12] = 'C'; g[13][13] = 'C'; g[14][11] = 'C'; g[14][12] = 'C'
  fill(21, 21, 8, 15, 'B')
  // Arms: swing further in walk frames, hands (skin) at the arm ends.
  const armSwing = frame === 'walkA' ? 2 : frame === 'walkB' ? -2 : frame === 'idleB' ? -1 : 0
  const armL0 = 14 + Math.max(0, armSwing), armL1 = 20 + Math.max(0, armSwing)
  const armR0 = 14 + Math.max(0, -armSwing), armR1 = 20 + Math.max(0, -armSwing)
  fill(armL0, armL1, 6, 7, 'T'); g[armL1][6] = 'S'; g[armL1][7] = 'S'
  fill(armR0, armR1, 16, 17, 'T'); g[armR1][16] = 'S'; g[armR1][17] = 'S'
  // Legs: idle together, walk frames stride with a lifted foot.
  // Skirt variant (every 4th agent): skirt block, then skin legs below.
  if (skirt) {
    fill(22, 22, 9, 14, 'P'); fill(23, 25, 8, 15, 'P')
    if (frame === 'idle' || frame === 'idleB') { fill(26, 29, 10, 11, 'S'); fill(26, 29, 12, 13, 'S'); fill(30, 31, 10, 11, 'F'); fill(30, 31, 12, 13, 'F') }
    else if (frame === 'walkA') { fill(26, 30, 10, 11, 'S'); fill(31, 31, 10, 11, 'F'); fill(26, 28, 12, 13, 'S'); fill(29, 29, 12, 13, 'F') }
    else { fill(26, 28, 10, 11, 'S'); fill(29, 29, 10, 11, 'F'); fill(26, 30, 12, 13, 'S'); fill(31, 31, 12, 13, 'F') }
  } else if (frame === 'idle' || frame === 'idleB') { fill(22, 29, 9, 11, 'P'); fill(22, 29, 12, 14, 'P'); fill(30, 31, 9, 11, 'F'); fill(30, 31, 12, 14, 'F') }
  else if (frame === 'walkA') { fill(22, 30, 9, 10, 'P'); fill(31, 31, 9, 10, 'F'); fill(22, 27, 13, 14, 'P'); fill(28, 28, 13, 14, 'F') }
  else { fill(22, 27, 9, 10, 'P'); fill(28, 28, 9, 10, 'F'); fill(22, 30, 13, 14, 'P'); fill(31, 31, 13, 14, 'F') }
  // idleB = blink: eyes closed (skin) on face views; arms already raised 1px above.
  if (frame === 'idleB' && dir === 'down') { g[9][9] = 'S'; g[9][13] = 'S' }
  if (frame === 'idleB' && dir === 'left') g[9][9] = 'S'
  if (frame === 'idleB' && dir === 'right') g[9][13] = 'S'
  return g.map(r => r.join(''))
}
export function applyAccessory(rows: string[], kind: RolePalette['accessoryKind'], dir: Dir = 'down'): string[] {
  const g = rows.map(r => r.split(''))
  if (kind === 'hat') for (let c = 6; c <= 17; c++) { g[0][c] = 'A'; g[1][c] = 'A' }
  // Cap brim points at the face: on the right in the right profile, on
  // the left in the left profile. It used to sit at cols 18-19 in every
  // direction, so a cap-wearing agent facing left (nose at col 7, hair
  // at the back right) wore the brim sticking out the back of the head.
  // Front and back views get no side brim at all: facing the viewer the
  // brim points at the viewer (hidden in the cap dome), and facing away
  // it points away — so the old else-branch left two 'A' pixels floating
  // detached at cols 18-19 in down/up views, a stray blob on the side of
  // the head with no face on that side.
  // The profile brims must also touch the head: at cols 18-19 / 4-5
  // they floated detached in profile too, separated from the hair by a
  // transparent column (cols 16-17 / 6-7) for every hair style except
  // curly, whose hair reaches col 17 / 6 — so Ian (bob), Leo and Sam
  // (long) walked around with a two-pixel brim hovering beside their
  // heads. The brim now sits in the columns directly against the head
  // block (cols 8-15), mirrored across the head centre (col 11.5).
  if (kind === 'cap') { for (let c = 8; c <= 15; c++) g[0][c] = 'A'; if (dir === 'left') { g[1][6] = 'A'; g[1][7] = 'A' } else if (dir === 'right') { g[1][16] = 'A'; g[1][17] = 'A' } }
  if (kind === 'apron') for (let r = 14; r <= 21; r++) { g[r][10] = 'A'; g[r][11] = 'A'; g[r][12] = 'A'; g[r][13] = 'A' }
  if (kind === 'coat') for (let r = 13; r <= 21; r++) { g[r][8] = 'A'; g[r][15] = 'A' }
  return g.map(r => r.join(''))
}
export function spritePixels(role: string, dir: Dir, frame: Frame, agentIndex: number): { rows: string[]; colors: Record<string, string> } {
  const p = paletteFor(role)
  const skirt = agentIndex % 4 === 3
  const rows = applyAccessory(charPixels(dir, frame, HAIR_STYLES[agentIndex % HAIR_STYLES.length], skirt), p.accessoryKind, dir)
  return { rows, colors: paletteColors(p, SKIN_TONES[agentIndex % SKIN_TONES.length], HAIR_COLORS[agentIndex % HAIR_COLORS.length]) }
}
export function countPixels(rows: string[], ch: string): number { return rows.join('').split(ch).length - 1 }
// Pixel-perfect sprite hit test: is the frame-space point (x, y) —
// 48x64 texture px, 2px per grid cell — on an opaque cell of this
// grid? PhaserScene uses it as the sprite's hit-area callback.
// Phaser's default hit area is the whole texture frame, transparent
// corners included, and slot-offset co-located sprites overlap those
// frames heavily (55px-wide bounds on 22px slot spacing), so clicking
// one agent's visible arm or face selected whichever neighbour's
// bounds also covered the point and sat higher in depth order —
// 51.7% of visible-pixel sample points in an 8-agent group picked
// the wrong agent in a probe, and empty ground inside a frame
// selected its agent too. Reading the same grid the sprite is drawn
// from makes the topmost visible pixel win. Out-of-frame points
// miss, so the callback needs no separate bounds check.
export function spritePixelOpaque(rows: string[], x: number, y: number): boolean {
  const ch = rows[Math.floor(y / 2)]?.[Math.floor(x / 2)]
  return ch !== undefined && ch !== '.'
}
// Screen offset for one agent among `count` sharing a tile.
// Every activity stands the agent exactly on its location's entrance
// tile, so co-located agents — office workers on shift, sleepers at
// home, a conversing pair, the 8am bus queue — all rendered at the
// identical iso position with identical depth: one sprite hid the
// rest (79.9% of stationary agent-minutes in a 60k-minute probe, up
// to all 24 agents on one tile at spawn). Slots form a centred grid
// spanning at most one tile (64x32 screen px), so each agent keeps a
// distinct position around the entrance it stands on; a lone agent
// gets no offset. Pure and deterministic so the renderer and tests
// agree on every slot.
export function tileSlotOffset(slot: number, count: number): { dx: number; dy: number } {
  if (count <= 1) return { dx: 0, dy: 0 }
  const cols = Math.ceil(Math.sqrt(count)), rows = Math.ceil(count / cols)
  const stepX = cols === 1 ? 0 : Math.min(22, 64 / (cols - 1))
  const stepY = rows === 1 ? 0 : Math.min(11, 32 / (rows - 1))
  return { dx: (slot % cols - (cols - 1) / 2) * stepX, dy: (Math.floor(slot / cols) - (rows - 1) / 2) * stepY }
}
// Screen offset for one agent's name label among `count`
// sharing a tile. Labels used to sit at the sprite's slot position
// (tileSlotOffset: at most 22px apart horizontally, 11px vertically),
// but a label is a two-line text block ~55-80px wide and ~26px tall
// with an opaque background — so co-located agents' labels covered
// each other: a conversing pair's labels sit 22px apart against a
// ~60px label width, and in a 20k-minute probe on two seeds every
// sampled stationary group (1,509/1,509 group-minutes, groups of
// 2-24) had overlapping labels, the later-drawn label's background
// hiding part of its neighbour's name. Sprites stay on their tight
// tile slots; labels spread on their own grid spaced by the widest
// label in the group (+6px gap) and rows spaced by the tallest
// label (+4px gap), so no two labels in a group overlap.
// Rows stack upward from the group's top sprite row, never down
// into the sprites: the grid used to be centred on each agent
// (dy symmetric about 0, anchored to the agent's own gy), so
// southern label rows descended into the sprite band — a label is
// drawn at gy - 86 + dy with the sprite top at gy - 74, and a
// 24-agent group's bottom label row sat at gy - 26, its opaque
// background covering heads and torsos. The label-label check
// never measured label-vs-sprite coverage: in a 20k-minute probe
// 72% of stationary group-minutes had a label-covered sprite, up
// to 74% of one sprite's pixels in a 24-group, every group of 3+
// affected. dy is therefore 0 for the bottom label row and
// negative above it, and the renderer anchors the stack to the
// group's top sprite row (see PhaserScene.update), so the lowest
// label clears every sprite top in the group the way a lone
// agent's label clears its own.
// Pure and deterministic so the renderer and tests agree.
export function labelSlotOffset(slot: number, count: number, maxLabelWidth: number, maxLabelHeight = 24): { dx: number; dy: number } {
  if (count <= 1) return { dx: 0, dy: 0 }
  const cols = Math.ceil(Math.sqrt(count)), rows = Math.ceil(count / cols)
  const stepX = maxLabelWidth + 6, stepY = maxLabelHeight + 4
  return { dx: (slot % cols - (cols - 1) / 2) * stepX, dy: (Math.floor(slot / cols) - (rows - 1)) * stepY }
}
// Name as printed on the city canvas label, capped at 18
// characters. Add Agent takes free-text names with no length cap,
// and the label printed the name in full: an 80-character name
// measured 481px wide in a browser probe — 41% of the 1180px
// district — and since co-located labels spread on a grid spaced
// by the widest label in the group (labelSlotOffset), one long
// name blew the whole group's labels apart (four agents standing
// on the cafe entrance, sprites at x ~565-587, labels at x 322
// and 831). The registry row already truncates the name; the
// canvas label does the same, while the inspector and Agents view
// keep printing it in full, wrapped. Sliced by grapheme cluster,
// not code point: a flag emoji (two regional indicators), a ZWJ
// family emoji or a Devanagari syllable straddling the cap was cut
// in half — the flag rendered as one boxed regional-indicator
// letter, the family lost everyone after the first person —
// measured in a browser probe at 1400x900. Intl.Segmenter is the
// platform grapheme splitter; where it is missing (older Safari)
// the code-point slice remains as the fallback. One shared
// segmenter: labelName runs per agent per frame in update().
const graphemes: { segment: (s: string) => Iterable<{ segment: string }> } | null =
  typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new (Intl as any).Segmenter(undefined, { granularity: 'grapheme' }) : null
export function labelName(name: string): string {
  const chars = graphemes ? [...graphemes.segment(name)].map(s => s.segment) : [...name]
  return chars.length <= 18 ? name : chars.slice(0, 17).join('') + '…'
}
// Depth for the selected agent's path line, from the iso sy of the
// agent and every waypoint it crosses. Ground tiles carry depth =
// their own sy, so the line's old depth (agent sy + 0.4, the "just
// above ground" slot for the agent's tile) put it under every tile
// south of the agent: the cafe-to-residential walk's line sat under
// all 9 waypoint ground tiles and vanished past the agent's own tile
// row, so path visualization only ever showed northbound walks. One
// Graphics object has one depth, so the line takes the southernmost
// sy along the path + 0.4 — above every ground tile it crosses,
// still below the props (sy + 0.5), buildings (sy + 1) and agent
// sprites (sy + 2) standing on those tiles.
export function pathLineDepth(sys: number[]): number {
  return Math.max(...sys) + 0.4
}
// Facing for a conversing agent: toward its partner's screen x. Facing
// only ever changed while an agent was moving, so a conversing agent
// kept whatever direction its last walk step took — and arrivals at
// the park/cafe entrances are mostly northbound walks up the x=10
// column or the west road, so the kept facing was usually 'up': in a
// 30k-minute probe on three seeds, 83-86% of conversation pair-minutes
// had neither agent facing the other and 60-67% of conversing
// agent-minutes showed the back of the head, so chats read as two
// agents bouncing back-to-back instead of talking. Slot offsets put
// a conversing pair side by side on screen, so facing is left/right
// by screen x; a partner in the same slot column (a larger group
// sharing the entrance) gets 'down', the one facing that shows a face
// to the viewer instead of a back. Pure so the renderer and tests
// agree on every pairing.
export function conversingFacing(ownGx: number, partnerGx: number): Dir {
  return partnerGx > ownGx ? 'right' : partnerGx < ownGx ? 'left' : 'down'
}
// Building styles, one per location id. Stories drive texture height in textures.ts.
export interface BuildingStyle { kind: string; wall: string; roof: string; trim: string; stories: number; awning: string | null }
export const BUILDING_STYLES: Record<string, BuildingStyle> = {
  cafe: { kind: 'cafe', wall: '#fef3c7', roof: '#b91c1c', trim: '#7f1d1d', stories: 1, awning: '#dc2626' },
  park: { kind: 'park', wall: '#22c55e', roof: '#16a34a', trim: '#14532d', stories: 0, awning: null },
  residential: { kind: 'houses', wall: '#fde68a', roof: '#b45309', trim: '#78350f', stories: 2, awning: null },
  townhall: { kind: 'civic', wall: '#e7e5e4', roof: '#475569', trim: '#f8fafc', stories: 2, awning: null },
  shop: { kind: 'shop', wall: '#dbeafe', roof: '#0e7490', trim: '#164e63', stories: 1, awning: '#0e7490' },
  office: { kind: 'office', wall: '#94a3b8', roof: '#1e3a5f', trim: '#e0f2fe', stories: 4, awning: null },
  restaurant: { kind: 'restaurant', wall: '#fecaca', roof: '#7c2d12', trim: '#451a03', stories: 1, awning: '#ea580c' },
  bus: { kind: 'shelter', wall: '#a8a29e', roof: '#1c1917', trim: '#facc15', stories: 0, awning: null },
}
