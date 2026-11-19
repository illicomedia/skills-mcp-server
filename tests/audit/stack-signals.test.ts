import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import { detectWebProject } from '../../dist/audit/stack-signals.js';

/** detectWebProject over fixed paths: a name ending in / is a folder, any other a file. */
function isWebsite(paths: string[]): boolean {
  const existing = new Set(paths);
  return detectWebProject(
    (rel) => existing.has(rel),
    (rel) => existing.has(`${rel}/`),
  );
}

describe('audit › stack-signals', () => {
  test('detectWebProject: a document root, a framework config, a bundler with its static root, a nested web package', () => {
    assert.equal(isWebsite(['index.html']), true);
    assert.equal(isWebsite(['apps/web/public/index.html']), true);
    assert.equal(isWebsite(['www/']), true);
    assert.equal(isWebsite(['next.config.mjs']), true);
    assert.equal(isWebsite(['angular.json']), true);
    assert.equal(isWebsite(['vite.config.ts', 'public/']), true);
    assert.equal(isWebsite(['webpack.config.js', 'index.html']), true);
    assert.equal(isWebsite(['website/public/']), true);
    assert.equal(isWebsite(['client/public/']), true);
  });

  test('detectWebProject: a bundler config, a public/ or a dist/ folder alone is not a website', () => {
    assert.equal(isWebsite([]), false);
    assert.equal(isWebsite(['vite.config.ts']), false);
    assert.equal(isWebsite(['public/']), false);
    assert.equal(isWebsite(['webpack.config.js', 'dist/']), false);
    assert.equal(isWebsite(['website/']), false);
  });
});
