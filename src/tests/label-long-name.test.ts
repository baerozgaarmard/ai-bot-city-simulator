import { describe, it, expect } from 'vitest'
import { labelName } from '../city/sprites'

// Regression: the DOM panes learned to wrap a long unbroken agent
// name (see long-name-overflow.test.ts), but the city canvas label
// still printed it in full. Add Agent takes free-text names with no
// length cap, and an 80-character name measured 481px wide as a
// canvas label in a browser probe — 41% of the 1180px district.
// Worse, co-located labels spread on a grid spaced by the widest
// label in the group (labelSlotOffset), so one long name blew the
// whole group's labels apart: with the 80-char agent and three
// seed agents standing on the cafe entrance (sprite x ~565-587),
// the four labels sat at x 322 and 831, 509px apart and ~240px
// from the agents they name. The canvas label now caps the
// displayed name the way the registry row truncates it; the full
// name still shows in the inspector and Agents view, which wrap.
describe('canvas label name cap', () => {
  it('leaves ordinary names untouched', () => {
    expect(labelName('Alice')).toBe('Alice')
    expect(labelName('Zoe Probe')).toBe('Zoe Probe')
    expect(labelName('A'.repeat(18))).toBe('A'.repeat(18))
  })

  it('caps a long name to 18 characters with an ellipsis', () => {
    const capped = labelName('X'.repeat(80))
    expect([...capped]).toHaveLength(18)
    expect(capped.endsWith('…')).toBe(true)
    expect(capped.startsWith('X'.repeat(17))).toBe(true)
  })

  it('does not split a surrogate pair at the cap', () => {
    const capped = labelName('A'.repeat(17) + '😀'.repeat(10))
    expect([...capped]).toHaveLength(18)
    expect(capped.endsWith('…')).toBe(true)
  })

  it('the scene labels agents through the cap, never the raw name', async () => {
    // PhaserScene.ts cannot be imported in node (Phaser needs
    // window), so check its source, as the label-overlap test does.
    const fs = await import('node:fs'); const path = await import('node:path')
    const src = fs.readFileSync(path.join(process.cwd(), 'src', 'city', 'PhaserScene.ts'), 'utf8')
    expect(src).toContain('labelName(a.name)')
    expect(src).not.toContain('${a.name}')
    expect(src).not.toContain('0, -28, a.name')
  })
})
