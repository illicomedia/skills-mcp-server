import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, test } from 'node:test';
import {
  assertNonEmptyTemplate,
  requireActivationPlaceholder,
  resolveSkillLicense,
} from '../../dist/license/templates.js';
import { findSkill } from '../../dist/skills/catalog.js';

describe('license › templates-guards', () => {
  test('assertNonEmptyTemplate / requireActivationPlaceholder: reject empty or incomplete text', () => {
    assert.throws(() => assertNonEmptyTemplate('   ', 'empty.md'), /license template is empty/u);
    assert.equal(assertNonEmptyTemplate('ok', 'ok.md'), 'ok\n');
    assert.throws(
      () => requireActivationPlaceholder('no slot here'),
      /must contain \{\{ACTIVATION\}\}/u,
    );
    assert.doesNotThrow(() => requireActivationPlaceholder('before {{ACTIVATION}} after'));
  });

  test('resolveSkillLicense: an unreadable LICENSE candidate is skipped', () => {
    const meta = findSkill('qa-core');
    assert.ok(meta);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fqa-lic-unreadable-'));
    try {
      const licensePath = path.join(dir, 'skills', 'free', 'qa-core', 'LICENSE');
      fs.mkdirSync(licensePath, { recursive: true });
      const text = resolveSkillLicense(meta, {} as never, dir);
      assert.match(text, /MIT License/u);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
