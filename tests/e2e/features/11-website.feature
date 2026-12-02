Feature: The live website answers what the server sends people to (D39, local run only)
  As a user following the server's answers, I want every link, page and download to work in
  production, and as a customer, I want the license the website issued to work offline.
  The suite makes the requests (GET only); the server under test stays offline (D32).
  Runs when FQA_E2E_LIVE=1; skipped, with that reason, anywhere else (CI never depends on it).

  Scenario: WEB-01 Every link the server gives out answers over HTTPS
    Given the links of the packed server: pricing, help, the product page, and the skill page of every catalog skill
    When the suite requests each link
    Then each answers 200 over HTTPS, after at most same-site redirects, with an HTML page

  Scenario: WEB-02 The website's catalog lists the catalog the package ships
    When the suite requests "/api/v1/skills?locale=en"
    Then it lists exactly the skill ids of the packed catalog, each with the same tier
    And "/api/v1/skills/<id>?locale=en" answers 200 for every catalog skill

  Scenario: WEB-03 Searching the website finds the skills by name
    When the suite searches the website for "security"
    Then the results include "qa-security"

  Scenario: WEB-04 A free skill downloaded from the website installs and serves its rules
    Given an empty project
    When the suite downloads "/api/v1/skills/qa-core/download" and unpacks it as the skill page says
    Then the archive holds SKILL.md and LICENSE
    And "install_skill" for "qa-core", confirmed, writes both files
    And "get_skill_rules" for "qa-core" returns the downloaded SKILL.md

  Scenario: WEB-05 Every free skill and the free bundle download without an account
    When the suite downloads each free catalog skill and "/api/v1/downloads/skills/free-foundation-skills.zip"
    Then each answers a zip archive holding SKILL.md and LICENSE per skill

  Scenario: WEB-06 A paid skill does not download without an account
    When the suite requests "/api/v1/skills/qa-security/download" without signing in
    Then the website refuses it with "auth_required" and no archive

  Scenario: WEB-07 The license schema the server names is the one it ships
    When the suite requests the license schema URL the server gives
    Then the JSON answer equals the package's schemas/qa-license-v1.schema.json

  Scenario: WEB-08 The license the website issued verifies in the packed production build
    Given the owner's license file
    When the client calls the tool "verify_license" with {}
    Then the answer gives the license's tier, and its license id, never a name or an email
