import { describe, it, expect } from 'vitest'

// Regression: only the sprite's opaque pixels were clickable, not the
// agent's name label above it. Co-located agents' labels are spread
// into a grid far from their sprites (labelSlotOffset), so in a crowd
// the label is the one part that identifies which agent is which —
// yet clicking it selected nobody: in a browser probe at 1400x900,
// clicking Bob's label centre (108 screen px from his sprite
// centre, the inspector open on Alice) left Alice selected. The
// label now records the same pendingSelect press the sprite does, so
// a click selects and a pan drag starting on a label still pans (the
// pointerup handler only selects when the press was not a drag).
// The hit callback reads the label's current width/height: the text
// gains a state line (and a Paused suffix) after creation, so a hit
// area snapshotted from the name-only label at creation would miss
// the lower half of the label actually drawn.
//
// NOTE: Phaser cannot run in node, so the wiring check reads the
// scene source, as sprite-hit-test.test.ts does; the click itself is
// verified in the browser probe described above.
describe('agent name label click selects the agent', () => {
  it('the scene makes the label interactive with a live-size hit test', async () => {
    const fs = await import('node:fs'); const path = await import('node:path')
    const src = fs.readFileSync(path.join(process.cwd(), 'src', 'city', 'PhaserScene.ts'), 'utf8')
    expect(src).toMatch(/label\.setInteractive\(new Phaser\.Geom\.Rectangle\(0, 0, 1, 1\), \(_hitArea: Phaser\.Geom\.Rectangle, x: number, y: number\) => x >= 0 && y >= 0 && x <= label\.width && y <= label\.height\)/)
    expect(src).toMatch(/label\.on\('pointerdown', \(p: Phaser\.Input\.Pointer\) => \{ if \(p\.button === 0\) this\.pendingSelect = a\.id \}\)/)
  })
})
