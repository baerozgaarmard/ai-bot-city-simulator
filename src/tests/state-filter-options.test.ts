import { describe, it, expect } from 'vitest'
import { SimEngine, AGENT_STATES } from '../simulation/engine'

// NOTE: App.tsx cannot be rendered in node (no DOM test env installed),
// so this checks the actual state-select source in that file, as
// load-resets-filters.test.ts does for doLoad, plus the live-state
// coverage of the list it renders. The e2e suite covers the registry
// at runtime.
describe('state filter options', () => {
  it('the state select renders the fixed AGENT_STATES list, not the states agents are in right now', async () => {
    // Regression: the state select built its options from the states
    // agents happened to be in (`[...new Set(agents.map(a => a.state))]`).
    // States churn constantly and every one is absent city-wide for
    // long stretches — in a 20k-minute probe Conversing was absent
    // 87% of minutes (longest gap 654), Commuting 93% (895), Eating
    // 30% — so minutes after the user filtered by a transient state,
    // the last agent left it, the option vanished, the select went
    // blank (its value matched no option) and the registry emptied
    // to 'No agents match this search/filter' while the header still
    // showed 24 agents. The load-time filter reset fixed the same
    // blank-select failure for loads; live churn recreated it.
    const fs = await import('node:fs'); const path = await import('node:path')
    const src = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8')
    expect(src).toMatch(/import \{ engine, AGENT_STATES(, EVENT_CATEGORIES)? \} from '\.\/simulation\/engine'/)
    const select = src.slice(src.indexOf('value={ui.stateFilter}'), src.indexOf('</select>', src.indexOf('value={ui.stateFilter}')))
    expect(select).toContain('AGENT_STATES.map')
    expect(select).not.toContain('agents.map(a => a.state)')
    // The role select stays derived: roles are open-ended (Add Agent
    // takes free text) and never disappear live, so deriving them is
    // correct there — only the state list is fixed.
    const roleSelect = src.slice(src.indexOf('value={ui.roleFilter}'), src.indexOf('</select>', src.indexOf('value={ui.roleFilter}')))
    expect(roleSelect).toContain('agents.map(a => a.role)')
  })

  it('AGENT_STATES covers every state live operation produces, and no state it never produces', () => {
    expect([...AGENT_STATES]).toEqual(['Idle', 'Walking', 'Commuting', 'Working', 'Eating', 'Resting', 'Socializing', 'Shopping', 'Sleeping', 'Conversing'])
    // 'Waiting' is deliberately absent: nothing in live operation sets
    // it (see engine.ts), so the filter must not offer it.
    expect(AGENT_STATES).not.toContain('Waiting')
    const e = new SimEngine(42); const acc = { v: 0 }
    const seen = new Set<string>()
    for (let i = 0; i < 20000; i++) {
      e.step(1, acc)
      for (const a of e.agents) seen.add(a.state)
    }
    // Every live state has a filter option, so a selected filter can
    // never name a state the option list lacks.
    for (const s of seen) expect(AGENT_STATES).toContain(s)
    // The transient states the bug stranded filters on are genuinely
    // reached live, so their fixed options are not dead entries.
    for (const s of ['Conversing', 'Commuting', 'Shopping', 'Sleeping']) expect(seen.has(s)).toBe(true)
  }, 120000)
})
