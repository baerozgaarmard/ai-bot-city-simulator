import { describe, it, expect } from 'vitest'
import { engine } from '../simulation/engine'
import { useUI, selectedAgent } from '../stores/store'

// Regression: the inspector's initial agent was selected nowhere else.
// selectedId started null and selectedAgent() fell back to agents[0],
// so on first load the inspector showed Alice while the registry
// highlighted no row, the city drew no selection ring under her, and
// turning on Path visualization in Settings drew no path for the agent
// in the inspector — all three read ui.selectedId directly. She only
// became "selected" if the user clicked her registry row, which
// nothing prompts: she is already the agent on display. The initial
// selection must name the agent the inspector opens on, so every
// surface that keys off selectedId agrees with the inspector.
describe('initial selection', () => {
  it('names the agent the inspector opens on', () => {
    const ui = useUI.getState()
    expect(selectedAgent()?.id).toBe(engine.agents[0].id)
    expect(ui.selectedId).toBe(engine.agents[0].id)
    // Exactly one registry row / city ring matches the selection,
    // and it is the inspected agent.
    const highlighted = engine.agents.filter(a => ui.selectedId === a.id)
    expect(highlighted.map(a => a.id)).toEqual([selectedAgent()?.id])
  })
})
