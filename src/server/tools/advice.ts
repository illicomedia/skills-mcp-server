/** The update advice get_version and verify_license add to their answer (freshness.ts). */

import type { LicenseValidationResult } from '../../license/license.types.js';
import { RELEASE_DATE } from '../../license/trust.js';
import { SERVER_VERSION } from '../../version.js';
import { updateAdvice } from '../freshness.js';

/**
 * `{ updateAdvice }` when this build should be updated, by the hints the license carries (a seat
 * file signed by the website) or by its age now; nothing otherwise.
 */
export function adviceOf(license: LicenseValidationResult): { updateAdvice?: string } {
  const advice = updateAdvice(SERVER_VERSION, RELEASE_DATE, Date.now(), {
    ...(license.serverLatest === undefined ? {} : { serverLatest: license.serverLatest }),
    ...(license.serverMinimum === undefined ? {} : { serverMinimum: license.serverMinimum }),
  });
  return advice === undefined ? {} : { updateAdvice: advice };
}
