import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { describe } from 'node:test';
import { detectProjectSkills } from '../../dist/skills/stack-detection.js';
import { suiteProjects } from '../helpers/audit-fixture.ts';
import { REPO_ROOT } from '../helpers/paths.ts';

/** The five skills a website project needs. */
const WEB_SKILLS = [
  'qa-accessibility',
  'qa-cnil',
  'qa-gdpr-rgpd',
  'qa-performance',
  'qa-seo-website',
] as const;

describe('skills › stack-detection', () => {
  const { project } = suiteProjects('fqa-stacks-');

  test('detectProjectSkills: Python, Rust, Go, Java, C/C++, PHP, DevOps and Shell', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fredo-qa-detect-'));
    try {
      fs.writeFileSync(path.join(tmp, 'pyproject.toml'), '');
      fs.writeFileSync(path.join(tmp, 'Cargo.toml'), '');
      fs.writeFileSync(path.join(tmp, 'go.mod'), '');
      fs.writeFileSync(path.join(tmp, 'pom.xml'), '');
      fs.writeFileSync(path.join(tmp, 'CMakeLists.txt'), '');
      fs.writeFileSync(path.join(tmp, 'composer.json'), '');
      fs.writeFileSync(path.join(tmp, 'script.sh'), '#!/bin/bash');
      fs.mkdirSync(path.join(tmp, '.github', 'workflows'), { recursive: true });
      fs.writeFileSync(
        path.join(tmp, 'package.json'),
        '{"dependencies": {"@modelcontextprotocol/sdk": "1.0"}}',
      );

      const detected = detectProjectSkills(tmp);
      assert.ok(detected.includes('qa-python'));
      assert.ok(detected.includes('qa-rust'));
      assert.ok(detected.includes('qa-go'));
      assert.ok(detected.includes('qa-java'));
      assert.ok(detected.includes('qa-c-cpp'));
      assert.ok(detected.includes('qa-php'));
      assert.ok(detected.includes('qa-bash'));
      assert.ok(detected.includes('qa-devops'));
      assert.ok(detected.includes('qa-security'));
      assert.ok(detected.includes('qa-mcp'));
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  test('detectProjectSkills: a package.json folder and a file path are read safely', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fredo-qa-err-installer-'));
    try {
      // create package.json as a directory so fs.readFileSync throws EISDIR inside fileContains
      fs.mkdirSync(path.join(tmp, 'package.json'));
      const detected = detectProjectSkills(tmp);
      assert.ok(detected.includes('qa-javascript-typescript'));

      // readdirSync throwing on a non-directory file
      const dummyFile = path.join(tmp, 'some-file.txt');
      fs.writeFileSync(dummyFile, 'hello');
      const detectedFromFile = detectProjectSkills(dummyFile);
      assert.ok(detectedFromFile.includes('qa-core'));
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  test('detectProjectSkills: well-known and DNS projects', () => {
    assert.ok(detectProjectSkills(project('.well-known/')).includes('qa-well-known'));
    for (const marker of ['dns/', 'infra/dns/', 'named.conf']) {
      assert.ok(detectProjectSkills(project(marker)).includes('qa-emails-dns'), marker);
    }
  });

  test('detectProjectSkills: web project via audit website markers', () => {
    const web = project('next.config.js');
    fs.writeFileSync(path.join(web, 'next.config.js'), 'export default {};');
    const detected = detectProjectSkills(web);
    assert.ok(detected.includes('qa-seo-website'));
    assert.ok(detected.includes('qa-accessibility'));
    assert.ok(detected.includes('qa-performance'));
    assert.ok(detected.includes('qa-gdpr-rgpd'));
    assert.ok(detected.includes('qa-cnil'));
  });

  test('detectProjectSkills: PHP sources without composer.json', () => {
    const phpOnly = project('api/');
    fs.mkdirSync(path.join(phpOnly, 'api'), { recursive: true });
    fs.writeFileSync(path.join(phpOnly, 'api', 'index.php'), '<?php');
    assert.ok(detectProjectSkills(phpOnly).includes('qa-php'));
  });

  test('detectProjectSkills: every 3.2.1 trigger still selects its skills, and so do the new ones', () => {
    const cases: [string, readonly string[]][] = [
      // 3.2.1 triggers, lost by the stack-routing refactor and restored.
      ['tsconfig.json', ['qa-javascript-typescript']],
      ['website/', WEB_SKILLS],
      ['src/pages/', WEB_SKILLS],
      ['src/app/', WEB_SKILLS],
      ['public/', WEB_SKILLS],
      ['website/public/api/index.php', ['qa-php']],
      ['tests/php/ExampleTest.php', ['qa-php']],
      // Triggers the audit markers added.
      ['gradlew', ['qa-java']],
      ['mvnw', ['qa-java']],
      ['meson.build', ['qa-c-cpp']],
      ['configure.ac', ['qa-c-cpp']],
      ['index.html', WEB_SKILLS],
      ['www/', WEB_SKILLS],
    ];
    for (const [name, skills] of cases) {
      const detected = detectProjectSkills(project(name));
      for (const skill of skills) {
        assert.ok(detected.includes(skill), `${name} selects ${skill}`);
      }
    }
  });

  test('detectProjectSkills: a lone Makefile is no C/C++ project, a PHP folder without PHP no PHP one', () => {
    assert.equal(detectProjectSkills(project('Makefile')).includes('qa-c-cpp'), false);
    for (const name of ['website/public/api/openapi.json', 'tests/php/']) {
      assert.equal(detectProjectSkills(project(name)).includes('qa-php'), false, name);
    }
  });

  test('detectProjectSkills: MCP via mcpName, server.json, and SDK deps — not a bare substring', () => {
    const byName = project('package.json');
    fs.writeFileSync(
      path.join(byName, 'package.json'),
      JSON.stringify({ name: 'demo', mcpName: 'io.github.demo/server' }),
    );
    assert.ok(
      detectProjectSkills(byName).includes('qa-mcp'),
      'mcpName is the registry ownership marker',
    );

    const byListing = project('server.json');
    fs.writeFileSync(path.join(byListing, 'server.json'), '{"name":"io.github.demo/server"}');
    assert.ok(
      detectProjectSkills(byListing).includes('qa-mcp'),
      'server.json is the registry listing',
    );

    const bySdk = project('package.json');
    fs.writeFileSync(
      path.join(bySdk, 'package.json'),
      JSON.stringify({ dependencies: { '@modelcontextprotocol/sdk': '1.0.0' } }),
    );
    assert.ok(
      detectProjectSkills(bySdk).includes('qa-mcp'),
      'official SDK dependency still counts',
    );

    const proseOnly = project('package.json');
    fs.writeFileSync(
      path.join(proseOnly, 'package.json'),
      JSON.stringify({
        name: 'docs-site',
        description: 'Notes about modelcontextprotocol and MCP clients',
      }),
    );
    assert.ok(
      !detectProjectSkills(proseOnly).includes('qa-mcp'),
      'description text alone must not select qa-mcp',
    );

    assert.ok(
      detectProjectSkills(REPO_ROOT).includes('qa-mcp'),
      'this repository ships mcpName and server.json',
    );
  });
});
