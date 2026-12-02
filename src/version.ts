import { fileURLToPath } from 'node:url';
import { readText } from './security/path-guard.js';

/** The package.json shipped next to dist/: the single source of the name and the version. */
const MANIFEST = JSON.parse(
  readText(fileURLToPath(new URL('../package.json', import.meta.url))),
) as { name: string; version: string };

/** The npm name of this package. */
export const PACKAGE_NAME: string = MANIFEST.name;

/** Version of this package. */
export const SERVER_VERSION: string = MANIFEST.version;
