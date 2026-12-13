import { describe, it, expect } from 'vitest'
import { fallbackStep } from '../components/CityView'
import { engine } from '../simulation/engine'
import { useUI } from '../stores/store'

// Regression: engine.step() was only ever called from PhaserScene.update(),
// so when Phaser failed to load (WebGL blocked, chunk error) CityView showed
// "the agent list and controls above still work" while the simulation itself
// never advanced — tick, clock, agents and events frozen for the whole
// session, with Pause/Speed toggling a loop that did not exist. The error
// state now drives the engine from a plain interval via fallbackStep, with
// the same pause/speed/delta-clamp rules the Phaser loop applies.
describe('city fallback loop', () => {
  it('advances the sim when Phaser never loaded, honouring pause, speed and the delta clamp', () => {
    const acc = { v: 0 }
    useUI.setState({ paused: false, speed: 1 })
    const t0 = engine.tick
    for (let i = 0; i < 10; i++) fallbackStep(acc, 100) // 1s at 1x = 1 sim minute
    expect(engine.tick).toBe(t0 + 1)

    useUI.setState({ paused: true })
    for (let i = 0; i < 20; i++) fallbackStep(acc, 100)
    expect(engine.tick).toBe(t0 + 1)

    useUI.setState({ paused: false, speed: 8 })
    for (let i = 0; i < 10; i++) fallbackStep(acc, 100) // 1s at 8x = 8 sim minutes
    expect(engine.tick).toBe(t0 + 9)

    // A long stall (hidden tab) clamps like the Phaser loop: one call
    // covers at most 100ms, so the clock does not jump the absence.
    useUI.setState({ speed: 1 })
    const acc2 = { v: 0 }
    fallbackStep(acc2, 60000)
    expect(engine.tick).toBe(t0 + 9)
    useUI.setState({ paused: false, speed: 1 })
  })
})
