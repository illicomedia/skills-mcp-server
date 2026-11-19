import assert from 'node:assert/strict';
import fsModule, * as fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import path from 'node:path';
import test, { describe, mock } from 'node:test';
import { FredoQaMcpServer } from '../../dist/server/server.js';
import { errorMessage, pruneSkills } from '../../dist/skills/prune.js';
import { suiteProjects } from '../helpers/audit-fixture.ts';
import { TEST_LICENSE_OPTIONS } from '../helpers/license-fixture.ts';
import { callToolText, goProjectWithSkills, withTempDir } from '../helpers/mcp-fixture.ts';

describe('skills › prune', () => {
  const { project } = suiteProjects('fqa-prune-');

  test('errorMessage: Error.message and String(non-Error)', () => {
    assert.equal(errorMessage(new Error('boom')), 'boom');
    assert.equal(errorMessage(42), '42');
  });

  test('MCP Server: prune_skills without confirm returns preview and moves 0 files', () => {
    const server = new FredoQaMcpServer(undefined, TEST_LICENSE_OPTIONS);
    withTempDir('fqa-prune-preview-', (tmpDir) => {
      goProjectWithSkills(tmpDir, { 'qa-go': '# qa-go', 'qa-rust': '# qa-rust' });

      const text = callToolText(server, 'prune_skills', { project_path: tmpDir });
      assert.match(text, /\[DRY-RUN PREVIEW\]/u);
      assert.match(text, /Non-Destructive Archiving/u);
      assert.match(text, /Not detected in project files/u);
      assert.equal(text.includes('this.#'), false);
      assert.match(text, /qa-rust/u);
      assert.match(text, /qa-go/u);
      // Verified 0 files moved
      assert.ok(fs.existsSync(path.join(tmpDir, '.agents', 'skills', 'qa-rust', 'SKILL.md')));
      assert.ok(!fs.existsSync(path.join(tmpDir, '.agents', '.archive')));
    });
  });

  test('MCP Server: prune_skills with confirm: true safely archives unneeded skills to .agents/.archive/', () => {
    const server = new FredoQaMcpServer(undefined, TEST_LICENSE_OPTIONS);
    withTempDir('fqa-prune-exec-', (tmpDir) => {
      goProjectWithSkills(tmpDir, { 'qa-go': '# qa-go', 'qa-rust': '# qa-rust custom' });

      const text = callToolText(server, 'prune_skills', { project_path: tmpDir, confirm: true });
      assert.match(text, /Successfully Archived/u);
      assert.match(text, /qa-rust/u);
      // qa-rust is safely in .agents/.archive/ and not deleted
      assert.ok(!fs.existsSync(path.join(tmpDir, '.agents', 'skills', 'qa-rust')));
      assert.ok(fs.existsSync(path.join(tmpDir, '.agents', '.archive', 'qa-rust', 'SKILL.md')));
      assert.strictEqual(
        fs.readFileSync(path.join(tmpDir, '.agents', '.archive', 'qa-rust', 'SKILL.md'), 'utf8'),
        '# qa-rust custom',
      );
      // qa-go remains active in .agents/skills/
      assert.ok(fs.existsSync(path.join(tmpDir, '.agents', 'skills', 'qa-go', 'SKILL.md')));
    });
  });

  test('MCP Server: prune_skills respects keep_skills whitelist', () => {
    const server = new FredoQaMcpServer(undefined, TEST_LICENSE_OPTIONS);
    withTempDir('fqa-prune-keep-', (tmpDir) => {
      goProjectWithSkills(tmpDir, { 'qa-go': '# qa-go', 'qa-rust': '# qa-rust' });

      const text = callToolText(server, 'prune_skills', {
        project_path: tmpDir,
        keep_skills: ['qa-rust'],
        confirm: true,
      });
      assert.match(text, /Workspace Skills Up to Date/u);
      assert.ok(fs.existsSync(path.join(tmpDir, '.agents', 'skills', 'qa-rust', 'SKILL.md')));
    });
  });

  test('pruneSkills: keep_skills ignores non-strings; preview with nothing retained', () => {
    withTempDir('fqa-prune-keep-edge-', (tmpDir) => {
      goProjectWithSkills(tmpDir, { 'qa-rust': '# qa-rust' });
      const preview = pruneSkills(tmpDir, {
        keepSkills: ['  ', 1, null, 'qa-rust'] as never,
      });
      assert.ok(preview.retainedSkills.includes('qa-rust'));

      // Only unneeded skills installed: preview lists none to retain.
      const onlyRust = pruneSkills(tmpDir);
      assert.equal(onlyRust.previewOnly, true);
      assert.deepEqual(onlyRust.retainedSkills, []);
      assert.match(onlyRust.summaryMessage, /Unneeded Skills to Archive/u);
      assert.doesNotMatch(onlyRust.summaryMessage, /Active Skills to Retain/u);
    });
  });

  test('pruneSkills: nothing installed, unreadable folder, and symlinked skills', () => {
    const empty = pruneSkills(project());
    assert.equal(empty.success, true);
    assert.match(empty.summaryMessage, /Nothing to do/u);

    const broken = pruneSkills(project('.agents/skills'));
    assert.equal(broken.success, false);
    assert.match(broken.summaryMessage, /Failed to read/u);

    const dir = project('.agents/skills/plain/SKILL.md');
    const target = project('SKILL.md');
    fs.symlinkSync(target, path.join(dir, '.agents/skills/linked'));
    fs.symlinkSync('/etc', path.join(dir, '.agents/skills/refused'));
    fs.symlinkSync(path.join(dir, 'gone'), path.join(dir, '.agents/skills/dangling'));
    const preview = pruneSkills(dir);
    assert.ok(preview.archivedSkills.includes('linked'));
    assert.ok(
      !preview.archivedSkills.includes('refused'),
      'a link to a system folder is not touched',
    );
    assert.ok(!preview.archivedSkills.includes('dangling'));
  });

  test('pruneSkills: a known skill folder counts, and archive failures are reported', () => {
    const dir = project('.agents/skills/qa-security/', '.agents/.archive');
    const refused = pruneSkills(dir, { confirm: true });
    assert.equal(refused.success, false);
    assert.ok(refused.summaryMessage.length > 0);
  });

  test('pruneSkills: replaces an older archive, copies when a move fails, reports what it cannot do', () => {
    const again = project('.agents/skills/old/SKILL.md', '.agents/.archive/old/SKILL.md');
    assert.deepEqual(pruneSkills(again, { confirm: true }).archivedSkills, ['old']);

    const crossDevice = project('.agents/skills/old/SKILL.md');
    const rename = mock.method(fsModule, 'renameSync', () => {
      throw new Error('EXDEV');
    });
    syncBuiltinESMExports();
    try {
      assert.deepEqual(pruneSkills(crossDevice, { confirm: true }).archivedSkills, ['old']);
      assert.equal(fs.existsSync(path.join(crossDevice, '.agents/skills/old')), false);

      const stuck = project('.agents/skills/old/SKILL.md', '.agents/.archive/');
      fs.chmodSync(path.join(stuck, '.agents/.archive'), 0o555);
      try {
        const result = pruneSkills(stuck, { confirm: true });
        assert.deepEqual(result.archivedSkills, []);
        assert.match(result.summaryMessage, /old/u);
      } finally {
        fs.chmodSync(path.join(stuck, '.agents/.archive'), 0o755);
      }
    } finally {
      rename.mock.restore();
      syncBuiltinESMExports();
    }
  });

  test('pruneSkills: stray files are not skills', () => {
    const dir = project('.agents/skills/notes.txt', '.agents/skills/old/SKILL.md');
    assert.deepEqual(pruneSkills(dir).archivedSkills, ['old']);
  });

  test('pruneSkills: a known skill folder without SKILL.md still counts', () => {
    const dir = project('.agents/skills/qa-go/');
    const preview = pruneSkills(dir);
    assert.ok(preview.archivedSkills.includes('qa-go') || preview.retainedSkills.includes('qa-go'));
  });

  test('pruneSkills: a skill is either archived or retained, never both, in preview and once confirmed', () => {
    withTempDir('fqa-prune-split-', (dir) => {
      goProjectWithSkills(dir, { 'qa-go': '# qa-go', 'qa-rust': '# qa-rust' });
      for (const confirm of [false, true]) {
        const result = pruneSkills(dir, { confirm });
        assert.deepEqual(result.archivedSkills, ['qa-rust'], `confirm: ${confirm}`);
        assert.deepEqual(result.retainedSkills, ['qa-go'], `confirm: ${confirm}`);
      }
    });
  });

  test('pruneSkills: a skill whose 3.2.1 trigger is present is kept, in preview and once confirmed', () => {
    withTempDir('fqa-prune-trigger-', (dir) => {
      fs.writeFileSync(path.join(dir, 'tsconfig.json'), '{}');
      fs.mkdirSync(path.join(dir, 'src', 'app'), { recursive: true });
      for (const id of ['qa-javascript-typescript', 'qa-seo-website', 'qa-rust']) {
        fs.mkdirSync(path.join(dir, '.agents', 'skills', id), { recursive: true });
        fs.writeFileSync(path.join(dir, '.agents', 'skills', id, 'SKILL.md'), `# ${id}`);
      }
      for (const confirm of [false, true]) {
        const result = pruneSkills(dir, { confirm });
        assert.deepEqual(result.archivedSkills, ['qa-rust'], `confirm: ${confirm}`);
        assert.deepEqual(
          [...result.retainedSkills].sort(),
          ['qa-javascript-typescript', 'qa-seo-website'],
          `confirm: ${confirm}`,
        );
      }
    });
  });

  test('pruneSkills: confirmed archive with nothing retained still reports success', () => {
    withTempDir('fqa-prune-no-retain-', (tmpDir) => {
      goProjectWithSkills(tmpDir, { 'qa-rust': '# qa-rust' });
      const result = pruneSkills(tmpDir, { confirm: true });
      assert.deepEqual(result.retainedSkills, []);
      assert.ok(result.archivedSkills.includes('qa-rust'));
      assert.doesNotMatch(result.summaryMessage, /Active Retained Skills/u);
    });
  });
});
