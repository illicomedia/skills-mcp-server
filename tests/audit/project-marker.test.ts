import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import { defineMarkers, ProjectMarker } from '../../dist/audit/project-marker.js';

/** Probes over fixed paths: files at the root, files in a parent folder, folders. */
function projectWith(existing: { files?: string[]; parentFiles?: string[]; dirs?: string[] }) {
  const has = (list: string[] = []) => {
    const set = new Set(list);
    return (rel: string) => set.has(rel);
  };
  return {
    fileExists: has(existing.files),
    parentFileExists: has(existing.parentFiles),
    hasDir: has(existing.dirs),
  };
}

describe('audit › project-marker', () => {
  const marker = new ProjectMarker({
    files: ['app.lock'],
    parentFiles: ['root.lock'],
    dirs: ['tests'],
  });

  test('isFoundIn: a listed root file, parent-folder file or folder marks the project', () => {
    assert.equal(marker.isFoundIn(projectWith({})), false);
    assert.equal(marker.isFoundIn(projectWith({ files: ['app.lock'] })), true);
    assert.equal(marker.isFoundIn(projectWith({ parentFiles: ['root.lock'] })), true);
    assert.equal(marker.isFoundIn(projectWith({ dirs: ['tests'] })), true);
  });

  test('isFoundIn: each list is looked up with its own probe only', () => {
    const swapped = projectWith({
      files: ['root.lock', 'tests'],
      parentFiles: ['app.lock', 'tests'],
    });
    assert.equal(marker.isFoundIn(swapped), false);
  });

  test('isFoundIn: stops at the first path found, and never asks for a list left out', () => {
    const asked: string[] = [];
    const record = (kind: string, found: string) => (rel: string) => {
      asked.push(`${kind} ${rel}`);
      return rel === found;
    };
    const project = {
      fileExists: record('file', ''),
      parentFileExists: record('parent', ''),
      hasDir: record('dir', 'tests'),
    };
    assert.equal(new ProjectMarker({ dirs: ['tests', 'test'] }).isFoundIn(project), true);
    assert.deepEqual(asked, ['dir tests']);
  });

  test('a marker left empty is never found; the lists default to empty', () => {
    const empty = new ProjectMarker({});
    assert.deepEqual([empty.files, empty.parentFiles, empty.dirs], [[], [], []]);
    assert.equal(empty.isFoundIn(projectWith({ files: ['x'], dirs: ['x'] })), false);
  });

  test('parent-folder files need a parent-folder probe; a marker without them does not', () => {
    const rootOnly = { fileExists: () => false, hasDir: () => false };
    assert.throws(() => marker.isFoundIn(rootOnly), /needs a parent-folder probe/u);
    assert.equal(new ProjectMarker({ files: ['a'], dirs: ['b'] }).isFoundIn(rootOnly), false);
  });

  test('a marker and its lists are frozen, and copied from what built them', () => {
    const files = ['a'];
    const built = new ProjectMarker({ files });
    files.push('b');
    assert.deepEqual(built.files, ['a']);
    assert.ok(Object.isFrozen(built) && Object.isFrozen(built.files));
    assert.throws(() => {
      (built.files as string[]).push('c');
    }, TypeError);
  });

  test('defineMarkers: one frozen ProjectMarker per name', () => {
    const markers = defineMarkers({ lock: { files: ['a.lock'] }, tests: { dirs: ['tests'] } });
    assert.deepEqual(Object.keys(markers), ['lock', 'tests']);
    assert.ok(markers.lock instanceof ProjectMarker && markers.tests instanceof ProjectMarker);
    assert.deepEqual(markers.tests.dirs, ['tests']);
    assert.ok(Object.isFrozen(markers));
  });

  test('sources: files of an extension in listed folders mark the project; "." is the project', () => {
    const sourced = new ProjectMarker({ sources: { dirs: ['.', 'api'], extension: '.php' } });
    const probes = (entries: Record<string, string[]>) => ({
      fileExists: () => false,
      hasDir: () => false,
      readDir: (rel: string) => entries[rel] ?? [],
    });
    assert.equal(sourced.isFoundIn(probes({ '.': ['index.php'] })), true);
    assert.equal(sourced.isFoundIn(probes({ api: ['users.php'] })), true);
    assert.equal(sourced.isFoundIn(probes({ src: ['a.php'], '.': ['a.phpx', 'php'] })), false);
    assert.deepEqual(sourced.sources, { dirs: ['.', 'api'], extension: '.php' });
    assert.ok(Object.isFrozen(sourced.sources) && Object.isFrozen(sourced.sources?.dirs));
  });

  test('sources need a folder probe; a marker without them does not', () => {
    const sourced = new ProjectMarker({ sources: { dirs: ['.'], extension: '.sh' } });
    assert.throws(
      () => sourced.isFoundIn({ fileExists: () => false, hasDir: () => false }),
      /needs a folder listing probe/u,
    );
    assert.equal(new ProjectMarker({ files: ['a'] }).sources, undefined);
  });
});
