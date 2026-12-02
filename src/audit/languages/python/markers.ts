import { defineMarkers } from '../../project-marker.js';

export const PYTHON_MARKERS = defineMarkers({
  project: { files: ['Pipfile', 'pyproject.toml', 'requirements.txt', 'setup.py'] },
  qaConfig: { files: ['.flake8', '.ruff.toml', 'noxfile.py', 'ruff.toml', 'tox.ini'] },
  typeCheck: { files: ['.mypy.ini', 'mypy.ini', 'pyrightconfig.json'] },
  tests: { files: ['conftest.py', 'pytest.ini', 'setup.cfg', 'tox.ini'], dirs: ['test', 'tests'] },
  lockfiles: {
    files: ['Pipfile.lock', 'pdm.lock', 'poetry.lock', 'requirements.lock', 'uv.lock'],
  },
});
