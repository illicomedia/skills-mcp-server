import { loadStackCatalog } from '../../markers/load.js';
import { requireSources } from '../../markers/require-fields.js';

const catalog = loadStackCatalog('shell');
const sources = requireSources(catalog, 'languages/shell/markers.json');

export const SHELL_MARKERS = catalog.markers;
export const SHELL_SOURCES = sources;
