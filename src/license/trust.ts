/**
 * What this build trusts: the Ed25519 public keys that may sign a license or a license status
 * answer, and the build's release date. `pnpm release` stamps RELEASE_DATE; tests/license/keys.test.ts pins the keys, so replacing
 * one is a deliberate change. Signing keys never ship: they stay in the license-issuing service.
 */

/** This build's release date: a license unlocks it when its updates_until is not earlier. */
export const RELEASE_DATE = '2026-12-09T00:00:00Z';

/** The public keys that may sign a license, by the key id a license names in key_id. */
export const PUBLIC_KEYS: Readonly<Record<string, string>> = Object.freeze({
  'fredo-qa-2026-10': `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEAPrQoO+oWLJAO81k/6uR0tRZGsDVmkvrc6CCHzO1YfpU=
-----END PUBLIC KEY-----
`,
});

/**
 * The public keys that may sign the website's license status answers (D42, D43), by key_id. A key
 * of its own, never a license key: the status key signs online, the license keys stay offline.
 * Production keys only: a dev key here would let a development website unlock paid tiers.
 */
export const STATUS_PUBLIC_KEYS: Readonly<Record<string, string>> = Object.freeze({
  'fredo-qa-status-2026-12': `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEA2jV6G0hxIs+Em6Ho8FEeIbRLlxe4HIKQIAb2NN7tkmY=
-----END PUBLIC KEY-----
`,
});
