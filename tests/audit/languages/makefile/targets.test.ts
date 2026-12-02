import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import {
  declaresTarget,
  makefileTargets,
} from '../../../../dist/audit/languages/makefile/targets.js';

/** The targets of `lines`, sorted. */
const targetsOf = (...lines: string[]): string[] => [...makefileTargets(lines.join('\n'))].sort();

describe('audit › languages › makefile › targets', () => {
  test('rules name their targets, several per line, double-colon rules included', () => {
    assert.deepEqual(targetsOf('qa: lint test', '\tpnpm run qa', 'test unit:: build'), [
      'qa',
      'test',
      'unit',
    ]);
    assert.deepEqual(targetsOf('.PHONY: qa', '%.o: %.c', 'build:'), ['%.o', '.PHONY', 'build']);
  });

  test('assignments, recipes, comments and other text are no targets (A27)', () => {
    assert.deepEqual(
      targetsOf(
        'qa_dir := build',
        'test_flags ::= -v',
        'TEST = a:b',
        'QA ?= x:y',
        '\ttest: not a rule, a recipe line',
        '# test: commented out',
        'lint: # test: only a comment',
        '',
      ),
      ['lint'],
    );
  });

  test('a name is not a longer one: pytest is not test', () => {
    assert.deepEqual(targetsOf('pytest:', 'mytest: x'), ['mytest', 'pytest']);
    assert.equal(makefileTargets('pytest:').has('test'), false);
  });

  test('no text, no targets; CRLF line ends are read like LF', () => {
    assert.deepEqual(targetsOf(''), []);
    assert.deepEqual([...makefileTargets('qa:\r\n\techo\r\ntest:\r\n')].sort(), ['qa', 'test']);
  });

  test('no Makefile is no targets; declaresTarget matches a name by its start', () => {
    assert.equal(makefileTargets(null).size, 0);
    const targets = makefileTargets('test-unit:\nqa:\nbuild:\n');
    assert.equal(declaresTarget(targets, ['test']), true);
    assert.equal(declaresTarget(targets, ['lint', 'qa']), true);
    assert.equal(declaresTarget(targets, ['deploy']), false);
    assert.equal(
      declaresTarget(makefileTargets('pytest:\n'), ['test']),
      false,
      'pytest is not test',
    );
  });
});
