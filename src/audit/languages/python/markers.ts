import { ProjectMarker } from '../../project-marker.js';

/**
 * The files that make a Python project, and those of its QA gates, type check, tests and
 * lockfiles.
 * Data in the format of ../../project-markers.ts, pinned by tests/audit/project-markers.test.ts.
 */
export const PYTHON_MARKERS = {
  project: new ProjectMarker({
    files: ['Pipfile', 'pyproject.toml', 'requirements.txt', 'setup.py'],
  }),
  qaConfig: new ProjectMarker({ files: ['pyproject.toml', 'tox.ini'] }),
  typeCheck: new ProjectMarker({ files: ['mypy.ini', 'pyproject.toml'] }),
  tests: new ProjectMarker({
    files: ['pytest.ini', 'setup.cfg', 'tox.ini'],
    dirs: ['test', 'tests'],
  }),
  lockfiles: new ProjectMarker({
    files: ['Pipfile.lock', 'pdm.lock', 'poetry.lock', 'requirements.lock', 'uv.lock'],
  }),
} as const satisfies Record<string, ProjectMarker>;
