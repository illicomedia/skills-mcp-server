import { ProjectMarker } from '../../project-marker.js';

/**
 * The files that make a Rust project, and its lockfile.
 * Data in the format of ../../project-markers.ts, pinned by tests/audit/project-markers.test.ts.
 */
export const RUST_MARKERS = {
  manifest: new ProjectMarker({ files: ['Cargo.toml'] }),
  lockfile: new ProjectMarker({ files: ['Cargo.lock'] }),
} as const satisfies Record<string, ProjectMarker>;
