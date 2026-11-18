import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test, { describe } from 'node:test';
import {
  listingAtVersion,
  listingProblems,
  publishListing,
} from '../../../scripts/release/listing.mjs';
import { REPO_ROOT } from '../../helpers/paths.ts';
import { has, LISTED_PKG, PUBLIC_150, withListing } from '../../helpers/release-cases.ts';
import { fakeWorld, PKG } from '../../helpers/release-world.ts';

describe('scripts › release › listing', () => {
  test('listingProblems: the MCP Registry listing must point at exactly this package and version', () => {
    const pkg = {
      name: '@illicomedia/skills-mcp-server',
      mcpName: 'io.github.illicomedia/skills-mcp-server',
    };
    const good = {
      $schema: 'https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json',
      name: 'io.github.illicomedia/skills-mcp-server',
      description: 'QA skills.',
      version: '3.0.0',
      packages: [
        {
          registryType: 'npm',
          identifier: pkg.name,
          version: '3.0.0',
          transport: { type: 'stdio' },
        },
      ],
    };
    assert.deepStrictEqual(listingProblems(good, pkg, '3.0.0'), []);
    const problems = (change: Record<string, unknown>) =>
      listingProblems({ ...good, ...change }, pkg, '3.0.0').join(' | ');
    assert.match(problems({ $schema: 'x' }), /\$schema must be/u);
    assert.match(problems({ name: 'io.github.someone-else/x' }), /name must be/u);
    assert.match(problems({ name: 'com.example/x' }), /name must be/u);
    assert.match(problems({ description: 'x'.repeat(101) }), /1 to 100 characters \(has 101\)/u);
    assert.match(problems({ description: '' }), /has 0/u);
    assert.match(
      problems({ version: '2.0.2' }),
      /version and packages\[0\]\.version must be 3\.0\.0/u,
    );
    assert.match(problems({ packages: [] }), /exactly one npm package/u);
    assert.match(
      problems({ packages: [{ ...good.packages[0], transport: { type: 'sse' } }] }),
      /over stdio/u,
    );
    assert.match(
      listingProblems({}, pkg, '3.0.0').join(' | '),
      /name must be.*description.*version.*packages/u,
    );
    assert.deepStrictEqual(listingAtVersion({ packages: undefined }, '3.0.0'), {
      packages: [],
      version: '3.0.0',
    });
  });

  test('server.json in the repository matches package.json (name, version, npm package)', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8'));
    const listing = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'server.json'), 'utf8'));
    assert.deepStrictEqual(listingProblems(listing, pkg, pkg.version), []);
  });

  test('publishListing: skips a listed version; refuses an unpublished one or a broken listing', async () => {
    const listed = withListing('1.5.0', { ...PUBLIC_150, listedVersions: ['1.5.0'] });
    await publishListing(listed.ctx, LISTED_PKG, { version: '1.5.0' });
    assert.ok(!has(listed.calls, 'mcp-publisher'));
    assert.ok(listed.logs.some((line) => line.includes('already listed')));

    const staged = withListing('1.5.0');
    await assert.rejects(
      publishListing(staged.ctx, LISTED_PKG, { version: '1.5.0' }),
      /not public on npm/u,
    );

    const stale = withListing('1.4.0', PUBLIC_150);
    await assert.rejects(publishListing(stale.ctx, LISTED_PKG, { version: '1.5.0' }), /not ready/u);
  });

  test('publishListing: requires exactly the pinned mcp-publisher', async () => {
    const missing = withListing('1.5.0', { ...PUBLIC_150, publisher: null });
    await assert.rejects(
      publishListing(missing.ctx, LISTED_PKG, { version: '1.5.0' }),
      /mcp-publisher 1\.8\.9 is required \(found: none\)/u,
    );
    const newer = withListing('1.5.0', { ...PUBLIC_150, publisher: 'mcp-publisher v1.8.90 (x' });
    await assert.rejects(
      publishListing(newer.ctx, LISTED_PKG, { version: '1.5.0' }),
      /is required \(found: mcp-publisher v1\.8\.90/u,
    );
    assert.ok(!has(newer.calls, 'mcp-publisher publish'));
  });

  test('publishListing: a dry run, a no, and a package without a listing publish nothing', async () => {
    const dry = withListing('1.5.0', PUBLIC_150);
    await publishListing(dry.ctx, LISTED_PKG, { version: '1.5.0', dryRun: true });
    assert.ok(!has(dry.calls, 'mcp-publisher'));

    const no = withListing('1.5.0', { ...PUBLIC_150, answer: false });
    await publishListing(no.ctx, LISTED_PKG, { version: '1.5.0' });
    assert.ok(!has(no.calls, 'mcp-publisher publish'));
    assert.ok(no.logs.some((line) => line.includes('--publish-listing')));

    const none = fakeWorld(PUBLIC_150);
    await publishListing(none.ctx, PKG, { version: '1.5.0' });
    assert.ok(none.logs.some((line) => line.includes('No server.json')));
  });

  test('publishListing: an empty registry answer means not listed yet', async () => {
    const { ctx, calls } = withListing('1.5.0', { ...PUBLIC_150, listedVersions: null });
    await publishListing(ctx, LISTED_PKG, { version: '1.5.0', yes: true });
    assert.ok(calls.includes('mcp-publisher publish'));
  });

  test('publishListing: a version published without mcpName cannot be listed', async () => {
    const { ctx, calls } = withListing('1.5.0', { ...PUBLIC_150, npmMcpName: '' });
    await assert.rejects(
      publishListing(ctx, LISTED_PKG, { version: '1.5.0', yes: true }),
      /published with mcpName "", not "io\.github\.illicomedia\/skills-mcp-server"/u,
    );
    assert.ok(!has(calls, 'mcp-publisher'));
  });
});
