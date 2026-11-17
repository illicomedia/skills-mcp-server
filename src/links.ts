/**
 * Website links shown to people (never fetched by the server). Each one must also be declared in
 * the capabilities test, which rejects any other URL in the built package.
 */

/** Where a user buys or manages a license. */
export const PRICING_URL = 'https://www.illicomedia.com/qa-skills/pricing';

/** Where a user goes for help with the server: the product pages. */
export const HELP_URL = 'https://www.illicomedia.com/qa-skills/';

/** A skill's page, where its files are downloaded: `${SKILL_PAGE_BASE_URL}/<skill id>`. */
export const SKILL_PAGE_BASE_URL = 'https://www.illicomedia.com/qa-skills/skills';
