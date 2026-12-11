/**
 * Where the app under test listens: port 3000, unless E2E_BASE_URL names
 * another origin. Another project's dev server often holds 3000 on the same
 * machine, and then the suite runs against `npx next dev -p 3100` with
 * `E2E_BASE_URL=http://localhost:3100 npx playwright test`.
 *
 * Every spec and helper takes the origin from here; none writes it out.
 */
export const BASE_URL = (process.env.E2E_BASE_URL || 'http://localhost:3000').replace(/\/+$/, '')
