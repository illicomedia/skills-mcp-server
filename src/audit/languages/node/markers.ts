import { loadStackCatalog } from '../../markers/load.js';
import { requireScripts } from '../../markers/require-fields.js';

const catalog = loadStackCatalog('node');
const scripts = requireScripts(catalog, 'languages/node/markers.json');

export const NODE_MARKERS = catalog.markers;
export const NODE_SCRIPTS = scripts;
