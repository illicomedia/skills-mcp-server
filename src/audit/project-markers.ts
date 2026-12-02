/**
 * Project-wide markers: QA runners, agent files, .env files, web signals, governance, security and
 * CI files. Each stack's own markers are in `languages/<stack>/markers.ts`. Lists are sorted
 * (UTF-16), relative, with forward slashes; tests/audit/project-markers.test.ts checks it and pins
 * the data, so a rule change is always a deliberate commit.
 */

import { defineMarkers } from './project-marker.js';

export const PROJECT_MARKERS = defineMarkers({
  localQaRunners: {
    files: [
      '.git/hooks/pre-commit',
      '.git/hooks/pre-push',
      'Taskfile',
      'Taskfile.yaml',
      'Taskfile.yml',
      'justfile',
      'scripts/qa',
      'scripts/qa.sh',
    ],
    dirs: ['.githooks'],
  },
  agentArtifacts: {
    files: ['AGENTS.md'],
    parentFiles: ['AGENTS.md'],
    dirs: ['.agents', '.claude', '.cursor', '.windsurf'],
  },
  envFiles: { files: ['.env', '.env.example', '.env.local', '.env.prod'] },
  webDocumentRoots: {
    files: [
      'apps/web/index.html',
      'apps/web/public/index.html',
      'client/index.html',
      'client/public/index.html',
      'index.html',
      'public/index.html',
      'src/index.html',
      'website/index.html',
      'website/public/index.html',
    ],
    dirs: ['www'],
  },
  webFrameworkConfigs: {
    files: [
      'angular.json',
      'astro.config.js',
      'astro.config.mjs',
      'astro.config.ts',
      'gatsby-config.js',
      'gatsby-config.mjs',
      'gatsby-config.ts',
      'next.config.js',
      'next.config.mjs',
      'next.config.mts',
      'next.config.ts',
      'nuxt.config.js',
      'nuxt.config.mjs',
      'nuxt.config.ts',
      'remix.config.js',
      'remix.config.ts',
      'svelte.config.js',
      'svelte.config.ts',
    ],
  },
  webBundlerConfigs: {
    files: [
      'vite.config.js',
      'vite.config.mjs',
      'vite.config.ts',
      'webpack.config.js',
      'webpack.config.ts',
    ],
  },
  webStaticRoot: { files: ['index.html'], dirs: ['public'] },
  webNestedPackages: { dirs: ['apps/web/public', 'client/public', 'website/public'] },
  agentsMd: { files: ['AGENTS.md'], parentFiles: ['AGENTS.md'] },
  licenseFiles: {
    files: [
      'COPYING',
      'COPYING.md',
      'COPYING.txt',
      'LICENCE',
      'LICENCE.md',
      'LICENSE',
      'LICENSE.md',
      'LICENSE.txt',
    ],
    parentFiles: ['COPYING', 'LICENSE', 'LICENSE.md'],
  },
  securityTxt: {
    files: [
      '.well-known/security.txt',
      'apps/web/public/.well-known/security.txt',
      'client/public/.well-known/security.txt',
      'dist/.well-known/security.txt',
      'public/.well-known/security.txt',
      'website/dist/.well-known/security.txt',
      'website/public/.well-known/security.txt',
    ],
  },
  securityMd: { files: ['.github/SECURITY.md', 'SECURITY.md'] },
  ciConfig: {
    files: [
      '.circleci/config.yml',
      '.cirrus.yml',
      '.drone.yml',
      '.gitlab-ci.yml',
      '.travis.yml',
      '.woodpecker.yml',
      'Jenkinsfile',
      'azure-pipelines.yml',
      'bitbucket-pipelines.yml',
    ],
    parentFiles: [
      '.circleci/config.yml',
      '.gitlab-ci.yml',
      '.woodpecker.yml',
      'Jenkinsfile',
      'azure-pipelines.yml',
      'bitbucket-pipelines.yml',
    ],
  },
});

/** Folders that hold CI workflow files, at the project or a parent, and their extensions. */
export const CI_WORKFLOWS = Object.freeze({
  dirs: Object.freeze([
    '.forgejo/workflows',
    '.gitea/workflows',
    '.github/workflows',
    '.gitlab/ci',
    '.woodpecker',
  ]),
  extensions: Object.freeze(['.yaml', '.yml']),
});

/** Private key and certificate files, and the samples a .gitignore must ignore. */
export const KEY_FILES = Object.freeze({
  extensions: Object.freeze(['.key', '.p12', '.pem', '.pfx', '.pkcs12']),
  sshKeyNames: Object.freeze(['id_dsa', 'id_ecdsa', 'id_ed25519', 'id_rsa']),
  gitignoreSamples: Object.freeze([
    'certificate.p12',
    'certificate.pfx',
    'certificate.pkcs12',
    'id_dsa',
    'id_ecdsa',
    'id_ed25519',
    'id_rsa',
    'server.key',
    'server.pem',
  ]),
});
