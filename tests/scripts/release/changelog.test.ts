import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import {
  changelogHasVersion,
  extractChangelogSection,
  stampChangelog,
  stampReleaseDate,
} from '../../../scripts/release/changelog.mjs';

describe('scripts › release › changelog', () => {
  test('A release needs its changelog section, in either heading style', () => {
    assert.equal(changelogHasVersion('# Changelog\n\n## 1.5.0 - 2026-11-02\n', '1.5.0'), true);
    assert.equal(changelogHasVersion('## [1.5.0] - 2026-11-02\n', '1.5.0'), true);
    assert.equal(changelogHasVersion('## 1.5.0 - 2026-11-02\n', '1.5.1'), false);
    assert.equal(changelogHasVersion('## 1.5.01 - 2026-11-02\n', '1.5.0'), false);
  });

  test('extractChangelogSection: extracts the section body for a given version', () => {
    const changelog =
      '# Changelog\n\n## 1.5.0 - 2026-11-02\n\n### Added\n- New feature.\n\n## 1.4.0 - 2026-10-26\n\n- Older feature.\n';
    assert.strictEqual(extractChangelogSection(changelog, '1.5.0'), '### Added\n- New feature.');
    assert.strictEqual(extractChangelogSection(changelog, '1.4.0'), '- Older feature.');
    assert.strictEqual(extractChangelogSection(changelog, '9.9.9'), '');
  });

  test('stampChangelog: unreleased notes become the version section under a fresh Unreleased', () => {
    const changelog = '# Changelog\n\n## Unreleased\n\n- Fix.\n\n## 1.4.0 - 2026-10-26\n';
    assert.strictEqual(
      stampChangelog(changelog, '1.5.0', '2026-11-03'),
      '# Changelog\n\n## Unreleased\n\n## 1.5.0 - 2026-11-03\n\n- Fix.\n\n## 1.4.0 - 2026-10-26\n',
    );
    const done = '## 1.5.0 - 2026-11-02\n';
    assert.strictEqual(stampChangelog(done, '1.5.0', '2026-11-03'), done);
    assert.throws(
      () => stampChangelog('## Unreleased\n\n## 1.4.0 - x\n', '1.5.0', 'd'),
      /no notes/u,
    );
    assert.throws(() => stampChangelog('# Changelog\n', '1.5.0', 'd'), /no notes/u);
  });

  test('stampReleaseDate: replaces the RELEASE_DATE line of trust.ts, and only it', () => {
    const source =
      "/** Date. */\nexport const RELEASE_DATE = '2026-10-23T00:00:00Z';\n// RELEASE_DATE = 'x'\n";
    assert.strictEqual(
      stampReleaseDate(source, '2026-11-04'),
      "/** Date. */\nexport const RELEASE_DATE = '2026-11-04T00:00:00Z';\n// RELEASE_DATE = 'x'\n",
    );
  });

  test('stampReleaseDate: refuses a file without its RELEASE_DATE line', () => {
    assert.throws(
      () => stampReleaseDate("const RELEASE_DATE = '2026-10-23T00:00:00Z';\n", '2026-11-04'),
      /RELEASE_DATE line/u,
    );
  });

  test('stampChangelog: a release candidate copies the notes and leaves them for the final version', () => {
    const changelog = '# Changelog\n\n## Unreleased\n\n- Big change.\n\n## 2.0.2 - 2026-11-03\n';
    const rc = stampChangelog(changelog, '3.0.0-rc.0', '2026-11-10');
    assert.strictEqual(
      rc,
      '# Changelog\n\n## Unreleased\n\n- Big change.\n\n## 3.0.0-rc.0 - 2026-11-10\n\n- Big change.\n\n## 2.0.2 - 2026-11-03\n',
    );
    assert.strictEqual(extractChangelogSection(rc, '3.0.0-rc.0'), '- Big change.');
    const final = stampChangelog(rc, '3.0.0', '2026-11-20');
    assert.strictEqual(extractChangelogSection(final, '3.0.0'), '- Big change.');
    assert.match(
      final,
      /## Unreleased\n\n## 3\.0\.0 - 2026-11-20\n\n- Big change\.\n\n## 3\.0\.0-rc\.0/u,
    );
    const last = stampChangelog('## Unreleased\n\n- Only.', '1.0.0-rc.0', 'd');
    assert.strictEqual(extractChangelogSection(last, '1.0.0-rc.0'), '- Only.');
  });
});
