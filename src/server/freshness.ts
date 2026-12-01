/**
 * Update notices (roadmap R3 and R4). The server makes no network call (D17, D32), so it cannot
 * know that a newer version exists. It says so from two sources: release hints the website signed
 * into a seat file (it knows the releases), and the build's own age (past 90 days, a newer version
 * is probably out). Each notice gives the exact command; a launcher with a major range (npx @^N)
 * then updates on its next start. Pure functions: the clock and the hints are passed in.
 */

const PACKAGE = '@illicomedia/skills-mcp-server';

const PREFIX = '[fredo-qa-mcp-server]';

const DAY_MS = 86_400_000;

/** How old a build may be before it advises an update. */
const STALE_AFTER_DAYS = 90;

/** Characters of "YYYY-MM-DD". */
const DAY_LENGTH = 10;

/** Update hints signed into a seat file by the website (strict x.y.z versions, format.ts). */
interface UpdateHints {
  readonly serverLatest?: string;
  readonly serverMinimum?: string;
}

/** The release day of a build (YYYY-MM-DD). */
function releasedOn(releaseDate: string): string {
  return releaseDate.slice(0, DAY_LENGTH);
}

/**
 * Whether release version `hint` (x.y.z) is newer than this build's `version`, which may be a
 * pre-release (4.0.0-rc.1): a pre-release is older than its own final version, so a release
 * candidate is told to update once the release is out.
 */
function isNewer(hint: string, version: string): boolean {
  const [core, preRelease] = version.split('-', 2) as [string, string?];
  const [theirs, ours] = [hint, core].map((text) => text.split('.').map(Number)) as [
    number[],
    number[],
  ];
  for (const [index, part] of theirs.entries()) {
    if (part !== ours[index]) {
      return part > (ours[index] as number);
    }
  }
  return preRelease !== undefined;
}

/** The exact update commands, with the range of the version to reach (^4 never reaches 5.0.0). */
function commands(target: string): string {
  const [major] = target.split('.');
  return `with npx, start it through "npx -y ${PACKAGE}@^${major}" (the newest ${major}.x on each start); with a global install, run "npm install -g ${PACKAGE}@^${major}".`;
}

/**
 * The advice to update, or undefined. In order: below the signed minimum (a security notice),
 * a signed newer version, then a build more than 90 days old. One line, without the words log
 * readers flag (error, warning, fatal).
 */
function updateAdvice(
  version: string,
  releaseDate: string,
  now: number,
  hints: UpdateHints = {},
): string | undefined {
  const { serverMinimum, serverLatest } = hints;
  if (serverMinimum !== undefined && isNewer(serverMinimum, version)) {
    return `This build ${version} is below the minimum supported version ${serverMinimum} and may have known security problems. Please update now: ${commands(serverMinimum)}`;
  }
  if (serverLatest !== undefined && isNewer(serverLatest, version)) {
    return `Update available: ${serverLatest} (this build is ${version}). Please update now: ${commands(serverLatest)}`;
  }
  if (now - Date.parse(releaseDate) <= STALE_AFTER_DAYS * DAY_MS) {
    return undefined;
  }
  return `This build ${version} was released on ${releasedOn(releaseDate)}, more than ${STALE_AFTER_DAYS} days ago: a newer version is probably available. Please update now: ${commands(version)}`;
}

/** What the server writes on stderr when it starts: who it is, and the advice when it is old. */
function startupLines(pid: number, version: string, releaseDate: string, now: number): string[] {
  const advice = updateAdvice(version, releaseDate, now);
  return [
    `${PREFIX} Starting Model Context Protocol server on stdio (PID: ${pid}, version ${version}, released ${releasedOn(releaseDate)})...`,
    ...(advice === undefined ? [] : [`${PREFIX} ${advice}`]),
  ];
}

export { releasedOn, startupLines, updateAdvice };
