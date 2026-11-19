import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, describe, test } from 'node:test';
import {
  assertCatalogDigest,
  assertUnderRoot,
  clearMarkersCatalogCache,
  loadMarkersCatalog,
  loadStackCatalog,
  loadStackMarkers,
  parseIntegrityManifest,
  readCatalogBytes,
  readIntegrityManifest,
} from '../../../dist/audit/markers/load.js';

describe('audit › markers › load', () => {
  after(() => {
    clearMarkersCatalogCache();
  });

  test('loadMarkersCatalog: refuses path traversal', () => {
    clearMarkersCatalogCache();
    assert.throws(() => loadMarkersCatalog('../package.json'), /outside the audit catalog/u);
    assert.throws(() => loadMarkersCatalog('markers/../project-markers.json'), /outside/u);
    assert.throws(() => loadMarkersCatalog('a\\b.json'), /outside/u);
    assert.throws(() => loadMarkersCatalog('/tmp/x.json'), /outside/u);
  });

  test('assertUnderRoot: refuses an absolute path outside the root', () => {
    assert.throws(() => assertUnderRoot('/etc/passwd', '/tmp/project', 'outside'), /outside/u);
    assert.doesNotThrow(() => assertUnderRoot('/tmp/project', '/tmp/project', 'outside'));
    assert.doesNotThrow(() => assertUnderRoot('/tmp/project/a.json', '/tmp/project', 'outside'));
  });

  test('loadMarkersCatalog: refuses a catalog missing from the integrity manifest', () => {
    clearMarkersCatalogCache();
    assert.throws(
      () => loadMarkersCatalog('markers/schema.json'),
      /not listed in markers\/integrity\.json/u,
    );
  });

  test('loadStackCatalog: refuses an invalid stack id', () => {
    clearMarkersCatalogCache();
    assert.throws(() => loadStackCatalog('../x'), /Invalid markers stack id/u);
    assert.throws(() => loadStackCatalog('Bad'), /Invalid markers stack id/u);
  });

  test('loadMarkersCatalog: cache hit returns the same catalog', () => {
    clearMarkersCatalogCache();
    const first = loadMarkersCatalog('markers/project-markers.json');
    const second = loadMarkersCatalog('markers/project-markers.json');
    assert.equal(first, second);
    assert.ok(loadStackMarkers('go').manifest);
  });

  test('readCatalogBytes / assertCatalogDigest: missing, empty and mismatched catalogs', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fqa-catalog-bytes-'));
    try {
      assert.throws(
        () => readCatalogBytes(path.join(dir, 'missing.json'), 'missing.json'),
        /missing or exceeds the size limit/u,
      );
      const empty = path.join(dir, 'empty.json');
      fs.writeFileSync(empty, '');
      assert.throws(
        () => readCatalogBytes(empty, 'empty.json'),
        /missing or exceeds the size limit/u,
      );

      const body = Buffer.from('{"markers":{"m":{"files":["aa"]}}}\n');
      const digest = crypto.createHash('sha3-512').update(body).digest('hex');
      assert.doesNotThrow(() => assertCatalogDigest('ok.json', body, digest));
      assert.throws(
        () => assertCatalogDigest('bad.json', body, 'ab'.repeat(64)),
        /integrity mismatch/u,
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('parseIntegrityManifest / readIntegrityManifest: reject bad manifests without touching the ship file', () => {
    assert.throws(() => parseIntegrityManifest(''), /missing or exceeds/u);
    assert.throws(
      () => parseIntegrityManifest(JSON.stringify({ algorithm: 'sha256', files: {} })),
      /must declare algorithm sha3-512/u,
    );
    assert.throws(
      () =>
        parseIntegrityManifest(
          JSON.stringify({ algorithm: 'sha3-512', files: { 'bad..json': 'ab'.repeat(64) } }),
        ),
      /invalid entry/u,
    );
    assert.throws(
      () =>
        parseIntegrityManifest(
          JSON.stringify({
            algorithm: 'sha3-512',
            files: { 'not-json.txt': 'ab'.repeat(64) },
          }),
        ),
      /invalid entry/u,
    );
    assert.throws(
      () => parseIntegrityManifest(JSON.stringify({ algorithm: 'sha3-512', files: {} })),
      /lists no catalogs/u,
    );

    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fqa-integrity-'));
    try {
      assert.throws(
        () => readIntegrityManifest(path.join(dir, 'missing.json')),
        /missing or exceeds/u,
      );
      const empty = path.join(dir, 'empty.json');
      fs.writeFileSync(empty, '');
      assert.throws(() => readIntegrityManifest(empty), /missing or exceeds/u);

      const good = path.join(dir, 'good.json');
      fs.writeFileSync(
        good,
        JSON.stringify({
          algorithm: 'sha3-512',
          files: { 'markers/project-markers.json': 'ab'.repeat(64) },
        }),
      );
      assert.equal(Object.keys(readIntegrityManifest(good).files).length, 1);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('loadStackCatalog: loads a valid stack', () => {
    clearMarkersCatalogCache();
    assert.ok(loadStackCatalog('node').scripts);
  });
});
