import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { parseMarkersCatalog } from '../../../dist/audit/markers/parse.js';

const ok = (markers: unknown) => JSON.stringify({ markers });

describe('audit › markers › parse', () => {
  test('parseMarkersCatalog: accepts a minimal catalog', () => {
    const catalog = parseMarkersCatalog(
      't.json',
      ok({
        foo: { files: ['aa.txt'] },
        bar: { dirs: ['src'], parentFiles: ['xx'] },
      }),
    );
    assert.ok(catalog.markers.foo);
    assert.ok(catalog.markers.bar);
  });

  test('parseMarkersCatalog: rejects bad JSON and root shapes', () => {
    assert.throws(() => parseMarkersCatalog('t.json', '{'), /JSON parse failed/u);
    assert.throws(() => parseMarkersCatalog('t.json', '[]'), /root value must be an object/u);
    assert.throws(
      () => parseMarkersCatalog('t.json', JSON.stringify({ markers: {}, extra: 1 })),
      /unknown field/u,
    );
    assert.throws(
      () =>
        parseMarkersCatalog(
          't.json',
          JSON.stringify({ $schema: 1, markers: { a: { files: ['aa'] } } }),
        ),
      /\$schema must be a string/u,
    );
    assert.throws(
      () => parseMarkersCatalog('t.json', JSON.stringify({ $schema: 'x' })),
      /markers is required/u,
    );
  });

  test('parseMarkersCatalog: rejects bad markers entries', () => {
    assert.throws(() => parseMarkersCatalog('t.json', ok([])), /markers must be an object/u);
    assert.throws(() => parseMarkersCatalog('t.json', ok({})), /between 1 and/u);
    assert.throws(
      () => parseMarkersCatalog('t.json', ok({ 'Bad-Key': { files: ['aa'] } })),
      /camelCase/u,
    );
    assert.throws(
      () => parseMarkersCatalog('t.json', ok({ foo: null })),
      /markers\.foo must be an object/u,
    );
    assert.throws(
      () => parseMarkersCatalog('t.json', ok({ foo: { files: ['aa'], extra: 1 } })),
      /unknown field/u,
    );
    assert.throws(
      () => parseMarkersCatalog('t.json', ok({ foo: {} })),
      /must list files, parentFiles, or dirs/u,
    );
  });

  test('parseMarkersCatalog: rejects bad scripts, sources, ciWorkflows and keyFiles', () => {
    const base = { markers: { m: { files: ['aa'] } } };
    const withScripts = (scripts: unknown) => JSON.stringify({ ...base, scripts });
    assert.throws(
      () => parseMarkersCatalog('t.json', withScripts([])),
      /scripts must be an object/u,
    );
    assert.throws(() => parseMarkersCatalog('t.json', withScripts({})), /between 1 and/u);
    assert.throws(() => parseMarkersCatalog('t.json', withScripts({ Bad: ['aa'] })), /camelCase/u);

    const withSources = (sources: unknown) => JSON.stringify({ ...base, sources });
    assert.throws(
      () => parseMarkersCatalog('t.json', withSources([])),
      /sources must be an object/u,
    );
    assert.throws(
      () =>
        parseMarkersCatalog('t.json', withSources({ dirs: ['.'], extension: '.php', extra: 1 })),
      /unknown field/u,
    );
    assert.throws(
      () => parseMarkersCatalog('t.json', withSources({ dirs: ['.'], extension: 'php' })),
      /sources\.extension/u,
    );

    const withCi = (ciWorkflows: unknown) => JSON.stringify({ ...base, ciWorkflows });
    assert.throws(
      () => parseMarkersCatalog('t.json', withCi([])),
      /ciWorkflows must be an object/u,
    );
    assert.throws(
      () =>
        parseMarkersCatalog(
          't.json',
          withCi({ dirs: ['.github/workflows'], extensions: ['.yml'], extra: 1 }),
        ),
      /unknown field/u,
    );

    const withKeys = (keyFiles: unknown) => JSON.stringify({ ...base, keyFiles });
    assert.throws(() => parseMarkersCatalog('t.json', withKeys([])), /keyFiles must be an object/u);
    assert.throws(
      () =>
        parseMarkersCatalog(
          't.json',
          withKeys({
            extensions: ['.pem'],
            sshKeyNames: ['id_rsa'],
            gitignoreSamples: ['aa'],
            extra: 1,
          }),
        ),
      /unknown field/u,
    );
  });
});
