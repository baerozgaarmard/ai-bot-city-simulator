import { describe, it, expect } from 'vitest'

// NOTE: App.tsx cannot be rendered in node, so this checks the actual
// App source, as the other dialog tests do, against behaviour measured
// in a browser probe.
describe('Add Agent dialog submits on Enter', () => {
  it('the panel is a form whose submit runs submitAdd, with Cancel not submitting', async () => {
    // Regression: the dialog's fields sat in a plain <div>, not a
    // <form>, and Create Agent was a plain button with an onClick.
    // Typing a name and pressing Enter — the standard way to submit
    // a form whose first field is auto-focused — did nothing at all:
    // the dialog stayed open and no agent was created (browser
    // probe: name typed, Enter pressed, dialog still open, header
    // still "Agents: 24"). Only a mouse click on Create Agent
    // submitted. The panel is now a form submitting through
    // submitAdd (so Enter in Name/Occupation creates the agent, and
    // Enter with an empty name shows the validation error), Create
    // Agent is its submit button with no separate onClick (which
    // would run submitAdd twice per click), and Cancel is
    // type="button" so it can never submit.
    const fs = await import('node:fs'); const path = await import('node:path')
    const app = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8')
    expect(app).toMatch(/<form className="bg-gray-900[^>]*onSubmit=\{e => \{ e\.preventDefault\(\); submitAdd\(\) \}\}>/)
    expect(app).toMatch(/<button type="button" className="px-3 py-1 bg-gray-800 rounded" onClick=\{closeAdd\}>Cancel<\/button>/)
    expect(app).toMatch(/<button type="submit" className="px-3 py-1 bg-emerald-700 rounded">Create Agent<\/button>/)
    expect(app).not.toMatch(/onClick=\{submitAdd\}/)
  })
})
