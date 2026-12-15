import { describe, it, expect } from 'vitest'

// NOTE: App.tsx / PhaserScene.ts cannot be rendered in node (no DOM
// test env installed), so this checks the actual display source in
// those files, as add-agent-visible.test.ts does.
describe('a paused agent is visibly paused', () => {
  it('registry, Agents view, inspector, metrics and city label all say so', async () => {
    // Regression: Pause Agent froze the agent (step() skips it, timers
    // shift with the clock), but nothing outside the inspector's own
    // button showed it — the registry row still read "Chef · Working"
    // with the green active dot, the Agents view and city label showed
    // the bare state, the inspector header did not mention it, and
    // Metrics counted a paused Working agent as Active. Select another
    // agent (or collapse the inspector) and the frozen agent was
    // indistinguishable from a live one; the only way to find who was
    // paused was clicking every agent and reading the button.
    const fs = await import('node:fs'); const path = await import('node:path')
    const app = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8')
    const scene = fs.readFileSync(path.join(process.cwd(), 'src', 'city', 'PhaserScene.ts'), 'utf8')
    // Registry row and Agents view name the pause next to the state.
    expect(app).toMatch(/a\.role\} · \{a\.state\}\{a\.paused \? ' · Paused' : ''\}/)
    expect(app).toMatch(/a\.state\} at \(.*a\.paused \? ' · Paused' : ''/)
    // The registry dot is not the green active dot while paused.
    expect(app).toMatch(/a\.paused \? 'bg-gray-500'/)
    // Inspector header says it too, not just the button below.
    expect(app).toMatch(/sel\.role\} · \{sel\.state\}\{sel\.paused \? ' · Paused' : ''\}/)
    // Metrics partition by pause first: a paused agent is neither
    // Active nor Idle, and the Paused count is shown.
    expect(app).toMatch(/active: agents\.filter\(a => !a\.paused &&/)
    expect(app).toMatch(/idle: agents\.filter\(a => !a\.paused &&/)
    expect(app).toMatch(/paused: agents\.filter\(a => a\.paused\)\.length/)
    expect(app).toMatch(/Paused: \{metrics\.paused\}/)
    // City label carries it in both label modes.
    expect(scene).toMatch(/a\.paused \? ' · Paused' : ''/)
  })
})
