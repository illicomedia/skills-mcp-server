import type { GitForge } from './context.types.js';
import { PROJECT_MARKERS } from './markers/project-markers.js';

/** Pure signals behind the stack detection: no disk access (probes are passed in). */

/** Whether a path, relative to the audited project, exists (a file or a folder). */
type PathProbe = (rel: string) => boolean;

/** Each forge and the host names of its remotes, in priority order (a config can name two). */
const FORGES: readonly (readonly [GitForge, RegExp])[] = [
  ['gitlab', /gitlab/iu],
  ['forgejo', /forgejo|gitea|codeberg/iu],
  ['bitbucket', /bitbucket/iu],
  ['azure', /dev\.azure\.com|visualstudio\.com/iu],
  ['github', /github/iu],
];

/** HTTP/HTTPS web origin signals only — bare dist/ or public/ is not a website. */
export function detectWebProject(fileExists: PathProbe, hasDir: PathProbe): boolean {
  // A website is the project itself: no website marker lists parent-folder files (the data
  // test checks it), so no parent-folder probe is needed.
  const project = { fileExists, hasDir };
  return (
    PROJECT_MARKERS.webDocumentRoots.isFoundIn(project) ||
    PROJECT_MARKERS.webFrameworkConfigs.isFoundIn(project) ||
    (PROJECT_MARKERS.webBundlerConfigs.isFoundIn(project) &&
      PROJECT_MARKERS.webStaticRoot.isFoundIn(project)) ||
    PROJECT_MARKERS.webNestedPackages.isFoundIn(project)
  );
}

/** The code forge named in the git remote configuration. */
export function detectGitForge(gitConfigContent: string): GitForge {
  return FORGES.find(([, host]) => host.test(gitConfigContent))?.[0] ?? 'unknown';
}
