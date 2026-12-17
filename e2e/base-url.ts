/**
 * Where the app under test listens: port 3300, where `npm run dev` puts it
 * (other projects on the same machine hold 3000), unless E2E_BASE_URL names
 * another origin.
 *
 * Every spec and helper takes the origin from here; none writes it out.
 */
export const BASE_URL = (process.env.E2E_BASE_URL || 'http://localhost:3300').replace(/\/+$/, '')
