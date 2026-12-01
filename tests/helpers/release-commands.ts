import path from 'node:path';
import type { World } from './release-world.ts';

/** The options `ctx.sh` passes on. */
interface ShOptions {
  cwd?: string;
  withStderr?: boolean;
}

/** Where the fake commands write (what packing produces), shared with the release context. */
export interface FakeDisk {
  files: Map<string, string>;
  /** Folder listings: what `pnpm pack` / `npm pack` wrote, or what a test put there. */
  dirs: Map<string, string[]>;
}

/**
 * The command line of the fake release world: git, npm, pnpm, gh and mcp-publisher answer from
 * `world`, and packing writes a tarball listing into `disk`. Returns what `ctx.sh` runs.
 */
export function fakeCommands(
  world: World,
  disk: FakeDisk,
  pkg: { name: string; dir: string },
): (command: string, args: string[], options: ShOptions) => string {
  let polls = 0;
  const packInto = (dir: string, packageJsonDir: string): string => {
    const raw = disk.files.get(path.join(packageJsonDir, 'package.json')) as string;
    const version = (JSON.parse(raw) as { version?: string }).version ?? '1.4.0';
    disk.dirs.set(dir, [
      ...(disk.dirs.get(dir) ?? []),
      `illicomedia-skills-mcp-server-${version}.tgz`,
    ]);
    return '';
  };

  const git = (args: string[]): string => {
    const line = args.join(' ');
    if (line === 'rev-parse --abbrev-ref HEAD') {
      return world.branch;
    }
    if (line === 'status --porcelain') {
      return world.status;
    }
    if (line === 'rev-parse HEAD') {
      return world.head;
    }
    if (line === 'rev-parse origin/main') {
      return world.originHead;
    }
    if (args[0] === 'tag' && args[1] === '--list') {
      return world.tags.includes(args[2]) ? args[2] : '';
    }
    return '';
  };

  const npmView = (args: string[]): string => {
    if (args.includes('dist-tags')) {
      if (world.registryBroken) {
        throw new Error('npm view failed: ETIMEDOUT');
      }
      if (world.registryMissing) {
        throw new Error('npm view failed: E404 Not Found');
      }
      polls += 1;
      const versions =
        polls > world.publishAfterPolls ? world.versions : world.versions.slice(0, -1);
      return JSON.stringify([{ versions, 'dist-tags': world.distTags }]);
    }
    if (args[2] === 'mcpName') {
      return world.npmMcpName;
    }
    return world.deprecated[args[1].split('@').at(-1) as string] ?? '';
  };

  const npmWhoami = (): string => {
    if (!world.loggedIn) {
      throw new Error('ENEEDAUTH');
    }
    return 'illicomedia';
  };

  const npmInstall = (): string => {
    if (world.installFailures > 0) {
      world.installFailures -= 1;
      throw new Error('ETARGET No matching version');
    }
    return '';
  };

  let stagePolls = 0;
  const npmStage = (args: string[]): string => {
    const { stage } = world;
    if (args[1] === 'approve') {
      if (world.approvedPublic && stage) {
        world.versions.push(stage.version);
      }
      return '';
    }
    stagePolls += 1;
    if (!stage || stagePolls <= stage.afterPolls) {
      return `No staged versions of package name "${pkg.name}".`;
    }
    return `id: ${stage.id}\npackage name: ${pkg.name}\nversion: ${stage.version}\nstatus: staged\ntag: next\nshasum: ${stage.shasum}`;
  };

  const npmHandlers: Record<string, (args: string[]) => string> = {
    stage: npmStage,
    view: npmView,
    whoami: npmWhoami,
    install: npmInstall,
    '--version': () => world.npmVersion,
  };
  const npm = (args: string[]): string => npmHandlers[args[0]]?.(args) ?? '';

  /** `pnpm update --latest --lockfile-only` in `cwd`, as the world's dependencies say. */
  const pnpmUpdate = (cwd: string): string => {
    const at = (file: string) => path.join(cwd, file);
    switch (world.dependencies) {
      case 'offline':
        throw new Error(
          'pnpm update failed (exit 1)\nERR_PNPM_META_FETCH_FAIL getaddrinfo ENOTFOUND registry.npmjs.org',
        );
      case 'timeout':
        throw new Error('pnpm update --latest --lockfile-only did not finish within 120 s');
      case 'direct':
        disk.files.set(at('package.json'), JSON.stringify({ devDependencies: { knip: '6.49.0' } }));
        disk.files.set(at('pnpm-lock.yaml'), "lockfileVersion: '9.0'\n# knip 6.49.0\n");
        return '';
      case 'indirect':
        disk.files.set(at('pnpm-lock.yaml'), "lockfileVersion: '9.0'\n# picomatch 4.0.8\n");
        return '';
      default:
        return '';
    }
  };

  const pnpm = (args: string[], options: ShOptions): string => {
    if (args[0] === 'update') {
      return pnpmUpdate(options.cwd as string);
    }
    if (args[0] === 'run' && args[1] === world.failScript) {
      throw new Error(`${args[1]} failed`);
    }
    if (args[0] === 'pack') {
      return packInto(args[2], pkg.dir);
    }
    return '';
  };

  const gh = (args: string[]): string => {
    if (args[1] === 'view' && !world.ghReleaseExists) {
      throw new Error('release not found');
    }
    return '';
  };

  const publisher = (args: string[], options: ShOptions): string => {
    if (world.publisher === null) {
      throw new Error('mcp-publisher: command not found');
    }
    return args[0] === '--version' && options.withStderr ? world.publisher : '';
  };

  return (command, args, options) => {
    if (command === 'git') {
      return git(args);
    }
    if (command === 'npm' && args[0] === 'pack') {
      return packInto(args[2], options.cwd as string);
    }
    if (command === 'npm') {
      return npm(args);
    }
    if (command === 'gh') {
      return gh(args);
    }
    if (command === 'mcp-publisher') {
      return publisher(args, options);
    }
    return pnpm(args, options);
  };
}
