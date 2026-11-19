import { loadStackCatalog } from '../../markers/load.js';
import { requireSources } from '../../markers/require-fields.js';

const catalog = loadStackCatalog('php');
const sources = requireSources(catalog, 'languages/php/markers.json');

export const PHP_MARKERS = catalog.markers;
export const PHP_SOURCES = sources;
