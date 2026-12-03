# TEMPORARY: backward compatibility with MCP 3.2.1, the last 3.x release.
# When 3.2.1 is deprecated, delete this file, tests/e2e/website-bc-3.2.1.test.ts and the BC3 row of
# README.md; the website may then drop what only 3.2.1 needs (the links below, the "pro" tier and
# the license v1 format it verifies).

Feature: The latest website still serves MCP 3.2.1 users (local run only)
  As a 3.2.1 user who has not upgraded, I want every link the server gives me, every skill I
  download and the license I bought to keep working with the latest website.
  3.2.1 makes no network call: it only shows links and reads the files the website delivers. So the
  suite installs the published 3.2.1 from npm, talks to it over stdio, and makes the website
  requests itself (GET only).
  Runs when FQA_BC_321_SITE names the website's origin (the production site, or a local build of
  the website's main served by its preview); skipped, with that reason, anywhere else.

  Scenario: BC3-01 The published 3.2.1 starts and offers its nine tools
    Given the package "@illicomedia/skills-mcp-server@3.2.1" installed from npm into an empty folder
    When the client initializes
    Then the server names version "3.2.1" and lists its nine tools

  Scenario: BC3-02 Every link 3.2.1 gives out answers with a page
    Given the links of 3.2.1: help, pricing, and the skill page of every skill in its catalog
    When the suite requests each link on the website
    Then each answers 200 with an HTML page

  Scenario: BC3-03 The license schema 3.2.1 names is the one it ships
    When the suite requests the license schema URL 3.2.1 gives
    Then the JSON answer equals schemas/qa-license-v1.schema.json at the v3.2.1 tag (the package
      ships only its URL)

  Scenario: BC3-04 The website lists every skill 3.2.1 knows, with the tier 3.2.1 gives it
    When the suite requests "/api/v1/skills?locale=en"
    Then it lists every skill id of the 3.2.1 catalog, each with the same tier
    And "list_skills" names every one of them

  Scenario: BC3-05 Every free skill downloaded from the website serves its rules in 3.2.1
    Given an empty project
    When the suite downloads "/api/v1/skills/<id>/download" for every free skill of the 3.2.1 catalog
    And unpacks each into .agents/skills/, as 3.2.1 tells its users
    Then "get_skill_rules" for each returns the downloaded SKILL.md
    And "install_skill" for each, confirmed, succeeds

  Scenario: BC3-06 The free bundle downloads without an account
    When the suite requests "/api/v1/downloads/skills/free-foundation-skills.zip"
    Then the website answers a zip archive

  Scenario: BC3-07 A paid skill does not download without an account
    When the suite requests "/api/v1/skills/qa-security/download" without signing in
    Then the website refuses it, with no archive

  Scenario: BC3-08 The other tools answer on that project
    When the client calls "get_version", "verify_license", "sync_workspace_skills" (confirmed),
      "prune_skills" (preview) and "quick_check" (confirmed)
    Then none of them answers an error

  Scenario: BC3-09 A license the website issued verifies in 3.2.1, and a tampered copy does not
    Given the license file the website issued, named by FQA_BC_321_LICENSE (skipped without it)
    When the client calls "verify_license" with that file
    Then the answer is "ACTIVE" with the license's tier
    And the same file with one field changed reads as the free tier
