// The website the e2e suites run against: a local run of the skills repo by default. When it does not
// answer, the suite is skipped with a console warning instead of failing (CI never runs a website).
import assert from 'node:assert/strict';
import process from 'node:process';

const PRODUCTION = 'https://www.illicomedia.com';
const PROBE = '/api/v1/skills?locale=en';
const TIMEOUT_MS = 3000;
/** `pnpm dev` in the skills repo serves here too (an mkcert certificate, no hosts entry needed). */
const LOCAL_SITE = 'https://localhost:4174';

function reasonOf(error: unknown): string {
  const { cause } = error as { cause?: { code?: string } };
  const code = cause?.code ?? (error instanceof Error ? error.name : String(error));
  return /CERT|SELF_SIGNED|VERIFY/u.test(code)
    ? `${code}: the local certificate is not trusted: run with NODE_USE_SYSTEM_CA=1 (mkcert -install trusts its CA)`
    : code;
}

/** A production URL the server gives out, on the website under test. */
function onSite(origin: string, url: string): string {
  return `${origin}${url.slice(PRODUCTION.length)}`;
}

/** A GET that follows redirects: the status, the content type and the body. */
async function get(url: string): Promise<{ status: number; type: string; body: Buffer }> {
  const response = await fetch(url, { redirect: 'follow' });
  return {
    status: response.status,
    type: response.headers.get('content-type') ?? '',
    body: Buffer.from(await response.arrayBuffer()),
  };
}

/** Each production link, requested on the website under test, answers 200 with an HTML page. */
async function assertPagesAnswer(origin: string, links: string[]): Promise<void> {
  const pages = await Promise.all(
    links.map(async (link) => ({ link, page: await get(onSite(origin, link)) })),
  );
  for (const { link, page } of pages) {
    assert.equal(page.status, 200, link);
    assert.match(page.type, /^text\/html/u, link);
  }
}

/**
 * The origin of the website under test (`variable`, else the local one), or a skip reason when it does
 * not answer. The warning goes to stderr so a skipped suite is never silent.
 */
async function websiteUnderTest(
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

export { assertPagesAnswer, get, onSite, PRODUCTION, websiteUnderTest };
