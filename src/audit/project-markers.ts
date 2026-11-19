import { ProjectMarker } from './project-marker.js';

/**
 * The project-wide files and folders the audit looks for, as data: QA runners, agent files, .env
 * files, web signals, and the governance, security and CI files. Each stack's own markers live in
 * its folder (languages/<stack>/markers.ts), in the same format; the checks name a marker and
 * never spell a path out.
 *
 * One format: a `ProjectMarker` lists files at the project root (`files`), files also accepted in
 * a parent folder of its repository (`parentFiles`), and folders (`dirs`). Normalized: paths are
 * relative, with forward slashes; each list is sorted (UTF-16 code units) and holds no duplicate.
 * tests/audit/project-markers.test.ts checks every markers module and pins their SHA3-512, so
 * every change to this data is a deliberate commit that updates the pinned hash.
 */
export const PROJECT_MARKERS = {
  // Project traits
  localQaRunners: new ProjectMarker({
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
  }),
  agentArtifacts: new ProjectMarker({
    files: ['AGENTS.md'],
    parentFiles: ['AGENTS.md'],
    dirs: ['.agents', '.claude', '.cursor', '.windsurf'],
  }),
  envFiles: new ProjectMarker({ files: ['.env', '.env.example', '.env.local', '.env.prod'] }),

  // A website: HTTP origin signals only; a bare dist/ or public/ is not one.
  webDocumentRoots: new ProjectMarker({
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
  }),
  webFrameworkConfigs: new ProjectMarker({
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
  }),
  webBundlerConfigs: new ProjectMarker({
    files: [
      'vite.config.js',
      'vite.config.mjs',
      'vite.config.ts',
      'webpack.config.js',
      'webpack.config.ts',
    ],
  }),
  webStaticRoot: new ProjectMarker({ files: ['index.html'], dirs: ['public'] }),
  webNestedPackages: new ProjectMarker({
    dirs: ['apps/web/public', 'client/public', 'website/public'],
  }),

  // Governance, security and CI
  agentsMd: new ProjectMarker({ files: ['AGENTS.md'], parentFiles: ['AGENTS.md'] }),
  licenseFiles: new ProjectMarker({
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
  }),
  securityTxt: new ProjectMarker({
    files: [
      '.well-known/security.txt',
      'apps/web/public/.well-known/security.txt',
      'client/public/.well-known/security.txt',
      'dist/.well-known/security.txt',
      'public/.well-known/security.txt',
      'website/dist/.well-known/security.txt',
      'website/public/.well-known/security.txt',
    ],
  }),
  securityMd: new ProjectMarker({ files: ['.github/SECURITY.md', 'SECURITY.md'] }),
  ciConfig: new ProjectMarker({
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
  }),
} as const satisfies Record<string, ProjectMarker>;

/** CI workflow folders, searched up to the repository root, and the files that make a workflow. */
export const CI_WORKFLOWS = {
  dirs: [
    '.forgejo/workflows',
    '.gitea/workflows',
    '.github/workflows',
    '.gitlab/ci',
    '.woodpecker',
  ],
  extensions: ['.yaml', '.yml'],
} as const;

/** Private keys and certificates: their extensions, SSH key names, and the samples a .gitignore must ignore. */
export const KEY_FILES = {
  extensions: ['.key', '.p12', '.pem', '.pfx', '.pkcs12'],
  sshKeyNames: ['id_dsa', 'id_ecdsa', 'id_ed25519', 'id_rsa'],
  gitignoreSamples: [
    'certificate.p12',
    'certificate.pfx',
    'certificate.pkcs12',
    'id_dsa',
    'id_ecdsa',
    'id_ed25519',
    'id_rsa',
    'server.key',
    'server.pem',
  ],
} as const;
