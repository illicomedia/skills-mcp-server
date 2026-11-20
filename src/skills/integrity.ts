/**
 * Which published version a skill copy is (D33, D37): the SHA3-512 of its SKILL.md and LICENSE,
 * as published, looked up in the versions the catalog pins. An installed paid copy is compared
 * without what install_skill added (its provenance mark on top, its activation lines below), so it
 * fingerprints like the download it came from.
 */

import { fingerprintOf } from '../assets/fingerprint.js';
import { publishedLicenseOf } from '../license/templates.js';
import { ProvenanceWatermark } from '../license/watermark.js';
import { SKILL_PAGE_BASE_URL } from '../links.js';
import { SkillFingerprintError } from './catalog.errors.js';
import type { SkillCopy, SkillFiles, SkillMetadata } from './catalog.types.js';

/**
 * `copy` with the published version it matches, and the catalog's newest one. Throws
 * SkillFingerprintError when its two files match no pinned version together.
 */
function verifiedCopy(meta: SkillMetadata, copy: SkillCopy): SkillFiles {
  const skill = fingerprintOf(ProvenanceWatermark.removeFrom(copy.skill));
  const license = fingerprintOf(publishedLicenseOf(copy.license));
  const [newest] = meta.versions;
  const match = meta.versions.find(
    (pinned) => pinned.skill === skill && pinned.license === license,
  );
  if (match === undefined) {
    throw new SkillFingerprintError(meta.id, copy.folder, newest.version);
  }
  return { ...copy, version: match.version, latest: newest.version };
}

/** The line that tells an older published copy from the current one, or null when it is current. */
function updateNotice(skillId: string, files: SkillFiles): string | null {
  return files.version === files.latest
    ? null
    : `> Update available: this copy of '${skillId}' is version ${files.version}; version ` +
        `${files.latest} is published at ${SKILL_PAGE_BASE_URL}/${skillId}.`;
}

export { updateNotice, verifiedCopy };
