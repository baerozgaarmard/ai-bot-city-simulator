import { describe, it, expect } from 'vitest'
import { narrowAtLoad } from '../stores/store'

describe('narrowAtLoad', () => {
  it('collapses panels below 1024px and not at/above it', () => {
    // Below lg the panels are overlay drawers; starting collapsed
    // gives the city the pane. At 768px the old in-flow default
    // left the city 104px wide, so 768 now collapses too.
    ;(globalThis as any).window = { innerWidth: 390 }
    expect(narrowAtLoad()).toBe(true)
    ;(globalThis as any).window = { innerWidth: 768 }
    expect(narrowAtLoad()).toBe(true)
    ;(globalThis as any).window = { innerWidth: 1024 }
    expect(narrowAtLoad()).toBe(false)
    delete (globalThis as any).window
    expect(narrowAtLoad()).toBe(false)
  })
})
