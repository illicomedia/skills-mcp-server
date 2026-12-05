// The website the e2e suites run against: a local run of the skills repo by default. When it does not
// answer, the suite is skipped with a console warning instead of failing (CI never runs a website).
import process from 'node:process';

const PROBE = '/api/v1/skills?locale=en';
const TIMEOUT_MS = 3000;
/** `pnpm dev` in the skills repo serves here too (self-signed certificate, no hosts entry needed). */
const LOCAL_SITE = 'https://localhost:4174';

function reasonOf(error: unknown): string {
  const { cause } = error as { cause?: { code?: string } };
  const code = cause?.code ?? (error instanceof Error ? error.name : String(error));
  return /CERT|SELF_SIGNED|VERIFY/u.test(code)
    ? `${code}: the local certificate is self-signed, run with NODE_TLS_REJECT_UNAUTHORIZED=0`
    : code;
}

/**
 * The origin of the website under test (`variable`, else the local one), or a skip reason when it does
 * not answer. The warning goes to stderr so a skipped suite is never silent.
 */
export async function websiteUnderTest(
  variable: string,
  suite: string,
): Promise<{ origin: string; skip: string | false }> {
  const origin = (process.env[variable] ?? LOCAL_SITE).replace(/\/+$/u, '');
  let reason: string;
  try {
    const response = await fetch(`${origin}${PROBE}`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    await response.body?.cancel();
    if (response.status < 500) {
      return { origin, skip: false };
    }
    reason = `HTTP ${response.status}`;
  } catch (error) {
    reason = reasonOf(error);
  }
  const skip = `website not reachable at ${origin} (${reason}); start it (pnpm dev in the skills repo) or set ${variable}`;
  process.stderr.write(`WARNING ${suite} skipped: ${skip}\n`);
  return { origin, skip };
}
