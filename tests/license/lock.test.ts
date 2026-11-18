import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import test, { describe } from 'node:test';
import { licenseLockProblem } from '../../dist/license/lock.js';
import { distFile } from '../helpers/paths.ts';

describe('license › lock', () => {
  test('License lock: needs a non-empty LICENSE in the working or the package directory', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fredo-qa-no-lic-'));
    const cwd = path.join(tmp, 'project');
    const pkg = path.join(tmp, 'package');
    fs.mkdirSync(cwd);
    fs.mkdirSync(pkg);
    try {
      assert.match(
        String(licenseLockProblem(cwd, pkg)),
        /License Pre-Flight Security Lock failed/u,
      );
      fs.writeFileSync(path.join(cwd, 'LICENSE'), '');
      assert.match(String(licenseLockProblem(cwd, pkg)), /missing or empty LICENSE/u);
      fs.writeFileSync(path.join(pkg, 'LICENSE'), 'MIT License');
      assert.strictEqual(licenseLockProblem(cwd, pkg), null);
      fs.rmSync(path.join(pkg, 'LICENSE'));
      fs.writeFileSync(path.join(cwd, 'LICENSE'), 'MIT License');
      assert.strictEqual(licenseLockProblem(cwd, pkg), null);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  test('CLI: Pre-flight lock and clean exit on stdin close', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fredo-qa-cli-test-'));
    try {
      const cliPath = distFile('index.js');
      const child = spawn(process.execPath, [cliPath], {
        cwd: tmp,
        env: { ...process.env, NODE_ENV: 'test' },
      });

      // Close stdin immediately so the server terminates gracefully if started
      child.stdin.end();

      const exitCode = await new Promise((resolve) => {
        child.on('close', resolve);
      });

      // The package directory holds LICENSE, so the lock passes and the server exits cleanly.
      assert.equal(exitCode, 0);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
