import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'
import { walkableGrid, GRID_W, GRID_H } from '../simulation/map'

const ACTIVITY = ['Working', 'Eating', 'Resting', 'Sleeping', 'Socializing', 'Shopping', 'Commuting', 'Waiting']

function run(seed: number, minutes: number) {
  const e = new SimEngine(seed)
  const acc = { v: 0 }
  const problems: string[] = []
  // Track per-agent state durations to catch stuck states.
  const since = new Map<string, { state: string; at: number }>()
  for (const a of e.agents) since.set(a.id, { state: a.state, at: e.simMinutes })
  for (let m = 0; m < minutes; m++) {
    e.step(1, acc) // 1 real second = 1 sim minute
    for (const a of e.agents) {
      const s = since.get(a.id)!
      if (a.state !== s.state) { since.set(a.id, { state: a.state, at: e.simMinutes }); continue }
      const dur = e.simMinutes - s.at
      if (a.state === 'Walking' && dur > 40) problems.push(`${a.name} Walking ${dur}m at (${a.pos.x.toFixed(1)},${a.pos.y.toFixed(1)}) path=${a.path.length}`)
      if (a.state === 'Conversing' && dur > 12) problems.push(`${a.name} Conversing ${dur}m`)
      if (a.state === 'Idle' && a.dest) problems.push(`${a.name} Idle with dest (${a.dest.x},${a.dest.y}) for ${dur}m`)
      if (a.path.length && a.state !== 'Walking') problems.push(`${a.name} has path ${a.path.length} while ${a.state}`)
      if (a.state === 'Walking' && !a.path.length) problems.push(`${a.name} Walking with empty path`)
      if (ACTIVITY.includes(a.state) && a.activityUntil > 0 && e.simMinutes > a.activityUntil + 2) problems.push(`${a.name} ${a.state} ${e.simMinutes - a.activityUntil}m past window`)
      const rx = Math.round(a.pos.x), ry = Math.round(a.pos.y)
      const g = walkableGrid()
      if (rx < 0 || ry < 0 || rx >= GRID_W || ry >= GRID_H || !g[ry][rx]) problems.push(`${a.name} on unwalkable tile (${rx},${ry})`)
    }
    if (problems.length > 5) break
  }
  return { e, problems: problems.slice(0, 5) }
}

describe('long-run stuck-state hunt', () => {
  for (const seed of [42, 777, 20261028, 123]) {
    it(`seed ${seed}: no stuck agent over 30k minutes`, () => {
      const { e, problems } = run(seed, 30000)
      expect(problems).toEqual([])
      // Every agent completes goals; none is starved of activity.
      for (const a of e.agents) expect(a.recentActions.length, `${a.name} recentActions`).toBeGreaterThan(0)
      expect(e.completed).toBeGreaterThan(1000)
      expect(e.interactions).toBeGreaterThan(50)
    })
  }

  it('snapshot/restore round-trip keeps every agent moving', () => {
    const e = new SimEngine(42)
    const acc = { v: 0 }
    for (let m = 0; m < 5000; m++) e.step(1, acc)
    const snap = e.snapshot()
    const e2 = new SimEngine(999)
    e2.restore(JSON.parse(JSON.stringify(snap)))
    const before = e2.completed
    for (let m = 0; m < 5000; m++) e2.step(1, acc)
    expect(e2.completed).toBeGreaterThan(before)
    expect(e2.agents.length).toBe(24)
    for (const a of e2.agents) expect(a.state).not.toBe('Dancing')
  })

  it('addAgent + resetAgent + pause churn does not strand anyone', () => {
    const e = new SimEngine(7)
    const acc = { v: 0 }
    const added = e.addAgent({ name: 'Zed', role: 'Chef', personality: { sociability: 50, energyNeed: 60, curiosity: 60, routine: 50 }, locationId: 'cafe', energy: 80, mood: 70 })
    for (let m = 0; m < 2000; m++) {
      e.step(1, acc)
      if (m === 500) { added.paused = true }
      if (m === 800) { added.paused = false; e.resetAgent(added.id) }
    }
    expect(added.state).not.toBe('Walking')
    expect(e.agents.find(a => a.id === added.id)).toBeDefined()
    expect(e.completed).toBeGreaterThan(0)
  })
})
