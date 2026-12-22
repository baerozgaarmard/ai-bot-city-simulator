import { describe, it, expect } from 'vitest'

// NOTE: App.tsx cannot be rendered in node, so this checks the actual
// App source, as the other dialog tests do, against behaviour measured
// in a browser probe.
describe('Add Agent validation error identifies its field', () => {
  it('marks the offending field required/invalid, links the alert, and focuses it', async () => {
    // Regression: submitAdd validated name (required, unique) and role
    // (required), but neither input said so — required, aria-required,
    // aria-invalid and aria-describedby were all absent in a browser
    // probe, the role="alert" error had no id for a field to point at,
    // and after clicking Create Agent with an empty name focus stayed
    // on the Create button. A screen-reader user heard "Name is
    // required." with no programmatic link to the field it described
    // and no required marker before submitting; a keyboard user had
    // to tab back through the sliders to fix it. The failed submit
    // now records which field failed, focuses it, and that field
    // carries aria-invalid + aria-describedby to the alert; both
    // fields carry aria-required (not native required, which would
    // pre-empt the custom alert with a browser bubble).
    const fs = await import('node:fs'); const path = await import('node:path')
    const app = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8')
    const submit = app.slice(app.indexOf('const submitAdd'), app.indexOf('const doSave'))
    expect(submit).toMatch(/fail\('name', 'Name is required\.'\)/)
    expect(submit).toMatch(/fail\('name', 'An agent with that name already exists\.'\)/)
    expect(submit).toMatch(/fail\('role', 'Role is required\.'\)/)
    expect(app).toMatch(/document\.getElementById\(`add-agent-\$\{field\}`\)\?\.focus\(\)/)
    for (const field of ['name', 'role']) {
      const input = app.match(new RegExp(`<input id="add-agent-${field}"[^\\n]*`))?.[0] ?? ''
      expect(input).toContain('aria-required="true"')
      expect(input).toContain(`aria-invalid={formError && errorField === '${field}' ? true : undefined}`)
      expect(input).toContain(`aria-describedby={formError && errorField === '${field}' ? 'add-agent-error' : undefined}`)
    }
    expect(app).toMatch(/<p id="add-agent-error"[^>]*role="alert">\{formError\}<\/p>/)
  })
})
