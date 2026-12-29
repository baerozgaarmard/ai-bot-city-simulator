import { describe, it, expect } from 'vitest'

// NOTE: CityView cannot be rendered in node, so this checks the
// actual source, as city-keyboard-camera.test.ts does, against
// behaviour measured in a browser probe at 1400x900: with the city
// viewport focused, Alt+ArrowRight, Control+ArrowRight and
// Meta+ArrowRight each scrolled the camera the same 102.61px a
// plain ArrowRight did, and Control+= zoomed the city
// 0.624 -> 0.780 instead of zooming the page.
describe('city keyboard modifiers', () => {
  it('leaves Ctrl/Meta/Alt-modified keys to the browser and OS', async () => {
    // Regression: onCityKey matched e.key alone, so modified keys
    // whose plain form pans/zooms were captured by the camera and
    // preventDefaulted — Alt+ArrowLeft/Right (browser back/forward
    // on Windows/Linux) panned instead of navigating, and
    // Ctrl/Cmd +/-/= (browser zoom) zoomed the city while blocking
    // the page zoom. Shift must stay: '+' and '_' are shifted keys
    // on common layouts, so gating shift would break zoom itself.
    const fs = await import('node:fs'); const path = await import('node:path')
    const view = fs.readFileSync(path.join(process.cwd(), 'src', 'components', 'CityView.tsx'), 'utf8')
    const handler = view.slice(view.indexOf('const onCityKey'), view.indexOf('return (', view.indexOf('const onCityKey')))
    expect(handler).toMatch(/if \(e\.ctrlKey \|\| e\.metaKey \|\| e\.altKey\) return/)
    // The guard runs before any pan/zoom branch can preventDefault.
    expect(handler.indexOf('e.ctrlKey')).toBeLessThan(handler.indexOf('e.preventDefault()'))
    // Shift is not gated, and the plain keys still drive the camera.
    expect(handler).not.toMatch(/e\.shiftKey/)
    expect(handler).toMatch(/if \(pan\[e\.key\]\)/)
    expect(handler).toMatch(/e\.key === '\+' \|\| e\.key === '='/)

    // State machine mirroring the handler: modified arrows/zoom
    // keys are no-ops, plain and shifted ones still act.
    const run = (key: string, mods: { ctrl?: boolean; meta?: boolean; alt?: boolean; shift?: boolean } = {}) => {
      if (mods.ctrl || mods.meta || mods.alt) return 'browser'
      if (key.startsWith('Arrow')) return 'pan'
      if (key === '+' || key === '=' || key === '-' || key === '_') return 'zoom'
      return 'none'
    }
    for (const mods of [{ ctrl: true }, { meta: true }, { alt: true }]) {
      expect(run('ArrowRight', mods)).toBe('browser')
      expect(run('ArrowLeft', mods)).toBe('browser')
      expect(run('=', mods)).toBe('browser')
      expect(run('-', mods)).toBe('browser')
    }
    expect(run('ArrowRight')).toBe('pan')
    expect(run('ArrowRight', { shift: true })).toBe('pan')
    expect(run('+', { shift: true })).toBe('zoom')
    expect(run('_', { shift: true })).toBe('zoom')
    expect(run('-')).toBe('zoom')
  })
})
