import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { after, describe, test } from 'node:test';
import { runComplianceAudit } from '../../dist/audit/run-audit.js';
import { isDirectory } from '../../dist/security/path-guard.js';
import { SkillNotInstalledError } from '../../dist/skills/catalog.errors.js';
import { loadSkillFiles } from '../../dist/skills/catalog.js';
import { runModuleInChild } from '../helpers/child.ts';
import { auditCheckPassed, repo, writeFiles } from '../helpers/git-fixture.ts';
import { distFile } from '../helpers/paths.ts';
import { catalogFiles, catalogTrusting } from '../helpers/skill-fixture.ts';

describe('security › project-file-reads', () => {
  /**
   * Project files are hostile too: a repository can hold a named pipe, a link to an endless device
   * or a huge file where the server expects .gitignore, package.json, AGENTS.md or SKILL.md.
   * The server must neither hang nor run out of memory, and must not trust what it cannot read.
   */

  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fqa-project-reads-'));
  after(() => fs.rmSync(root, { recursive: true, force: true }));
  const posix = process.platform !== 'win32';
  const MiB = 1024 * 1024;
  const ENV_CHECK = '.gitignore mentions .env';

  const dist = (rel: string): string => JSON.stringify(distFile(rel));

  for (const name of [
    '.gitignore',
    'package.json',
    'AGENTS.md',
    'Makefile',
    '.qa-exceptions.yaml',
  ]) {
    test(`quick_check: a named pipe as ${name} cannot hang the audit`, {
      skip: !posix,
      timeout: 60_000,
    }, async () => {
      const dir = fs.mkdtempSync(path.join(root, 'fifo-'));
      fs.writeFileSync(path.join(dir, 'package.json'), '{}');
      fs.rmSync(path.join(dir, name), { force: true });
      execFileSync('mkfifo', [path.join(dir, name)]);
      const { done, out, err } = await runModuleInChild(`
      import { runComplianceAudit } from ${dist('audit/run-audit.js')};
      const r = runComplianceAudit(${JSON.stringify(dir)}, { confirm: true });
      console.log('checks', r.results.length);
    `);
      assert.equal(done, true, `the audit blocked on ${name}`);
      assert.match(out, /^checks \d+/u, err);
    });

    test(`quick_check: ${name} linked to /dev/zero cannot exhaust memory`, {
      skip: !posix,
      timeout: 60_000,
    }, async () => {
      const dir = fs.mkdtempSync(path.join(root, 'zero-'));
      fs.writeFileSync(path.join(dir, 'package.json'), '{}');
      fs.rmSync(path.join(dir, name), { force: true });
      fs.symlinkSync('/dev/zero', path.join(dir, name));
      const { done, out, err } = await runModuleInChild(`
      import { runComplianceAudit } from ${dist('audit/run-audit.js')};
      const r = runComplianceAudit(${JSON.stringify(dir)}, { confirm: true });
      console.log('checks', r.results.length);
    `);
      assert.equal(done, true, `the audit kept reading ${name}`);
      assert.match(out, /^checks \d+/u, err);
    });
  }

  test('skills: a named pipe as SKILL.md or LICENSE cannot hang an install', {
    skip: !posix,
    timeout: 60_000,
  }, async () => {
    const dir = fs.mkdtempSync(path.join(root, 'skill-fifo-'));
    fs.mkdirSync(path.join(dir, 'skills', 'qa-core'), { recursive: true });
    execFileSync('mkfifo', [path.join(dir, 'skills', 'qa-core', 'SKILL.md')]);
    // The skill's own LICENSE as a named pipe: refused (no usable LICENSE), never waited on.
    const own = fs.mkdtempSync(path.join(root, 'license-fifo-'));
    writeFiles(own, { 'skills/qa-core/SKILL.md': '# qa-core\n' });
    execFileSync('mkfifo', [path.join(own, 'skills', 'qa-core', 'LICENSE')]);
    // The project's LICENSE as a named pipe: a complete skill installs, that file is never read.
    const project = fs.mkdtempSync(path.join(root, 'project-fifo-'));
    writeFiles(project, {
      'skills/qa-core/SKILL.md': '# qa-core\n',
      'skills/qa-core/LICENSE': 'Terms\n',
    });
    execFileSync('mkfifo', [path.join(project, 'LICENSE')]);
    // A catalog pinning that complete skill, for the child to load like the server loads its own.
    const catalog = fs.mkdtempSync(path.join(root, 'catalog-'));
    const pins = { 'qa-core': [{ skill: '# qa-core\n', license: 'Terms\n' }] };
    for (const [name, text] of Object.entries(catalogFiles(pins))) {
      fs.writeFileSync(path.join(catalog, name), text);
    }
    const { done, out, err } = await runModuleInChild(`
    import { installSkill } from ${dist('skills/installer.js')};
    import { SkillCatalog } from ${dist('skills/skill-catalog.js')};
    const catalog = SkillCatalog.load(${JSON.stringify(catalog)});
    const install = (dir) => installSkill('qa-core', dir, undefined, { confirm: true, catalog }).success;
    const runs = [${JSON.stringify(dir)}, ${JSON.stringify(own)}, ${JSON.stringify(project)}];
    console.log('done', ...runs.map(install));
  `);
    assert.equal(done, true, 'an install blocked on a named pipe');
    assert.match(out, /^done false false true/u, err);
  });

  test('quick_check: a .gitignore over 1 MiB is not trusted (fail closed), up to 1 MiB it is read', () => {
    const rules = '.env\n';
    for (const [size, expected] of [
      [MiB, true],
      [MiB + 1, false],
    ] as const) {
      const dir = repo();
      writeFiles(dir, { '.env': 'S=1', '.gitignore': rules + '#'.repeat(size - rules.length) });
      assert.equal(fs.statSync(path.join(dir, '.gitignore')).size, size);
      assert.equal(auditCheckPassed(dir, ENV_CHECK), expected, `size ${size}`);
    }
  });

  test('quick_check: a huge package.json is not parsed, the audit still completes', () => {
    const dir = fs.mkdtempSync(path.join(root, 'big-pkg-'));
    fs.writeFileSync(path.join(dir, 'package.json'), `{"name":"x","pad":"${'x'.repeat(2 * MiB)}"}`);
    const report = runComplianceAudit(dir, { confirm: true });
    assert.ok(report.results.length > 0);
  });

  test('skills: a SKILL.md over 1 MiB is not served; up to 1 MiB it is', () => {
    for (const [size, served] of [
      [MiB, true],
      [MiB + 1, false],
    ] as const) {
      const dir = fs.mkdtempSync(path.join(root, 'big-skill-'));
      writeFiles(dir, {
        'skills/qa-core/SKILL.md': `# qa-core\n${'x'.repeat(size - 10)}`,
        'skills/qa-core/LICENSE': 'Terms\n',
      });
      if (served) {
        assert.equal(loadSkillFiles('qa-core', dir, catalogTrusting(dir)).skill.length, size);
      } else {
        assert.throws(() => loadSkillFiles('qa-core', dir), SkillNotInstalledError);
      }
    }
  });

  test('a folder the server may not look into: what is inside is no folder, and the audit answers', {
    skip:
      !posix || process.getuid?.() === 0 ? 'needs POSIX permissions and a non-root user' : false,
  }, () => {
    const project = fs.mkdtempSync(path.join(root, 'project-locked-'));
    fs.mkdirSync(path.join(project, 'locked', 'tests'), { recursive: true });
    fs.chmodSync(path.join(project, 'locked'), 0o000);
    try {
      assert.equal(isDirectory(path.join(project, 'locked', 'tests')), false);
      assert.equal(isDirectory(path.join(project, 'locked')), true);
      assert.equal(runComplianceAudit(project).projectPath, project);
    } finally {
      fs.chmodSync(path.join(project, 'locked'), 0o700);
    }
  });
});
