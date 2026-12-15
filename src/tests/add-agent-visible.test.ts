import { describe, it, expect } from 'vitest'

// NOTE: App.tsx cannot be rendered in node (no DOM test env installed),
// so this checks the actual submitAdd source in that file, as
// add-agent-form.test.ts does. The e2e suite covers the form at runtime.
describe('a newly added agent is visible', () => {
  it('submitAdd clears the registry filters, selects the new agent and opens the inspector', async () => {
    // Regression: submitAdd created the agent and closed the dialog,
    // but left the registry search/role/state filters and the
    // selection exactly as they were. With a search for 'Alice', a
    // role filter for 'Chef' or a state filter for 'Working' active,
    // the new agent (Idle, whatever role was typed) matched none of
    // them, so it never appeared in the registry — a role filter hid
    // it indefinitely, since an agent's role never changes — and the
    // inspector kept showing the previously selected agent. Apart
    // from the header count ticking up, adding an agent looked like
    // it had silently failed, the same invisible-add failure the
    // store's rev counter fixed for the unfiltered registry. The
    // form also kept the created name, so reopening Add Agent and
    // clicking Create only produced the duplicate-name error.
    const fs = await import('node:fs'); const path = await import('node:path')
    const src = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8')
    const submit = src.slice(src.indexOf('const submitAdd'), src.indexOf('const doSave'))
    // The created agent is captured so it can be selected.
    expect(submit).toMatch(/const created = engine\.addAgent\(/)
    // Filters that could hide it are cleared and the inspector is
    // opened on it, before the sync that repaints.
    expect(submit).toMatch(/ui\.set\(\{ search: '', roleFilter: 'All', stateFilter: 'All', rightCollapsed: false \}\)/)
    expect(submit).toMatch(/ui\.select\(created\.id\)/)
    expect(submit.indexOf('engine.addAgent')).toBeLessThan(submit.indexOf("search: ''"))
    expect(submit.indexOf('ui.select(created.id)')).toBeLessThan(submit.indexOf('ui.sync()'))
    // The name field resets for the next add; role/location/sliders stay.
    expect(submit).toMatch(/setForm\(f => \(\{ \.\.\.f, name: '' \}\)\)/)
  })
})
