import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { ProjectMarker } from '../../../dist/audit/markers/project-marker.js';
import {
  requireProjectCatalog,
  requireScripts,
  requireSources,
} from '../../../dist/audit/markers/require-fields.js';

const marker = new ProjectMarker({ files: ['a'] });

describe('audit › markers › require-fields', () => {
  test('requireScripts / requireSources / requireProjectCatalog: throw when fields are missing', () => {
    assert.throws(
      () => requireScripts({ markers: { m: marker } }, 'node'),
      /must declare scripts/u,
    );
    assert.throws(() => requireSources({ markers: { m: marker } }, 'php'), /must declare sources/u);
    assert.throws(
      () => requireProjectCatalog({ markers: { m: marker } }),
      /must declare ciWorkflows and keyFiles/u,
    );
    assert.throws(
      () =>
        requireProjectCatalog({
          markers: { m: marker },
          ciWorkflows: { dirs: ['a'], extensions: ['.yml'] },
        }),
      /must declare ciWorkflows and keyFiles/u,
    );
  });

  test('requireScripts / requireSources / requireProjectCatalog: return declared fields', () => {
    const scripts = { lint: ['lint'] };
    const sources = { dirs: ['.'], extension: '.php' };
    const ciWorkflows = { dirs: ['.github/workflows'], extensions: ['.yml'] };
    const keyFiles = {
      extensions: ['.pem'],
      sshKeyNames: ['id_rsa'],
      gitignoreSamples: ['.gitignore'],
    };
    assert.equal(requireScripts({ markers: { m: marker }, scripts }, 'node'), scripts);
    assert.equal(requireSources({ markers: { m: marker }, sources }, 'php'), sources);
    assert.deepEqual(requireProjectCatalog({ markers: { m: marker }, ciWorkflows, keyFiles }), {
      ciWorkflows,
      keyFiles,
    });
  });
});
