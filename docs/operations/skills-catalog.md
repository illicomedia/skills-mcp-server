# The skills catalog: from the skills repository to an MCP release

The skills a release of `@illicomedia/skills-mcp-server` knows are listed in
`src/skills/skills-catalog.json`. The skills repository writes that file from its published
manifests; the MCP repository checks and imports it with each release, and the server reads it
once at start. Nothing is fetched at run time (D32).

## The contract

The exporter (PHP, in the skills repository) writes two files:

| File | Content |
| --- | --- |
| `skills-catalog.json` | Valid against `schemas/skills-catalog-v1.schema.json` of this repository (`$id`: `https://www.illicomedia.com/schemas/skills-catalog-v1.schema.json`). |
| `skills-catalog.json.sha3-512` | One line, `sha3-512:<128 hex>`: the SHA3-512 of the exact bytes of `skills-catalog.json`, then a newline. |

In `skills-catalog.json`:

- `schemaVersion` is `1`, and `skills` lists every published skill once.
- Each skill gives `id`, `name`, `tier` (`free`, `pro`, `enterprise`), `category` (one of the five
  the schema lists: map the manifest's category onto them), `description`, `rulesSummary` (1 to 10
  unique lines), and `versions`.
- `versions` lists the published versions the server accepts: the current one first, then up to two
  before it, strictly newest first. Each one is `{ version, skill, license }`:
  - `version`: the SemVer of the manifest at that version (`x.y.z`);
  - `skill`: `sha3-512:<hex>` of the exact bytes of the published `SKILL.md`;
  - `license`: `sha3-512:<hex>` of the exact bytes of the published `LICENSE`.

The import checks, in order:
1. the pin (the export arrived as written);
2. the schema (unknown fields are refused);
3. unique ids;
4. versions newest first.

A test runs checks 2 to 4 on the shipped catalog, so a hand edit cannot ship either. The server
reads the catalog with a size cap and freezes it; it does not check it again.

## What the fingerprints protect

Every time a skill is read (`get_skill_rules`, `install_skill` including its preview,
`sync_workspace_skills`), its SKILL.md and LICENSE must together match one of the versions the
catalog pins (D33, D37). An installed paid copy is compared without what `install_skill` added:
its provenance mark on top and its activation lines below.
- **Current version:** the copy is served as it is.
- **Older pinned version:** the copy is served, with a one-line notice naming the current version.
- **No match** (an edited, damaged or too old file): the copy is refused, with download
  instructions.

## Importing an export (each release)

```bash
node scripts/import-skills-catalog.mjs <export-dir>      # --allow-removal to drop a skill
```

The import checks the export as listed above. Then it compares the export with the current catalog, and refuses:
- a skill whose newest version goes back;
- a version published again with other files;
- a skill the export no longer lists, unless `--allow-removal` is given.

Only then does it copy `skills-catalog.json` into `src/skills/` and list what changed: added,
upgraded, removed. Commit it with the release. The logic is in `scripts/catalog/import.mjs` and
`scripts/catalog/check.mjs`, with their tests under `tests/scripts/catalog/`.

## The schema

`schemas/skills-catalog-v1.schema.json` is the one definition, and the website serves it at its
`$id`. A change to it is a change to the contract: the exporter follows it in the same release.
The import validates against it with Ajv (a development dependency: nothing of it ships).

## Where the export comes from

In the skills repository, `php php-src/bin/export-mcp-catalog.php` writes the export to
`website/public/mcp/` (run by `pnpm -C website run catalog:sync`; a test there fails when the
committed export no longer matches the skills). The website serves it at `/mcp/skills-catalog.json`,
and the e2e scenario WEB-02 checks that it is byte for byte the catalog this package ships.

```bash
node scripts/import-skills-catalog.mjs ../skills/website/public/mcp
```
