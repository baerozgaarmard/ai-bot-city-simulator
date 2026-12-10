import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'

// Regression (2026-12-10 run-6 bug hunt): restore() filtered
// recentActions only for non-string entries and trusted the strings
// verbatim. complete() is the only writer and writes a fixed
// template — the completed goal at the location whose entrance the
// agent stands on, so the goal happens at that location for that
// agent (Working at its own workplace). A hand-edited save loaded
// forged entries ("Work at Central Park", "Deleted the city",
// "Eat at Office Building" on an office worker) that the
// inspector's Recent Actions displayed as the agent's own past,
// crowding genuine entries out through the 5-cap and persisting
// across later saves. restore() now keeps only entries complete()
// could have written for that agent; a genuine save is untouched.
describe('restore forged recentActions', () => {
  const genuineSnap = () => {
    const e = new SimEngine(42)
    const acc = { v: 0 }
    for (let i = 0; i < 3000; i++) e.step(1, acc)
    return JSON.parse(JSON.stringify(e.snapshot()))
  }

  it('drops entries complete() could not have written for that agent', () => {
    const snap = genuineSnap()
    const alice = snap.agents.find((a: any) => a.name === 'Alice')
    expect(alice.workplace).toBe('office')
    alice.recentActions = [
      'Work at Central Park', // work happens at her workplace, not the park
      'Deleted the city', // not a goal complete() records
      'Eat at Office Building', // Eat happens at the restaurant/cafe
      'Sleep at Corner Shop', // Sleep happens at home
      'Work at town', // complete()'s fallback never fires live: a completing agent stands on an entrance
      'Work at Office Building', // genuine for Alice
      'Eat at Neural Cafe', // genuine
    ]
    const e = new SimEngine(7)
    e.restore(snap)
    expect(e.agents.find(a => a.name === 'Alice')!.recentActions).toEqual(['Work at Office Building', 'Eat at Neural Cafe'])
  })

  it('judges Work against the agent’s own workplace', () => {
    const snap = genuineSnap()
    const charlie = snap.agents.find((a: any) => a.name === 'Charlie')
    expect(charlie.workplace).toBe('park')
    charlie.recentActions = ['Work at Office Building', 'Work at Central Park']
    const e = new SimEngine(7)
    e.restore(snap)
    expect(e.agents.find(a => a.name === 'Charlie')!.recentActions).toEqual(['Work at Central Park'])
  })

  it('keeps repeats, drops non-strings, and still caps at 5', () => {
    const snap = genuineSnap()
    const alice = snap.agents.find((a: any) => a.name === 'Alice')
    alice.recentActions = [{ bogus: true }, 42, 'Eat at Restaurant', 'Eat at Restaurant', 'Rest at Residential District', 'Shop at Corner Shop', 'Commute at Bus Stop', 'Socialize at Central Park', 'Sleep at Residential District']
    const e = new SimEngine(7)
    e.restore(snap)
    expect(e.agents.find(a => a.name === 'Alice')!.recentActions).toEqual(['Eat at Restaurant', 'Eat at Restaurant', 'Rest at Residential District', 'Shop at Corner Shop', 'Commute at Bus Stop'])
  })

  it('forged entries do not come back through a re-save', () => {
    const snap = genuineSnap()
    snap.agents.find((a: any) => a.name === 'Alice').recentActions = ['Deleted the city', 'Work at Office Building']
    const e = new SimEngine(7)
    e.restore(snap)
    const e2 = new SimEngine(9)
    e2.restore(JSON.parse(JSON.stringify(e.snapshot())))
    expect(e2.agents.find(a => a.name === 'Alice')!.recentActions).toEqual(['Work at Office Building'])
  })

  it('a genuine save round-trips untouched', () => {
    const snap = genuineSnap()
    const before = new Map<string, string[]>(snap.agents.map((a: any) => [a.id, [...a.recentActions]] as [string, string[]]))
    expect([...before.values()].some(r => r.length > 0)).toBe(true)
    const e = new SimEngine(7)
    e.restore(snap)
    for (const a of e.agents) expect(a.recentActions).toEqual(before.get(a.id))
  })
})
