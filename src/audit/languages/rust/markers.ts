import { defineMarkers } from '../../project-marker.js';

export const RUST_MARKERS = defineMarkers({
  manifest: { files: ['Cargo.toml'] },
  qaConfig: {
    files: ['.clippy.toml', '.rustfmt.toml', 'clippy.toml', 'deny.toml', 'rustfmt.toml'],
  },
  tests: { dirs: ['tests'] },
  lockfile: { files: ['Cargo.lock'] },
});
