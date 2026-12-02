/**
 * What this build trusts: the Ed25519 public keys that may sign a license, and the build's release
 * date. `pnpm release` stamps RELEASE_DATE; tests/license/keys.test.ts pins the keys, so replacing
 * one is a deliberate change. Signing keys never ship: they stay in the license-issuing service.
 */

/** This build's release date: a license unlocks it when its updates_until is not earlier. */
export const RELEASE_DATE = '2026-11-12T00:00:00Z';

/** The public keys that may sign a license, by the key id a license names in key_id. */
export const PUBLIC_KEYS: Readonly<Record<string, string>> = Object.freeze({
  'fredo-qa-2026-10': `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEAPrQoO+oWLJAO81k/6uR0tRZGsDVmkvrc6CCHzO1YfpU=
-----END PUBLIC KEY-----
`,
});
