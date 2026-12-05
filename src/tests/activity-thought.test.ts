import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'
import { LOCATIONS } from '../simulation/map'

function findInState(e: SimEngine, state: string) {
  const acc = { v: 0 }
  let guard = 0
  let a = e.agents.find(x => x.state === state)
  while (!a && guard++ < 5000) { e.step(1, acc); a = e.agents.find(x => x.state === state) }
  expect(a).toBeDefined()
  return a!
}

// arrive() built the thought as `${activity} at ${loc.name}.` — but
// Working's activity already names the place ("Working at Office
// Building") and Resting's already carries its place phrase
// ("Resting at home"), so every Working agent's inspector Thought
// read "Working at Office Building at Office Building." and every
// Resting agent's read "Resting at home at Residential District."
// In a 10k-minute probe all 59,778 Working agent-minutes carried the
// duplicated location. The restore display repair derived the
// thought the same way, so a loaded save showed it too. Activities
// that do not name a place (Eating, Sleeping, Socializing,
// Shopping, Waiting for the bus) keep the location suffix.
describe('activity thought names the place once', () => {
  it('a Working agent thinks "Working at <place>." with no duplicated location', () => {
    const e = new SimEngine(42)
    const w = findInState(e, 'Working')
    const loc = LOCATIONS.find(l => l.id === w.workplace)!
    expect(w.activity).toBe(`Working at ${loc.name}`)
    expect(w.thought).toBe(`Working at ${loc.name}.`)
  })

  it('a Resting agent thinks "Resting at home."', () => {
    const e = new SimEngine(42)
    const r = findInState(e, 'Resting')
    expect(r.activity).toBe('Resting at home')
    expect(r.thought).toBe('Resting at home.')
  })

  it('activities that do not name a place keep the location suffix', () => {
    const e = new SimEngine(42)
    const expected: Record<string, string[]> = {
      Eating: ['Eating at Restaurant.', 'Eating at Neural Cafe.'],
      Sleeping: ['Sleeping at Residential District.'],
      Socializing: ['Socializing at Central Park.', 'Socializing at Neural Cafe.'],
      Shopping: ['Shopping at Corner Shop.'],
      Commuting: ['Waiting for the bus at Bus Stop.'],
    }
    for (const [state, thoughts] of Object.entries(expected)) {
      const a = findInState(e, state)
      expect(thoughts).toContain(a.thought)
    }
  })

  it('no agent thought duplicates its location over a long run', () => {
    const e = new SimEngine(42)
    const acc = { v: 0 }
    for (let i = 0; i < 5000; i++) {
      e.step(1, acc)
      for (const a of e.agents) {
        expect(a.thought).not.toMatch(/at (.+) at \1/)
        expect(a.thought).not.toContain('at home at')
      }
    }
  })

  it('restore derives the same single-location thought for a Working agent', () => {
    const e = new SimEngine(42)
    const w = findInState(e, 'Working')
    const s = e.snapshot()
    const saved = s.agents.find((a: any) => a.id === w.id)
    saved.thought = 'Working at Office Building at Office Building.'
    saved.paused = true
    e.restore(s)
    const restored = e.agents.find(a => a.id === w.id)!
    expect(restored.state).toBe('Working')
    expect(restored.thought).toBe(`${saved._target.activity}.`)
  })

  it('a real save round-trips thoughts untouched', () => {
    const e = new SimEngine(42)
    const acc = { v: 0 }
    for (let i = 0; i < 1200; i++) e.step(1, acc)
    const s = e.snapshot()
    const before = s.agents.map((a: any) => a.thought)
    e.restore(s)
    expect(e.agents.map(a => a.thought)).toEqual(before)
  })
})
