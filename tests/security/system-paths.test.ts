import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, test } from 'node:test';
import {
  credentialStoreHit,
  isBlockedSystemPath,
  isSensitiveUserPath,
} from '../../dist/security/system-paths.js';

describe('security › system-paths', () => {
  test('credentialStoreHit: empty inputs are ignored', () => {
    assert.equal(credentialStoreHit('', '/home/u'), null);
    assert.equal(credentialStoreHit('/home/u/.ssh', ''), null);
    assert.equal(isSensitiveUserPath('', '/home/u'), false);
  });

  test('credentialStoreHit: a home at / still guards its stores (daemon users, containers)', () => {
    assert.equal(credentialStoreHit('/.ssh', '/'), path.join('/', '.ssh'));
    assert.equal(credentialStoreHit('/.aws/credentials', '/'), path.join('/', '.aws'));
    assert.equal(credentialStoreHit('/.config/gh', '/'), path.join('/', '.config', 'gh'));
    assert.equal(isSensitiveUserPath('/.docker', '/'), true);
    // Contrast: a project folder under that home is not a store.
    assert.equal(credentialStoreHit('/srv/project', '/'), null);
    assert.equal(credentialStoreHit('/.sshd-config', '/'), null);
  });

  test('credentialStoreHit: hits a store under home and reports the store path', () => {
    const home = '/home/alice';
    assert.equal(credentialStoreHit(`${home}/.ssh`, home), path.join(home, '.ssh'));
    assert.equal(
      credentialStoreHit(`${home}/.config/gh/hosts.yml`, home),
      path.join(home, '.config', 'gh'),
    );
    assert.equal(isSensitiveUserPath(`${home}/.aws/credentials`, home), true);
    assert.equal(isSensitiveUserPath(`${home}/projects`, home), false);
  });

  test('isBlockedSystemPath: empty string is not blocked', () => {
    assert.equal(isBlockedSystemPath(''), false);
  });
});
