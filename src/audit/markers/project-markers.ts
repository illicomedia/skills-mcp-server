import { loadMarkersCatalog } from './load.js';
import { requireProjectCatalog } from './require-fields.js';

/** Project-wide catalogs from markers/project-markers.json (pinned by integrity.json). */
const catalog = loadMarkersCatalog('markers/project-markers.json');
const { ciWorkflows, keyFiles } = requireProjectCatalog(catalog);

export const PROJECT_MARKERS = catalog.markers;
export const CI_WORKFLOWS = ciWorkflows;
export const KEY_FILES = keyFiles;
