import { ProjectMarker } from './project-marker.js';

/**
 * Every file and folder the audit looks for, as data: the checks name an entry and never spell
 * paths out. One format: a `ProjectMarker` lists files at the project root (`files`), files also
 * accepted in a parent folder of its repository (`parentFiles`), and folders (`dirs`).
 *
 * Normalized: paths are relative, with forward slashes; each list is sorted (UTF-16 code units)
 * and holds no duplicate. tests/audit/project-markers.test.ts checks that and pins this data's
 * SHA-256, so every change here is a deliberate commit that updates the pinned hash.
 */
export const MARKERS = {
  // Stacks (context.ts)
  rustManifest: new ProjectMarker({ files: ['Cargo.toml'] }),
  goManifest: new ProjectMarker({ files: ['go.mod'] }),
  nodeManifest: new ProjectMarker({ files: ['package.json'] }),
  composerManifest: new ProjectMarker({ files: ['composer.json'] }),
  pythonProject: new ProjectMarker({
    files: ['Pipfile', 'pyproject.toml', 'requirements.txt', 'setup.py'],
  }),
  javaProject: new ProjectMarker({
    files: ['build.gradle', 'build.gradle.kts', 'gradlew', 'mvnw', 'pom.xml'],
  }),
  cppProject: new ProjectMarker({
    files: ['CMakeLists.txt', 'compile_commands.json', 'configure.ac', 'meson.build'],
  }),
  shellTooling: new ProjectMarker({ files: ['.shellcheckrc'], dirs: ['tests/bats'] }),

  // Project traits (context.ts)
  buildRunners: new ProjectMarker({ files: ['Makefile', 'justfile', 'scripts/qa.sh'] }),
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

  // A website (stack-signals.ts): HTTP origin signals only; a bare dist/ or public/ is not one.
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

  // Governance, security and DevOps checks (domains/)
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

  // Language rules (languages/)
  cppBuildSystem: new ProjectMarker({ files: ['CMakeLists.txt'] }),
  cppTests: new ProjectMarker({ files: ['CTestTestfile.cmake'], dirs: ['test', 'tests'] }),
  cppDependencyPins: new ProjectMarker({ files: ['CPM.cmake', 'conan.lock', 'vcpkg.json'] }),
  cppConanManifest: new ProjectMarker({ files: ['conanfile.txt'] }),
  goLockfile: new ProjectMarker({ files: ['go.sum'] }),
  javaTests: new ProjectMarker({ files: ['build.gradle', 'pom.xml'], dirs: ['src/test', 'tests'] }),
  javaDependencyManifests: new ProjectMarker({
    files: ['build.gradle', 'gradle.lockfile', 'pom.xml'],
  }),
  nodeTypeCheckConfig: new ProjectMarker({ files: ['tsconfig.json'] }),
  nodeTests: new ProjectMarker({
    files: [
      'jest.config.js',
      'jest.config.ts',
      'playwright.config.ts',
      'vitest.config.js',
      'vitest.config.mjs',
      'vitest.config.ts',
    ],
    dirs: ['test', 'tests'],
  }),
  nodeLockfiles: new ProjectMarker({
    files: ['bun.lockb', 'package-lock.json', 'pnpm-lock.yaml', 'yarn.lock'],
    parentFiles: ['package-lock.json', 'pnpm-lock.yaml'],
  }),
  phpStaticAnalysis: new ProjectMarker({
    files: ['phpstan.neon', 'phpstan.neon.dist', 'psalm.xml'],
  }),
  phpTests: new ProjectMarker({
    files: ['pest.php', 'phpunit.xml', 'phpunit.xml.dist'],
    dirs: ['tests'],
  }),
  phpLockfile: new ProjectMarker({ files: ['composer.lock'] }),
  pythonQaConfig: new ProjectMarker({ files: ['pyproject.toml', 'tox.ini'] }),
  pythonTypeCheck: new ProjectMarker({ files: ['mypy.ini', 'pyproject.toml'] }),
  pythonTests: new ProjectMarker({
    files: ['pytest.ini', 'setup.cfg', 'tox.ini'],
    dirs: ['test', 'tests'],
  }),
  pythonLockfiles: new ProjectMarker({
    files: ['Pipfile.lock', 'pdm.lock', 'poetry.lock', 'requirements.lock', 'uv.lock'],
  }),
  rustLockfile: new ProjectMarker({ files: ['Cargo.lock'] }),
  shellQaRunner: new ProjectMarker({ files: ['scripts/qa.sh'] }),
  shellLint: new ProjectMarker({ files: ['.shellcheckrc'] }),
  scriptedTests: new ProjectMarker({ files: ['scripts/test.sh'], dirs: ['test', 'tests'] }),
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

/** Folders whose source files make a project of that language without its manifest. */
export const SOURCE_DIRS = {
  php: { dirs: ['.', 'api', 'public/api', 'src'], extension: '.php' },
  shell: { dirs: ['.', 'scripts'], extension: '.sh' },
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

/** package.json scripts that declare the QA gates, a type check, a test suite. */
export const NODE_SCRIPTS = {
  qa: ['qa:standard', 'qa:starter', 'test'],
  typeCheck: ['check', 'tsc', 'type-check'],
  tests: ['test', 'test:all', 'test:e2e', 'test:run', 'test:unit'],
} as const;
