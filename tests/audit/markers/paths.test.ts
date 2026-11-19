import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  catalogFail,
  isFileExtension,
  readExtensionList,
  readNameList,
  readPathList,
} from '../../../dist/audit/markers/paths.js';

describe('audit › markers › paths', () => {
  test('readPathList: accepts a sorted unique list and "." when allowDotDir', () => {
    assert.deepEqual(readPathList('t.json', 'dirs', ['aa', 'bb'], false), ['aa', 'bb']);
    assert.deepEqual(readPathList('t.json', 'dirs', ['.', 'src'], true), ['.', 'src']);
  });

  test('readPathList: rejects empty, oversized, non-string, unsafe, unsorted and duplicate paths', () => {
    assert.throws(() => readPathList('t.json', 'files', [], false), /non-empty array/u);
    assert.throws(() => readPathList('t.json', 'files', 'x' as never, false), /non-empty array/u);
    assert.throws(
      () =>
        readPathList(
          't.json',
          'files',
          Array.from({ length: 257 }, (_, i) => `f${String(i).padStart(3, '0')}`),
          false,
        ),
      /at most 256/u,
    );
    assert.throws(() => readPathList('t.json', 'files', [1] as never, false), /must be a string/u);
    assert.throws(() => readPathList('t.json', 'files', ['/abs'], false), /safe project-relative/u);
    assert.throws(
      () => readPathList('t.json', 'files', ['aa\nbb'], false),
      /safe project-relative/u,
    );
    assert.throws(() => readPathList('t.json', 'files', ['bb', 'aa'], false), /sorted/u);
    assert.throws(() => readPathList('t.json', 'files', ['aa', 'aa'], false), /sorted/u);
    assert.throws(() => readPathList('t.json', 'dirs', ['.'], false), /safe project-relative/u);
  });

  test('readNameList and readExtensionList: reject invalid entries', () => {
    assert.throws(() => readNameList('t.json', 'names', []), /non-empty array/u);
    assert.throws(() => readNameList('t.json', 'names', ['bad name']), /valid name/u);
    assert.throws(() => readNameList('t.json', 'names', ['bb', 'aa']), /sorted/u);
    assert.throws(() => readExtensionList('t.json', 'ext', []), /non-empty array/u);
    assert.throws(() => readExtensionList('t.json', 'ext', ['txt']), /valid file extension/u);
    assert.throws(() => readExtensionList('t.json', 'ext', ['.z', '.a']), /sorted/u);
    assert.equal(isFileExtension('.js'), true);
    assert.equal(isFileExtension('js'), false);
    assert.throws(
      () => catalogFail('t.json', 'detail'),
      /Invalid markers catalog "t\.json": detail/u,
    );
  });
});
