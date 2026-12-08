Feature: The live website answers what the server sends people to (D39, local run only)
  As a user following the server's answers, I want every link, page and download to work in
  production, and as a customer, I want the license the website issued to work offline.
  Suite: tests/e2e/website.test.ts, against the local website (pnpm dev in the skills repo) or
  FQA_E2E_SITE; skipped with a console warning when it does not answer (CI never depends on it).

  Scenario: WEB-01 Every link the server gives out answers over HTTPS
    Given the links of the packed server: pricing, help, the product page, and the skill page of every catalog skill
    When the suite requests each link
    Then each answers 200 over HTTPS, after at most same-site redirects, with an HTML page

  Scenario: WEB-02 The website's catalog lists the catalog the package ships
    When the suite requests "/api/v1/skills?locale=en"
    Then it lists exactly the skill ids of the packed catalog, each with the same tier
    And "/api/v1/skills/<id>?locale=en" answers 200 for every catalog skill
    And "/mcp/skills-catalog.json" is byte for byte the catalog the package ships

  Scenario: WEB-03 Searching the website finds the skills by name
    When the suite searches the website for "security"
    Then the results include "qa-security"

  Scenario: WEB-04 A free skill downloaded from the website installs and serves its rules
    Given an empty project
    When the suite downloads "/api/v1/skills/qa-core/download" and unpacks it as the skill page says
    Then the archive holds SKILL.md and LICENSE (and may hold its manifest and integrity files)
    And "install_skill" for "qa-core", confirmed, writes both files
    And "get_skill_rules" for "qa-core" returns the downloaded SKILL.md

  Scenario: WEB-05 Every free skill and the free bundle download without an account
    When the suite downloads each free catalog skill and "/api/v1/downloads/skills/free-foundation-skills.zip"
    Then each answers a zip archive holding SKILL.md and LICENSE per skill

  Scenario: WEB-06 A paid skill does not download without an account
    When the suite requests "/api/v1/skills/qa-security/download" without signing in
    Then the website refuses it with "auth_required" and no archive

  Scenario: WEB-07 The schemas the server names are the ones it ships
    When the suite requests each schema URL the server gives: license v1, license v2, skills catalog v1
    Then each JSON answer equals the package's file in schemas/

  Scenario: WEB-08 The license the website issued verifies offline
    Given a license file the website issued (FQA_E2E_LICENSE; FQA_E2E_LICENSE_KEY for a dev website's key)
    When the built server checks it
    Then it is valid, paid, and carries the license id the file states

  Scenario: WEB-09 The website confirms a paid call (D42), and only for a build that trusts its status key
    Given the same license (FQA_E2E_STATUS_KEY for a dev website's status key)
    When the built server confirms it with the website's status endpoint
    Then the license keeps its tier
    And a build that ships only the production status key gets the free tier from a dev website

  Scenario: WEB-10 The status endpoint answers an unknown license with a signed "unknown"
    When the suite posts an unknown license id and a fresh nonce to "/api/v1/license/status"
    Then the answer is 200, "unknown", echoes the nonce and is signed
