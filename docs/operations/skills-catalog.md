# The skills catalog: from the skills repository to an MCP release

The skills a release of `@illicomedia/skills-mcp-server` knows are listed in
`src/skills/skills-catalog.json`. The skills repository writes that file from its published
manifests; the MCP repository imports it with each release, and the server verifies it every time
it starts. Nothing is fetched at run time (D32).

## The contract

The exporter (PHP, in the skills repository) writes two files:

| File | Content |
| --- | --- |
| `skills-catalog.json` | Valid against `src/skills/skills-catalog.schema.json` of this repository (`$id`: `https://www.illicomedia.com/schemas/skills-catalog-v1.schema.json`). |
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

The server checks, in order:
1. the pin;
2. the schema (unknown fields are refused);
3. unique ids;
4. versions newest first.

Any failure stops the server: the catalog is used whole or not at all.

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
pnpm run build
node scripts/import-skills-catalog.mjs <export-dir>      # --allow-removal to drop a skill
```

The import checks the export exactly as the server will at start (with the built `SkillCatalog`).
Then it compares the export with the current catalog, and refuses:
- a skill whose newest version goes back;
- a version published again with other files;
- a skill the export no longer lists, unless `--allow-removal` is given.

Only then does it copy `skills-catalog.json` and its pin into `src/skills/` and list what changed:
added, upgraded, removed. Commit both files with the release. The logic and its tests are in
`scripts/catalog/import.mjs`.

## The schema

`src/skills/skills-catalog.schema.json` is the one definition. It ships in the package, and the
website serves it at its `$id`. A change to it is a change to the contract: the exporter follows it
in the same release.

Only these JSON Schema keywords are supported, and any other one stops the server:
- `type`, `properties`, `required`, `additionalProperties: false`, `items`;
- `enum`, `const`, `pattern`;
- `minLength`/`maxLength`, `minItems`/`maxItems`, `uniqueItems`, `minimum`/`maximum`;
- local `$ref`/`$defs`;
- annotations.

The validator is in `src/assets/json-schema.ts`.

## Status

The first catalog was generated once, on 2026-11-20:
- the metadata comes from the former `catalog-data.ts`;
- the current version of each skill and its fingerprints come from the skills repository's `skills/` tree at `b47277a`.

It is interim data until the exporter writes the catalog from a tagged release of the skills repository.
